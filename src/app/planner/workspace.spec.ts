import { findClashes } from './clashes';
import { toCsv } from './csv';
import { toDayNumber } from './dates';
import { fromIcs, toIcs } from './ics';
import { newPlan, occurrencesIn, parsePlans, Plan, resizePlan } from './plans';
import { readQuickPlan } from './quick-add';
import { layOut } from './timeline';

const plan = (title: string, start: string, over: Partial<Plan> = {}): Plan => ({
  id: title,
  ...newPlan({ title, start }),
  ...over,
});
const year = (...plans: Plan[]) => occurrencesIn(plans, 2027);

describe('priority', () => {
  it('survives saving, calendar files and typing', () => {
    const p = plan('Exam', '2027-03-04', { priority: 3 });
    expect(parsePlans({ plans: [p] })![0].priority).toBe(3);
    expect(fromIcs(toIcs([p]))![0].priority).toBe(3);
    const typed = readQuickPlan('Pay rent 3 May !high', '2027-01-01', 2027, '2027-01-01');
    expect(typed).toMatchObject({ title: 'Pay rent', priority: 3, start: '2027-05-03' });
  });

  it('is left out when there is none, or it makes no sense', () => {
    expect(parsePlans({ plans: [plan('a', '2027-03-04')] })![0]).not.toHaveProperty('priority');
    const odd = { ...plan('a', '2027-03-04'), priority: 9 };
    expect(parsePlans({ plans: [odd] })![0]).not.toHaveProperty('priority');
  });
});

describe('resizePlan', () => {
  const trip = plan('Trip', '2027-03-04', { end: '2027-03-08' });

  it('moves one edge and leaves the other', () => {
    expect(resizePlan(trip, trip.start, 'end', 2)).toMatchObject({
      start: '2027-03-04',
      end: '2027-03-10',
    });
    expect(resizePlan(trip, trip.start, 'start', 2)).toMatchObject({
      start: '2027-03-06',
      end: '2027-03-08',
    });
  });

  it('never gets shorter than a day', () => {
    expect(resizePlan(trip, trip.start, 'end', -20).end).toBe('2027-03-04');
    expect(resizePlan(trip, trip.start, 'start', 20)).toMatchObject({
      start: '2027-03-08',
      end: '2027-03-08',
    });
  });
});

describe('findClashes', () => {
  const today = toDayNumber('2027-01-01');
  const titles = (...plans: Plan[]) =>
    findClashes(year(...plans), today).map((c) => [c.first.plan.title, c.second.plan.title]);

  it('finds plans at the same hour, but not an hour apart', () => {
    const a = plan('a', '2027-02-01', { time: '10:00' });
    expect(titles(a, plan('b', '2027-02-01', { time: '10:30' }))).toEqual([['a', 'b']]);
    expect(titles(a, plan('b', '2027-02-01', { time: '11:00' }))).toEqual([]);
    expect(titles(a, plan('b', '2027-02-01'))).toEqual([]);
  });

  it('finds what falls in the middle of a trip', () => {
    const trip = plan('trip', '2027-02-01', { end: '2027-02-05', category: 'travel' });
    expect(titles(trip, plan('b', '2027-02-03', { time: '09:00' }))).toEqual([['trip', 'b']]);
    expect(titles(trip, plan('b', '2027-02-05', { time: '20:00' }))).toEqual([]);
  });

  it('leaves out what is over or done', () => {
    const at = (day: string, over: Partial<Plan> = {}) => [
      plan('a', day, { time: '10:00', ...over }),
      plan('b', day, { time: '10:00' }),
    ];
    expect(findClashes(year(...at('2027-02-01')), toDayNumber('2027-02-02'))).toEqual([]);
    expect(titles(...at('2027-02-01', { done: ['2027-02-01'] }))).toEqual([]);
  });
});

describe('toCsv', () => {
  it('quotes commas and disarms formulas', () => {
    const csv = toCsv(year(plan('=SUM(A1), "x"', '2027-02-01', { tags: ['a', 'b'] })));
    expect(csv.split('\r\n')[1]).toBe('"\'=SUM(A1), ""x""",2027-02-01,2027-02-01,,Goals,,a b,No,');
  });
});

describe('layOut', () => {
  it('never lets titles run into the next bar on a row', () => {
    const { bars, groups } = layOut(
      year(plan('A rather long title', '2027-01-01'), plan('Next', '2027-01-03')),
      toDayNumber('2027-01-01'),
      8,
      'kind',
    );
    expect(groups).toHaveLength(1);
    expect(bars[0].y).not.toBe(bars[1].y);
  });
});
