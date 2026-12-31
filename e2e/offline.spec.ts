import { ChildProcess, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from './planner';

// The development server has no offline copy, so this needs the built app: npm run build:app
const PORT = 4391;
const APP = `http://127.0.0.1:${PORT}/`;

let server: ChildProcess;
let data: string;

test.beforeAll(async () => {
  test.skip(!existsSync('dist/app/browser/ngsw.json'), 'The app has not been built');
  data = mkdtempSync(join(tmpdir(), 'planner-offline-'));
  server = spawn('node', ['tools/sync-server.mjs', '--http', `127.0.0.1:${PORT}`], {
    env: { ...process.env, PLANNER_DATA: data },
    stdio: ['pipe', 'ignore', 'inherit'],
  });
  let ended = false;
  server.on('exit', () => (ended = true));
  const up = () =>
    fetch(APP)
      .then((r) => r.ok)
      .catch(() => false);
  while (!ended && !(await up())) await new Promise((r) => setTimeout(r, 200));
  test.skip(ended, 'PocketBase is not installed');
});

test.afterAll(async () => {
  if (!server) return;
  const gone = new Promise((done) => server.once('exit', done));
  server.stdin!.end();
  if (server.exitCode === null) await gone;
  rmSync(data, { recursive: true, force: true, maxRetries: 5 });
});

test('the built app opens and works without a connection', async ({ page, planner, context }) => {
  await planner.open(null, APP);
  // The sync server that serves the page is the one it offers.
  await page.click('[aria-label=More]');
  await page.click('[mat-menu-item]:has-text("Sync and share")');
  await expect(page.locator('#sync-address')).toHaveValue(APP.slice(0, -1));
  await page.click('app-dialog-head [aria-label="Close"]');

  // Everything has been put away once the last of these is there.
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const names = (await caches.keys()).filter((n) => n.includes('assets:app:cache'));
          const held = await Promise.all(names.map(async (n) => (await caches.open(n)).keys()));
          return held.flat().some((r) => r.url.includes('world.glb'));
        }),
      { timeout: 30_000 },
    )
    .toBe(true);
  await page.waitForTimeout(1500);
  await context.setOffline(true);
  await page.reload();
  await planner.ready();
  await page.fill('#quick-add', 'Picnic tomorrow');
  await page.keyboard.press('Enter');
  await planner.expectPlan('Picnic', { start: '2026-12-31' });
});
