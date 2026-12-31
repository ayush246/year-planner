import { daysInMonth, fromDayNumber, iso, IsoDate, MONTHS, toDayNumber } from './dates';
import { CATEGORIES, Occurrence } from './plans';

/** What a year's plans add up to. Expects the year's occurrences in date order. */
export function summarise(occurrences: readonly Occurrence[], year: number, today: IsoDate) {
  const first = toDayNumber(iso(year, 0, 1));
  const days = toDayNumber(iso(year, 11, 31)) - first + 1;
  const now = toDayNumber(today) - first;

  const busy = new Uint8Array(days);
  for (const o of occurrences) busy.fill(1, o.from - first, o.to - first + 1);
  let free = { length: 0, start: 0 };
  let run = 0;
  // Only what lies ahead can still be used, unless the whole year is over.
  for (let day = now >= days ? 0 : Math.max(0, now); day < days; day++) {
    run = busy[day] ? 0 : run + 1;
    if (run > free.length) free = { length: run, start: day - run + 1 };
  }

  const months = MONTHS.map((name, month) => {
    const from = toDayNumber(iso(year, month, 1));
    const to = from + daysInMonth(year, month) - 1;
    return { name, count: occurrences.filter((o) => o.from <= to && o.to >= from).length };
  });
  const categories = CATEGORIES.map((c) => ({
    ...c,
    count: occurrences.filter((o) => o.plan.category === c.id).length,
  }))
    .filter((c) => c.count)
    .sort((a, b) => b.count - a.count);
  const steps = [...new Set(occurrences.map((o) => o.plan))].flatMap((p) => p.steps);
  return {
    total: occurrences.length,
    done: occurrences.filter((o) => o.done).length,
    busyDays: busy.reduce((sum, b) => sum + b, 0),
    days,
    /** Share of the year that has gone, 0 to 1. */
    progress: Math.min(1, Math.max(0, now / days)),
    daysLeft: Math.min(days, Math.max(0, days - now - 1)),
    free: free.length
      ? {
          length: free.length,
          start: fromDayNumber(first + free.start),
          end: fromDayNumber(first + free.start + free.length - 1),
        }
      : null,
    months,
    categories,
    stepsDone: steps.filter((s) => s.done).length,
    steps: steps.length,
  };
}
