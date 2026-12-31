import { readFile } from 'node:fs/promises';
import { expect, SEED, test } from './planner';

const bar = (title: string) => `.timeline-bar[aria-label^="${title}"]`;

test('the timeline moves and stretches plans', async ({ planner, page }) => {
  await planner.open();
  await page.click('[aria-label="Next year"]');
  await page.click('.views button:has-text("Timeline")');
  await page.click('.workspace mat-button-toggle:has-text("Month") button');
  const lisbon = page.locator(bar('Lisbon'));
  // The zoom keeps the middle of the year in the middle; January is back at the start.
  const sheet = page.locator('.timeline');
  await expect.poll(() => sheet.evaluate((e) => e.scrollLeft)).toBeGreaterThan(3000);
  await sheet.evaluate((e) => e.scrollTo({ left: 0 }));
  await expect(lisbon).toBeInViewport();
  // A day is 30 pixels wide here.
  const drag = async (from: 'middle' | 'end', by: number) => {
    const box = (await lisbon.boundingBox())!;
    const x = from === 'middle' ? box.x + box.width / 2 : box.x + box.width - 3;
    await page.mouse.move(x, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(x + by, box.y + 10, { steps: 5 });
    await page.mouse.up();
  };
  await drag('middle', 60);
  await planner.expectPlan('Lisbon', { start: '2027-01-22', end: '2027-01-28' });
  await drag('end', -90);
  await planner.expectPlan('Lisbon', { start: '2027-01-22', end: '2027-01-25' });
  await expect(page.locator('aside'), 'dragging is not a click').toHaveCount(0);

  await lisbon.focus();
  await page.keyboard.press('Shift+ArrowLeft');
  await planner.expectPlan('Lisbon', { start: '2027-01-21', end: '2027-01-24' });
  await page.keyboard.press('Control+z');
  await planner.expectPlan('Lisbon', { start: '2027-01-22' });

  await lisbon.click();
  await expect(planner.panel).toContainText('Fri 22 January');
});

test('double-clicking the timeline starts a plan of that kind', async ({ planner, page }) => {
  await planner.open();
  await page.click('[aria-label="Next year"]');
  await planner.press('2');
  const box = (await page.locator('.timeline-field').boundingBox())!;
  // In the first row, Travel, in the middle of the year.
  await page.mouse.dblclick(box.x + box.width / 2, box.y + 20);
  await expect(page.locator('#plan-title')).toBeFocused();
  expect(await planner.kind()).toBe('Travel');
  await expect(planner.panel).toContainText(/(June|July) 2027/);
});

test('the dashboard counts, warns of clashes and leads to them', async ({ planner, page }) => {
  const [first] = SEED['plans'];
  const at = (title: string, time: string) => ({
    ...first,
    id: title,
    title,
    start: '2027-02-10',
    end: '2027-02-10',
    category: 'work',
    priority: 3,
    time,
  });
  await planner.open({
    ...SEED,
    plans: [...SEED['plans'], at('Board', '10:00'), at('Audit', '10:30')],
  });
  await planner.press('3');
  const figure = (name: string) => page.locator('.figures > div', { hasText: name });
  await expect(figure('High priority').locator('dd').first()).toHaveText('2');
  await expect(figure('Clashes').locator('dd').first()).toHaveText('1');
  await expect(page.locator('.heat button')).toHaveCount(365);
  await page.click('.clashes button');
  await expect(planner.panel).toContainText('Wed 10 February');
  await expect(page.locator('.workspace'), 'the dashboard stays').toBeVisible();
});

test('commands run from the keyboard, however fast they are typed', async ({ planner, page }) => {
  await planner.open();
  const focused = await page.evaluate(() => {
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }),
    );
    return document.activeElement?.getAttribute('role');
  });
  expect(focused, 'ready before the next key can arrive').toBe('combobox');
  await page.keyboard.type('timeline');
  await page.keyboard.press('Enter');
  await expect(page.locator('app-timeline-view')).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('dentist');
  await page.keyboard.press('Enter');
  await expect(planner.panel).toContainText('Thu 31 December');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('theme studio');
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'studio');
});

