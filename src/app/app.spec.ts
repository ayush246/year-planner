import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { appConfig } from './app.config';
import { DayPanel } from './panels/day-panel';
import { summarise } from './planner/insights';
import { NOTICE_COLORS } from './planner/notices';
import { PlannerStore } from './planner/planner.store';
import { newPlan, occurrencesIn } from './planner/plans';

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  TestBed.configureTestingModule({ providers: appConfig.providers });
});

afterEach(() => vi.unstubAllGlobals());

describe('App', () => {
  it('shows the current year and every month', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('h1')?.textContent?.trim()).toBe(String(new Date().getFullYear()));
    expect(page.querySelectorAll('nav button')).toHaveLength(13);
  });
});

describe('DayPanel', () => {
  it('adds a plan on the chosen day, which survives a reload', async () => {
    const fixture = TestBed.createComponent(DayPanel);
    fixture.componentRef.setInput('day', '2026-05-04');
    fixture.componentRef.setInput('occurrences', []);
    fixture.componentRef.setInput('category', 'home');
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const title = page.querySelector<HTMLInputElement>('#plan-title')!;
    title.value = '  Picnic ';
    title.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    page.querySelector<HTMLButtonElement>('button[type=submit]')!.click();

    TestBed.resetTestingModule();
    const [plan] = TestBed.inject(PlannerStore).plans();
    expect(plan).toMatchObject({
      title: 'Picnic',
      start: '2026-05-04',
      end: '2026-05-04',
      category: 'home',
    });
  });
});

describe('PlannerStore', () => {
  const add = (title: string, tags: string[] = []) =>
    store().save(newPlan({ title, start: '2026-05-04', tags }));
  const store = () => TestBed.inject(PlannerStore);

  it('sets damaged data aside rather than writing over it', () => {
    localStorage.setItem('year-planner/v1', '{"version":2,"plans":[{"ti');
    expect(store().found).toBe(false);
    add('New');
    expect(localStorage.getItem('year-planner/v1/unreadable')).toContain('{"ti');
  });

  it('undoes and redoes changes one at a time', () => {
    const id = add('a');
    store().move(id, '2026-05-04', 1);
    store().undo();
    expect(store().plans()[0].start).toBe('2026-05-04');
    store().redo();
    expect(store().plans()[0].start).toBe('2026-05-05');
    store().undo();
    store().undo();
    expect(store().plans()).toHaveLength(0);
    expect(store().canUndo()).toBe(false);
  });

  it('merges a tag that is renamed to another', () => {
    add('a', ['trip', 'family']);
    add('b', ['trip']);
    store().renameTag('trip', '#Family');
    expect(
      store()
        .plans()
        .map((p) => p.tags),
    ).toEqual([['family'], ['family']]);
    expect(store().tags()).toEqual([{ name: 'family', count: 2 }]);
  });

  it('stops filtering by a tag that is gone', () => {
    add('a', ['trip']);
    add('b');
    store().setTagFilter(['trip']);
    expect(store().visiblePlans()).toHaveLength(1);
    store().removeTag('trip');
    expect(store().visiblePlans()).toHaveLength(2);
  });

  it('backs up and restores everything', () => {
    add('a', ['trip']);
    store().saveNotice({ text: 'Bins', color: NOTICE_COLORS[1], important: true, until: null });
    const backup = store().exportJson();
    const before = [store().plans(), store().notices()];
    store().clear();
    expect(store().restore('{"plans": 3}')).toBe(false);
    expect(store().restore(backup)).toBe(true);
    expect([store().plans(), store().notices()]).toEqual(before);
  });
});

describe('summarise', () => {
  it('counts days, not plans, and finds the longest gap ahead', () => {
    const plan = (start: string, end: string) => ({
      id: start,
      ...newPlan({ title: 'x', start, end }),
    });
    const plans = [plan('2027-01-05', '2027-01-06'), plan('2027-01-06', '2027-01-07')];
    const facts = summarise(occurrencesIn(plans, 2027), 2027, '2027-01-02');
    expect(facts).toMatchObject({ total: 2, busyDays: 3, days: 365, daysLeft: 363 });
    expect(facts.free).toEqual({ length: 358, start: '2027-01-08', end: '2027-12-31' });
  });
});
