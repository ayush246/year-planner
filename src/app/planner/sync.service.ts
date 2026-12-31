import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import type PocketBase from 'pocketbase';
import type { ClientResponseError, RecordModel } from 'pocketbase';
import { Content, PlannerStore } from './planner.store';
import { applyItems, Item, markOf, reconcile, RemoteItem, toItems, unsent } from './sync-merge';

export interface Calendar {
  id: string;
  name: string;
  /** Whoever has it can join. */
  code: string;
}

/** What this device remembers between visits. */
interface Link {
  address: string;
  calendar: Calendar | null;
  /** Everything up to this moment, by the server's clock, has been fetched. */
  since: string;
  /** What was the same on both sides at the last sync. */
  known: [key: string, mark: string][];
  /** The person's own plans, put aside when they opened a calendar without them. */
  aside: Content | null;
}

export type SyncState =
  | 'off'
  | 'working'
  | 'fine'
  | 'offline'
  | 'signed-out'
  /** The calendar was left from another device. */
  | 'gone'
  /** Another tab does the syncing. */
  | 'elsewhere';

type Change = readonly [key: string, item: Item | null];

const LINK_KEY = 'year-planner/sync';
const AUTH_KEY = 'year-planner/account';
const WAIT_MS = 500;
const RETRY_MS = 20_000;
const AT_ONCE = 50;
const PAGE = 500;
/** How often a long sync writes down how far it got. */
const NOTE_MS = 1000;
/** Items saved at the very same moment could otherwise be missed. */
const OVERLAP_MS = 5000;

/**
 * Keeps this device's plans the same as a shared calendar on a PocketBase server. Everything also
 * stays on the device, so the planner works without a connection and catches up afterwards.
 */
@Injectable({ providedIn: 'root' })
export class SyncService {
  private readonly store = inject(PlannerStore);
  private readonly link = signal<Link | null>(this.load());
  private client: PocketBase | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | null = null;
  private again = false;
  /** When the next sync is due, if one is. */
  private dueAt: number | null = null;

  readonly state = signal<SyncState>('off');
  /** How many plans and notices the server won't store. */
  readonly refused = signal(0);
  readonly email = signal<string | null>(null);
  readonly address = computed(() => this.link()?.address ?? null);
  readonly calendar = computed(() => this.link()?.calendar ?? null);
  readonly hasAside = computed(() => !!this.link()?.aside);

  constructor() {
    void this.start();
    addEventListener('online', () => this.soon(0));
    document.addEventListener('visibilitychange', () => document.hidden || this.soon(0));
    effect(() => {
      this.store.content();
      untracked(() => this.soon());
    });
  }

  // Account

  async signIn(address: string, email: string, password: string, create: boolean): Promise<void> {
    const url = tidyAddress(address);
    const client = await this.connect(url);
    const users = client.collection('users');
    if (create) await users.create({ email, password, passwordConfirm: password });
    await users.authWithPassword(email, password);
    // After having been signed out, carry on where it stopped.
    if (this.link()?.address !== url) {
      this.save({ address: url, calendar: null, since: '', known: [], aside: null });
    }
    this.client = client;
    this.email.set(email);
    await this.listen();
  }

  /** The plans of a calendar stay on the server; those that were put aside come back. */
  async signOut(): Promise<void> {
    await this.stop();
    this.client?.authStore.clear();
    this.client = null;
    this.email.set(null);
    this.bringBack();
    this.save(null);
    this.state.set('off');
  }

  // Calendars

  async calendars(): Promise<Calendar[]> {
    const list = await this.client!.collection('calendars').getFullList({ sort: 'created' });
    return list.map(toCalendar);
  }

  async create(name: string): Promise<void> {
    await this.open(await this.send('create', { name }), true);
  }

  /** `bring` puts the plans on this device into the calendar as well. */
  async join(code: string, bring: boolean): Promise<void> {
    await this.open(await this.send('join', { code }), bring);
  }

  async open(calendar: Calendar, bring: boolean): Promise<void> {
    await this.stop();
    const link = this.link()!;
    let { aside } = link;
    if (!bring) {
      aside ??= this.store.content();
      this.store.replace({ plans: [], notices: [], tagColors: {} });
    }
    this.save({ ...link, calendar, since: '', known: [], aside });
    await this.listen();
  }

  /** Stops syncing with the calendar, and gives up access to it when `forGood`. */
  async close(forGood: boolean): Promise<void> {
    const { calendar } = this.link()!;
    if (forGood && calendar) await this.send('leave', { calendar: calendar.id });
    await this.stop();
    this.bringBack();
    this.save({ ...this.link()!, calendar: null, since: '', known: [], aside: null });
    this.state.set('off');
  }

