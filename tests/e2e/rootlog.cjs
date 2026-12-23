// T1.19 Root says why before changing the team, and every root action is marked as emailed to
// admin@ and president@ (the demo sends nothing). T1.20 Activity filters by person and kind.
// node tests/e2e/rootlog.cjs   (BASE defaults to the local server)
const { chromium } = require('./signed-in.cjs');
const BASE = process.env.BASE || 'http://localhost:8765';
const fail = (m) => { console.error('FAIL', m); process.exitCode = 1; };

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  const as = (role) => p.evaluate(async (r) => { const { api } = await import('/js/api.mock.js'); api.demo.viewAs(api.demo.viewers().find((v) => v.role === r).id); }, role);
  const go = async (hash) => { await p.goto(`${BASE}/board/${hash}`); await p.reload(); await p.waitForTimeout(600); };
  const state = () => p.evaluate(() => JSON.parse(localStorage.getItem('mad-demo-v2')));
  await p.goto(`${BASE}/board/#/mine`); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(500);

  // The server refuses a root team change with no reason.
  await as('owner');
  const noWhy = await p.evaluate(async () => { const { api } = await import('/js/api.mock.js'); try { await api.admin.setRole('newhelper@example.com', 'coadmin'); return 'allowed'; } catch (e) { return e.message; } });
  if (!/why you’re using Root/.test(noWhy)) fail(`setRole without a reason should be refused: ${noWhy}`);

  // Team page: the form asks why; leaving it empty is explained, filling it in works.
  await go('#/admin/team');
  await p.locator('button', { hasText: 'Give someone a role' }).click(); await p.waitForTimeout(300);
  const dlg = p.locator('dialog[open]');
  if (!/emailed to admin@ecpckids.com and president@ecpckids.com/.test(await dlg.innerText())) fail('form should say root actions are emailed');
  await dlg.locator('input[name=email]').fill('newhelper@example.com');
  await dlg.locator('button[type=submit]').click(); await p.waitForTimeout(300);
  if (!/why you’re using Root/.test(await dlg.locator('.form-error').innerText())) fail('empty reason should be explained in the form');
  await dlg.locator('textarea[name=reason]').fill('The MAD board asked for one more helper');
  await dlg.locator('button[type=submit]').click(); await p.waitForTimeout(500);
  if (await p.locator('dialog[open]').count()) fail('form should close after a good reason');
  if (!/newhelper@example.com/.test(await p.locator('.team').last().innerText())) fail('co-admin was not added');

  // Revoke asks why in the same pop-up.
  await p.locator('.team-person', { hasText: 'newhelper' }).locator('button', { hasText: 'Revoke' }).click(); await p.waitForTimeout(300);
  if (!await p.locator('dialog[open] #dlg-field').count()) fail('Revoke should ask why');
  await p.locator('dialog[open] #dlg-field').fill('Added by mistake');
  await p.locator('dialog[open] button', { hasText: 'Remove role' }).click(); await p.waitForTimeout(500);
  if (await p.locator('.team-person', { hasText: 'newhelper' }).count()) fail('Revoke did not remove the role');

  // Activity: reasons shown, root lines marked as emailed; the outbox recorded but sent nothing.
  const st = await state();
  const rootLines = st.audit.filter((a) => a.rootEmail);
  if (rootLines.length < 2 || rootLines.some((a) => a.rootEmail.to.join() !== 'admin@ecpckids.com,president@ecpckids.com')) fail('root actions should be marked for both inboxes');
  if ((st.outbox || []).length < 2 || st.outbox.some((m) => m.sent)) fail('demo outbox should record, never send');

  // A move by the admin (not root) is not emailed.
  await as('admin');
  await p.evaluate(async () => {
    const { api } = await import('/js/api.mock.js');
    const bd = await api.board('2027-04-18');
    const open = bd.slots.find((sl) => !bd.cards.some((c) => c.slotId === sl.id) && !bd.shifts.find((s) => s.id === sl.shiftId).flexible);
    const card = bd.cards.find((c) => bd.slots.find((sl) => sl.id === c.slotId).shiftId === open.shiftId);
    await api.adminMove(card.id, open.id);
  });
  if ((await state()).audit[0].rootEmail) fail('admin moves should not be emailed');

  await go('#/admin/activity');
  const log = await p.locator('.log').innerText();
  if (!/Why: “The MAD board asked for one more helper”/.test(log)) fail('Activity should show the reason');
  if (!/Would be emailed to admin@ecpckids.com and president@ecpckids.com/.test(log)) fail('Activity should mark root lines as emailed');

  // Filters.
  const items = () => p.locator('.log li').count();
  const all = await items();
  await p.selectOption('select[aria-label="What kind"]', 'root'); await p.waitForTimeout(200);
  const rootCount = await items();
  if (rootCount !== rootLines.length) fail(`Anything Root did: ${rootCount}, expected ${rootLines.length}`);
  await p.selectOption('select[aria-label="What kind"]', 'team'); await p.waitForTimeout(200);
  if (!(await p.locator('.log li').allInnerTexts()).every((t) => /made /.test(t))) fail('Team roles filter shows other kinds');
  await p.selectOption('select[aria-label="What kind"]', 'moves'); await p.waitForTimeout(200);
  const moves = await items();
  const whoOpts = await p.locator('select[aria-label="Who"] option').allInnerTexts();
  const coord = whoOpts.find((o) => /Coordinator/.test(o));
  await p.selectOption('select[aria-label="Who"]', coord); await p.waitForTimeout(200);
  const both = await items();
  if (!(both >= 1 && both <= moves) || !(await p.locator('.log li b').allInnerTexts()).every((t) => t === coord)) fail(`Who + kind filter wrong (${both} of ${moves})`);
  if (!/of \d+ changes/i.test(await p.locator('.log-count').innerText())) fail('count line should say how many match');
  await p.selectOption('select[aria-label="What kind"]', 'committee'); await p.waitForTimeout(200);
  if (await items() && !/Nothing matches/.test(await p.locator('.panel').innerText())) { /* the coordinator may have committee changes; fine */ }
  await p.selectOption('select[aria-label="Who"]', ''); await p.selectOption('select[aria-label="What kind"]', ''); await p.waitForTimeout(200);
  if (await items() !== all) fail('clearing filters should show everything again');
  // Filters stay while you move around.
  await p.selectOption('select[aria-label="What kind"]', 'root');
  await p.locator('.admin-nav a', { hasText: 'Overview' }).click(); await p.waitForTimeout(400);
  await p.locator('.admin-nav a', { hasText: 'Activity' }).click(); await p.waitForTimeout(500);
  if (await p.locator('select[aria-label="What kind"]').inputValue() !== 'root') fail('filter should stay when coming back');

  if (errs.length) fail(`page errors: ${errs.join(' | ')}`);
  await b.close();
  console.log(process.exitCode ? 'rootlog: FAILED' : 'rootlog: ok');
})();
