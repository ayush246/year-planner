import { readFileSync } from 'node:fs';
import { expect, NOW, test } from './planner';

test('files go out and come back in', async ({ planner, page }, info) => {
  await planner.open();
  await planner.menu('Settings');
  await page.click('#settings-files');
  const save = async (button: string) => {
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.click(`button:has-text("${button}")`),
    ]);
    const path = info.outputPath(file.suggestedFilename());
    await file.saveAs(path);
    return path;
  };
  const count = async () => (await planner.saved())['plans'].length;
  const calendar = await save('Export a calendar file');
  expect(readFileSync(calendar, 'utf8')).toContain('RRULE:FREQ=WEEKLY');
  await page.setInputFiles('#calendar-file', calendar);
  await expect.poll(count).toBe(8);
  await page.click('mat-snack-bar-container button');
  await expect.poll(count).toBe(4);

  const backup = await save('Save a backup');
  await page.setInputFiles('#backup-file', {
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"plans":[{"title":1}]}'),
  });
  await expect(page.locator('mat-snack-bar-container')).toContainText('Nothing was changed');
  expect(await count()).toBe(4);
  await page.setInputFiles('#backup-file', backup);
  await expect(page.locator('mat-snack-bar-container').last()).toContainText('Restored 4 plans');
});

test('holidays of the chosen country', async ({ planner, page }) => {
  await planner.open();
  await planner.menu('Settings');
  const country = page.locator('#set-country');
  await country.fill('aland');
  await expect(page.locator('mat-option').first()).toContainText('Åland');
  await country.fill('ind');
  await expect(page.locator('mat-option').first()).toHaveText('India');
  await page.keyboard.press('Enter');
  await expect(country).toHaveValue('India');
  await country.fill('zzz');
  await page.click('app-settings-dialog h2');
  await expect(country).toHaveValue('India');
  await page.click('app-dialog-head [aria-label="Close"]');
  await page.click('[aria-label="Next year"]');
  await page.click('nav button:nth-child(2)');
  await page.click('h1 button');
  const day = page.locator('[data-day="2027-01-26"]');
  await expect(day).toHaveAttribute('title', 'Republic Day');
  await day.click();
  await expect(planner.panel).toContainText('Republic Day');
});

test('layout and light are remembered', async ({ planner, page }) => {
  await planner.open('samples');
  await planner.menu('in a grid');
  await page.click('[aria-label="Switch to night"]');
  await page.reload();
  await planner.ready();
  await expect(page.locator('[aria-label="Switch to day"]')).toBeVisible();
  expect((await planner.saved())['layout']).toBe('grid');
});

test('reminders wait in the bell, can be snoozed, and are announced', async ({
  planner,
  page,
  context,
}) => {
  await context.grantPermissions(['notifications']);
  await planner.open();
  const bell = page.locator('[aria-label^="Reminders"]');
  await expect(bell).toHaveAttribute('aria-label', /1 waiting/);
  await expect(page).toHaveTitle(/^\(1\)/);
  await bell.click();
  await page.click('[aria-label="Remind me later: Dentist"]');
  await page.click('text=For an hour');
  await expect(planner.panel).toContainText('No reminders waiting');

  await page.evaluate(() => {
    const sent: string[] = ((window as any).sent = []);
    (window as any).Notification = class {
      static permission = 'granted';
      constructor(title: string) {
        sent.push(title);
      }
    };
  });
  await page.keyboard.press('Escape');
  await planner.openToday();
  await page.fill('#plan-title', 'Call Ana');
  await page.fill('#plan-time', '10:01');
  await page.click('#plan-reminders');
  await page.click('mat-option:has-text("When it starts")');
  await page.keyboard.press('Escape');
  await page.click('app-day-panel button[type=submit]');
  await planner.expectPlan('Call Ana', { reminders: [0] });
  const sent = () => page.evaluate(() => (window as any).sent as string[]);
  expect(await sent()).toEqual([]);
  await page.clock.setFixedTime(NOW.getTime() + 61_000);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect.poll(sent).toEqual(['Call Ana']);
  await expect(page.locator('mat-snack-bar-container')).toContainText('Call Ana');
});

test('nothing shows a scrollbar, and small icons stay small', async ({ planner, page }) => {
  await page.setViewportSize({ width: 1280, height: 640 });
  await planner.open();
  await planner.openToday();
  await page.click('text=Repeat, checklist');
  await page.hover('.scroll');
  await page.mouse.wheel(0, 400);
  await expect
    .poll(() => page.evaluate(() => document.querySelector('.scroll')!.scrollTop))
    .toBeGreaterThan(50);
  const wrong = await page.evaluate(() => ({
    bars: [...document.querySelectorAll('*')].filter((e) => {
      const style = getComputedStyle(e);
      return /auto|scroll/.test(style.overflow) && style.scrollbarWidth !== 'none';
    }).length,
    icons: [...document.querySelectorAll('.mat-icon-inline')].filter(
      (i) => i.getBoundingClientRect().height > 26,
    ).length,
  }));
  expect(wrong).toEqual({ bars: 0, icons: 0 });

  await page.hover('app-toy-tray button');
  await page.mouse.wheel(0, 600);
  await expect(page.locator('app-toy-tray button').last()).toBeInViewport({ ratio: 1 });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('swiping the tray scrolls it; dragging up takes a toy', async ({ planner, page }) => {
    await planner.open(null);
    const touch = await page.context().newCDPSession(page);
    const send = (type: string, x = 0, y = 0) =>
      touch.send('Input.dispatchTouchEvent', {
        type: type as 'touchStart',
        touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
      });
    const [x, y] = await planner.toy(3);
    await send('touchStart', x, y);
    for (let i = 1; i < 9; i++) {
      await send('touchMove', x - i * 22, y);
      await page.waitForTimeout(16);
    }
    await send('touchEnd');
    const scrolled = () => page.evaluate(() => document.querySelector('app-toy-tray')!.scrollLeft);
    await expect.poll(scrolled).toBeGreaterThan(60);
    await expect(page.locator('app-day-panel')).toHaveCount(0);

    await page.evaluate(() => (document.querySelector('app-toy-tray')!.scrollLeft = 0));
    await page.waitForTimeout(200);
    await send('touchStart', x, y);
    for (let i = 1; i <= 12; i++) {
      await send('touchMove', x + i * 3, y - i * 22);
      await page.waitForTimeout(16);
    }
    await send('touchEnd');
    await expect(page.locator('app-day-panel')).toBeVisible();
    const wide = await page.evaluate(
      () =>
        document.documentElement.scrollWidth > innerWidth ||
        [...document.querySelectorAll('aside')].some((a) => a.scrollWidth > a.clientWidth),
    );
    expect(wide).toBe(false);
  });
});
