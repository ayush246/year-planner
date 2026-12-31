import {
  addDays,
  daysInMonth,
  fromDayNumber,
  inYear,
  iso,
  isIsoDate,
  IsoDate,
  parts,
  toDayNumber,
} from './dates';

export const CATEGORIES = [
  { id: 'travel', name: 'Travel', color: '#1f7ae0' },
  { id: 'birthday', name: 'Birthdays', color: '#e8447a' },
  { id: 'party', name: 'Parties', color: '#c63bb5' },
  { id: 'festival', name: 'Festivals', color: '#e0561f' },
  { id: 'work', name: 'Work', color: '#5f6d94' },
  { id: 'study', name: 'Study', color: '#3f51b5' },
  { id: 'health', name: 'Health', color: '#14875a' },
  { id: 'sport', name: 'Sport', color: '#f07a2b' },
  { id: 'goal', name: 'Goals', color: '#7c4dd8' },
  { id: 'home', name: 'Home', color: '#f5a524' },
  { id: 'garden', name: 'Garden', color: '#6a9a1f' },
  { id: 'pet', name: 'Pets', color: '#a5673a' },
  { id: 'food', name: 'Food', color: '#c08a12' },
  { id: 'shopping', name: 'Shopping', color: '#0f9b9b' },
  { id: 'money', name: 'Bills', color: '#ee8fa9' },
  { id: 'car', name: 'Car', color: '#d63a34' },
  { id: 'music', name: 'Music', color: '#8a2f7c' },
  { id: 'film', name: 'Films', color: '#39435f' },
] as const;

export const MONTH_COLORS = [
  '#3f6fb5',
  '#5f6cb8',
  '#34897a',
  '#46906a',
  '#6f9a4b',
  '#c29c3a',
  '#d08c3c',
  '#c9743f',
  '#b95a41',
  '#a34a53',
  '#7f5c8e',
  '#41629f',
] as const;

export type CategoryId = (typeof CATEGORIES)[number]['id'];

export const REPEAT_UNITS = ['week', 'month', 'year'] as const;
export type RepeatUnit = (typeof REPEAT_UNITS)[number];

export interface Repeat {
  unit: RepeatUnit;
  /** 2 means every other one. */
  every: number;
  /** The last day on which it may start; null goes on for ever. */
  until: IsoDate | null;
}

/** How much it matters. Plans without one are ordinary. */
export const PRIORITIES = [
  { value: 3, name: 'High', color: '#c8323c' },
  { value: 2, name: 'Medium', color: '#c47a12' },
  { value: 1, name: 'Low', color: '#4a7fb5' },
] as const;
export type Priority = (typeof PRIORITIES)[number]['value'];
export const priorityOf = (plan: Pick<Plan, 'priority'>) =>
  PRIORITIES.find((p) => p.value === plan.priority);

export interface Step {
  text: string;
  done: boolean;
}

export interface Plan {
  id: string;
  title: string;
  start: IsoDate;
  /** Inclusive; equal to `start` for a one-day plan. */
  end: IsoDate;
  /** `HH:MM`, or null for all day. */
  time: string | null;
  category: CategoryId;
  notes: string;
  tags: readonly string[];
  repeat: Repeat | null;
  /** Minutes before the start; 0 is at the start. */
  reminders: readonly number[];
  steps: readonly Step[];
  countdown: boolean;
  /** Starts of the occurrences that are done, and of those taken out of the series. */
  done: readonly IsoDate[];
  skipped: readonly IsoDate[];
  /** Left out altogether when there is none, so that older copies of a plan stay the same. */
  priority?: Priority;
}

/** One appearance of a plan in a given year. */
export interface Occurrence {
  plan: Plan;
  start: IsoDate;
  end: IsoDate;
  /** Day numbers, clipped to the year being shown. */
  from: number;
  to: number;
  /** Height in the stack; the same on every day the plan covers. */
  lane: number;
  done: boolean;
}

