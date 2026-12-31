import { expect, Page, test as base } from '@playwright/test';

/** Every test starts here, whatever the real date is. */
export const NOW = new Date('2026-12-30T10:00:00Z');
const STORE = 'year-planner/v1';

type Item = Record<string, any>;
const plan = (over: Item): Item => ({
  id: over['title'],
  end: over['start'],
  category: 'travel',
  ...over,
});

export const SEED: Item = {
  version: 2,
  plans: [
    plan({
      title: 'Lisbon',
      start: '2027-01-20',
      end: '2027-01-26',
      countdown: true,
      tags: ['family', 'sun'],
      steps: [
        { text: 'Passport', done: false },
        { text: 'Tickets', done: true },
      ],
    }),
    plan({
      title: 'Dentist',
      start: '2026-12-31',
      time: '09:30',
      category: 'health',
      reminders: [1440],
    }),
    plan({
      title: 'Yoga',
      start: '2027-01-05',
      category: 'health',
      time: '18:00',
      tags: ['me-time'],
      repeat: { unit: 'week', every: 1, until: null },
    }),
    plan({
      title: 'Mum’s birthday',
      start: '2025-03-09',
      category: 'birthday',
      tags: ['family'],
      yearly: true,
    }),
  ],
  notices: [
    { id: 'n1', text: 'Wi-Fi code: sunflower42', color: '#ffe27a', important: false },
    { id: 'n2', text: 'Renew passports before June!', color: '#ffc2d4', important: true },
    { id: 'n3', text: 'Water the plants on Sundays', color: '#c9f0b8', important: false },
  ],
};

export class Planner {
  readonly errors: string[] = [];

  constructor(readonly page: Page) {
    page.on('pageerror', (e) => this.errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && this.errors.push(m.text()));
  }

  /** `null` starts empty; `'samples'` presses the button for sample plans. */
  async open(data: Item | 'samples' | null = SEED, address = '/'): Promise<void> {
    await this.page.clock.setFixedTime(NOW);
    if (data && data !== 'samples') {
      await this.page.addInitScript(
        ([key, value]) => {
          if (!localStorage[key]) localStorage[key] = value;
        },
        [STORE, JSON.stringify(data)],
      );
    }
    await this.page.goto(address);
    await this.ready();
    if (data === 'samples') await this.page.click('text=Show sample plans');
  }

  async ready(): Promise<void> {
    await expect(this.page.locator('.stage-note')).toHaveCount(0, { timeout: 30_000 });
    await this.page.waitForTimeout(500);
  }

  async saved(): Promise<Item> {
    return this.page.evaluate(
      (key) => JSON.parse(localStorage[key] ?? '{"plans":[],"notices":[]}'),
      STORE,
    );
  }

  async plan(title: string): Promise<Item | undefined> {
    return (await this.saved())['plans'].find((p: Item) => p['title'] === title);
  }

  /** What is saved about a plan, once it matches. */
  async expectPlan(title: string, fields: Item): Promise<void> {
    await expect.poll(() => this.plan(title)).toMatchObject(fields);
  }

  async openToday(): Promise<void> {
    await this.press('t');
    await expect(this.page.locator('app-day-panel')).toBeVisible();
  }

  /** Keys for the calendar rather than for a box. */
  async press(...keys: string[]): Promise<void> {
    await this.page.focus('.stage');
    for (const key of keys) await this.page.keyboard.press(key);
  }

  async menu(item: string): Promise<void> {
    await this.page.click('[aria-label=More]');
    await this.page.click(`[mat-menu-item]:has-text("${item}")`);
  }

  get panel() {
    return this.page.locator('aside');
  }

  get currentMonth() {
    return this.page.locator('nav [aria-current]');
  }

  async kind(): Promise<string> {
    return (await this.page.getAttribute('.kind-button', 'aria-label'))!.split(': ')[1];
  }

  /** Moves the pointer over the scene until its note names the day. */
  async find(day: string): Promise<[number, number]> {
    for (let y = 300; y < 740; y += 24) {
      for (let x = 300; x < 1000; x += 34) {
        await this.page.mouse.move(x, y);
        await this.page.waitForTimeout(25);
        const note = this.page.locator('.hover-note');
        if ((await note.count()) && (await note.innerText()).startsWith(day)) return [x + 6, y + 8];
      }
    }
    throw new Error(`${day} is nowhere to be seen`);
  }

  async toy(index: number): Promise<[number, number]> {
    const box = (await this.page.locator('app-toy-tray button').nth(index).boundingBox())!;
    return [box.x + box.width / 2, box.y + 26];
  }
}

export const test = base.extend<{ planner: Planner }>({
  planner: async ({ page }, use) => {
    const planner = new Planner(page);
    await use(planner);
    expect(planner.errors, 'errors in the console').toEqual([]);
  },
});
export { expect };
