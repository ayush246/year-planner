import { addDays, daysInMonth, iso, IsoDate, parts, weekday } from './dates';
import { CategoryId, cleanTag, newPlan, Plan, Repeat, Priority } from './plans';

export type Draft = Omit<Plan, 'id'> & { id?: string };

export interface QuickPlan extends Draft {
  /** False when the text named no date and the fallback day was used. */
  dated: boolean;
}

export interface FoundDates {
  start: IsoDate;
  end: IsoDate;
  /** Which part of the text it was. */
  at: number;
  length: number;
}

/** A second reader, for dates that this one doesn't understand. */
export type DateFinder = (text: string, today: IsoDate) => FoundDates | null;

const MONTH =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?';
const YEAR = '(?:,?\\s+(\\d{4}))?';
const TO = '\\s*(?:-|–|—|\\bto\\b|\\buntil\\b|\\btill\\b)\\s*';
const NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

type Span = { m1: number; d1: number; m2: number; d2: number; year?: number };
type Groups = (string | undefined)[];

const monthOf = (name: string | undefined) => NAMES.indexOf(name!.slice(0, 3).toLowerCase());
const yearOf = (text: string | undefined) => (text ? Number(text) : undefined);

/** Ranges come first, so that "3–9 May" is not read as "9 May". */
const SPANS: [string, (g: Groups) => Span][] = [
  [
    `${DAY}\\s+${MONTH}${TO}${DAY}\\s+${MONTH}${YEAR}`,
    (g) => ({ d1: +g[1]!, m1: monthOf(g[2]), d2: +g[3]!, m2: monthOf(g[4]), year: yearOf(g[5]) }),
  ],
  [
    `${MONTH}\\s+${DAY}${TO}${MONTH}\\s+${DAY}${YEAR}`,
    (g) => ({ m1: monthOf(g[1]), d1: +g[2]!, m2: monthOf(g[3]), d2: +g[4]!, year: yearOf(g[5]) }),
  ],
  [
    `${DAY}${TO}${DAY}\\s+${MONTH}${YEAR}`,
    (g) => ({ d1: +g[1]!, d2: +g[2]!, m1: monthOf(g[3]), m2: monthOf(g[3]), year: yearOf(g[4]) }),
  ],
  [
    `${MONTH}\\s+${DAY}${TO}${DAY}${YEAR}`,
    (g) => ({ m1: monthOf(g[1]), m2: monthOf(g[1]), d1: +g[2]!, d2: +g[3]!, year: yearOf(g[4]) }),
  ],
  [
    `${DAY}\\s+${MONTH}${YEAR}`,
    (g) => ({ d1: +g[1]!, d2: +g[1]!, m1: monthOf(g[2]), m2: monthOf(g[2]), year: yearOf(g[3]) }),
  ],
  [
    `${MONTH}\\s+${DAY}${YEAR}`,
    (g) => ({ m1: monthOf(g[1]), m2: monthOf(g[1]), d1: +g[2]!, d2: +g[2]!, year: yearOf(g[3]) }),
  ],
];

const EVERY =
  /\bevery (?:(other|\d{1,2}) )?(week|month|year)s?\b|\b(weekly|monthly|yearly|annually)\b|\bevery ((?:sun|mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?)(?:day)?)\b/i;
const CLOCK =
  /\b(?:at )?(\d{1,2})(?::([0-5]\d))?\s*([ap]m)\b|\b(?:at )?([01]?\d|2[0-3]):([0-5]\d)\b/i;