  private send(action: string, body: object): Promise<Calendar> {
    return this.client!.send(`/api/planner/${action}`, { method: 'POST', body });
  }

  private bringBack(): void {
    const aside = this.link()?.aside;
    if (aside) this.store.replace(aside);
  }

  // Syncing

  /** Only one tab talks to the server; the others follow through the browser's storage. */
  private async start(): Promise<void> {
    if (navigator.locks) {
      this.state.set('elsewhere');
      await new Promise<void>((ready) => {
        void navigator.locks.request('year-planner-sync', () => {
          ready();
          // Held until the tab closes.
          return new Promise(() => undefined);
        });
      });
      // The tab that had it may have moved on since this one was opened.
      this.link.set(this.load());
      this.store.reload();
    }
    this.state.set('off');
    if (!this.link()) return;
    // Plans that got lost here were not deleted: fetch them all again.
    if (!this.store.found) this.save({ ...this.link()!, since: '', known: [] });
    const link = this.link()!;
    this.client = await this.connect(link.address);
    const { authStore } = this.client;
    if (!authStore.isValid) return this.state.set('signed-out');
    this.email.set(authStore.record?.['email'] ?? null);
    await this.listen();
  }

  private async connect(address: string): Promise<PocketBase> {
    const { default: Client, LocalAuthStore } = await import('pocketbase');
    const client = new Client(address, new LocalAuthStore(AUTH_KEY));
    client.autoCancellation(false);
    return client;
  }

  private async listen(): Promise<void> {
    const calendar = this.calendar();
    if (!calendar || !this.client) return;
    this.state.set('working');
    // If this fails, so will the sync, which then tries both again.
    await this.subscribe().catch(() => undefined);
    this.soon(0);
  }

  private async subscribe(): Promise<void> {
    const { realtime } = this.client!;
    await realtime.unsubscribe();
    // Also after a lost connection, when changes may have gone by unheard.
    await realtime.subscribe('PB_CONNECT', () => this.soon(2 * WAIT_MS));
    await this.client!.collection('items').subscribe('*', () => this.soon(), {
      filter: this.client!.filter('calendar = {:id}', { id: this.calendar()!.id }),
    });
  }

  private async stop(): Promise<void> {
    clearTimeout(this.timer);
    await this.running;
    clearTimeout(this.timer);
    this.dueAt = null;
    await this.client?.realtime.unsubscribe().catch(() => undefined);
  }

