import { CATEGORIES, Occurrence, priorityOf } from './plans';

/** Quotes what needs it, and keeps a spreadsheet from taking a title for a formula. */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** One row for each time a plan comes up, for Excel and other spreadsheets. */
export function toCsv(occurrences: readonly Occurrence[]): string {
  const head = ['Title', 'Start', 'End', 'Time', 'Kind', 'Priority', 'Tags', 'Done', 'Notes'];
  const rows = occurrences.map(({ plan, start, end, done }) => [
    plan.title,
    start,
    end,
    plan.time ?? '',
    CATEGORIES.find((c) => c.id === plan.category)!.name,
    priorityOf(plan)?.name ?? '',
    plan.tags.join(' '),
    done ? 'Yes' : 'No',
    plan.notes,
  ]);
  // The mark at the start tells Excel that this is UTF-8.
  return '\ufeff' + [head, ...rows].map((row) => row.map(cell).join(',') + '\r\n').join('');
}
