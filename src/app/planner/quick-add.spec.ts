import { CATEGORIES } from './plans';
import { guessCategory, readQuickPlan } from './quick-add';

const read = (text: string, viewYear = 2026, today = '2026-05-06') =>
  readQuickPlan(text, today, viewYear, '2026-05-20');

describe('guessCategory', () => {
  it.each([
    ['Mum’s birthday party', 'birthday'],
    ['Christmas shopping', 'shopping'],
    ['Vet appointment', 'pet'],
    ['Car insurance', 'car'],
    ['Piano lesson', 'music'],
    ['Cinema with Jo', 'film'],
    ['Diwali', 'festival'],
    ['Office party', 'party'],
    ['Football match', 'sport'],
    ['Pay rent', 'money'],
    ['Maths exam', 'study'],
    ['Team dinner', 'food'],
    ['Mow the lawn', 'garden'],
    ['Be kinder', 'goal'],
    // Words inside other words say nothing.
    ['Scary department carpet', 'goal'],
  ])('%s is %s', (title, kind) => expect(guessCategory(title)).toBe(kind));

  it('can tell every kind', () => {
    const words =
      'trip,birthday,party,Easter,meeting,exam,doctor,tennis,,boiler,lawn,dog,lunch,shop,tax,garage,gig,film';
    expect(words.split(',').map(guessCategory)).toEqual(CATEGORIES.map((c) => c.id));
  });
});

describe('readQuickPlan', () => {
  it.each([
    ['Dentist 14 Sep', 'Dentist', '2026-09-14', '2026-09-14', 'health'],
    ['Rome trip 3–9 June', 'Rome trip', '2026-06-03', '2026-06-09', 'travel'],
    ['Rome trip from Jun 3 to 9', 'Rome trip', '2026-06-03', '2026-06-09', 'travel'],
    ['holiday 28 dec - 3 jan', 'Holiday', '2026-12-28', '2027-01-03', 'travel'],
    ['Conference Sept 22nd, 2027', 'Conference', '2027-09-22', '2027-09-22', 'work'],
    ['10k race on 17 May', '10k race', '2026-05-17', '2026-05-17', 'sport'],
    ['Gym tomorrow', 'Gym', '2026-05-07', '2026-05-07', 'sport'],
    ['Call the plumber in 2 weeks', 'Call the plumber', '2026-05-20', '2026-05-20', 'home'],
    ['Interview next wednesday', 'Interview', '2026-05-13', '2026-05-13', 'work'],
    ['Yoga friday', 'Yoga', '2026-05-08', '2026-05-08', 'sport'],
  ])('%s', (text, title, start, end, category) => {
    expect(read(text)).toMatchObject({ title, start, end, category, dated: true });
  });

  it('looks ahead when the date has gone, unless a past year is on screen', () => {
    expect(read('Exam 2 Feb').start).toBe('2027-02-02');
    expect(read('Exam 2 Feb', 2028).start).toBe('2028-02-02');
    expect(read('Exam 2 Feb', 2025).start).toBe('2025-02-02');
  });

  it('repeats birthdays', () => {
    expect(read('Ana’s birthday 9 March')).toMatchObject({
      repeat: { unit: 'year', every: 1 },
      category: 'birthday',
    });
  });

  it('reads times, tags and repeats', () => {
    expect(read('Yoga every friday at 6pm #health #Me-time')).toMatchObject({
      title: 'Yoga',
      start: '2026-05-08',
      time: '18:00',
      tags: ['health', 'me-time'],
      repeat: { unit: 'week', every: 1 },
    });
    expect(read('Rent monthly 1 June')).toMatchObject({
      title: 'Rent',
      start: '2026-06-01',
      repeat: { unit: 'month' },
    });
    expect(read('Haircut every 6 weeks 12 May 14:30')).toMatchObject({
      title: 'Haircut',
      time: '14:30',
      repeat: { unit: 'week', every: 6 },
    });
    expect(read('Lunch 12 May 12:15am').time).toBe('00:15');
  });

  it('uses the fallback day when there is no real date', () => {
    expect(read('Buy 3 marbles')).toMatchObject({
      dated: false,
      start: '2026-05-20',
      title: 'Buy 3 marbles',
    });
    expect(read('Party 31 June').dated).toBe(false);
  });
});