export function newPlan(over: Partial<Plan> & Pick<Plan, 'title' | 'start'>): Omit<Plan, 'id'> {
  return {
    end: over.start,
    time: null,
    category: 'goal',
    notes: '',
    tags: [],
    repeat: null,
    reminders: [],
    steps: [],
    countdown: false,
    done: [],
    skipped: [],
    ...over,
  };
}

export function categoryColor(id: CategoryId): string {
  return CATEGORIES.find((c) => c.id === id)!.color;
}

/** The start of the nth repetition; the 0th is the plan itself. */
function repetition(plan: Plan, n: number): IsoDate {
  const { unit, every } = plan.repeat!;
  if (unit === 'week') return addDays(plan.start, 7 * every * n);
  const { year, month, day } = parts(plan.start);
  if (unit === 'year') return inYear(plan.start, year + every * n);
  // The 31st becomes the last day of shorter months.
  const months = year * 12 + month + every * n;
  const y = Math.floor(months / 12);
  return iso(y, months % 12, Math.min(day, daysInMonth(y, months % 12)));
}

/** Starts of a plan whose days touch the range, both ends included. */
export function startsBetween(plan: Plan, from: IsoDate, to: IsoDate): IsoDate[] {
  if (!plan.repeat) return plan.end >= from && plan.start <= to ? [plan.start] : [];
  const earliest = addDays(from, toDayNumber(plan.start) - toDayNumber(plan.end));
  const { unit, every, until } = plan.repeat;
  const daysEach = { week: 7, month: 31, year: 366 }[unit] * every;
  const gap = toDayNumber(earliest) - toDayNumber(plan.start);
  const starts: IsoDate[] = [];
  for (let n = Math.max(0, Math.floor(gap / daysEach)); ; n++) {
    const start = repetition(plan, n);
    if (start > to || (until && start > until)) return starts;
    if (start >= earliest && !plan.skipped.includes(start)) starts.push(start);
  }
}

/** The occurrence going on now, or else the next one. */
export function nextStart(plan: Plan, today: IsoDate): IsoDate | null {
  return startsBetween(plan, today, addDays(today, 366 * 10))[0] ?? null;
}

/** Many times faster than comparing without one. */
const alphabet = new Intl.Collator();

export function occurrencesIn(plans: readonly Plan[], year: number): Occurrence[] {
  return occurrencesBetween(plans, iso(year, 0, 1), iso(year, 11, 31));
}

export function occurrencesBetween(
  plans: readonly Plan[],
  firstDay: IsoDate,
  lastDay: IsoDate,
): Occurrence[] {
  const first = toDayNumber(firstDay);
  const last = toDayNumber(lastDay);
  const found = plans.flatMap((plan) => {
    const starts = startsBetween(plan, firstDay, lastDay);
    if (!starts.length) return [];
    const length = toDayNumber(plan.end) - toDayNumber(plan.start);
    return starts.map((start): Occurrence => {
      const from = toDayNumber(start);
      return {
        plan,
        start,
        end: start === plan.start ? plan.end : fromDayNumber(from + length),
        from: Math.max(from, first),
        to: Math.min(from + length, last),
        lane: 0,
        done: plan.done.includes(start),
      };
    });
  });
  found.sort(
    (a, b) =>
      a.from - b.from ||
      b.to - a.to ||
      alphabet.compare(a.plan.time ?? '', b.plan.time ?? '') ||
      alphabet.compare(a.plan.title, b.plan.title),
  );
  assignLanes(found);
  return found;
}

/** Gives each occurrence the lowest lane that is free on all of its days. Expects `from` order. */
function assignLanes(sorted: Occurrence[]): void {
  const laneEnds: number[] = [];
  for (const occurrence of sorted) {
    let lane = laneEnds.findIndex((end) => end < occurrence.from);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = occurrence.to;
    occurrence.lane = lane;
  }
}

