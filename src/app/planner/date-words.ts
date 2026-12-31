import * as chrono from 'chrono-node';
import { iso, IsoDate } from './dates';
import type { FoundDates } from './quick-add';

type Parser = Pick<typeof chrono.en, 'parse'>;

const LANGUAGES: Record<string, Parser> = {
  de: chrono.de,
  es: chrono.es,
  fi: chrono.fi,
  fr: chrono.fr,
  it: chrono.it,
  ja: chrono.ja,
  nl: chrono.nl,
  pt: chrono.pt,
  ru: chrono.ru,
  sv: chrono.sv,
  uk: chrono.uk,
  vi: chrono.vi,
  zh: chrono.zh,
};

/** Finds dates put in ways that the planner's own reader doesn't know, in the person's languages. */
export function findDateWords(
  text: string,
  today: IsoDate,
  languages: readonly string[] = navigator.languages,
): FoundDates | null {
  // 3/4 is the third of April nearly everywhere but the United States.
  const american = languages[0] === 'en-US';
  const english: Parser = american ? chrono.en : chrono.en.GB;
  const others = [...new Set(languages.map((l) => l.slice(0, 2)))].flatMap(
    (l) => LANGUAGES[l] ?? [],
  );
  const noon = new Date(`${today}T12:00:00`);
  for (const parser of [...others, english]) {
    for (const result of parser.parse(text, noon, { forwardDate: true })) {
      const { start } = result;
      const end = result.end ?? start;
      // "Lunch at 5" and "now" name no day.
      if (!start.isCertain('day') && !start.isCertain('weekday')) continue;
      if (/^now$/i.test(result.text)) continue;
      const from = dayOf(start.date());
      const to = dayOf(end.date());
      return {
        start: from,
        end: to < from ? from : to,
        at: result.index,
        length: result.text.length,
      };
    }
  }
  return null;
}

const dayOf = (date: Date) => iso(date.getFullYear(), date.getMonth(), date.getDate());
