import { computed, Injectable, signal } from '@angular/core';
import { IsoDate } from './dates';
import { Notice, parseNotices } from './notices';
import {
  CATEGORIES,
  CategoryId,
  cleanTag,
  newId,
  parsePlans,
  Plan,
  resizePlan,
  shiftPlan,
} from './plans';
import { isThemeId, ThemeId, themeOf } from './themes';

export type Layout = 'wheel' | 'grid';
export type Light = 'day' | 'night';

/** A town, for the weather. */
export interface Town {
  name: string;
  latitude: number;
  longitude: number;
}

/** What undo and redo bring back. */
export interface Content {
  plans: readonly Plan[];
  notices: readonly Notice[];
  tagColors: Readonly<Record<string, string>>;
}

const STORAGE_KEY = 'year-planner/v1';
const HISTORY_LIMIT = 50;
export const TAG_COLORS = [
  '#2f6fd0',
  '#c2376c',
  '#1b7f5c',
  '#9a5b00',
  '#7443c9',
  '#b3402a',
  '#0b7a8c',
  '#5d6472',
];

/** Holds everything the person has made, and their preferences, in this browser's local storage. */
@Injectable({ providedIn: 'root' })
export class PlannerStore {
  private readonly past = signal<readonly Content[]>([]);
  private readonly future = signal<readonly Content[]>([]);
  /** Whether there was something to load. */
  found = false;
  private readonly current = signal<Content>({ plans: [], notices: [], tagColors: {} });
  readonly content = this.current.asReadonly();

  readonly plans = computed(() => this.content().plans);
  readonly notices = computed(() => this.content().notices);
  readonly canUndo = computed(() => this.past().length > 0);
  readonly canRedo = computed(() => this.future().length > 0);

  readonly hidden = signal<ReadonlySet<CategoryId>>(new Set());
  /** When any are chosen, only plans with one of them are shown. */
  readonly tagFilter = signal<ReadonlySet<string>>(new Set());
  readonly weekStart = signal<0 | 1>(1);
  /** Null until the person picks one; the app then chooses by screen shape. */
  readonly layout = signal<Layout | null>(null);
  /** Null follows the theme, or the device's light or dark setting. */
  readonly light = signal<Light | null>(null);
  /** Country code for public holidays. */
  readonly country = signal<string | null>(null);
  readonly themeId = signal<ThemeId>('seasons');
  /** The one that the custom theme is made from. */
  readonly themeColor = signal('#c2376c');
  readonly theme = computed(() => themeOf(this.themeId(), this.themeColor()));
  readonly sounds = signal(true);
  /** How loud the seasons are in the background, 0 to 1. */
  readonly background = signal(0);
  /** Null chooses by device. */
  readonly effects = signal<boolean | null>(null);
  readonly town = signal<Town | null>(null);
  readonly saveFailed = signal(false);

