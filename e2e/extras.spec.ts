import { Page } from '@playwright/test';
import { expect, SEED, test } from './planner';

const WEATHER = {
  current: { weather_code: 63, temperature_2m: 4.2 },
  daily: {
    time: ['2026-12-30', '2026-12-31'],
    weather_code: [63, 0],
    temperature_2m_max: [6.1, 3],
    temperature_2m_min: [1.4, -2],
  },
};

/** The real services are never asked by a test. */
async function fakeWeather(page: Page, asked: string[]): Promise<void> {
  await page.route('**/*open-meteo.com/**', (route) => {
    asked.push(route.request().url());
    const search = route.request().url().includes('geocoding');
    const town = { name: 'Porto', admin1: 'Porto', country: 'Portugal' };
    return route.fulfill({
      json: search ? { results: [{ ...town, latitude: 41.14961, longitude: -8.61099 }] } : WEATHER,
    });
  });
}

const month = (page: Page) =>
  page.evaluate(() => document.documentElement.style.getPropertyValue('--month'));

test('a theme changes everything at once and is remembered', async ({ page, planner }) => {
  await planner.open();
  const before = await month(page);
  await page.click('[aria-label=Themes]');
  await page.getByRole('radio', { name: /^Ocean/ }).check();
  await expect.poll(() => month(page)).not.toBe(before);
  await expect.poll(async () => (await planner.saved())['theme']).toBe('ocean');

  await page.reload();
  await planner.ready();
  await planner.press('c');
  await expect(page.getByRole('radio', { name: /^Ocean/ })).toBeChecked();
});

test('people can make a theme from their own colour', async ({ page, planner }) => {
  await planner.open();
  await planner.press('c');
  await page.getByRole('radio', { name: /^Your colour/ }).check();
  await page.fill('#theme-color', '#118844');
  await expect
    .poll(() => planner.saved())
    .toMatchObject({ theme: 'custom', themeColor: '#118844' });
});

test('Arcade is a night theme until someone chooses day', async ({ page, planner }) => {
  await planner.open();
  const scheme = () => page.evaluate(() => document.documentElement.style.colorScheme);
  await planner.press('c');
  await page.getByRole('radio', { name: /^Arcade/ }).check();
  await expect.poll(scheme).toBe('dark');
  await page.click('aside mat-button-toggle:has-text("Day") button');
  await expect.poll(scheme).toBe('light');
});

test('weather is asked for only once a town is chosen', async ({ page, planner }) => {
  const asked: string[] = [];
  await fakeWeather(page, asked);
  await planner.open();
  await planner.openToday();
  expect(asked).toEqual([]);
  await planner.menu('Settings');
  await page.fill('#set-town', 'Port');
  await page.click('mat-option:has-text("Portugal")');
  await expect
    .poll(async () => (await planner.saved())['town'])
    .toEqual({ name: 'Porto', latitude: 41.1, longitude: -8.6 });
  await page.click('app-dialog-head [aria-label="Close"]');
  await expect(planner.panel.locator('.weather-note')).toHaveText(/Rain, 1° to 6°/);
  // Only the rounded position goes out.
  expect(asked.at(-1)).toContain('latitude=41.1&longitude=-8.6');
});

test('sound effects can be turned off', async ({ page, planner }) => {
  const sounds: string[] = [];
  page.on('request', (r) => r.url().includes('/sounds/') && sounds.push(r.url()));
  await planner.open();
  await page.click('nav button >> nth=3');
  await expect.poll(() => sounds.length).toBeGreaterThan(0);

  await planner.menu('Settings');
  await page.click('#settings-media');
  await page.click('#set-sounds button');
  await expect.poll(async () => (await planner.saved())['sounds']).toBe(false);
  await page.click('mat-button-toggle:has-text("Quiet") button');
  await expect.poll(() => sounds.some((s) => s.includes('spring'))).toBe(true);
  const effects = sounds.length;
  await page.click('app-dialog-head [aria-label="Close"]');
  await page.click('nav button >> nth=4');
  await page.waitForTimeout(400);
  expect(sounds.length).toBe(effects);
});

