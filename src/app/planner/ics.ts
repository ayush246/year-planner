import { addDays, isIsoDate, IsoDate, toDayNumber } from './dates';
import { CATEGORIES, cleanTag, newId, newPlan, Plan, Repeat } from './plans';
import { guessCategory } from './quick-add';

const compact = (date: IsoDate) => date.replaceAll('-', '');
const escape = (text: string) =>
  text
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/([,;])/g, '\\$1');
const unescape = (text: string) =>
  text.replace(/\\(.)/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c));

/** Lines may be at most 75 bytes; longer ones continue after a space. */
function fold(line: string): string {
  const bytes = new TextEncoder();
  let out = '';
  let size = 0;
  for (const char of line) {
    const length = bytes.encode(char).length;
    if (size + length > 74) {
      out += '\r\n ';
      size = 1;
    }
    out += char;
    size += length;
  }
  return out;
}

/** Writes plans in the format that Google Calendar, Outlook and Apple Calendar read. */
export function toIcs(plans: readonly Plan[], now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Year planner//EN'];
  for (const plan of plans) {
    const clock = plan.time && `T${plan.time.replace(':', '')}00`;
    const at = (date: IsoDate) =>
      clock ? `:${compact(date)}${clock}` : `;VALUE=DATE:${compact(date)}`;
    lines.push('BEGIN:VEVENT', `UID:${plan.id}@year-planner`, `DTSTAMP:${stamp}`);
    lines.push(`DTSTART${at(plan.start)}`);
    // All-day events end on the morning after; timed ones are given their hour.
    if (!clock) lines.push(`DTEND${at(addDays(plan.end, 1))}`);
    else if (plan.end > plan.start) lines.push(`DTEND${at(plan.end)}`);
    else lines.push('DURATION:PT1H');
    if (plan.repeat) {
      const { unit, every, until } = plan.repeat;
      const freq = { week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' }[unit];
      const end = until ? `;UNTIL=${compact(until)}${clock ? 'T235959' : ''}` : '';
      lines.push(`RRULE:FREQ=${freq};INTERVAL=${every}${end}`);
    }
    for (const day of plan.skipped) lines.push(`EXDATE${at(day)}`);
    lines.push(`SUMMARY:${escape(plan.title)}`);
    // 1 is the most urgent there, and 9 the least.
    if (plan.priority) lines.push(`PRIORITY:${{ 3: 1, 2: 5, 1: 9 }[plan.priority]}`);
    if (plan.notes) lines.push(`DESCRIPTION:${escape(plan.notes)}`);
    lines.push(`CATEGORIES:${[plan.category, ...plan.tags].map(escape).join(',')}`);
    for (const minutes of plan.reminders) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escape(plan.title)}`);
      lines.push(`TRIGGER:-PT${minutes}M`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** Reads events from a calendar file. Null when it isn't one; events it can't read are left out. */
export function fromIcs(text: string): Plan[] | null {
  if (!/^\s*BEGIN:VCALENDAR/i.test(text)) return null;
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const plans: Plan[] = [];
  let event: Map<string, string[]> | null = null;
  let nested = 0;
  for (const line of lines) {
    const match = /^([\w-]+)((?:;[^:"]*(?:"[^"]*")?[^:"]*)*):(.*)$/.exec(line);
    if (!match) continue;
    const name = match[1].toUpperCase();
    const value = match[3];
    if (name === 'BEGIN' && value === 'VEVENT') {
      event = new Map();
      nested = 0;
    } else if (event && name === 'END' && value === 'VEVENT') {
      const plan = readEvent(event);
      if (plan) plans.push(plan);
      event = null;
    } else if (event && name === 'BEGIN') nested++;
    else if (event && name === 'END') nested--;
    else if (event && !nested) event.set(name, [...(event.get(name) ?? []), value]);
  }
  return plans;
}

function readEvent(event: Map<string, string[]>): Plan | null {
  const first = (name: string) => event.get(name)?.[0] ?? '';
  const from = readMoment(first('DTSTART'));
  // A changed copy of one day in a series would show up twice.
  if (!from || event.has('RECURRENCE-ID') || first('STATUS') === 'CANCELLED') return null;
  const title = unescape(first('SUMMARY')).trim() || 'Untitled';
  let end = readMoment(first('DTEND'))?.date ?? from.date;
  // The end is exclusive for all-day events, and at midnight.
  if (end > from.date && (!from.time || /T000000/.test(first('DTEND')))) end = addDays(end, -1);
  if (end < from.date) end = from.date;
  const labels = (event.get('CATEGORIES') ?? [])
    .flatMap((v) => v.split(/(?<!\\),/))
    .map((v) => cleanTag(unescape(v)))
    .filter(Boolean);
  const category = CATEGORIES.find((c) => labels.includes(c.id));
  const urgency = Number(first('PRIORITY'));
  return {
    id: newId(),
    ...newPlan({
      title: title.slice(0, 120),
      start: from.date,
      end,
      time: from.time,
      category: category?.id ?? guessCategory(title),
      notes: unescape(first('DESCRIPTION')),
      tags: [...new Set(labels.filter((l) => l !== category?.id))],
      repeat: readRule(first('RRULE'), from.date),
      skipped: (event.get('EXDATE') ?? [])
        .flatMap((v) => v.split(','))
        .flatMap((v) => readMoment(v)?.date ?? []),
    }),
    ...(urgency >= 1 && urgency <= 9
      ? { priority: urgency < 5 ? (3 as const) : urgency === 5 ? (2 as const) : (1 as const) }
      : {}),
  };
}

function readMoment(value: string): { date: IsoDate; time: string | null } | null {
  const match = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z)?)?/.exec(value);
  if (!match) return null;
  const [, y, m, d, hh, mm, , utc] = match;
  if (utc) {
    const local = new Date(Date.UTC(+y, +m - 1, +d, +hh, +mm));
    const two = (n: number) => String(n).padStart(2, '0');
    return {
      date: `${local.getFullYear()}-${two(local.getMonth() + 1)}-${two(local.getDate())}`,
      time: `${two(local.getHours())}:${two(local.getMinutes())}`,
    };
  }
  const date = `${y}-${m}-${d}`;
  return isIsoDate(date) ? { date, time: hh ? `${hh}:${mm}` : null } : null;
}

function readRule(rule: string, start: IsoDate): Repeat | null {
  const fields = new Map(rule.split(';').map((f) => f.split('=') as [string, string]));
  const unit = ({ WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' } as const)[
    fields.get('FREQ') as 'WEEKLY'
  ];
  if (!unit) return null;
  const every = Math.min(99, Math.max(1, Number(fields.get('INTERVAL')) || 1));
  let until = readMoment(fields.get('UNTIL') ?? '')?.date ?? null;
  const count = Number(fields.get('COUNT'));
  if (count > 0) {
    // Near enough for the last start: half a step beyond where it falls.
    const days = { week: 7, month: 30.44, year: 365.25 }[unit] * every;
    until = addDays(start, Math.round(days * (count - 0.5)));
  }
  return { unit, every, until: until && toDayNumber(until) >= toDayNumber(start) ? until : null };
}
