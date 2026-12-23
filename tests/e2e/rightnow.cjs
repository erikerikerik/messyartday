// T1.18 coordinator "Right now": only what needs the coordinator, with Call, They're here, No-show,
// Who's free and Help sent. node tests/e2e/rightnow.cjs   (BASE defaults to the local server)
const path = require('path');
const { chromium } = require('./signed-in.cjs');
const BASE = process.env.BASE || 'http://localhost:8765';
const OUT = path.join(__dirname, 'out');
const fail = (m) => { console.error('FAIL', m); process.exitCode = 1; };

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  const asRole = (role) => p.evaluate(async (r) => { const { api } = await import('/js/api.mock.js'); api.demo.viewAs(api.demo.viewers().find((v) => v.role === r).id); }, role);
  const asFamily = (name) => p.evaluate(async (n) => { const { api } = await import('/js/api.mock.js'); api.demo.viewAs(api.demo.viewers().find((v) => v.role === 'parent' && v.label.includes(n)).id); }, name);
  const setClock = (iso) => p.evaluate(async (t) => { const { api } = await import('/js/api.mock.js'); api.demo.setClock(t); }, iso);
  const at = async (iso) => { await setClock(iso); await p.goto(`${BASE}/board/#/now`); await p.reload(); await p.waitForTimeout(500); };
  const fire = (name) => p.locator('.fire', { has: p.locator('h2', { hasText: name }) });
  const text = (sel) => p.locator(sel).first().innerText().catch(() => '');

  await p.goto(`${BASE}/board/#/mine`); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(500);

  // Parents can't open it.
  await p.goto(`${BASE}/board/#/now`); await p.waitForTimeout(400);
  if (await p.locator('.rightnow').count()) fail('a parent could open Right now');
  if (await p.locator('nav a[href="#/now"]').count()) fail('parents should not see the Right now link');

  await asRole('admin');
  await at('2027-03-15T10:00:00-07:00');
  if (!/comes alive on event weekend/.test(await text('.rightnow'))) fail('before the weekend it should say when it comes alive');
  if (!await p.locator('nav a[href="#/now"]').count()) fail('coordinator should see the Right now link');

  // 10:05: the Ashbury morning shift started 5 minutes ago, so nobody there counts as missing yet.
  await at('2027-04-18T10:05:00-07:00');
  if (await fire('Info Table').count()) fail('10:05: Info Table flagged inside the 10-minute grace');

  // 10:45: two people haven't checked in, one station reported short, eight open spots nobody signed up for.
  await at('2027-04-18T10:45:00-07:00');
  if (!/20 of 22 people checked in/.test(await text('.rn-summary'))) fail(`summary wrong: ${await text('.rn-summary')}`);
  for (const n of ['Car Drawing', 'Info Table', 'Quest for Mess']) if (!await fire(n).count()) fail(`10:45: ${n} should need the coordinator`);
  if (await p.locator('.fire').count() !== 3) fail(`10:45: expected 3 cards, got ${await p.locator('.fire').count()}`);
  if (!/Otter family/.test(await fire('Info Table').innerText())) fail('Info Table should name who is missing');
  if (!await fire('Info Table').locator('a[href^="tel:"]').count()) fail('missing person needs a Call link');
  if (!/said they’re short at 10:20 am/.test(await fire('Quest for Mess').innerText())) fail('report line missing');
  if (!/\(8\)/.test(await text('.gaps h2'))) fail(`open spots line wrong: ${await text('.gaps h2')}`);
  if (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) > 0) fail('Right now scrolls sideways at 390');
  await p.screenshot({ path: path.join(OUT, 'rightnow-390.png'), fullPage: true });

  // They're here (the iPad path): the card goes away and the family's own card shows it.
  await fire('Info Table').locator('button', { hasText: 'They’re here' }).tap(); await p.waitForTimeout(500);
  if (await fire('Info Table').count()) fail('Info Table still flagged after They\'re here');

  // No-show: asks first, opens the spot, keeps who was assigned, tells the family.
  await fire('Car Drawing').locator('button', { hasText: 'No-show' }).tap(); await p.waitForTimeout(300);
  if (!await p.locator('dialog[open]').count()) fail('No-show should ask first');
  await p.locator('dialog[open] button', { hasText: 'Not here' }).tap(); await p.waitForTimeout(500);
  if (!/Was: the Llama family/.test(await fire('Car Drawing').innerText())) fail('no-show spot should keep who was assigned');
  if (!await fire('Car Drawing').locator('a', { hasText: 'Fill on the board' }).count()) fail('opened spot needs a way to fill it');

  // Who's free: people already on site first.
  await fire('Car Drawing').locator('button', { hasText: 'Who’s free' }).tap(); await p.waitForTimeout(400);
  const first = await text('dialog[open] .free-list li');
  if (!/On site since/.test(first)) fail(`Who's free should list on-site families first: ${first}`);
  await p.locator('dialog[open] button', { hasText: 'Close' }).tap(); await p.waitForTimeout(300);

  // Help sent clears the report.
  await fire('Quest for Mess').locator('button', { hasText: 'Help sent' }).tap(); await p.waitForTimeout(500);
  if (await fire('Quest for Mess').count()) fail('report still shown after Help sent');

  const log = await p.evaluate(() => JSON.parse(localStorage.getItem('mad-demo-v2')).audit.slice(0, 10).map((a) => a.action));
  for (const a of ['check_in', 'no_show', 'short_resolved']) if (!log.includes(a)) fail(`Activity missing ${a}`);

  // The families see it.
  await asFamily('Otter'); await p.goto(`${BASE}/board/#/mine`); await p.reload(); await p.waitForTimeout(500);
  if (!/Checked in at 10:45 am/.test(await text('.now-card'))) fail('Otter card should show the coordinator check-in');
  await asFamily('Llama'); await p.goto(`${BASE}/board/#/mine`); await p.reload(); await p.waitForTimeout(500);
  if (!/marked you as not here/.test(await text('.today'))) fail('Llama family should be told about the no-show');

  // Evening: nothing on.
  await asRole('admin');
  await at('2027-04-18T19:00:00-07:00');
  if (!/All stations covered/.test(await text('.all-clear'))) fail('evening should be all clear');

  if (errs.length) fail(`page errors: ${errs.join(' | ')}`);
  await b.close();
  console.log(process.exitCode ? 'rightnow: FAILED' : 'rightnow: ok');
})();
