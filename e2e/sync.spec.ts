import { Browser, Page } from '@playwright/test';
import { ChildProcess, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, Planner, SEED, test } from './planner';

const PORT = 4390;
const SERVER = `http://127.0.0.1:${PORT}`;
const PASSWORD = 'correct horse';

test.describe.configure({ mode: 'serial' });

let server: ChildProcess;
let data: string;
const ready = () =>
  fetch(`${SERVER}/api/planner/hello`).then(
    (r) => r.ok,
    () => false,
  );

test.beforeAll(async () => {
  data = mkdtempSync(join(tmpdir(), 'planner-sync-'));
  server = start();
  let ended = false;
  server.on('exit', () => (ended = true));
  while (!ended && !(await ready())) await new Promise((r) => setTimeout(r, 200));
  test.skip(ended, 'PocketBase is not installed');
});

test.afterAll(async () => {
  await stop();
  rmSync(data, { recursive: true, force: true, maxRetries: 5 });
});

function start(): ChildProcess {
  return spawn('node', ['tools/sync-server.mjs', '--http', `127.0.0.1:${PORT}`], {
    env: { ...process.env, PLANNER_DATA: data },
    stdio: ['pipe', 'ignore', 'inherit'],
  });
}

/** Closing its input is the way to stop it that works on every system. */
async function stop(): Promise<void> {
  if (server.exitCode !== null) return;
  const gone = new Promise((done) => server.once('exit', done));
  server.stdin!.end();
  await gone;
}

/** Each device has a browser of its own, and its own plans. */
async function device(browser: Browser, seed: object | null): Promise<Planner> {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const planner = new Planner(await context.newPage());
  await planner.open(seed as never);
  return planner;
}

async function signUp({ page }: Planner, email: string): Promise<void> {
  await page.click('[aria-label=More]');
  await page.click('[mat-menu-item]:has-text("Sync and share")');
  await page.fill('#sync-address', `127.0.0.1:${PORT}`);
  await page.fill('#sync-email', email);
  await page.fill('#sync-password', PASSWORD);
  await page.click('#sync-account button[type=submit]');
  await expect(page.locator('#sync-code')).toBeVisible();
}

const titles = async (planner: Planner) =>
  (await planner.saved())['plans'].map((p: { title: string }) => p.title).sort();
const upToDate = (page: Page) => expect(page.locator('.sync-state')).toContainText('up to date');
const close = (page: Page) => page.click('app-dialog-head [aria-label="Close"]');

async function add({ page }: Planner, text: string): Promise<void> {
  await page.fill('#quick-add', text);
  await page.keyboard.press('Enter');
}

test('two people share a calendar, also after being offline', async ({ browser }) => {
  const ada = await device(browser, SEED);
  await signUp(ada, 'ada@example.com');
  await ada.page.click('.join button:has-text("Start")');
  await upToDate(ada.page);
  const code = await ada.page.locator('.share-code code').innerText();
  await close(ada.page);

  const own = { version: 2, plans: [{ ...SEED['plans'][0], id: 'own', title: 'Secret' }] };
  const bo = await device(browser, own);
  await signUp(bo, 'bo@example.com');
  await bo.page.fill('#sync-code', 'wrong');
  bo.errors.length = 0;
  await bo.page.click('.join button:has-text("Join")');
  await expect(bo.page.locator('[role=alert]')).toContainText('No calendar has that code');
  await bo.page.fill('#sync-code', code);
  await bo.page.click('.join button:has-text("Join")');
  await upToDate(bo.page);
  await close(bo.page);
  const shared = ['Dentist', 'Lisbon', 'Mum’s birthday', 'Yoga'];
  await expect.poll(() => titles(bo)).toEqual(shared);

  // What one adds appears at the other, both ways.
  await add(bo, 'Cinema 5 May');
  await expect.poll(() => titles(ada)).toContain('Cinema');
  await add(ada, 'Picnic 6 May');
  await expect.poll(() => titles(bo)).toContain('Picnic');
  // Undoing takes back only what was done on this device.
  await ada.page.click('text=Undo');
  await expect.poll(() => titles(bo)).toEqual(['Cinema', ...shared]);

  // Offline, both go on, and meet again later.
  await stop();
  await add(ada, 'Museum 7 May');
  await add(bo, 'Beach 8 May');
  await expect.poll(() => titles(ada)).toContain('Museum');
  server = start();
  await expect.poll(ready).toBe(true);
  for (const one of [ada, bo]) {
    await one.page.evaluate(() => window.dispatchEvent(new Event('online')));
  }
  const all = ['Beach', 'Cinema', 'Dentist', 'Lisbon', 'Mum’s birthday', 'Museum', 'Yoga'];
  await expect.poll(() => titles(ada), { timeout: 30_000 }).toEqual(all);
  await expect.poll(() => titles(bo), { timeout: 30_000 }).toEqual(all);

  // It carries on after a reload.
  await ada.page.reload();
  await ada.ready();
  await add(bo, 'Theatre 9 May');
  await expect.poll(() => titles(ada)).toContain('Theatre');

  // Leaving brings back what had been put aside.
  await bo.page.click('[aria-label=More]');
  await bo.page.click('[mat-menu-item]:has-text("Our year")');
  await bo.page.click('text=Leave this calendar…');
  await bo.page.click('text=Yes, leave it');
  await expect.poll(() => titles(bo)).toEqual(['Secret']);
  await add(bo, 'Private 10 May');
  await ada.page.waitForTimeout(1500);
  expect(await titles(ada)).toEqual([...all, 'Theatre'].sort());
  await ada.page.context().close();
  await bo.page.context().close();
});

