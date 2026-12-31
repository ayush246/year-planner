import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Page } from '@playwright/test';
import { expect, test } from './planner';

const AXE = readFileSync(createRequire(__filename).resolve('axe-core/axe.min.js'), 'utf8');

/** What axe finds wrong, as one line for each place. */
async function faults(page: Page): Promise<string[]> {
  await page.evaluate(AXE);
  return page.evaluate(async () => {
    const { axe } = window as unknown as { axe: typeof import('axe-core') };
    const { violations } = await axe.run(document);
    return violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`));
  });
}

const SCREENS: Record<string, string[]> = {
  'the year': [],
  'a day': ['t'],
  'all plans': ['l'],
  notices: ['b'],
  reminders: ['a'],
  themes: ['c'],
  'the timeline': ['2'],
  'the dashboard': ['3'],
  'the date picker': ['g'],
  shortcuts: ['?'],
  commands: ['Control+k'],
};

for (const light of ['day', 'night']) {
  test(`screen readers and tired eyes can use every screen by ${light}`, async ({
    planner,
    page,
  }) => {
    await planner.open('samples');
    if (light === 'night') await page.click('[aria-label="Switch to night"]');
    for (const [name, keys] of Object.entries(SCREENS)) {
      await planner.press(...keys);
      // Nothing is half faded in any more.
      await page.waitForTimeout(500);
      expect.soft(await faults(page), name).toEqual([]);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
      const close = page.locator('[aria-label="Close panel"]');
      if (await close.count()) await close.click();
      await planner.press('1');
    }
    await planner.menu('Settings');
    for (const section of ['general', 'media', 'files']) {
      await page.click(`#settings-${section}`);
      await page.waitForTimeout(400);
      expect.soft(await faults(page), section).toEqual([]);
    }
  });
}
