import { newPlan, occurrencesIn, Plan } from '../planner/plans';
import { toDayNumber } from '../planner/dates';
import { MOST_BLOCKS, stackMonth } from './stack';

const plans = (count: number, start = '2027-05-10', end = start): Plan[] =>
  Array.from({ length: count }, (_, i) => ({
    ...newPlan({ title: `${start} ${String(i).padStart(4, '0')}`, start, end }),
    id: `${start}-${end}-${i}`,
  }));
const may = (list: Plan[], loud = '') =>
  stackMonth(occurrencesIn(list, 2027), toDayNumber('2027-05-01'), 31, (o) => o.plan.id === loud);

describe('stackMonth', () => {
  it('shows every plan as long as there is room', () => {
    const { blocks, more } = may(plans(MOST_BLOCKS));
    expect(blocks).toHaveLength(MOST_BLOCKS);
    expect(more).toEqual([]);
  });

  it('counts what does not fit, leaving room for the count', () => {
    const { blocks, more } = may(plans(100));
    expect(blocks.map((b) => b.level)).toEqual([0, 1]);
    expect(more).toEqual([{ day: 10, count: 98 }]);
  });

  it('never puts a block and a count in the same place, and loses no plan', () => {
    const list = [
      ...plans(3, '2027-05-08', '2027-05-12'),
      ...plans(1, '2027-05-09', '2027-05-11'),
      ...plans(4, '2027-05-10'),
      ...plans(2, '2027-05-11', '2027-05-13'),
    ];
    const { blocks, more } = may(list);
    for (let day = 1; day <= 31; day++) {
      const here = blocks.filter((b) => b.first <= day && b.last >= day);
      const count = more.find((m) => m.day === day)?.count ?? 0;
      const levels = here.map((b) => b.level).concat(count ? [MOST_BLOCKS - 1] : []);
      expect(new Set(levels).size).toBe(levels.length);
      expect(Math.max(-1, ...levels)).toBeLessThan(MOST_BLOCKS);
      const date = `2027-05-${String(day).padStart(2, '0')}`;
      const planned = list.filter((p) => p.start <= date && p.end >= date).length;
      expect(here.length + count).toBe(planned);
    }
  });

  it('always shows the plan that is being typed, on top', () => {
    const list = plans(20);
    const { blocks } = may(list, list[19].id);
    expect(blocks.at(-1)).toMatchObject({ level: MOST_BLOCKS });
  });
});