test('outsiders can neither read nor change a calendar', async () => {
  const ask = async (path: string, token = '', body?: object) => {
    const response = await fetch(`${SERVER}/api/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: token },
      body: body && JSON.stringify(body),
    });
    return { status: response.status, json: await response.json() };
  };
  const account = async (email: string) => {
    const fields = { email, password: PASSWORD, passwordConfirm: PASSWORD };
    await ask('collections/users/records', '', fields);
    const login = { identity: email, password: PASSWORD };
    return (await ask('collections/users/auth-with-password', '', login)).json.token as string;
  };
  const cy = await account('cy@example.com');
  const eve = await account('eve@example.com');
  const calendar = (await ask('planner/create', cy, { name: 'Private' })).json.id;
  const item = { id: 'a'.repeat(15), calendar, key: 'plan/x', data: { a: 1 } };
  expect((await ask('collections/items/records', cy, item)).status).toBe(200);

  for (const token of [eve, '']) {
    expect((await ask('collections/calendars/records', token)).json.items).toEqual([]);
    expect((await ask('collections/items/records', token)).json.items).toEqual([]);
    const intruder = { ...item, id: 'b'.repeat(15), key: 'plan/y' };
    expect((await ask('collections/items/records', token, intruder)).status).toBe(400);
    expect((await ask(`collections/items/records/${item.id}`, token)).status).toBe(404);
  }
  // Nor can a member move an item into a calendar they aren't in.
  const other = (await ask('planner/create', eve, { name: 'Eve’s' })).json.id;
  const url = `${SERVER}/api/collections/items/records/${item.id}`;
  const headers = { 'Content-Type': 'application/json', Authorization: cy };
  const move = { method: 'PATCH', headers, body: JSON.stringify({ calendar: other }) };
  expect((await fetch(url, move)).status).toBe(404);
  expect((await ask('planner/create', '', { name: 'Nobody’s' })).status).toBe(401);
  const list = await ask('collections/users/records', eve);
  expect(list.json.items).toHaveLength(1);
});

test('a busy calendar: many join at once, and a huge note holds nothing up', async ({
  browser,
}) => {
  const long = { ...SEED['plans'][0], id: 'long', title: 'Long', notes: 'x'.repeat(300_000) };
  const ada = await device(browser, { ...SEED, plans: [long, ...SEED['plans']] });
  await signUp(ada, 'ada2@example.com');
  await ada.page.click('.join button:has-text("Start")');
  await expect(ada.page.locator('.sync-state')).toContainText('except for what is too long');
  const code = await ada.page.locator('.share-code code').innerText();

  const post = async (path: string, body: object, token = '') => {
    const headers = { 'Content-Type': 'application/json', Authorization: token };
    const init = { method: 'POST', headers, body: JSON.stringify(body) };
    return (await fetch(`${SERVER}/api/${path}`, init)).json();
  };
  const tokens = await Promise.all(
    Array.from({ length: 12 }, async (_, i) => {
      const email = `guest${i}@example.com`;
      const fields = { email, password: PASSWORD, passwordConfirm: PASSWORD };
      await post('collections/users/records', fields);
      const login = { identity: email, password: PASSWORD };
      return (await post('collections/users/auth-with-password', login)).token as string;
    }),
  );
  await Promise.all(tokens.map((token) => post('planner/join', { code }, token)));
  for (const token of tokens) {
    const response = await fetch(`${SERVER}/api/collections/items/records`, {
      headers: { Authorization: token },
    });
    expect((await response.json()).items).toHaveLength(SEED['plans'].length + 3);
  }
  // The server refuses the long one, which the browser reports.
  expect(ada.errors.filter((e) => !/\b40[04]\b/.test(e))).toEqual([]);
  await ada.page.context().close();
});

test('a device with full storage deletes nothing from the calendar', async ({ browser }) => {
  const ada = await device(browser, SEED);
  await signUp(ada, 'ada3@example.com');
  await ada.page.click('.join button:has-text("Start")');
  await upToDate(ada.page);
  const code = await ada.page.locator('.share-code code').innerText();
  await close(ada.page);

  const bo = await device(browser, null);
  await signUp(bo, 'bo3@example.com');
  // Leaves room for the notes about syncing, but not for the plans.
  await bo.page.evaluate(() => {
    localStorage['year-planner/v1'] ??= '{"version":2,"plans":[],"notices":[]}';
    let size = 4_000_000;
    let ballast = '';
    for (; size >= 1; size = Math.floor(size / 2)) {
      try {
        localStorage['ballast'] = ballast + 'x'.repeat(size);
        ballast += 'x'.repeat(size);
      } catch {
        // Too much: try half of it.
      }
    }
    localStorage['ballast'] = ballast.slice(1100);
  });
  await bo.page.fill('#sync-code', code);
  await bo.page.click('.join button:has-text("Join")');
  await upToDate(bo.page);
  await bo.page.waitForTimeout(500);
  expect(await titles(bo)).toEqual([]);

  await bo.page.evaluate(() => localStorage.removeItem('ballast'));
  await bo.page.reload();
  await bo.ready();
  await bo.page.waitForTimeout(2500);
  expect(await titles(ada)).toHaveLength(SEED['plans'].length);
  expect(await titles(bo)).toHaveLength(SEED['plans'].length);

  // The same when its plans have got lost altogether.
  await bo.page.evaluate(() => localStorage.setItem('year-planner/v1', '{"broken'));
  await bo.page.reload();
  await bo.ready();
  await expect.poll(() => titles(bo)).toHaveLength(SEED['plans'].length);
  expect(await titles(ada)).toHaveLength(SEED['plans'].length);
  await ada.page.context().close();
  await bo.page.context().close();
});
