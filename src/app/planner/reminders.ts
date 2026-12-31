import { addDays, fromDayNumber, IsoDate, parts, toDayNumber } from './dates';
import { Plan, startsBetween } from './plans';

/** All-day plans count from here. */
const MORNING = '09:00';

export const REMINDER_CHOICES = [
  { minutes: 0, timed: 'When it starts', allDay: 'On the day' },
  { minutes: 15, timed: '15 minutes before', allDay: null },
  { minutes: 60, timed: '1 hour before', allDay: null },
  { minutes: 1440, timed: '1 day before', allDay: '1 day before' },
  { minutes: 4320, timed: '3 days before', allDay: '3 days before' },
  { minutes: 10_080, timed: '1 week before', allDay: '1 week before' },
  { minutes: 40_320, timed: '4 weeks before', allDay: '4 weeks before' },
];

export interface Reminder {
  /** The same for as long as the plan, day and lead time are. */
  key: string;
  plan: Plan;
  start: IsoDate;
  /** Milliseconds since the epoch. */
  at: number;
}

export function localTime(date: IsoDate, time: string): number {
  const { year, month, day } = parts(date);
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(year, month, day, hours, minutes).getTime();
}

/** Reminders whose moment has come, for plans that aren't over or done. Oldest first. */
export function dueReminders(plans: readonly Plan[], now: number, today: IsoDate): Reminder[] {
  const due: Reminder[] = [];
  for (const plan of plans) {
    if (!plan.reminders.length) continue;
    const length = toDayNumber(plan.end) - toDayNumber(plan.start);
    const furthest = Math.ceil(Math.max(...plan.reminders) / 1440) + 1;
    for (const start of startsBetween(plan, today, addDays(today, furthest))) {
      if (plan.done.includes(start) || fromDayNumber(toDayNumber(start) + length) < today) continue;
      const begins = localTime(start, plan.time ?? MORNING);
      for (const minutes of plan.reminders) {
        const at = begins - minutes * 60_000;
        if (at <= now) due.push({ key: `${plan.id}|${start}|${minutes}`, plan, start, at });
      }
    }
  }
  // Two reminders for the same day say the same thing: keep the latest.
  const latest = new Map<string, Reminder>();
  for (const r of due.sort((a, b) => a.at - b.at)) latest.set(`${r.plan.id}|${r.start}`, r);
  return [...latest.values()].sort((a, b) => a.at - b.at);
}

export function daysAway(date: IsoDate, today: IsoDate): string {
  const days = toDayNumber(date) - toDayNumber(today);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return days > 0 ? `In ${days} days` : `${-days} days ago`;
}
