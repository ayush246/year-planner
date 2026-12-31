import { expect, test } from './planner';

test('every field of a plan is saved', async ({ planner, page }) => {
  await planner.open();
  await planner.press('n');
  await page.fill('#plan-title', 'Retreat');
  await page.click('app-date-field button');
  await page.click('.popover [aria-label="Next month"]');
  await page.click('[data-day="2027-01-12"]');
  await page.hover('[data-day="2027-01-15"]');
  await expect(page.locator('.day-grid .within')).toHaveCount(2);
  await page.click('[data-day="2027-01-15"]');
  await page.fill('#plan-time', '08:15');
  await page.fill('#plan-tags', 'quiet, ');
  await expect(page.locator('#plan-tags')).toHaveValue('');
  await page.click('text=Repeat, checklist');
  await page.fill('#plan-step', 'Pack mat');
  await page.press('#plan-step', 'Enter');
  await page.click('#plan-repeat button:has-text("Monthly")');
  await page.click('app-day-panel button[type=submit]');
  await planner.expectPlan('Retreat', {
    start: '2027-01-12',
    end: '2027-01-15',
    time: '08:15',
    tags: ['quiet'],
    steps: [{ text: 'Pack mat', done: false }],
    repeat: { unit: 'month' },
  });
  await expect(page.locator('h1')).toContainText('2027');
});

test('go to a date with the keyboard', async ({ planner, page }) => {
  await planner.open();
  await planner.press('g');
  await page.locator('.picker-menu [tabindex="0"][data-day]').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('PageDown');
  await page.waitForTimeout(100);
  const day = await page.evaluate(() => (document.activeElement as HTMLElement).dataset['day']);
  await page.keyboard.press('Enter');
  await expect(planner.panel.locator('h2')).toContainText(String(+day!.slice(8)));
});

test('one day of a series can be done or deleted, with undo and redo', async ({
  planner,
  page,
}) => {
  await planner.open();
  await page.click('[aria-label="Next year"]');
  await page.fill('#quick-add', 'yoga');
  await page.click('mat-option:nth-of-type(2)');
  await expect(planner.panel.locator('h2')).toContainText('Tue 5 January');
  await page.click('[aria-label="Mark as done: Yoga"]');
  await planner.expectPlan('Yoga', { done: ['2027-01-05'] });
  await page.click('[aria-label="More for Yoga"]');
  await page.click('text=Delete only this one');
  await planner.expectPlan('Yoga', { skipped: ['2027-01-05'] });
  await page.keyboard.press('Control+z');
  await planner.expectPlan('Yoga', { skipped: [] });
  await page.keyboard.press('Control+Shift+z');
  await planner.expectPlan('Yoga', { skipped: ['2027-01-05'] });

  await page.click('.pills button:has-text("Lisbon")');
  await page.click('mat-checkbox:has-text("Passport") input');
  await planner.expectPlan('Lisbon', {
    steps: [
      { text: 'Passport', done: true },
      { text: 'Tickets', done: true },
    ],
  });
});

test('tags filter the list and can be renamed', async ({ planner, page }) => {
  await planner.open();
  await page.click('[aria-label="Next year"]');
  await page.click('[aria-label="All plans"]');
  await page.click('.filter .tag:has-text("family")');
  await expect(planner.panel).toContainText('Lisbon');
  await expect(planner.panel).not.toContainText('Yoga');
  await page.click('text=Edit tags');
  const name = page.locator('.tag-list input').first();
  await name.fill('home crew');
  await name.press('Enter');
  await name.blur();
  await planner.expectPlan('Lisbon', { tags: ['home-crew', 'sun'] });
});

test('a sentence becomes a plan, shown before it is saved', async ({ planner, page }) => {
  await planner.open('samples');
  await page.fill('#quick-add', 'Rome trip 3-9 may 2027');
  await expect(page.locator('h1')).toHaveText('2027');
  await expect(planner.currentMonth).toContainText('May');
  expect(await planner.plan('Rome trip')).toBeUndefined();
  await page.keyboard.press('Enter');
  await planner.expectPlan('Rome trip', {
    start: '2027-05-03',
    end: '2027-05-09',
    category: 'travel',
  });
  await expect(page.locator('#quick-add')).toHaveValue('');
  const count = (await planner.saved())['plans'].length;

  await page.fill('#quick-add', 'dentist');
  await page.click('mat-option:nth-of-type(2)');
  await expect(planner.panel.locator('h2')).toHaveText('Tue 20 January');
  await page.fill('#quick-add', 'zz 5 may');
  await page.waitForTimeout(200);
  await page.fill('#quick-add', '');
  await page.waitForTimeout(200);
  expect((await planner.saved())['plans']).toHaveLength(count);
});

