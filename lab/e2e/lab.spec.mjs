// The lab in a real browser: every view renders without errors, the story teaches by doing, the live run can be
// steered mid-run, and a session saved in the page replays identically in the page and in the headless CLI.
import { test, expect } from '@playwright/test';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const LAB = JSON.parse(readFileSync(new URL('../../guide/lab-data.json', import.meta.url), 'utf8'));
const CLI = fileURLToPath(new URL('../cli/peaklab.mjs', import.meta.url));
const VIEWS = ['overview', 'kitchen', 'lab', 'experiments', 'notes'];
const IGNORED = /THREE\.Clock: This module has been deprecated/;

// Every test fails on an uncaught page error or a console error.
const pageErrors = new Map();  // test id -> errors seen in its page
test.beforeEach(async ({ page }, info) => {
  const errs = [];
  pageErrors.set(info.testId, errs);
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !IGNORED.test(m.text())) errs.push('console: ' + m.text()); });
});
test.afterEach(async ({}, info) => { expect(pageErrors.get(info.testId), 'errors in the page').toEqual([]); });

const status = page => page.locator('.statusbar .state');
async function smallSession(page) {
  // layered-n24-skewed-t00: 24 ops, best heuristic 174, optimum 146; the pilot budget for 24 ops is 10,000
  await page.goto('/#lab');
  await expect(status(page)).toBeVisible();
  await page.locator('#fam').selectOption('layered');
  await page.locator('#n').selectOption('24');
  await page.locator('#dist').selectOption('skewed');
  await page.locator('#tag').selectOption('t00');
  await expect(page.locator('#budget')).toHaveValue('10000');
  await expect(page.locator('.rack .facts')).toContainText('146 (recorded)');
}
const finished = page => expect(status(page)).toContainText('Finished', { timeout: 90_000 });
async function exportSession(page) {
  await page.getByRole('button', { name: 'Save session…' }).click();
  const box = page.locator('#sess-out');
  await expect(box).toBeVisible();
  return JSON.parse(await box.inputValue());
}
const core = rs => rs.map(r => [r.method, r.graph, r.seed, r.best, r.evaluations, r.evalsAtBest, JSON.stringify(r.trace)].join('|'));

test('shell: every view opens by link and by key, with one h1 and no errors', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Peak Memory Map');
  for (const [i, v] of VIEWS.entries()) {
    await page.locator('nav.views a').nth(i).click();
    await expect(page).toHaveURL(new RegExp('#' + v + '$'));
    await expect(page.locator('nav.views a[aria-current="page"]')).toHaveAttribute('href', '#' + v);
    await expect(page.locator('h1')).toHaveCount(1);
  }
  await page.locator('body').press('1');
  await expect(page).toHaveURL(/#overview$/);
  await page.locator('body').press('4');
  await expect(page).toHaveURL(/#experiments$/);
  await page.goto('/#no-such-view');
  await expect(page.locator('h1')).toContainText('Same recipe');
});

test('brief: the evidence board shows the recorded verdicts and opens graph by graph', async ({ page }) => {
  await page.goto('/#overview');
  const word = { keep: 'Kept', drop: 'Dropped', inconclusive: 'Open', 'not scored': 'Not scored' };
  for (const c of LAB.D.contrasts) await expect(page.locator(`.idea[data-idea="${c.id}"] .stamp`)).toHaveText(word[c.decision]);
  await page.locator('.idea[data-idea="C1"]').getByRole('button', { name: 'Show graphs' }).click();
  const drill = page.locator('.drill');
  await expect(drill).toBeVisible();
  await expect(drill.locator('svg circle')).toHaveCount(2 * LAB.D.contrasts.find(c => c.id === 'C1').n);  // a dot and its hit area per graph
  const slider = page.locator('#verdict-budget');
  await slider.focus();
  await slider.press('Home');
  await expect(page.locator('.controls')).toContainText('exploratory');
});

test('learn: the story steps by key and checks the two tasks done by hand', async ({ page }) => {
  await page.goto('/#kitchen');
  await expect(page.locator('.frame-no')).toHaveText('Step 1 of 9');
  await page.locator('body').press('ArrowRight');
  await expect(page.locator('.frame-no')).toHaveText('Step 2 of 9');
  await page.getByRole('button', { name: /^Step 5:/ }).click();
  await expect(page.locator('.beats h2')).toHaveText('Walk an order yourself');
  for (const op of ['In', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'Mix']) await page.locator('.story').locator(`button[data-op="${op}"]`).click();
  await expect(page.locator('.story .msg')).toContainText('Peak 13');
  await expect(page.locator('.task')).toHaveClass(/done/);
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('.beats h2')).toHaveText('Lower the ceiling');
  const lim = page.locator('#limit-story');
  await lim.focus();
  await lim.press('Home');
  await expect(page.locator('.story .msg')).toContainText('No order');
  await lim.press('ArrowRight');
  await lim.press('ArrowRight');
  await expect(page.locator('.story .msg')).toContainText('2 of 90 orders');
  await expect(page.locator('.task')).toHaveClass(/done/);
  await page.getByRole('button', { name: /^Step 9:/ }).click();
  await expect(page.locator('.bigline')).toContainText('2 of 3 tasks solved');
  // the sandbox: a bigger bowl changes the model, and the numbers follow
  await page.getByRole('button', { name: 'bigger bowl for A2' }).click();
  await expect(page.locator('.kitchen')).toContainText('You changed the recipe');
  await page.getByRole('button', { name: 'Back to the thesis recipe' }).click();
  await expect(page.locator('.kitchen')).toContainText('These are the thesis numbers');
});