test('the quick bar understands other ways to say a date', async ({ page, planner }) => {
  await planner.open();
  await page.click('#quick-add');
  await page.fill('#quick-add', 'Dentist day after tomorrow');
  await expect(page.locator('.quick-option').first()).toContainText('1 January 2027');
  await page.keyboard.press('Enter');
  await planner.expectPlan('Dentist', {});
  const starts = (await planner.saved())['plans'].map((p: { start: string }) => p.start);
  expect(starts).toContain('2027-01-01');
});

test('Enter works before the list has opened, and adds only once', async ({ page, planner }) => {
  await planner.open();
  await page.focus('#quick-add');
  // Both in one go, as when the browser is busy.
  await page.evaluate(() => {
    const box = document.querySelector<HTMLInputElement>('#quick-add')!;
    box.value = 'Zoo 5 May';
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true }));
  });
  await planner.expectPlan('Zoo', { start: '2027-05-05' });
  await page.fill('#quick-add', 'Aquarium 6 May');
  await page.waitForTimeout(400);
  await page.keyboard.press('Enter');
  await planner.expectPlan('Aquarium', {});
  const { plans } = await planner.saved();
  expect(plans).toHaveLength(SEED['plans'].length + 2);
});

test('a crowded year stays readable and quick', async ({ page, planner }) => {
  const plans = Array.from({ length: 4000 }, (_, i) => {
    const day = new Date(Date.UTC(2027, 0, 1 + (i % 365))).toISOString().slice(0, 10);
    return { ...SEED['plans'][0], id: `p${i}`, title: `Plan ${i}`, start: day, end: day };
  });
  await planner.open({ version: 2, plans, notices: [] });
  await page.click('[aria-label="Next year"]');
  await page.click('[aria-label="All plans"]');
  // Only the months in view are filled in.
  await expect(planner.panel.locator('.rows li').first()).toBeVisible();
  expect(await planner.panel.locator('.rows li').count()).toBeLessThan(2000);
  await planner.panel.locator('h3', { hasText: 'December' }).scrollIntoViewIfNeeded();
  await expect(planner.panel.getByText('Plan 364', { exact: true })).toHaveCount(1);
  await page.fill('#quick-add', 'Zoo 5 May 2027');
  await page.keyboard.press('Enter');
  await planner.expectPlan('Zoo', { start: '2027-05-05' });
});

test('full storage is said, for as long as it lasts', async ({ page, planner }) => {
  await planner.open();
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      Storage.prototype.setItem = set;
      throw new DOMException('Full', 'QuotaExceededError');
    };
  });
  await page.fill('#quick-add', 'Zoo 5 May');
  await page.keyboard.press('Enter');
  const alarm = page.locator('.pills [role=alert]');
  await expect(alarm).toBeVisible();
  await page.waitForTimeout(500);
  await expect(alarm).toBeVisible();
  // The next change can be saved again.
  await page.fill('#quick-add', 'Aquarium 6 May');
  await page.keyboard.press('Enter');
  await expect(alarm).toHaveCount(0);
  await planner.expectPlan('Zoo', {});
});

test.describe('with movement', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });

  test('toys fall into place and nothing goes wrong', async ({ page, planner }) => {
    await planner.open(SEED);
    await page.waitForTimeout(1500);
    const [x, y] = await planner.toy(3);
    await page.mouse.move(x, y);
    await page.mouse.down();
    // Let go over the sky, then over a day.
    await page.mouse.move(700, 200, { steps: 6 });
    await page.mouse.up();
    await page.fill('#quick-add', 'Pizza tomorrow');
    await page.keyboard.press('Enter');
    await page.click('nav button >> nth=12');
    await page.waitForTimeout(2500);
    await page.keyboard.press('Control+z');
    await expect.poll(() => planner.plan('Pizza')).toBeUndefined();
    await planner.press('n');
    await expect(page.locator('app-day-panel')).toBeVisible();
  });
});
