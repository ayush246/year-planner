import { CATEGORIES, Occurrence, PRIORITIES } from './plans';

export type Grouping = 'kind' | 'priority' | 'tag';

export interface TimelineBar {
  o: Occurrence;
  x: number;
  y: number;
  width: number;
  /** The title stands beside a bar that is too short for it. */
  outside: boolean;
  /** Then it stands on the left, as there is no room before the end of the year. */
  before: boolean;
}

export interface TimelineGroup {
  key: string;
  name: string;
  y: number;
  height: number;
  count: number;
}

export const ROW = 30;
const GROUP_PADDING = 7;
const LEAST_WIDTH = 10;
const LETTER = 6.7;

/** Places every occurrence: groups under each other, and in each as few rows as titles allow. */
export function layOut(
  occurrences: readonly Occurrence[],
  firstDay: number,
  pixelsPerDay: number,
  by: Grouping,
  days = 365,
): { bars: TimelineBar[]; groups: TimelineGroup[]; height: number } {
  const bars: TimelineBar[] = [];
  const groups: TimelineGroup[] = [];
  let y = 0;
  for (const { key, name, items } of split(occurrences, by)) {
    // Where each row is free again, in pixels.
    const ends: number[] = [];
    for (const o of items) {
      const x = (o.from - firstDay) * pixelsPerDay;
      const width = Math.max(LEAST_WIDTH, (o.to - o.from + 1) * pixelsPerDay);
      const title = Math.min(190, o.plan.title.length * LETTER + 22);
      const outside = title > width;
      const before = outside && x + width + title > days * pixelsPerDay && x > title;
      const from = before ? x - title : x;
      let row = ends.findIndex((end) => end <= from);
      if (row < 0) row = ends.length;
      ends[row] = x + width + (outside && !before ? title : 3);
      bars.push({ o, x, y: y + GROUP_PADDING + row * ROW, width, outside, before });
    }
    const height = ends.length * ROW + 2 * GROUP_PADDING;
    groups.push({ key, name, y, height, count: items.length });
    y += height;
  }
  return { bars, groups, height: y };
}

function split(occurrences: readonly Occurrence[], by: Grouping) {
  const groups = new Map<string, Occurrence[]>();
  for (const o of occurrences) {
    const key =
      by === 'kind'
        ? o.plan.category
        : by === 'priority'
          ? String(o.plan.priority ?? 0)
          : (o.plan.tags[0] ?? '');
    const group = groups.get(key);
    if (group) group.push(o);
    else groups.set(key, [o]);
  }
  const order: { key: string; name: string }[] =
    by === 'kind'
      ? CATEGORIES.map((c) => ({ key: c.id, name: c.name }))
      : by === 'priority'
        ? [
            ...PRIORITIES.map((p) => ({ key: String(p.value), name: p.name })),
            { key: '0', name: 'No priority' },
          ]
        : [
            ...[...groups.keys()]
              .filter(Boolean)
              .sort()
              .map((tag) => ({ key: tag, name: `#${tag}` })),
            { key: '', name: 'No tag' },
          ];
  return order.flatMap((group) => {
    const items = groups.get(group.key);
    return items ? [{ ...group, items }] : [];
  });
}