/** Moves the plan so that this occurrence starts `days` later. A repeating plan moves as a whole. */
export function shiftPlan(plan: Plan, occurrenceStart: IsoDate, days: number): Plan {
  const length = toDayNumber(plan.end) - toDayNumber(plan.start);
  const move = (date: IsoDate) => addDays(date, days);
  let start = move(plan.start);
  if (plan.repeat?.unit === 'year') {
    // Go by the date that was seen moving, or leap years would shift it by a day.
    const moved = move(occurrenceStart);
    const yearsSinceBase = parts(occurrenceStart).year - parts(plan.start).year;
    start = inYear(moved, parts(moved).year - yearsSinceBase);
  }
  return {
    ...plan,
    start,
    end: addDays(start, length),
    done: plan.done.map(move),
    skipped: plan.skipped.map(move),
  };
}

/** Moves one edge of a plan, which keeps at least a day. All repeats change alike. */
export function resizePlan(
  plan: Plan,
  occurrenceStart: IsoDate,
  edge: 'start' | 'end',
  days: number,
): Plan {
  const length = toDayNumber(plan.end) - toDayNumber(plan.start);
  if (edge === 'end') return { ...plan, end: addDays(plan.start, Math.max(0, length + days)) };
  const by = Math.min(days, length);
  const moved = shiftPlan(plan, occurrenceStart, by);
  return { ...moved, end: addDays(moved.start, length - by) };
}

const isTime = (value: unknown): value is string =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

