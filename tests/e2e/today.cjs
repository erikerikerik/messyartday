// T1.17 event-day phone card: NOW / NEXT, "I'm here", "We're short here", and the normal page one tap away.
// node tests/e2e/today.cjs   (BASE defaults to the local server)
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
  const at = async (iso, hash = '#/mine') => {
    await p.evaluate(async (t) => { const { api } = await import('/js/api.mock.js'); api.demo.setClock(t); }, iso);
    await p.goto(`${BASE}/board/${hash}`); await p.reload(); await p.waitForTimeout(500);
  };
  const text = (sel) => p.locator(sel).first().innerText().catch(() => '');
  const count = (sel) => p.locator(sel).count();

  await p.goto(`${BASE}/board/#/mine`); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(500);

  // Before the event weekend: the normal My shifts page.
  if (await count('.today')) fail('Mar 15 should show the normal page');
  if (!await count('.ack')) fail('Mar 15 should show the check-off box');

  // Sam Otter (default viewer): Info Table 10 am–1 pm, Cleanup crew 3:30–6:30 pm.
  await at('2027-04-18T10:45:00-07:00');
  if (!await count('.today')) fail('event day did not open the event-day card');
  if (await count('.ack, .request, .grid2')) fail('event-day card should show nothing else');
  const now = await text('.now-card');
  if (!/Info Table/.test(now) || !/until 1 pm/.test(now) || !/2 hr 15 min left/.test(now)) fail(`NOW card wrong: ${now}`);
  if (!/Ashbury/.test(now)) fail('NOW card missing where');
  const pct = await p.locator('.time-bar').getAttribute('aria-valuenow');
  if (pct !== '25') fail(`time bar at ${pct}%, expected 25`);
  const next = await text('.next-card');
  if (!/Cleanup crew/.test(next) || !/in 4 hr 45 min/.test(next)) fail(`NEXT card wrong: ${next}`);
  const btn = await p.locator('.now-card .big-btn').boundingBox();
  if (!btn || btn.height < 56) fail('"I\'m here" button is too small for a thumb');
  const scroll = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (scroll > 0) fail(`event-day card scrolls sideways by ${scroll}px at 390`);
  await p.screenshot({ path: path.join(OUT, 'today-now-390.png'), fullPage: true });

  // I'm here.
  await p.locator('.now-card .big-btn').tap(); await p.waitForTimeout(500);
  if (!/Checked in at 10:45 am/.test(await text('.now-card .checked-in'))) fail('check-in not shown');
  // We're short here: confirm first, then the card says the coordinator was told.
  await p.locator('.now-card .btn.light').tap(); await p.waitForTimeout(300);
  if (!await count('dialog[open]')) fail('"We\'re short" should ask first');
  await p.locator('dialog[open] button', { hasText: 'Yes, we’re short' }).tap(); await p.waitForTimeout(500);
  if (!/Coordinator told at 10:45 am/.test(await text('.now-card .short-told'))) fail('short report not shown');
  const log = await p.evaluate(() => JSON.parse(localStorage.getItem('mad-demo-v2')).audit.slice(0, 10).map((a) => a.action));
  if (!log.includes('check_in') || !log.includes('short_report')) fail(`Activity missing check-in or short report: ${log}`);

  // Ending soon.
  await at('2027-04-18T12:50:00-07:00');
  if (!await count('.now-card.ending')) fail('12:50 should mark the shift ending');
  if (!/10 min left/.test(await text('.now-card'))) fail('12:50 should say 10 min left');
  if (!/Checked in/.test(await text('.now-card'))) fail('check-in lost later the same shift');

  // Between shifts, next one starting soon: check-in opens 30 min before.
  await at('2027-04-18T15:20:00-07:00');
  if (await count('.now-card')) fail('3:20 pm: no shift should be on');
  if (!await count('.next-card.soon')) fail('3:20 pm: next shift should be starting soon');
  if (!/in 10 min/.test(await text('.next-card'))) fail('3:20 pm: should say in 10 min');
  if (!await count('.next-card .big-btn')) fail('3:20 pm: "I\'m here" should be open');
  await p.screenshot({ path: path.join(OUT, 'today-next-390.png'), fullPage: true });

  // Check-in too early is refused by the server.
  const early = await p.evaluate(async () => {
    const { api } = await import('/js/api.mock.js');
    api.demo.setClock('2027-04-18T14:00:00-07:00');
    const c = (await api.myCards()).find((x) => x.station?.name === 'Cleanup crew');
    try { await api.checkIn(c.id); return 'allowed'; } catch (e) { return e.message; }
  });
  if (!/opens 30 minutes/.test(early)) fail(`early check-in not refused: ${early}`);

  // After the last shift.
  await at('2027-04-18T19:00:00-07:00');
  if (!/All done/.test(await text('.today'))) fail('after the last shift should say All done');

  // The day before (Saturday setup day), Sam has nothing: say so and show Sunday.
  await at('2027-04-17T10:00:00-07:00');
  if (!/No shift right now/.test(await text('.today'))) fail('Saturday: should say no shift right now');
  if (!/tomorrow/.test(await text('.next-card:not(.quiet)'))) fail('Saturday: next shift should say tomorrow');

  // "See all my shifts" opens the normal page, with a way back.
  await p.locator('.all-shifts').tap(); await p.waitForTimeout(500);
  if (await count('.today') || !await count('.my-card')) fail('See all my shifts did not open the normal page');
  if (!await count('.back-today')) fail('normal page on event day needs a link back');

  if (errs.length) fail(`page errors: ${errs.join(' | ')}`);
  await b.close();
  console.log(process.exitCode ? 'today: FAILED' : 'today: ok');
})();