/** The first match wins, so the more telling words come first: a birthday party is a birthday. */
const HINTS: readonly (readonly [CategoryId, string])[] = [
  ['birthday', 'birthdays?|bday|anniversary'],
  ['shopping', 'shopping|shop|mall|sales?|groceries|gifts?|presents?'],
  ['pet', 'vet|dog|puppy|cat|kitten|pets?|groomer|walkies'],
  ['car', 'car|mot|garage|mechanic|ty?res?|oil change|driving|road ?trip|motorbike|parking permit'],
  ['music', 'concert|gig|music|band|guitar|piano|violin|choir|karaoke|orchestra|opera'],
  ['film', 'films?|movies?|cinema|theatre|theater|premiere|netflix|box set|musical'],
  [
    'festival',
    "festivals?|diwali|holi|eid|ramadan|easter|christmas|xmas|halloween|hanukkah|passover|navratri|durga puja|pongal|onam|thanksgiving|carnival|new year[’']?s?(?: eve| day)?|lunar new year|bonfire night",
  ],
  [
    'party',
    'part(?:y|ies)|bbq|barbecue|wedding|celebration|reception|housewarming|hen do|stag do|reunion',
  ],
  [
    'sport',
    'gym|yoga|pilates|run|running|race|marathon|parkrun|\\d+k|match|football|soccer|basketball|cricket|tennis|badminton|golf|rugby|swim|swimming|cycling|bike ride|climbing|training|workout|tournament|hike|hiking',
  ],
  [
    'money',
    'rent|bills?|tax(?:es)?|invoice|pay|payment|payday|mortgage|insurance|bank|budget|subscription|salary|loan',
  ],
  [
    'health',
    'dentist|doctor|gp|check-?up|appointment|hospital|clinic|physio|vaccines?|jabs?|optician|therapy|blood test|surgery|haircut',
  ],
  [
    'study',
    'exams?|course|class|lecture|homework|assignment|essay|revision|revise|study|school|university|college|graduation|lesson|tutorial|thesis|learn|read|book club|library',
  ],
  [
    'travel',
    'trip|flights?|fly|holidays?|vacation|travel|hotel|train|cruise|camping|ski|visit|airport|passport|beach',
  ],
  [
    'food',
    'lunch|dinner|brunch|breakfast|supper|restaurant|cook|cooking|bake|baking|pizza|coffee|picnic|meal|reservation',
  ],
  [
    'work',
    'meeting|deadline|launch|conference|review|interview|workshop|sprint|client|presentation|office|report|standup|1:1|payroll',
  ],
  [
    'garden',
    'garden|gardening|plant|planting|water the|mow|lawn|prune|seeds?|compost|allotment|harvest|weeding',
  ],
  [
    'home',
    'paint|clean|cleaning|repair|plumber|electrician|boiler|move|moving|family|delivery|decorate|furniture|laundry|bins?|diy',
  ],
];
const KINDS = HINTS.map(([kind, words]) => ({
  kind,
  words: new RegExp(`\\b(?:${words})\\b`, 'i'),
}));

/**
 * Reads text such as "Rome 3–9 May #family" or "Yoga every Friday at 6pm".
 * A date without a year means the year on screen, or the next time it comes round.
 */
export function readQuickPlan(
  text: string,
  today: IsoDate,
  viewYear: number,
  fallback: IsoDate,
  finder: DateFinder = () => null,
): QuickPlan {
  const tags: string[] = [];
  let repeat: Repeat | null = null;
  let time: string | null = null;
  text = text.replace(/(?<!\S)#([^\s#]+)/g, (_, tag: string) => {
    const name = cleanTag(tag);
    if (name && !tags.includes(name)) tags.push(name);
    return ' ';
  });
  let priority: Priority | undefined;
  text = text.replace(/(?<!\S)!(high|medium|low|[1-3])(?!\S)/gi, (_, word: string) => {
    const levels: Record<string, Priority> = { high: 3, medium: 2, low: 1, 1: 3, 2: 2, 3: 1 };
    priority = levels[word.toLowerCase()];
    return ' ';
  });
  text = text.replace(EVERY, (_, count, unit, adverb, day) => {
    const named = { weekly: 'week', monthly: 'month', yearly: 'year', annually: 'year' };
    const found = day ? 'week' : (unit ?? named[adverb?.toLowerCase() as keyof typeof named]);
    const every = count === 'other' ? 2 : Math.max(1, Number(count) || 1);
    repeat = { unit: found.toLowerCase() as Repeat['unit'], every, until: null };
    // "Every Friday" also says when it starts.
    return day ? ` ${day} ` : ' ';
  });
  text = text.replace(CLOCK, (all, h12, m12, half, h24, m24) => {
    const hour = h24 ? Number(h24) : (Number(h12) % 12) + (/p/i.test(half) ? 12 : 0);
    if (!h24 && (Number(h12) < 1 || Number(h12) > 12)) return all;
    time = `${String(hour).padStart(2, '0')}:${m24 ?? m12 ?? '00'}`;
    return ' ';
  });
  let rest = text;
  let start = fallback;
  let end = fallback;
  let dated = false;
  const found = findDates(text, today, viewYear, finder);
  if (found) {
    ({ start, end } = found);
    dated = true;
    rest = `${text.slice(0, found.at)} ${text.slice(found.at + found.length)}`;
  }

  const category = guessCategory(rest);
  if (category === 'birthday') repeat ??= { unit: 'year', every: 1, until: null };
  const title = rest
    .replace(/\s+/g, ' ')
    .replace(/^[\s,:–-]+|[\s,:–-]+$/g, '')
    .replace(/(\s+(on|from|at|the|for))+$/i, '')
    .trim();
  return {
    ...newPlan({
      title: title.charAt(0).toUpperCase() + title.slice(1),
      start,
      end,
      time,
      category,
      repeat,
      tags,
    }),
    ...(priority && { priority }),
    dated,
  };
}