test('run: the default race starts by itself and the header shows it on every view', async ({ page }) => {
  await page.goto('/#lab');
  await expect(status(page)).toContainText(/Running|Finished/);
  await expect(page.locator('.mstrip')).toHaveCount(8);
  await page.locator('nav.views a[href="#overview"]').click();
  await expect(page.locator('.runchip')).toBeVisible();
  await page.locator('.runchip').click();
  await expect(page).toHaveURL(/#lab$/);
  await finished(page);
  await expect(page.locator('.runchip')).toContainText('Run finished');
});

test('run: live settings steer the run, a restart leaves a ghost, and the session replays identically in page and CLI', async ({ page }) => {
  await smallSession(page);
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(status(page)).toContainText('Paused');
  // a live setting (GA mutation rate): applies to the running runs, logged with the evaluation it hit
  const ga = page.locator('.mstrip[data-method="ga_ppx_p32"]');
  await ga.getByRole('button', { name: /^Settings of/ }).click();
  const pm = page.locator('#p-ga_ppx_p32-pm');
  await pm.focus();
  await pm.press('Home');
  await expect(page.locator('.log')).toContainText('ga_ppx_p32: pm 0.5 → 0');
  await expect(ga.locator('.tag.live').first()).toBeVisible();
  // a restart setting (BRKGA population): the method reruns, and its old curve stays as a ghost
  const br = page.locator('.mstrip[data-method="brkga_p32"]');
  await br.getByRole('button', { name: /^Settings of/ }).click();
  const pop = page.locator('#p-brkga_p32-pop');
  await pop.focus();
  await pop.press('PageDown');
  await expect(page.locator('.log')).toContainText(/brkga_p32: pop 32 → \d+ \(method re-runs\)/);
  // a copy of a method to compare settings side by side
  await ga.getByRole('button', { name: /^Add a copy/ }).click();
  await expect(page.locator('.mstrip')).toHaveCount(9);
  await page.getByRole('button', { name: 'Resume' }).click();
  await finished(page);
  await expect(page.locator('svg rect[transform^="rotate(45"]').first()).toBeVisible();  // the ◆ of the live change
  await expect(page.locator('.legend')).toContainText('(before)');

  const first = await exportSession(page);
  expect(first.changes.length).toBeGreaterThan(0);
  expect(first.results.length).toBe(9 * 3);
  // the headless runner replays it run for run
  const dir = mkdtempSync(join(tmpdir(), 'lab-e2e-'));
  try {
    const file = join(dir, 'session.json');
    writeFileSync(file, JSON.stringify(first));
    const r = spawnSync(process.execPath, [CLI, 'run', '--session', file, '--check', '--quiet'], { encoding: 'utf8' });
    expect(r.stderr).toBe('');
    expect(r.stdout).toContain(`check passed: all ${first.results.length} runs equal`);
    expect(r.status).toBe(0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  // and the page replays it too
  await page.locator('#sess-paste').fill(JSON.stringify(first));
  await page.getByRole('button', { name: 'Replay pasted session' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Loaded:' })).toBeVisible();
  await finished(page);
  const again = await exportSession(page);
  expect(core(again.results)).toEqual(core(first.results));
});

test('run: comparison of two methods uses the pilot rule, and Space pauses', async ({ page }) => {
  await smallSession(page);
  await finished(page);
  await page.locator('#cmp-a').selectOption('beam_search');
  await page.locator('#cmp-b').selectOption('random_search');
  await expect(page.locator('#cmp-t').locator('xpath=ancestor::section[1]').locator('.stamp')).toBeVisible();
  await page.locator('#budget').selectOption('250000');  // a long run, so there is time to pause it
  await expect(status(page)).toContainText('Running');
  await page.locator('body').press(' ');
  await expect(status(page)).toContainText('Paused');
  await page.locator('body').press(' ');
  await expect(status(page)).toContainText(/Running|Finished/);
});

test('run: without Web Workers the same engine runs on the page and finishes', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(() => { Object.defineProperty(window, 'Worker', { value: undefined, configurable: true }); });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://localhost:4174/#lab');
  await expect(page.locator('.banner.info')).toContainText('may not start background threads');
  await page.locator('#n').selectOption('24');
  await finished(page);
  expect(errors).toEqual([]);
  await context.close();
});

const WORD = { keep: 'Kept', drop: 'Dropped', inconclusive: 'Open', 'not scored': 'Not scored' };

test('evidence: the map opens an experiment by its card, and an unknown address falls back to the map', async ({ page }) => {
  await page.goto('/#experiments');
  await page.locator('a.stretch[href="#experiments/c1"]').click();
  await expect(page).toHaveURL(/#experiments\/c1$/);
  await expect(page.locator('h1')).toBeFocused();
  await expect(page.locator('.ev-head .eid')).toHaveText('C1 · E2');
  await expect(page.locator('.ev-head .stamp')).toHaveText(WORD[LAB.D.contrasts.find(c => c.id === 'C1').decision]);
  await page.getByRole('link', { name: 'All experiments' }).click();
  await expect(page).toHaveURL(/#experiments$/);
  await page.goto('/#experiments/nope');
  await expect(page.locator('.notice')).toContainText('There is no experiment called “nope”');
  await expect(page.locator('h1')).toHaveCount(1);
  await page.goto('/');
  await page.goto('/#experiments/%E0%A4%A');  // a broken escape, as from a cut-off link, on a fresh load
  await page.reload();
  await expect(page.locator('.notice')).toContainText('There is no experiment called');
});

test('evidence: coming back from a page (Esc or Back) returns the reader to its card on the map', async ({ page }) => {
  await page.goto('/#experiments');
  const card = page.locator('a.stretch[href="#experiments/arena"]');  // the last card, far down the map
  await card.scrollIntoViewIfNeeded();
  await card.click();
  await expect(page).toHaveURL(/#experiments\/arena$/);
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/#experiments$/);
  await expect(card).toBeFocused();
  await expect(card).toBeInViewport();
  await card.click();
  await expect(page).toHaveURL(/#experiments\/arena$/);
  await page.goBack();
  await expect(card).toBeFocused();
  await expect(card).toBeInViewport();
});

test('evidence: arrow keys step between experiments, Esc returns to the map, a command box keeps its arrows', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#experiments/c1');
  await expect(page.locator('h1')).toBeFocused();
  const next = await page.locator('.ev-prevnext a[rel="next"]').getAttribute('href');
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(new RegExp(next + '$'));
  await page.keyboard.press('ArrowLeft');
  await expect(page).toHaveURL(/#experiments\/c1$/);
  const box = page.locator('.cmd pre').first();
  await box.focus();
  expect(await box.evaluate(el => el.scrollWidth > el.clientWidth), 'the command overflows its box').toBe(true);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => box.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
  await expect(page).toHaveURL(/#experiments\/c1$/);
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/#experiments$/);
});

test('evidence: size and budget re-cut the charts of a page; comparator and planner answer on the tools page', async ({ page }) => {
  await page.goto('/#experiments/e3');
  await page.locator('#e3-n-24').click();
  const ladder = page.locator('figure', { hasText: 'Baseline ladder, 24 operations' });
  await expect(ladder).toBeVisible();
  await ladder.getByRole('button', { name: 'Show table' }).click();
  await expect(ladder.locator('table')).toBeVisible();
  const bar = page.locator('.budgetbar').first(), slider = page.locator('#e3-budget');
  await bar.getByRole('button', { name: /the budget/ }).click();
  await expect(bar.locator('button[aria-pressed="true"]')).toHaveText(/Pause/);
  await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(0);  // playing: the budget has moved on
  await slider.focus();
  await slider.press('Home');  // moving the slider stops the playback
  await expect(bar.locator('button[aria-pressed="true"]')).toHaveCount(0);
  await page.waitForTimeout(1000);
  await expect(slider).toHaveValue('0');
  await page.goto('/#experiments/tools');
  await page.locator('#cmp-exp').selectOption('e3');
  await expect(page.locator('#compare .stamp')).toBeVisible();
  const n80 = Number((await page.locator('[data-testid="plan-n"]').innerText()).match(/[\d,]+/)[0].replace(/,/g, ''));
  await page.locator('#plan-p-0\\.9').click();
  await expect.poll(async () => Number((await page.locator('[data-testid="plan-n"]').innerText()).match(/[\d,]+/)[0].replace(/,/g, ''))).toBeGreaterThan(n80);
});

test('evidence: a replay asks before it replaces the race of the Run view, then runs beside the record', async ({ page }) => {
  await page.goto('/#lab');
  await expect(status(page)).toContainText(/Running|Finished/);
  await page.locator('nav.views a[href="#experiments"]').click();
  await page.locator('a.stretch[href="#experiments/c1"]').click();
  const run = page.getByRole('button', { name: 'Run it in this browser' }), ask = page.getByRole('alertdialog');
  await run.click();
  await expect(ask).toContainText('a race you started in the Run view');
  await ask.getByRole('button', { name: 'Keep it' }).click();
  await expect(ask).toHaveCount(0);
  await expect(page.locator('.replicate .live')).toHaveCount(0);
  await run.click();
  await ask.getByRole('button', { name: 'Replace it and run' }).click();
  await expect(page.locator('.replicate .live-state')).toContainText(/Running|Finished/);
  const seeds = Number(LAB.D.tiers.find(t => Number(t.n) === 50).runs_per_instance);
  await expect(page.locator('.replicate table.cmp')).toContainText(`Recorded (C++), ${seeds} seeds`);
  await expect(page.locator('.replicate table.cmp')).toContainText('Live (this browser), 3 seeds');
});

test('evidence: without WebGL the 3D views fall back to their charts, tables and numbers', async ({ playwright }) => {
  const browser = await playwright.chromium.launch({ channel: 'msedge', args: ['--disable-webgl', '--disable-3d-apis'] });
  const page = await browser.newPage({ baseURL: 'http://localhost:4174' }), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto('/#experiments/e1');
  expect(await page.evaluate(() => !!document.createElement('canvas').getContext('webgl'))).toBe(false);
  const wall = page.locator('figure', { hasText: 'Work of the exact solver' });
  await expect(wall.locator('svg').first()).toBeVisible();
  await expect(wall.getByRole('button', { name: 'Show in 3D' })).toHaveCount(0);
  await wall.getByRole('button', { name: 'Show table' }).click();
  await expect(wall.locator('table')).toBeVisible();
  await page.goto('/#experiments/c2');
  await expect(page.locator('.stage-fallback').first()).toBeVisible();
  await expect(page.locator('.pathkeys')).toContainText('child: peak');
  await expect(page.locator('canvas')).toHaveCount(0);
  expect(errs).toEqual([]);
  await browser.close();
});

test('method: the headless commands are listed with copy buttons', async ({ page }) => {
  await page.goto('/#notes');
  await expect(page.locator('code', { hasText: 'node cli/peaklab.mjs run --session session.json --check' })).toBeVisible();
  expect(await page.locator('.codebox button').count()).toBeGreaterThanOrEqual(6);
});

// Every card of the evidence map, as routes ("experiments/c1", ...), plus the tools page.
const entryRoutes = async page => {
  await page.goto('http://localhost:4174/#experiments');  // absolute: a page of browser.newContext() has no baseURL
  const routes = await page.locator('a.stretch').evaluateAll(as => as.map(a => a.getAttribute('href').slice(1)));
  expect(routes.length).toBeGreaterThan(10);
  return [...routes, 'experiments/tools'];
};

test('accessibility smoke: every control has a name and every graphic a label, on every view and experiment page', async ({ page }) => {
  for (const v of [...VIEWS, ...await entryRoutes(page)]) {
    await page.goto('/#' + v);
    await page.waitForTimeout(v === 'lab' ? 2500 : 800);
    const bad = await page.evaluate(() => {
      const named = el => (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || (el.labels && [...el.labels].map(l => l.textContent).join('')) || el.getAttribute('placeholder') || '').trim();
      const ctl = [...document.querySelectorAll('button, a[href], input, select, textarea')].filter(el => el.getClientRects().length && !named(el)).map(el => el.outerHTML.slice(0, 100));
      const img = [...document.querySelectorAll('[role="img"]')].filter(el => !(el.getAttribute('aria-label') || '').trim()).map(el => el.outerHTML.slice(0, 100));
      return [...ctl, ...img];
    });
    expect(bad, v).toEqual([]);
  }
});

test('phone width: no view and no experiment page scrolls sideways', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await context.newPage();
  for (const v of [...VIEWS, ...await entryRoutes(page)]) {
    await page.goto('http://localhost:4174/#' + v);
    await page.waitForTimeout(v === 'lab' ? 2500 : 800);
    const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    expect(sw, v).toBeLessThanOrEqual(iw);
  }
  await context.close();
});

test('dark theme: tokens switch with the system setting and with data-theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/#overview');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(11, 20, 23)');
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(237, 241, 241)');
});