  /** All tags in use, the most used first. */
  readonly tags = computed(() => {
    const counts = new Map<string, number>();
    for (const plan of this.plans()) {
      for (const tag of plan.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    return [...counts]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  });

  readonly visiblePlans = computed(() => {
    const hidden = this.hidden();
    const inUse = new Set(this.tags().map((t) => t.name));
    // A tag that has gone away must not go on hiding everything.
    const wanted = [...this.tagFilter()].filter((tag) => inUse.has(tag));
    return this.plans().filter(
      (p) => !hidden.has(p.category) && (!wanted.length || wanted.some((t) => p.tags.includes(t))),
    );
  });
  readonly filtering = computed(
    () => this.hidden().size > 0 || this.visiblePlans().length < this.plans().length,
  );

  constructor() {
    this.load();
    // Another tab has saved something. Without this, the next change here would wipe it out.
    addEventListener('storage', (event) => {
      if (event.key === STORAGE_KEY) this.reload();
    });
  }

  reload(): void {
    this.past.set([]);
    this.future.set([]);
    this.load();
  }

  tagColor(tag: string): string {
    const chosen = this.content().tagColors[tag];
    if (chosen) return chosen;
    let sum = 0;
    for (const letter of tag) sum = (sum * 31 + letter.codePointAt(0)!) >>> 0;
    return TAG_COLORS[sum % TAG_COLORS.length];
  }

  // Plans

  save(draft: Omit<Plan, 'id'> & { id?: string }): string {
    const { id = newId() } = draft;
    const plan = { ...draft, id };
    this.commit({
      plans: draft.id ? this.plans().map((p) => (p.id === id ? plan : p)) : [...this.plans(), plan],
    });
    return id;
  }

  addAll(plans: readonly Plan[]): void {
    this.commit({ plans: [...this.plans(), ...plans] });
  }

  remove(id: string): void {
    this.commit({ plans: this.plans().filter((p) => p.id !== id) });
  }

  /** Takes one day out of a repeating plan. */
  skip(id: string, start: IsoDate): void {
    this.change(id, (p) => ({ ...p, skipped: [...p.skipped, start] }));
  }

  move(id: string, occurrenceStart: IsoDate, days: number): void {
    this.change(id, (p) => shiftPlan(p, occurrenceStart, days));
  }

  resize(id: string, occurrenceStart: IsoDate, edge: 'start' | 'end', days: number): void {
    this.change(id, (p) => resizePlan(p, occurrenceStart, edge, days));
  }

  setDone(id: string, start: IsoDate, done: boolean): void {
    this.change(id, (p) => ({
      ...p,
      done: done ? [...p.done, start] : p.done.filter((d) => d !== start),
    }));
  }

  setStep(id: string, index: number, done: boolean): void {
    this.change(id, (p) => ({
      ...p,
      steps: p.steps.map((step, i) => (i === index ? { ...step, done } : step)),
    }));
  }

  // Tags

  /** Renaming to a tag that exists merges the two. */
  renameTag(from: string, to: string): void {
    const name = cleanTag(to);
    if (!name || name === from) return;
    const { [from]: color, ...rest } = this.content().tagColors;
    this.commit({
      plans: this.plans().map((p) =>
        p.tags.includes(from)
          ? { ...p, tags: [...new Set(p.tags.map((t) => (t === from ? name : t)))] }
          : p,
      ),
      tagColors: color && !rest[name] ? { ...rest, [name]: color } : rest,
    });
  }

  removeTag(tag: string): void {
    this.commit({
      plans: this.plans().map((p) =>
        p.tags.includes(tag) ? { ...p, tags: p.tags.filter((t) => t !== tag) } : p,
      ),
    });
  }

  setTagColor(tag: string, color: string): void {
    this.commit({ tagColors: { ...this.content().tagColors, [tag]: color } });
  }

  // Notices

  saveNotice(notice: Omit<Notice, 'id'> & { id?: string }): void {
    const { id = newId() } = notice;
    const next = { ...notice, id };
    this.commit({
      notices: notice.id
        ? this.notices().map((n) => (n.id === id ? next : n))
        : [next, ...this.notices()],
    });
  }

  removeNotice(id: string): void {
    this.commit({ notices: this.notices().filter((n) => n.id !== id) });
  }

  // History

  undo(): void {
    this.travel(this.past, this.future);
  }

  redo(): void {
    this.travel(this.future, this.past);
  }

  // Preferences

  setHidden(ids: Iterable<CategoryId>): void {
    this.hidden.set(new Set(ids));
    this.persist();
  }

  setTagFilter(tags: Iterable<string>): void {
    this.tagFilter.set(new Set(tags));
  }

  showEverything(): void {
    this.tagFilter.set(new Set());
    this.setHidden([]);
  }

  setWeekStart(day: 0 | 1): void {
    this.weekStart.set(day);
    this.persist();
  }

  setLayout(layout: Layout): void {
    this.layout.set(layout);
    this.persist();
  }

  setLight(light: Light | null): void {
    this.light.set(light);
    this.persist();
  }

  setTheme(id: ThemeId, color = this.themeColor()): void {
    this.themeId.set(id);
    this.themeColor.set(color);
    this.persist();
  }

  setSounds(on: boolean): void {
    this.sounds.set(on);
    this.persist();
  }

  setBackground(loud: number): void {
    this.background.set(loud);
    this.persist();
  }

  setEffects(on: boolean | null): void {
    this.effects.set(on);
    this.persist();
  }

  setTown(town: Town | null): void {
    this.town.set(town);
    this.persist();
  }

  setCountry(country: string | null): void {
    this.country.set(country);
    this.persist();
  }

  // Backup

  exportJson(): string {
    return JSON.stringify({ version: 2, ...this.content() }, null, 2);
  }

  /** Replaces everything with a backup. Returns false, changing nothing, if it isn't one. */
  restore(json: string): boolean {
    try {
      const content = readContent(JSON.parse(json));
      if (content) this.commit(content);
      return !!content;
    } catch {
      return false;
    }
  }

  clear(): void {
    this.commit({ plans: [], notices: [], tagColors: {} });
  }

  /**
   * Takes in a change made elsewhere. It goes into the history too, so that undoing something
   * here never undoes what was done on another device.
   */
  merge(change: (content: Content) => Content): void {
    this.past.update((h) => h.map(change));
    this.future.update((h) => h.map(change));
    this.current.set(change(this.content()));
    this.persist();
  }

  /** Swaps in other content altogether, as when opening another calendar. */
  replace(content: Content): void {
    this.past.set([]);
    this.future.set([]);
    this.current.set(content);
    this.persist();
  }

  private change(id: string, update: (plan: Plan) => Plan): void {
    this.commit({ plans: this.plans().map((p) => (p.id === id ? update(p) : p)) });
  }

  private commit(change: Partial<Content>): void {
    this.past.update((h) => [...h, this.content()].slice(-HISTORY_LIMIT));
    this.future.set([]);
    this.current.set({ ...this.content(), ...change });
    this.persist();
  }

  private travel(from: typeof this.past, to: typeof this.past): void {
    const next = from().at(-1);
    if (!next) return;
    from.update((h) => h.slice(0, -1));
    to.update((h) => [...h, this.content()]);
    this.current.set(next);
    this.persist();
  }

  private load(): void {
    this.found = false;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = parseJson(raw);
      const content = readContent(data);
      if (!content) {
        // Keep unreadable data out of the way of the next save, rather than overwriting it.
        localStorage.setItem(`${STORAGE_KEY}/unreadable`, raw);
        return;
      }
      this.found = true;
      this.current.set(content);
      if (Array.isArray(data.hidden)) {
        this.hidden.set(
          new Set(CATEGORIES.map((c) => c.id).filter((id) => data.hidden.includes(id))),
        );
      }
      if (data.weekStart === 0 || data.weekStart === 1) this.weekStart.set(data.weekStart);
      if (data.layout === 'wheel' || data.layout === 'grid') this.layout.set(data.layout);
      if (data.light === 'day' || data.light === 'night') this.light.set(data.light);
      if (typeof data.country === 'string') this.country.set(data.country);
      if (isThemeId(data.theme)) this.themeId.set(data.theme);
      if (/^#[0-9a-f]{6}$/i.test(data.themeColor)) this.themeColor.set(data.themeColor);
      if (typeof data.sounds === 'boolean') this.sounds.set(data.sounds);
      if (data.background >= 0 && data.background <= 1) this.background.set(data.background);
      if (typeof data.effects === 'boolean') this.effects.set(data.effects);
      const { name, latitude, longitude } = data.town ?? {};
      if (typeof name === 'string' && isFinite(latitude) && isFinite(longitude)) {
        this.town.set({ name, latitude, longitude });
      }
    } catch {
      // Storage is blocked or absent: start empty; the first save will report the problem.
    }
  }

  private persist(): void {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: 2,
          ...this.content(),
          hidden: [...this.hidden()],
          weekStart: this.weekStart(),
          layout: this.layout(),
          light: this.light(),
          country: this.country(),
          theme: this.themeId(),
          themeColor: this.themeColor(),
          sounds: this.sounds(),
          background: this.background(),
          effects: this.effects(),
          town: this.town(),
        }),
      );
      this.saveFailed.set(false);
    } catch {
      this.saveFailed.set(true);
    }
  }
}

function readContent(data: unknown): Content | null {
  const plans = parsePlans(data);
  if (!plans) return null;
  const colors = (data as { tagColors?: unknown }).tagColors;
  const tagColors = Object.fromEntries(
    Object.entries(colors && typeof colors === 'object' ? colors : {}).filter(([, color]) =>
      TAG_COLORS.includes(color as string),
    ),
  ) as Record<string, string>;
  return { plans, notices: parseNotices(data), tagColors };
}

function parseJson(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
