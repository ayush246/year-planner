import type { Content } from './planner.store';
import { newPlan, Plan } from './plans';
import { applyItems, reconcile, toItems, unsent } from './sync-merge';

const plan = (id: string, title = id): Plan => ({
  ...newPlan({ title, start: '2027-01-05' }),
  id,
});
const content = (...plans: Plan[]): Content => ({ plans, notices: [], tagColors: {} });
const remote = (p: Plan) => ({ key: `plan/${p.id}`, data: p });

/** One device after it has talked to the server about `items`. */
function sync(local: Content, known: Map<string, string>, items: { key: string; data: unknown }[]) {
  const result = applyItems(local, reconcile(toItems(local), known, items));
  return { titles: result.plans.map((p) => p.title), send: unsent(toItems(result), known) };
}

describe('syncing', () => {
  const both = content(plan('a'), plan('b'));
  const agreed = () => new Map([...toItems(both)].map(([key, { mark }]) => [key, mark]));

  it('takes over what changed elsewhere and has nothing to send', () => {
    const { titles, send } = sync(both, agreed(), [
      remote(plan('a', 'A2')),
      { key: 'plan/b', data: null },
      remote(plan('c')),
    ]);
    expect(titles).toEqual(['A2', 'c']);
    expect(send.size).toBe(0);
  });

  it('sends what changed here', () => {
    const { titles, send } = sync(content(plan('a', 'A2'), plan('c')), agreed(), []);
    expect(titles).toEqual(['A2', 'c']);
    expect([...send.keys()].sort()).toEqual(['plan/a', 'plan/b', 'plan/c']);
    expect(send.get('plan/b')).toBeNull();
    expect(JSON.parse(send.get('plan/a')!.text)).toMatchObject({ title: 'A2' });
  });

  it('keeps the change made here when both sides changed the same plan', () => {
    const { titles, send } = sync(content(plan('a', 'mine'), plan('b')), agreed(), [
      remote(plan('a', 'theirs')),
    ]);
    expect(titles).toEqual(['mine', 'b']);
    expect([...send.keys()]).toEqual(['plan/a']);
  });

  it('lets a change win over a deletion, on either side', () => {
    const deletedHere = sync(content(plan('b')), agreed(), [remote(plan('a', 'theirs'))]);
    expect(deletedHere.titles).toEqual(['b', 'theirs']);
    expect(deletedHere.send.size).toBe(0);
    const deletedThere = sync(content(plan('a', 'mine'), plan('b')), agreed(), [
      { key: 'plan/a', data: null },
    ]);
    expect(deletedThere.titles).toEqual(['mine', 'b']);
    expect([...deletedThere.send.keys()]).toEqual(['plan/a']);
  });

  it('ignores its own changes coming back, whatever the order of their fields', () => {
    const reversed = Object.fromEntries(Object.entries(plan('a')).reverse());
    const { send } = sync(both, agreed(), [{ key: 'plan/a', data: reversed }]);
    expect(send.size).toBe(0);
  });

  it('ignores what is not a plan, or is not the one it says it is', () => {
    const { titles } = sync(both, agreed(), [
      { key: 'plan/x', data: { id: 'x', title: 5 } },
      { key: 'plan/y', data: plan('z') },
      { key: 'odd', data: {} },
    ]);
    expect(titles).toEqual(['a', 'b']);
  });

  it('carries notices and tag colours too', () => {
    const notice = { id: 'n', text: 'Hi', color: '#ffe27a', important: false, until: null };
    const known = new Map<string, string>();
    const changes = reconcile(new Map(), known, [
      { key: 'notice/n', data: notice },
      { key: 'tag/family', data: { color: '#2f6fd0' } },
    ]);
    const result = applyItems(content(), changes);
    expect(result).toEqual({ plans: [], notices: [notice], tagColors: { family: '#2f6fd0' } });
    expect(unsent(toItems(result), known).size).toBe(0);
  });
});
