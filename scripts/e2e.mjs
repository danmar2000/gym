// End-to-end smoke test against a running server. Usage:
//   CHROME=/path/to/chrome URL=http://localhost:8099 PASSWORD=... SHOTS=dir node scripts/e2e.mjs
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const { URL: BASE = 'http://localhost:8099', PASSWORD, SHOTS = '.', CHROME } = process.env;
const browser = await chromium.launch({ executablePath: CHROME });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
page.on('pageerror', (e) => { console.error('PAGE ERROR', e); process.exitCode = 1; });
page.on('dialog', (d) => d.accept());
const shot = (n) => page.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true });
const text = () => page.locator('body').innerText();
const step = (m) => console.log('•', m);

await page.goto(BASE);
if (PASSWORD) {
  step('login');
  await page.getByPlaceholder('Password').fill('wrong-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByText('Wrong password').waitFor();
  await page.getByPlaceholder('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

step('onboarding');
await page.getByText('Strength Coach').first().waitFor();
await page.getByPlaceholder('80').fill('82');
await shot('01-onboarding');
await page.getByRole('button', { name: 'Continue' }).click();
// One recent set per main lift; everything else is derived. 82.5x5 -> Push A bench starts at 80 kg.
const R = { 'Bench Press': [82.5, 5], 'Overhead Press': [50, 5], 'Squat': [100, 5] };
for (const [k, [w, r]] of Object.entries(R)) {
  await page.getByLabel(`${k} weight`).fill(String(w));
  await page.getByLabel(`${k} reps`).fill(String(r));
}
await page.getByText(/Show the starting weights/).click();
await shot('02-weights');
await page.getByRole('button', { name: 'Continue' }).click();
await page.getByLabel('goal bench').click();
await shot('03-goals');
await page.getByRole('button', { name: 'Start training' }).click();

step('today');
await page.getByRole('heading', { name: 'Push A' }).waitFor();
let t = await text();
assert.match(t, /80 kg/);
assert.match(t, /Estimated from your Bench Press/);
await shot('04-today');

step('workout: 4x6 bench, partial OHP, skip laterals');
await page.getByRole('button', { name: /Start workout/ }).click();
for (let i = 0; i < 4; i++) {
  // each set pre-fills the target (4 reps); bump to 6
  await page.getByLabel('increase Reps').click();
  await page.getByLabel('increase Reps').click();
  if (i === 1) await page.getByRole('button', { name: '2', exact: true }).click(); // RIR 2
  await page.getByRole('button', { name: new RegExp(`Log set ${i + 1}`) }).click();
  if (i === 0) await shot('05-logging');
}
t = await text();
assert.match(t, /rest/i);
await shot('06-bench-done');
await page.getByRole('button', { name: /Next: Overhead Press/ }).click();
await page.getByRole('button', { name: /Log set 1/ }).click();
await page.getByRole('button', { name: /Log set 2/ }).click();
await page.getByRole('button', { name: 'Finish', exact: true }).click();
await shot('07-finish-sheet');
await page.getByRole('button', { name: 'Finish & save' }).click();

step('summary');
await page.getByText('Workout done').waitFor();
t = await text();
assert.match(t, /82\.5 kg/, 'next Push A bench should be 82.5');
assert.match(t, /You completed all 4 sets of 6 reps at 80 kg in your previous Push A workout/);
assert.match(t, /Up next: Pull A/);
await shot('08-summary');
await page.getByRole('button', { name: 'Done' }).click();

step('reload persists');
await page.reload();
await page.getByRole('heading', { name: 'Pull A' }).waitFor();
await shot('09-today-pullA');

step('progress');
await page.getByRole('button', { name: 'Progress' }).click();
await page.getByText('Workouts this week').waitFor();
await page.getByText(/Bench Press · 100 kg × 1/).click();
await shot('10-progress');

step('history edit changes recommendation');
await page.getByRole('button', { name: 'History' }).click();
await page.getByText('Push A').first().click();
const reps = page.getByLabel('reps');
await reps.nth(3).fill('5'); // last bench set 6 -> 5
await shot('11-history-edit');
await page.getByRole('button', { name: /History/ }).first().click();
await page.getByRole('button', { name: 'Settings' }).click();
await page.getByText('Working weights').click();
await page.getByText('Heavy and volume days').waitFor();
await shot('12-working-weights');
t = (await text()).toUpperCase();
const pushA = t.slice(t.indexOf('PUSH A'), t.indexOf('PULL A'));
assert.match(pushA, /BENCH PRESS[\s\S]*?80 KG/, 'after edit bench should hold at 80');

step('server has the data');
const st = await page.evaluate(async () => (await fetch('api/state')).json());
assert.ok(st.state.workouts.length === 1, 'server state has 1 workout');

step('fresh device pulls from server');
const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
const p2 = await ctx2.newPage();
await p2.goto(BASE);
if (PASSWORD) {
  await p2.getByPlaceholder('Password').fill(PASSWORD);
  await p2.getByRole('button', { name: 'Sign in' }).click();
}
await p2.getByRole('heading', { name: 'Pull A' }).waitFor();

await browser.close();
console.log(process.exitCode ? 'FAILED' : 'E2E OK');