test('times are read however they are typed', async ({ planner, page }) => {
  await planner.open();
  await planner.openToday();
  const time = page.locator('#plan-time');
  for (const [delay, text, want] of [
    [120, '9.15p', '21:15'],
    [0, '930', '09:30'],
    [60, '7', '07:00'],
  ] as const) {
    await time.click();
    await page.keyboard.press('Control+a');
    await page.keyboard.type(text, { delay });
    await page.keyboard.press('Tab');
    await expect(time).toHaveValue(want);
  }
  await time.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('18:0', { delay: 60 });
  await page.click('mat-option:has-text("18:00")');
  await expect(time).toHaveValue('18:00');

  await page.fill('#plan-title', 'Tea');
  await time.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('4pm', { delay: 60 });
  await page.click('app-day-panel button[type=submit]');
  await planner.expectPlan('Tea', { time: '16:00' });
  await page.click('[aria-label="More for Tea"]');
  await page.click('[mat-menu-item]:has-text("Edit")');
  await expect(time).toHaveValue('16:00');
  await page.click('[aria-label="Clear the time"]');
  await expect(time).toHaveValue('');
});

test('the kind follows the title until one is chosen', async ({ planner, page }) => {
  await planner.open(null);
  await planner.openToday();
  await page.click('app-day-panel button[type=submit]');
  await expect(page.locator('#plan-title')).toBeFocused();
  expect((await planner.saved())['plans']).toHaveLength(0);

  const title = async (text: string, kind: string) => {
    await page.fill('#plan-title', text);
    await expect.poll(() => planner.kind()).toBe(kind);
  };
  const form = page.locator('#plan-form');
  await title('Vet for Rex', 'Pets');
  await title('Cinema', 'Films');
  await title('Dad birthday', 'Birthdays');
  await expect(form).toContainText('Every year, checklist');
  await title('Dad biscuits', 'Goals');
  await expect(form).not.toContainText('Every year');

  await page.click('.kind-button');
  await expect(page.locator('.kind-popover label')).toHaveCount(18);
  await page.click('.kind-popover label:has-text("Music")');
  await expect(page.locator('.kind-popover')).toHaveCount(0);
  await title('Dentist', 'Music');

  await page.click('.kind-button');
  await expect(page.locator('.kind-popover input:checked')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => planner.kind()).toBe('Films');
  await expect(page.locator('.kind-popover')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.kind-popover')).toHaveCount(0);
  await expect(page.locator('app-day-panel')).toBeVisible();

  await page.click('text=Repeat, checklist');
  await page.fill('#plan-title', 'Dentist again');
  await page.waitForTimeout(100);
  await expect(page.locator('#plan-repeat')).toBeVisible();
  await page.click('app-day-panel button[type=submit]');
  await planner.expectPlan('Dentist again', { category: 'film' });
  await title('Tennis', 'Sport');
  await page.keyboard.press('Enter');

  await page.click('[aria-label="All plans"]');
  await expect(page.locator('aside .kinds button')).toHaveCount(2);
  await page.click('aside .kinds button >> nth=0');
  await expect(page.locator('.rows li')).toHaveCount(1);
  await expect(page.locator('aside .kinds button')).toHaveCount(2);
});

test('the list filters by kind and opens days; keys move about', async ({ planner, page }) => {
  await planner.open('samples');
  await page.click('[aria-label="All plans"]');
  await expect(planner.panel).toContainText('Conference');
  await page.click('.kinds button:has-text("Work")');
  await expect(planner.panel).not.toContainText('Conference');
  await page.click('button:has-text("Ski weekend")');
  await expect(planner.panel.locator('h2')).toContainText('13 February');
  await planner.press('Escape', 'Escape', 'Enter', 'ArrowRight', 'ArrowLeft');
  await expect(planner.panel.locator('h2')).toContainText('30 November');
});
