import { addDays, inYear, parseTime, weekday } from './dates';
import { fromIcs, toIcs } from './ics';
import {
  cleanTag,
  newPlan,
  nextStart,
  occurrencesIn,
  parsePlans,
  Plan,
  Repeat,
  samplePlans,
  shiftPlan,
} from './plans';
import { dueReminders } from './reminders';

const plan = (over: Partial<Plan>): Plan => ({
  id: over.title ?? 'x',
  ...newPlan({ title: 'x', start: '2026-05-04', category: 'work', ...over }),
  ...(over.end ? { end: over.end } : {}),
});
const each = (unit: Repeat['unit'], every = 1, until: string | null = null) => ({
  repeat: { unit, every, until },
});

describe('dates', () => {
  it('handles weekdays, month ends and leap days', () => {
    expect(weekday('2026-12-30')).toBe(3);
    expect(weekday('1969-12-31')).toBe(3);
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(inYear('2028-02-29', 2027)).toBe('2027-02-28');
  });
});

describe('occurrencesIn', () => {
  it('clips plans that cross into the year', () => {
    const [o] = occurrencesIn([plan({ start: '2026-12-30', end: '2027-01-02' })], 2027);
    expect(o.to - o.from).toBe(1);
    expect(o.start).toBe('2026-12-30');
  });

  it('repeats yearly plans from their first year on, including spill-over', () => {
    const p = plan({ start: '2026-12-31', end: '2027-01-01', ...each('year') });
    expect(occurrencesIn([p], 2025)).toHaveLength(0);
    expect(occurrencesIn([p], 2026)).toHaveLength(1);
    expect(occurrencesIn([p], 2028)).toHaveLength(2);
  });

  it('never puts two plans in the same lane on the same day', () => {
    const list = occurrencesIn(
      [
        plan({ title: 'a', start: '2026-05-01', end: '2026-05-05' }),
        plan({ title: 'b', start: '2026-05-03', end: '2026-05-08' }),
        plan({ title: 'c', start: '2026-05-06' }),
      ],
      2026,
    );
    expect(list.map((o) => o.lane)).toEqual([0, 1, 0]);
  });
});

describe('shiftPlan', () => {
  it('keeps the length', () => {
    const moved = shiftPlan(plan({ start: '2026-01-30', end: '2026-02-02' }), '2026-01-30', 3);
    expect([moved.start, moved.end]).toEqual(['2026-02-02', '2026-02-05']);
  });

  it('moves a yearly plan without changing its first year', () => {
    const p = plan({ start: '2024-03-09', ...each('year') });
    expect(shiftPlan(p, '2027-03-09', 2).start).toBe('2024-03-11');
  });
});

describe('parsePlans', () => {
  it('round-trips and rejects bad input', () => {
    const plans = samplePlans(2026);
    expect(parsePlans(JSON.parse(JSON.stringify({ plans })))).toEqual(plans);
    expect(parsePlans({ plans: [plan({ start: '2026-02-30' })] })).toBeNull();
    expect(parsePlans({ plans: [plan({ start: '2026-05-04', end: '2026-05-01' })] })).toBeNull();
    expect(parsePlans(null)).toBeNull();
  });
});

describe('repeats', () => {
  const starts = (p: Plan, year: number) => occurrencesIn([p], year).map((o) => o.start);

  it('counts weeks from the first day, and stops', () => {
    const p = plan({ start: '2026-12-21', ...each('week', 2, '2027-01-20') });
    expect(starts(p, 2026)).toEqual(['2026-12-21']);
    expect(starts(p, 2027)).toEqual(['2027-01-04', '2027-01-18']);
  });

  it('keeps to the end of short months without drifting', () => {
    expect(starts(plan({ start: '2026-01-31', ...each('month') }), 2026).slice(0, 4)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);
  });

  it('finds every monthly start far from the first', () => {
    expect(starts(plan({ start: '1990-03-31', ...each('month') }), 2026)).toHaveLength(12);
  });

  it('leaves out skipped days and finds the next one', () => {
    const p = plan({ start: '2026-05-01', ...each('week'), skipped: ['2026-05-08'] });
    expect(nextStart(p, '2026-05-02')).toBe('2026-05-15');
  });

  it('moves done and skipped days with the plan', () => {
    const p = plan({ start: '2026-05-01', ...each('week'), done: ['2026-05-08'] });
    const moved = shiftPlan(p, '2026-05-15', 1);
    expect([moved.start, moved.done]).toEqual(['2026-05-02', ['2026-05-09']]);
  });
});

