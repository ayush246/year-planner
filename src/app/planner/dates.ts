/** Calendar dates are `yyyy-mm-dd` strings; arithmetic uses whole UTC day numbers, so DST never matters. */
export type IsoDate = string;

const MS_PER_DAY = 86_400_000;

export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function iso(year: number, month: number, day: number): IsoDate {
  const pad = (n: number, width: number) => String(n).padStart(width, '0');
  return `${pad(year, 4)}-${pad(month + 1, 2)}-${pad(day, 2)}`;
}

export function parts(date: IsoDate): { year: number; month: number; day: number } {
  const [year, month, day] = date.split('-').map(Number);
  return { year, month: month - 1, day };
}

export function toDayNumber(date: IsoDate): number {
  // Without a time, this form of date is read as UTC.
  return Date.parse(date) / MS_PER_DAY;
}

export function fromDayNumber(n: number): IsoDate {
  return new Date(n * MS_PER_DAY).toISOString().slice(0, 10);
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return fromDayNumber(toDayNumber(date) + days);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

/** 0 = Sunday. */
export function weekday(date: IsoDate): number {
  return (((toDayNumber(date) + 4) % 7) + 7) % 7;
}

/** The same month and day in another year. 29 February becomes 28 February in common years. */
export function inYear(date: IsoDate, year: number): IsoDate {
  const { month, day } = parts(date);
  return iso(year, month, Math.min(day, daysInMonth(year, month)));
}

export function isIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const { year, month, day } = parts(value);
  return year >= 1000 && month >= 0 && month < 12 && day >= 1 && day <= daysInMonth(year, month);
}

export function today(): IsoDate {
  const now = new Date();
  return iso(now.getFullYear(), now.getMonth(), now.getDate());
}

export function formatDay(date: IsoDate, withWeekday = false): string {
  const { month, day } = parts(date);
  const text = `${day} ${MONTHS[month]}`;
  return withWeekday ? `${WEEKDAYS[weekday(date)]} ${text}` : text;
}

export function formatRange(start: IsoDate, end: IsoDate): string {
  if (start === end) return formatDay(start, true);
  return `${formatDay(start)} – ${formatDay(end)}`;
}

/** Reads a time of day as people type it: "9", "930", "9:30", "9.30pm". */
export function parseTime(text: string): string | null {
  const found = /^(\d{1,2})(?:[:.]?([0-5]\d))?\s*(?:([ap])m?)?$/i.exec(text.trim());
  if (!found) return null;
  const half = found[3]?.toLowerCase();
  let hours = Number(found[1]);
  if (half) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (half === 'p' ? 12 : 0);
  }
  return hours < 24 ? `${String(hours).padStart(2, '0')}:${found[2] ?? '00'}` : null;
}
