import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { today } from './dates';
import { desktopNotify, inDesktopApp } from './desktop';
import { PlannerStore } from './planner.store';
import { daysAway, dueReminders, Reminder } from './reminders';

const STORAGE_KEY = 'year-planner/reminders';
const TICK_MS = 20_000;
/** Answers to reminders this old can be forgotten. */
const KEEP_MS = 100 * 86_400_000;

interface Answer {
  /** When it may show again; null once it has been dismissed. */
  again: number | null;
  /** When the answer was given. */
  given: number;
}

/**
 * Watches the clock while the planner is open, and tells of plans that are coming up. A browser
 * page can't wake itself, so whatever came due while it was closed is shown on the next visit.
 */
@Injectable({ providedIn: 'root' })
export class ReminderService {
  private readonly store = inject(PlannerStore);
  private readonly now = signal(Date.now());
  private readonly answers = signal<Readonly<Record<string, Answer>>>(this.load());
  private readonly announced = new Set<string>();

  readonly today = signal(today());
  readonly permission = signal<NotificationPermission | 'unsupported'>(
    inDesktopApp
      ? 'granted'
      : typeof Notification === 'undefined'
        ? 'unsupported'
        : Notification.permission,
  );
  /** The last reminder to come due since the page was opened. */
  readonly latest = signal<Reminder | null>(null);
  /** Set when a browser notification is clicked. */
  readonly opened = signal<Reminder | null>(null);

  readonly due = computed(() => {
    const now = this.now();
    const answers = this.answers();
    return dueReminders(this.store.plans(), now, this.today()).filter((r) => {
      const answer = answers[r.key];
      return !answer || (answer.again !== null && answer.again <= now);
    });
  });

  constructor() {
    const tick = () => this.tick();
    const timer = setInterval(tick, TICK_MS);
    window.addEventListener('focus', tick);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      window.removeEventListener('focus', tick);
    });

    let first = true;
    effect(() => {
      const fresh = this.due().filter((r) => !this.announced.has(r.key));
      for (const r of fresh) this.announced.add(r.key);
      // What was waiting when the page opened is in the bell, without a fuss.
      if (fresh.length && !first) this.latest.set(fresh.at(-1)!);
      if (!first) for (const r of fresh) this.notify(r);
      first = false;
    });
  }

  tick(): void {
    this.now.set(Date.now());
    this.today.set(today());
  }

  dismiss(reminder: Reminder): void {
    this.answer(reminder, null);
  }

  dismissAll(): void {
    for (const reminder of this.due()) this.dismiss(reminder);
  }

  snooze(reminder: Reminder, minutes: number): void {
    this.announced.delete(reminder.key);
    this.answer(reminder, Date.now() + minutes * 60_000);
  }

  async askPermission(): Promise<void> {
    if (this.permission() === 'unsupported') return;
    this.permission.set(await Notification.requestPermission());
  }

  private notify(reminder: Reminder): void {
    if (this.permission() !== 'granted') return;
    const { plan, start, key } = reminder;
    const body = `${daysAway(start, this.today())}${plan.time ? ` at ${plan.time}` : ''}`;
    if (inDesktopApp) return void desktopNotify(plan.title, body).catch(() => undefined);
    try {
      const note = new Notification(plan.title, {
        body,
        icon: `toys/${plan.category}.png`,
        tag: key,
      });
      note.onclick = () => {
        window.focus();
        this.opened.set(reminder);
        note.close();
      };
    } catch {
      // Some phones only allow these from a service worker; the bell still shows it.
    }
  }

  private answer(reminder: Reminder, again: number | null): void {
    const given = Date.now();
    const kept = Object.entries(this.answers()).filter(([, a]) => given - a.given < KEEP_MS);
    this.answers.set({ ...Object.fromEntries(kept), [reminder.key]: { again, given } });
    this.now.set(given);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.answers()));
    } catch {
      // It will come back on the next visit, which is better than losing it.
    }
  }

  private load(): Record<string, Answer> {
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
      return data && typeof data === 'object' ? data : {};
    } catch {
      return {};
    }
  }
}