describe('older files', () => {
  it('reads "yearly" as a repeat', () => {
    const old = { title: 'a', start: '2026-05-04', category: 'work', yearly: true };
    expect(parsePlans({ plans: [old] })![0]).toMatchObject({ ...each('year'), tags: [] });
  });
});

describe('reminders', () => {
  const at = (text: string) => new Date(text).getTime();

  it('come due at the right moment and go when the plan is over', () => {
    const p = plan({ start: '2026-05-04', time: '14:00', reminders: [60, 1440] });
    expect(dueReminders([p], at('2026-05-03T13:59'), '2026-05-03')).toHaveLength(0);
    expect(dueReminders([p], at('2026-05-03T14:00'), '2026-05-03')[0].key).toContain('|1440');
    const due = dueReminders([p], at('2026-05-04T13:30'), '2026-05-04');
    expect(due.map((r) => r.key.split('|')[2])).toEqual(['60']);
    expect(dueReminders([p], at('2026-05-05T08:00'), '2026-05-05')).toHaveLength(0);
  });

  it('skip what is done', () => {
    const p = plan({ start: '2026-05-04', reminders: [0], done: ['2026-05-04'] });
    expect(dueReminders([p], at('2026-05-04T12:00'), '2026-05-04')).toHaveLength(0);
  });
});

describe('calendar files', () => {
  it('round-trip', () => {
    const plans = [
      plan({
        title: 'Trip; with, commas\\ and a title long enough that it has to be folded – really',
        start: '2026-05-04',
        end: '2026-05-09',
        category: 'travel',
        notes: 'one\ntwo',
        tags: ['family'],
      }),
      plan({
        title: 'Yoga',
        time: '18:30',
        ...each('week', 2, '2026-08-01'),
        skipped: ['2026-05-18'],
      }),
    ];
    const back = fromIcs(toIcs(plans))!;
    expect(back.map((p, i) => ({ ...p, id: plans[i].id }))).toEqual(plans);
  });

  it('reads what other calendars write', () => {
    const text = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'DTSTART;TZID="Europe/London":20260504T093000',
      'DTEND;TZID=Europe/London:20260504T103000',
      'SUMMARY:Dentist',
      'BEGIN:VALARM',
      'DESCRIPTION:ignored',
      'END:VALARM',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'SUMMARY:No date',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    expect(fromIcs(text)).toMatchObject([
      {
        title: 'Dentist',
        start: '2026-05-04',
        end: '2026-05-04',
        time: '09:30',
        category: 'health',
        notes: '',
      },
    ]);
    expect(fromIcs('hello')).toBeNull();
  });
});

describe('cleanTag', () => {
  it('drops stray separators at the ends', () => {
    expect(cleanTag('quiet, ')).toBe('quiet');
    expect(cleanTag('#Home crew')).toBe('home-crew');
    expect(cleanTag(' , ')).toBe('');
  });
});

describe('parseTime', () => {
  it.each([
    ['9', '09:00'],
    ['930', '09:30'],
    ['1230', '12:30'],
    ['9.30pm', '21:30'],
    ['12am', '00:00'],
    ['12 p', '12:00'],
    ['18:05', '18:05'],
    ['24', null],
    ['13pm', null],
    ['9:75', null],
    ['soon', null],
    ['', null],
  ])('reads %j as %j', (text, time) => expect(parseTime(text)).toBe(time));
});
