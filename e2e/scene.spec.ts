import { expect, test } from './planner';

test('dropping a toy on a day starts a plan of its kind', async ({ planner, page }) => {
  await planner.open('samples');
  await page.click('nav button:nth-child(6)');
  await page.waitForTimeout(400);
  const day = await planner.find('Tue 12 May');
  await page.mouse.move(...(await planner.toy(1)));
  await page.mouse.down();
  await page.mouse.move(500, 400, { steps: 4 });
  await page.mouse.move(...day, { steps: 4 });
  await expect(page.locator('.hover-note')).toContainText('Tue 12 May');
  await page.mouse.up();
  await expect(page.locator('.kind-button')).toHaveAttribute('aria-label', /Birthdays/);
  await expect(page.locator('#plan-title')).toBeFocused();
  await page.keyboard.type('Nina');
  await page.keyboard.press('Enter');
  await planner.expectPlan('Nina', {
    category: 'birthday',
    start: '2026-05-12',
    repeat: { unit: 'year' },
  });
  await page.click('text=Undo');
  await expect.poll(() => planner.plan('Nina')).toBeUndefined();
});

test.describe('with movement', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });

  test('holding a toy over a month flies there; letting go outside does nothing', async ({
    planner,
    page,
  }) => {
    await planner.open('samples');
    await page.waitForTimeout(1800);
    await page.mouse.move(...(await planner.toy(0)));
    await page.mouse.down();
    await page.mouse.move(600, 500, { steps: 3 });
    await page.mouse.move(680, 630, { steps: 3 });
    await expect(planner.currentMonth).toContainText('Dec');
    await page.mouse.move(5, 5);
    await page.mouse.up();
    await page.waitForTimeout(200);
    await expect(page.locator('app-day-panel')).toHaveCount(0);
  });

  test('the scenery keeps moving while a month opens', async ({ planner, page }) => {
    // Notes when the shaders are told a new time, which is what sways the trees.
    await page.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype;
      const { getUniformLocation, uniform1f } = gl;
      const clocks = new WeakSet<WebGLUniformLocation>();
      const ticks: number[] = [];
      Object.assign(window, { ticks });
      gl.getUniformLocation = function (program, name) {
        const place = getUniformLocation.call(this, program, name);
        if (place && /time/i.test(name)) clocks.add(place);
        return place;
      };
      gl.uniform1f = function (place, value) {
        if (place && clocks.has(place)) ticks.push(value);
        uniform1f.call(this, place, value);
      };
    });
    await planner.open('samples');
    await page.waitForTimeout(2500);
    await page.click('nav button:nth-child(4)');
    // Counted in frames rather than in time, so that a slow computer doesn't matter.
    const longest = await page.evaluate(async () => {
      const { ticks } = window as unknown as { ticks: number[] };
      const end = performance.now() + 3000;
      let [still, most, last] = [0, 0, ticks.at(-1)];
      while (performance.now() < end) {
        await new Promise(requestAnimationFrame);
        still = ticks.at(-1) === last ? still + 1 : 0;
        last = ticks.at(-1);
        most = Math.max(most, still);
      }
      return ticks.length ? most : Infinity;
    });
    expect(longest, 'frames in a row without movement').toBeLessThan(12);
  });

  test('reset view straightens the month, then goes back to the year', async ({
    planner,
    page,
  }) => {
    await planner.open();
    await page.click('nav button:nth-child(4)');
    await page.waitForTimeout(1500);
    await page.mouse.move(250, 780);
    await page.mouse.down();
    await page.mouse.move(420, 700, { steps: 6 });
    await page.mouse.up();
    await page.click('[aria-label="Zoom out"]');
    await page.waitForTimeout(1300);
    await page.click('[aria-label="Reset view"]');
    await page.waitForTimeout(1300);
    await expect(planner.currentMonth).toContainText('Mar');
    await page.click('[aria-label="Reset view"]');
    await expect(planner.currentMonth).toContainText('Year');
  });
});

test('a plan can be dragged to another day, and its dates changed', async ({ planner, page }) => {
  await planner.open('samples');
  await page.click('nav button:nth-child(2)');
  await page.waitForTimeout(400);
  const from = await planner.find('Tue 20 January');
  const to = await planner.find('Thu 22 January');
  let grip: [number, number] | null = null;
  for (let y = from[1] - 14; y < from[1] + 60 && !grip; y += 5) {
    await page.mouse.move(from[0], y);
    await page.waitForTimeout(30);
    const cursor = await page.evaluate(() => document.querySelector('canvas')!.style.cursor);
    if (cursor === 'grab') grip = [from[0], y];
  }
  expect(grip).not.toBeNull();
  await page.mouse.down();
  await page.mouse.move(to[0] - 20, to[1], { steps: 4 });
  await page.mouse.move(...to, { steps: 3 });
  await page.waitForTimeout(100);
  await page.mouse.up();
  await planner.expectPlan('Dentist', { start: '2026-01-22' });

  await page.mouse.click(...to);
  await page.click('[aria-label="More for Dentist"]');
  await page.click('[mat-menu-item]:has-text("Edit")');
  await page.click('app-date-field button');
  await page.click('app-date-picker [data-day="2026-01-23"]');
  await page.click('app-date-picker [data-day="2026-01-26"]');
  await page.click('text=Save changes');
  await planner.expectPlan('Dentist', { start: '2026-01-23', end: '2026-01-26' });
});

test('the ring of months around the tree opens them', async ({ planner, page }) => {
  await planner.open();
  // Up from December's island, over the gap behind it, to its stone in the garden.
  const note = page.locator('.hover-note');
  const seen: string[] = [];
  for (let y = 600; y > 380 && seen.length < 3; y -= 5) {
    await page.mouse.move(728, y);
    await page.waitForTimeout(40);
    const name = (await note.count()) ? (await note.innerText()).split(/\s/)[0] : '';
    if (name !== seen.at(-1)) seen.push(name);
  }
  expect(seen).toEqual(['December', '', 'December']);
  await page.mouse.down();
  await page.mouse.up();
  await expect(planner.currentMonth).toContainText('Dec');
});

test('the board by the tree opens the notices', async ({ planner, page }) => {
  await planner.open();
  await expect(page.locator('.pills .paper')).toHaveCount(1);
  const panel = page.locator('app-notices-panel');
  search: for (let y = 300; y < 560; y += 25) {
    for (let x = 600; x < 900; x += 25) {
      await page.mouse.click(x, y);
      await page.waitForTimeout(20);
      if (await panel.count()) break search;
      if (!(await planner.currentMonth.innerText()).includes('Year')) {
        await page.click('nav button:first-child');
      }
    }
  }
  await expect(panel).toBeVisible();
  await page.fill('#notice-text', 'Bins go out Tuesday night');
  await page.click('[aria-label="Paper 3"]');
  await page.click('#notice-important button');
  await page.click('text=Pin to the board');
  await expect(page.locator('.pills .paper')).toHaveCount(2);
  expect((await planner.saved())['notices'][0].text).toBe('Bins go out Tuesday night');
});