export function cleanTag(text: string): string {
  return text
    .trim()
    .replace(/^#+/, '')
    .replace(/[\s,#]+/g, '-')
    .toLowerCase()
    .slice(0, 30)
    .replace(/^-+|-+$/g, '');
}

/** Reads plans from untrusted JSON. Returns null when it isn't a planner file. */
export function parsePlans(data: unknown): Plan[] | null {
  const list = (data as { plans?: unknown } | null)?.plans;
  if (!Array.isArray(list)) return null;
  const ids = new Set<string>();
  const plans: Plan[] = [];
  const array = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
  for (const item of list) {
    if (!item || typeof item !== 'object') return null;
    const p = item as Record<string, unknown>;
    const title = p['title'];
    const start = p['start'];
    const end = p['end'] ?? start;
    const category = CATEGORIES.find((c) => c.id === p['category']);
    if (typeof title !== 'string' || !title.trim() || !category) return null;
    if (!isIsoDate(start) || !isIsoDate(end) || end < start) return null;
    let id = typeof p['id'] === 'string' && p['id'] ? p['id'] : newId();
    if (ids.has(id)) id = newId();
    ids.add(id);
    const tags = array(p['tags']).filter((t) => typeof t === 'string');
    plans.push({
      id,
      title,
      start,
      end,
      time: isTime(p['time']) ? p['time'] : null,
      category: category.id,
      notes: typeof p['notes'] === 'string' ? p['notes'] : '',
      tags: [...new Set(tags.map(cleanTag))].filter(Boolean),
      repeat: parseRepeat(p),
      reminders: array(p['reminders']).filter(
        (m): m is number => Number.isInteger(m) && (m as number) >= 0 && (m as number) <= 525_600,
      ),
      steps: array(p['steps']).flatMap((step) => {
        const { text, done } = (step ?? {}) as Partial<Step>;
        return typeof text === 'string' && text.trim() ? [{ text, done: done === true }] : [];
      }),
      countdown: p['countdown'] === true,
      done: array(p['done']).filter(isIsoDate),
      skipped: array(p['skipped']).filter(isIsoDate),
      ...(PRIORITIES.some((x) => x.value === p['priority'])
        ? { priority: p['priority'] as Priority }
        : {}),
    });
  }
  return plans;
}

function parseRepeat(p: Record<string, unknown>): Repeat | null {
  // Files from before other repeats existed say only `yearly`.
  if (p['yearly'] === true) return { unit: 'year', every: 1, until: null };
  const repeat = p['repeat'] as Partial<Repeat> | null | undefined;
  if (!repeat || !REPEAT_UNITS.includes(repeat.unit as RepeatUnit)) return null;
  const every = Number.isInteger(repeat.every) ? Math.min(99, Math.max(1, repeat.every!)) : 1;
  return { unit: repeat.unit!, every, until: isIsoDate(repeat.until) ? repeat.until : null };
}

export function repeatText(repeat: Repeat): string {
  const { unit, every, until } = repeat;
  const often = every === 1 ? `Every ${unit}` : `Every ${every} ${unit}s`;
  if (!until) return often;
  const { year, month, day } = parts(until);
  return `${often} until ${day}/${month + 1}/${year}`;
}

let idCounter = 0;
export function newId(): string {
  return `${Date.now().toString(36)}-${(idCounter++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function samplePlans(year: number): Plan[] {
  const make = (
    title: string,
    category: CategoryId,
    [m1, d1]: [number, number],
    [m2, d2]: [number, number] = [m1, d1],
    more: Partial<Plan> = {},
  ): Plan => ({
    id: newId(),
    ...newPlan({ title, category, start: iso(year, m1 - 1, d1), end: iso(year, m2 - 1, d2) }),
    ...more,
  });
  const yearly: Partial<Plan> = {
    repeat: { unit: 'year', every: 1, until: null },
    reminders: [10_080],
    tags: ['family'],
  };
  const todo = (...texts: string[]) => texts.map((text) => ({ text, done: false }));
  return [
    make('Set goals for the year', 'goal', [1, 3]),
    make('Dentist', 'health', [1, 20], undefined, {
      time: '09:30',
      reminders: [1440],
      priority: 2,
    }),
    make('Vet: Biscuit’s jabs', 'pet', [1, 27], undefined, { time: '16:30' }),
    make('Ski weekend', 'travel', [2, 13], [2, 16], { tags: ['friends', 'snow'] }),
    make('Mum’s birthday', 'birthday', [3, 9], undefined, yearly),
    make('Plant the tomatoes', 'garden', [3, 14]),
    make('Paint the hallway', 'home', [3, 21], [3, 22], {
      steps: todo('Choose a colour', 'Buy paint', 'Move the coats'),
    }),
    make('Product launch', 'work', [4, 14], undefined, {
      time: '10:00',
      tags: ['launch'],
      priority: 3,
    }),
    make('Launch week', 'work', [4, 13], [4, 17], { tags: ['launch'] }),
    make('Team dinner', 'food', [4, 14], undefined, { time: '19:00', tags: ['launch'] }),
    make('Car service', 'car', [4, 28], undefined, { time: '08:30', reminders: [1440] }),
    make('10k race', 'sport', [5, 17], undefined, { time: '09:00', tags: ['running'] }),
    make('Sam’s birthday', 'birthday', [6, 6], undefined, yearly),
    make('Garden party', 'party', [6, 20], undefined, { time: '15:00', tags: ['friends'] }),
    make('Open-air concert', 'music', [7, 4], undefined, { time: '20:00', tags: ['friends'] }),
    make('Summer holiday', 'travel', [7, 18], [8, 1], {
      countdown: true,
      tags: ['family'],
      steps: todo('Book flights', 'Find someone to water the plants', 'Pack'),
    }),
    make('Film night', 'film', [8, 21], undefined, { time: '19:30', tags: ['friends'] }),
    make('Annual check-up', 'health', [9, 8], undefined, { time: '11:15', reminders: [1440] }),
    make('Conference', 'work', [9, 22], [9, 24]),
    make('Half marathon', 'sport', [10, 11], undefined, { countdown: true, tags: ['running'] }),
    make('Spanish exam', 'study', [10, 20], undefined, {
      time: '13:00',
      reminders: [1440],
      priority: 3,
    }),
    make('Boiler service', 'home', [10, 27]),
    make('Halloween', 'festival', [10, 31]),
    make('Leo’s birthday', 'birthday', [11, 14], undefined, yearly),
    make('Home insurance', 'money', [11, 24], undefined, { reminders: [10_080] }),
    make('Christmas shopping', 'shopping', [12, 5], [12, 6]),
    make('Family visit', 'travel', [12, 23], [12, 28], { tags: ['family'] }),
    make('Year review', 'goal', [12, 30]),
  ];
}
