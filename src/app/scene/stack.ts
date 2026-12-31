import type { Occurrence } from '../planner/plans';

/** Blocks on top of each other before the rest are only counted. More would hide the calendar. */
export const MOST_BLOCKS = 3;

/** A run of days within one month, counting from 1. */
interface Run {
  first: number;
  last: number;
  level: number;
}
export interface Stack {
  blocks: (Run & { occurrence: Occurrence })[];
  /** Days with more plans than fit, and how many of them are not shown. */
  more: { day: number; count: number }[];
}

/**
 * Decides which plans of a month get a block. Those that `stand out`, being typed or dragged at the
 * moment, are always shown, on top.
 */
export function stackMonth(
  occurrences: readonly Occurrence[],
  firstDay: number,
  days: number,
  standsOut: (occurrence: Occurrence) => boolean,
): Stack {
  const blocks: Stack['blocks'] = [];
  const top: Stack['blocks'] = [];
  const full = new Set<number>();
  const hidden = new Map<number, number>();
  const runs = occurrences.map((occurrence) => ({
    occurrence,
    first: Math.max(occurrence.from - firstDay + 1, 1),
    last: Math.min(occurrence.to - firstDay + 1, days),
    level: occurrence.lane,
  }));
  for (const run of runs) {
    if (run.level < MOST_BLOCKS || standsOut(run.occurrence)) continue;
    for (let day = run.first; day <= run.last; day++) full.add(day);
  }
  for (const run of runs) {
    if (standsOut(run.occurrence)) {
      top.push({ ...run, level: Math.min(run.level, MOST_BLOCKS) });
      continue;
    }
    // On full days the highest level is needed for the count.
    let fits = run.level < MOST_BLOCKS;
    if (run.level === MOST_BLOCKS - 1) {
      for (let day = run.first; day <= run.last; day++) fits &&= !full.has(day);
    }
    if (fits) blocks.push(run);
    else {
      for (let day = run.first; day <= run.last; day++) {
        hidden.set(day, (hidden.get(day) ?? 0) + 1);
      }
    }
  }
  return {
    blocks: [...blocks, ...top],
    more: [...hidden].map(([day, count]) => ({ day, count })),
  };
}