/** What kind of plan a title sounds like. */
export function guessCategory(text: string): CategoryId {
  return KINDS.find(({ words }) => words.test(text))?.kind ?? 'goal';
}

const RELATIVE =
  /\b(?:(today)|(tomorrow)|in (\d{1,2}) (day|week|month)s?|(?:(next|this) )?(sun|mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?)(?:day)?)\b/i;
/** What can stand before one of those: "a week from Monday". */
const LATER = /\b(an?|one|two|three|four|\d{1,2}) (day|week)s? (?:from|after) $/i;
const NUMBERS = ['a', 'one', 'two', 'three', 'four'];

function findDates(
  text: string,
  today: IsoDate,
  viewYear: number,
  finder: DateFinder,
): FoundDates | null {
  for (const [pattern, read] of SPANS) {
    const match = new RegExp(`(?<![\\w-])${pattern}(?!\\w)`, 'i').exec(text);
    if (!match) continue;
    const dates = resolve(read([...match]), today, viewYear);
    if (dates) return { ...dates, at: match.index, length: match[0].length };
  }
  const match = RELATIVE.exec(text);
  const other = finder(text, today);
  if (!match) return other;
  const start = relativeDay(match, today);
  const later = LATER.exec(text.slice(0, match.index));
  if (later) {
    const [all, count, unit] = later;
    const days =
      (Number(count) || Math.max(1, NUMBERS.indexOf(count.toLowerCase()))) *
      (/w/i.test(unit) ? 7 : 1);
    const day = addDays(start, days);
    return { start: day, end: day, at: later.index, length: all.length + match[0].length };
  }
  // "Monday" may be only a part of "a week from Monday".
  const more = other && other.start !== start && other.length > match[0].length;
  const covers =
    more && other.at <= match.index + match[0].length && other.at + other.length >= match.index;
  return covers ? other : { start, end: start, at: match.index, length: match[0].length };
}

function resolve({ m1, d1, m2, d2, year }: Span, today: IsoDate, viewYear: number) {
  const now = parts(today).year;
  let y = year ?? viewYear;
  const real = (inThatYear: number) =>
    d1 >= 1 && d2 >= 1 && d1 <= daysInMonth(inThatYear, m1) && d2 <= daysInMonth(inThatYear, m2);
  // Someone looking at a past year means that year; otherwise plans lie ahead.
  if (year === undefined && viewYear >= now && iso(y, m2, d2) < today && !crosses()) y = now + 1;
  if (!real(y)) return null;
  return { start: iso(y, m1, d1), end: iso(crosses() ? y + 1 : y, m2, d2) };

  function crosses() {
    return m2 < m1 || (m2 === m1 && d2 < d1);
  }
}

function relativeDay(match: RegExpExecArray, today: IsoDate): IsoDate {
  const [, isToday, isTomorrow, count, unit, which, name] = match;
  if (isToday) return today;
  if (isTomorrow) return addDays(today, 1);
  if (count) {
    if (unit.toLowerCase() !== 'month') {
      return addDays(today, Number(count) * (unit.toLowerCase() === 'week' ? 7 : 1));
    }
    const { year, month, day } = parts(today);
    const later = month + Number(count);
    const y = year + Math.floor(later / 12);
    return iso(y, later % 12, Math.min(day, daysInMonth(y, later % 12)));
  }
  const ahead = (DAYS.indexOf(name.slice(0, 3).toLowerCase()) - weekday(today) + 7) % 7;
  // "Next Friday", said on a Friday, is a week away.
  return addDays(today, ahead === 0 && which?.toLowerCase() === 'next' ? 7 : ahead);
}
