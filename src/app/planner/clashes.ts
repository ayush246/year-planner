import { Occurrence } from './plans';

export interface Clash {
  first: Occurrence;
  second: Occurrence;
  /** Day number on which they meet. */
  day: number;
}

/** Plans have no end time; an hour is what calendar files give them too. */
const USUAL_MINUTES = 60;
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const away = (o: Occurrence) => o.plan.category === 'travel';

/**
 * Pairs that can't both be kept, from `today` on: two at the same hour, two trips at once, or
 * something at a set time during a trip of several days. Expects occurrences in date order.
 */
export function findClashes(occurrences: readonly Occurrence[], today: number, most = 50): Clash[] {
  const found: Clash[] = [];
  let open: Occurrence[] = [];
  for (const second of occurrences) {
    if (second.done || second.to < today || !(second.plan.time || away(second))) continue;
    open = open.filter((o) => o.to >= second.from);
    for (const first of open) {
      if (first.plan.id === second.plan.id || !clash(first, second)) continue;
      found.push({ first, second, day: Math.max(second.from, today) });
      if (found.length === most) return found;
    }
    open.push(second);
  }
  return found;
}

function clash(a: Occurrence, b: Occurrence): boolean {
  if (away(a) && away(b)) return a.to > b.from || a.from === b.from;
  if (a.plan.time && b.plan.time && a.from === b.from) {
    return Math.abs(minutes(a.plan.time) - minutes(b.plan.time)) < USUAL_MINUTES;
  }
  // On the days of leaving and coming home there may still be time.
  const inside = (trip: Occurrence, o: Occurrence) =>
    away(trip) && !!o.plan.time && o.from > trip.from && o.from < trip.to;
  return inside(a, b) || inside(b, a);
}