  private soon(wait = WAIT_MS): void {
    if (!this.client || !this.calendar() || ['signed-out', 'gone'].includes(this.state())) {
      return;
    }
    if (this.running) {
      this.again = true;
      return;
    }
    // An earlier one stays: where many people are busy, waiting for quiet could take for ever.
    const now = performance.now();
    const at = now + wait;
    if (this.dueAt !== null && this.dueAt <= at && this.dueAt >= now - WAIT_MS) return;
    this.dueAt = at;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.dueAt = null;
      this.running = this.sync().finally(() => {
        this.running = null;
        if (this.again) this.soon();
        this.again = false;
      });
    }, wait);
  }

  private async sync(): Promise<void> {
    const wasOffline = this.state() === 'offline';
    try {
      const { authStore } = this.client!;
      if (!authStore.isValid) return this.state.set('signed-out');
      this.state.set('working');
      if (wasOffline || !this.link()!.since) {
        // Tells whether the account and the calendar are still there, which lists don't.
        await this.client!.collection('users').authRefresh();
        const found = await this.client!.collection('calendars').getFullList({
          filter: this.client!.filter('id = {:id}', { id: this.calendar()!.id }),
        });
        if (!found.length) return this.state.set('gone');
      }
      // Before asking for news, so that none gets lost in between.
      if (wasOffline) await this.subscribe();
      await this.fetch();
      await this.push();
      this.state.set('fine');
    } catch (error) {
      const { status } = error as ClientResponseError;
      if (status === 401 || status === 403) return this.state.set('signed-out');
      this.state.set('offline');
      this.timer = setTimeout(() => this.soon(0), RETRY_MS);
    }
  }

  private async fetch(): Promise<void> {
    const link = this.link()!;
    const items = this.client!.collection('items');
    const remote: RemoteItem[] = [];
    let updated = link.since
      ? new Date(Date.parse(link.since) - OVERLAP_MS).toISOString().replace('T', ' ')
      : '';
    let id = '';
    // Each page starts after the last item of the one before. Page numbers would skip some when
    // others change items in the meantime.
    for (let full = true; full;) {
      const { items: page } = await items.getList(1, PAGE, {
        sort: 'updated,id',
        skipTotal: true,
        filter: this.client!.filter(
          'calendar = {:calendar} && (updated > {:updated} || (updated = {:updated} && id > {:id}))',
          { calendar: link.calendar!.id, updated, id },
        ),
      });
      for (const r of page) remote.push({ key: r['key'], data: r['deleted'] ? null : r['data'] });
      full = page.length === PAGE;
      if (page.length)
        ({ updated, id } = page.at(-1) as unknown as { updated: string; id: string });
    }
    if (!remote.length) return;
    const known = new Map(link.known);
    const changes = reconcile(toItems(this.store.content()), known, remote);
    if (changes.size) this.store.merge((content) => applyItems(content, changes));
    this.save({ ...link, known: [...known], since: updated });
  }

  private async push(): Promise<void> {
    const known = new Map(this.link()!.known);
    const changes = [...unsent(toItems(this.store.content()), known)];
    if (!changes.length) return this.refused.set(0);
    const note = () => this.save({ ...this.link()!, known: [...known] });
    const sent = ([key, item]: Change) => {
      if (item) known.set(key, item.mark);
      else known.delete(key);
    };
    let noted = performance.now();
    let refused = 0;
    try {
      for (let i = 0; i < changes.length; i += AT_ONCE) {
        const part = changes.slice(i, i + AT_ONCE);
        if (await this.put(part)) part.forEach(sent);
        else {
          // Something in there can't be stored. The rest should still get through.
          for (const change of part) {
            if (await this.put([change])) sent(change);
            else refused++;
          }
        }
        if (performance.now() - noted > NOTE_MS) {
          note();
          noted = performance.now();
        }
      }
    } finally {
      note();
    }
    this.refused.set(refused);
  }

  /** False if the server won't have them, in which case it has stored none. */
  private async put(changes: readonly Change[]): Promise<boolean> {
    const batch = this.client!.createBatch();
    const calendar = this.calendar()!.id;
    for (const [key, item] of changes) {
      batch.collection('items').upsert({
        id: recordId(calendar, key),
        calendar,
        key,
        deleted: !item,
        data: item && JSON.parse(item.text),
      });
    }
    try {
      await batch.send();
      return true;
    } catch (error) {
      if (![400, 413].includes((error as ClientResponseError).status)) throw error;
      return false;
    }
  }

  private save(link: Link | null): void {
    this.link.set(link);
    // What was noted as known but is missing after a reload would count as deleted, for everyone.
    // So the notes must never be ahead of the plans that were really saved.
    if (link && this.store.saveFailed()) return;
    try {
      if (link) localStorage.setItem(LINK_KEY, JSON.stringify(link));
      else localStorage.removeItem(LINK_KEY);
    } catch {
      // Then the next visit compares everything again.
    }
  }

  private load(): Link | null {
    try {
      const link = JSON.parse(localStorage.getItem(LINK_KEY) ?? 'null');
      if (typeof link?.address !== 'string' || !Array.isArray(link.known)) return null;
      // Whole texts were kept here at first.
      const known = link.known.map(([key, mark]: [string, string]) => [
        key,
        mark.startsWith('{') ? markOf(mark) : mark,
      ]);
      return { ...link, known };
    } catch {
      return null;
    }
  }
}

const toCalendar = (r: RecordModel): Calendar => ({ id: r.id, name: r['name'], code: r['code'] });

/** People type "192.168.1.20:8090" as well as a whole address. */
export function tidyAddress(text: string): string {
  const address = text.trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(address)) return address;
  const nearby = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|[^.]+(:|$))/i;
  return `${nearby.test(address) ? 'http' : 'https'}://${address}`;
}

/** The same on every device, so that two can't both create one item. */
function recordId(calendar: string, key: string): string {
  // Not the browser's own hashing, which is missing on plain http.
  const letters = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const text = `${calendar}|${key}`;
  let id = '';
  for (let part = 0; part < 3; part++) {
    let hash = 0x811c9dc5 ^ (part * 0x9e3779b1);
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
    hash ^= hash >>> 15;
    hash = Math.imul(hash, 0x85ebca6b) >>> 0;
    for (let i = 0; i < 5; i++) {
      id += letters[hash % 36];
      hash = Math.floor(hash / 36);
    }
  }
  return id;
}
