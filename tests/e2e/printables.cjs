// T1.15 printable sign-in sheets: Admin → Print. One page per station per day, or one per shift,
// each row with Signature and Time in; open spots print as blank rows.
// node tests/e2e/printables.cjs   (BASE defaults to the local server)
const path = require('path');
const { chromium } = require('./signed-in.cjs');
const BASE = process.env.BASE || 'http://localhost:8765';
const OUT = path.join(__dirname, 'out');
const fail = (m) => { console.error('FAIL', m); process.exitCode = 1; };

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(`${BASE}/board/#/mine`); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(500);

  // Parents get the "coordinators only" note.
  await p.goto(`${BASE}/board/#/admin/print`); await p.waitForTimeout(400);
  if (await p.locator('.sheet').count()) fail('a parent could see the sign-in sheets');

  await p.evaluate(async () => { const { api } = await import('/js/api.mock.js'); api.demo.viewAs(api.demo.viewers().find((v) => v.role === 'admin').id); });
  await p.goto(`${BASE}/board/#/admin/print`); await p.reload(); await p.waitForTimeout(700);

  // What the board says should be on paper for Sunday.
  const want = await p.evaluate(async () => {
    const { api } = await import('/js/api.mock.js');
    const bd = await api.board('2027-04-18');
    const timed = new Set(bd.shifts.filter((s) => !s.flexible).map((s) => s.id));
    const slots = bd.slots.filter((s) => timed.has(s.shiftId));
    return { stations: new Set(slots.map((s) => s.stationId)).size, shifts: timed.size, rows: slots.length,
      filled: slots.filter((s) => bd.cards.some((c) => c.slotId === s.id)).length };
  });

  // Station sheets (the default), Sunday (the event day).
  if (await p.locator('.print-pick button[aria-pressed="true"]', { hasText: 'Sun 4/18' }).count() !== 1) fail('Sunday should be picked by default');
  const sheets = await p.locator('.sheet').count();
  if (sheets !== want.stations) fail(`station sheets: ${sheets}, expected ${want.stations}`);
  if (!new RegExp(`Print ${sheets} sheets`).test(await p.locator('.print-controls .btn.green').innerText())) fail('print button should count the sheets');
  const rows = await p.locator('.sheet tbody tr').count(), open = await p.locator('.sheet tbody tr.open').count();
  if (rows !== want.rows || rows - open !== want.filled) fail(`rows ${rows} (open ${open}), expected ${want.rows} with ${want.filled} filled`);
  const heads = await p.locator('.sheet').first().locator('th').allInnerTexts();
  if (!heads.join('|').match(/Signature/i) || !heads.join('|').match(/Time in/i)) fail(`missing Signature or Time in: ${heads}`);
  const filledRow = await p.locator('.sheet tbody tr:not(.open)').first().innerText();
  if (!/family/.test(filledRow) || !/\(510\) 555-\d{4}/.test(filledRow)) fail(`a filled row needs the family and phone: ${filledRow}`);
  if (!/Open spot/.test(await p.locator('.sheet tbody tr.open').first().innerText())) fail('open spots should say so');

  // On paper: only the sheets, one per page.
  await p.emulateMedia({ media: 'print' });
  for (const sel of ['.print-controls', '.header', '.demo-bar', '.admin-nav']) if (await p.locator(sel).first().isVisible()) fail(`${sel} shows on paper`);
  const breaks = await p.locator('.sheet').evaluateAll((els) => els.map((el) => getComputedStyle(el).breakAfter));
  if (breaks.slice(0, -1).some((x) => x !== 'page') || breaks.at(-1) === 'page') fail(`page breaks wrong: ${[...new Set(breaks)]}`);
  await p.pdf({ path: path.join(OUT, 'print-stations.pdf'), format: 'Letter' });
  await p.emulateMedia({ media: 'screen' });

  // Shift roster: one per shift.
  await p.locator('.print-pick button', { hasText: 'Shift roster' }).click(); await p.waitForTimeout(500);
  if (await p.locator('.sheet').count() !== want.shifts) fail(`roster sheets: ${await p.locator('.sheet').count()}, expected ${want.shifts}`);
  if (!/of \d+ spots filled/.test(await p.locator('.sheet-head p').first().innerText())) fail('roster should say how many spots are filled');
  await p.emulateMedia({ media: 'print' });
  await p.pdf({ path: path.join(OUT, 'print-roster.pdf'), format: 'Letter' });
  await p.emulateMedia({ media: 'screen' });

  // Extra days: the test day prints; mud made at home (any time that week) doesn't.
  await p.locator('.print-pick button', { hasText: 'Station sheets' }).click(); await p.waitForTimeout(300);
  await p.locator('.print-pick button', { hasText: 'Extra days' }).click(); await p.waitForTimeout(500);
  const titles = await p.locator('.sheet h2').allInnerTexts();
  if (!titles.includes('Test day crew') || titles.includes('Clean mud makers')) fail(`extra days sheets wrong: ${titles}`);

  // A change on the board shows on the next print: move a family into an open spot.
  await p.locator('.print-pick button', { hasText: 'Sun 4/18' }).click(); await p.waitForTimeout(500);
  const moved = await p.evaluate(async () => {
    const { api } = await import('/js/api.mock.js');
    const bd = await api.board('2027-04-18');
    const timed = new Set(bd.shifts.filter((s) => !s.flexible).map((s) => s.id));
    const open = bd.slots.find((sl) => timed.has(sl.shiftId) && !bd.cards.some((c) => c.slotId === sl.id));
    const card = bd.cards.find((c) => bd.slots.find((sl) => sl.id === c.slotId).shiftId === open.shiftId);
    await api.adminMove(card.id, open.id);
    return { family: card.family.displayName, station: bd.stations.find((st) => st.id === open.stationId).name };
  });
  await p.goto(`${BASE}/board/#/admin/signins`); await p.waitForTimeout(300);
  await p.goto(`${BASE}/board/#/admin/print`); await p.waitForTimeout(600);
  const sheetText = await p.locator('.sheet', { has: p.locator('h2', { hasText: moved.station }) }).first().innerText();
  if (!sheetText.includes(moved.family)) fail(`after the move, ${moved.station} sheet should list the ${moved.family}`);

  if (errs.length) fail(`page errors: ${errs.join(' | ')}`);
  await b.close();
  console.log(process.exitCode ? 'printables: FAILED' : 'printables: ok');
})();