test('a priority is saved, shown and exported', async ({ planner, page }) => {
  await planner.open();
  await planner.openToday();
  await page.fill('#plan-title', 'File taxes');
  await page.click('#plan-priority mat-button-toggle:has-text("High") button');
  await page.click('text=Add plan');
  await planner.expectPlan('File taxes', { priority: 3 });
  await expect(page.locator('.plans [aria-label="High priority"]')).toBeVisible();
  await page.fill('#quick-add', 'Call Ana 31 December !low');
  await page.keyboard.press('Enter');
  await planner.expectPlan('Call Ana', { priority: 1 });

  await planner.press('3');
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('text=Export CSV')]);
  const csv = await readFile((await file.path())!, 'utf8');
  expect(csv).toContain('File taxes,2026-12-30,2026-12-30,,Bills,High');
});

test('the year prints on paper', async ({ planner, page }) => {
  await planner.open();
  await page.evaluate(() => (window.print = () => {}));
  await planner.menu('Print');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('app-print-sheet table')).toHaveCount(12);
  await expect(page.locator('app-print-sheet')).toBeVisible();
  await expect(page.locator('.bar')).toBeHidden();
  await expect(page.locator('.print-list')).toContainText('Dentist');
  await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  await expect(page.locator('app-print-sheet')).toHaveCount(0);
});

test('nothing is drawn behind the other views', async ({ planner, page }) => {
  await page.addInitScript(() => {
    const draw = WebGL2RenderingContext.prototype.drawElements;
    (window as any).draws = 0;
    WebGL2RenderingContext.prototype.drawElements = function (...args) {
      (window as any).draws++;
      return draw.apply(this, args);
    };
  });
  await planner.open();
  await planner.press('3');
  await page.waitForTimeout(300);
  const count = () => page.evaluate(() => (window as any).draws as number);
  const before = await count();
  await page.waitForTimeout(500);
  expect(await count()).toBe(before);
  await page.keyboard.press('1');
  await expect.poll(count).toBeGreaterThan(before);
});

test('the sections of the settings can be walked with the arrow keys', async ({
  planner,
  page,
}) => {
  await planner.open();
  await planner.menu('Settings');
  await page.focus('#settings-general');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#settings-media')).toBeFocused();
  await expect(page.getByRole('switch', { name: 'Sound effects' })).toBeVisible();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('tabpanel', { name: 'Your plans' })).toContainText('Save a backup');
});

test('every picture on every screen is there, and nothing is cut off on a phone', async ({
  planner,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await planner.open(null);
  const whole = async (where: string) => {
    const broken = () =>
      page.evaluate(() =>
        [...document.images].filter((i) => !i.complete || !i.naturalWidth).map((i) => i.src),
      );
    await expect.poll(broken, where).toEqual([]);
  };
  await whole('the start');
  for (const view of ['Timeline', 'Dashboard']) {
    await planner.menu(view);
    await whole(view);
  }
  const hero = (await page.locator('.hero').boundingBox())!;
  const text = (await page.locator('.hero-text').boundingBox())!;
  expect(hero.height).toBeGreaterThanOrEqual(text.height);
  for (const panel of ['Notice board', 'Themes']) {
    await planner.menu(panel);
    await whole(panel);
    await page.click('[aria-label="Close panel"]');
  }
  await planner.menu('Settings');
  for (const section of ['general', 'media', 'files']) {
    await page.click(`#settings-${section}`);
    await whole(section);
  }
});

test('there is room to type a plan at every width', async ({ planner, page }) => {
  await planner.open();
  for (const width of [320, 390, 760, 844, 1024, 1280, 1920]) {
    await page.setViewportSize({ width, height: 700 });
    const box = (await page.locator('#quick-add').boundingBox())!;
    expect.soft(box.width, `${width} wide`).toBeGreaterThan(130);
    expect.soft(box.x + box.width, `${width} wide`).toBeLessThanOrEqual(width);
    const more = (await page.locator('[aria-label=More]').boundingBox())!;
    expect.soft(more.x + more.width, `${width} wide`).toBeLessThanOrEqual(width);
  }
});
