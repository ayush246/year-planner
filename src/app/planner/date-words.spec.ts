import { findDateWords } from './date-words';
import { readQuickPlan } from './quick-add';

// A Wednesday
const TODAY = '2026-12-30';
const read = (text: string, languages = ['en-GB']) =>
  readQuickPlan(text, TODAY, 2027, TODAY, (t, day) => findDateWords(t, day, languages));

describe('findDateWords', () => {
  it.each([
    ['Dentist day after tomorrow', 'Dentist', '2027-01-01'],
    ['Call the bank a week from Monday', 'Call the bank', '2027-01-11'],
    ['Trip two weeks from tomorrow', 'Trip', '2027-01-14'],
    ['Tidy up at the end of March', 'Tidy up', '2027-03-31'],
    ['Exam 14/3/2027', 'Exam', '2027-03-14'],
    ['Vet tomorrow', 'Vet', '2026-12-31'],
    ['Yoga on Friday', 'Yoga', '2027-01-01'],
  ])('reads “%s”', (text, title, start) => {
    expect(read(text)).toMatchObject({ title, start, dated: true });
  });

  it('reads the languages that the browser is set to', () => {
    expect(read('Zahnarzt übermorgen', ['de-DE', 'en'])).toMatchObject({ start: '2027-01-01' });
    expect(read('Dentiste demain', ['fr-FR'])).toMatchObject({
      title: 'Dentiste',
      start: '2026-12-31',
    });
  });

  it('puts the month first only for the United States', () => {
    expect(read('Party 3/4/2027').start).toBe('2027-04-03');
    expect(read('Party 3/4/2027', ['en-US']).start).toBe('2027-03-04');
  });

  it.each(['Lunch at 5', 'Do it now', 'Read 20 pages'])('finds no day in “%s”', (text) => {
    expect(read(text).dated).toBe(false);
  });
});
