// T1.10 Draft re-run: preview changes nothing, the same seed gives the same board, publish replaces the
// board with an Undo, coordinator-only stations keep their cards, families are told, co-admins can't,
// and it refuses once shifts lock.
// node tests/e2e/draft.cjs   (BASE defaults to the local server)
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
  const call = (fn, arg) => p.evaluate(async ([f, a]) => { const { api } = await import('/js/api.mock.js'); try { return await api.admin[f](a); } catch (e) { return { error: e.message }; } }, [fn, arg]);
  const placement = (st) => JSON.stringify(st.cards.map((c) => [c.id, c.slotId]).sort((x, y) => x[0] - y[0]));
  await p.goto(`${BASE}/board/#/mine`); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(500);

  // Co-admins don't get it.
  await as('coadmin'); await go('#/admin');
  if (await p.locator('.admin-nav a', { hasText: 'Draft' }).count()) fail('co-admin sees the Draft tab');
  if (!(await call('draftInfo')).error) fail('co-admin draftInfo should be refused');

  await as('admin');
  const st0 = await state();
  // The live board's own seed reproduces it.
  const same = await call('draftPreview', st0.draft.seed);
  if (same.changed !== 0 || same.same !== st0.families.length) fail(`seed ${st0.draft.seed} should reproduce the board (changed ${same.changed})`);

  // Page: try a seed, nothing changes.
  await go('#/admin');
  await p.locator('.admin-nav a', { hasText: 'Draft' }).click(); await p.waitForTimeout(500);
  if (!new RegExp(`seed ${st0.draft.seed}`).test(await p.locator('.draft-live').innerText())) fail('should show the live seed');
  await p.fill('input[name=seed]', '4242'); await p.locator('button', { hasText: 'Try this seed' }).click(); await p.waitForTimeout(600);
  const prevText = await p.locator('.draft-preview').innerText();
  if (!/Preview · seed 4242/.test(prevText) || !/cards placed/.test(prevText) || !/Spots filled per shift/.test(prevText)) fail('preview card missing parts');
  if (placement(await state()) !== placement(st0)) fail('preview must not change the board');
  const again = await call('draftPreview', 4242);
  if (!/families? get/.test(prevText) || !prevText.includes(`${again.changed}`)) fail('same seed should give the same preview');

  // Publish with the confirmation; check what moved and what stayed.
  const tieDye = st0.stations.find((s) => s.adminOnly);
  const tieSlots = new Set(st0.slots.filter((x) => x.stationId === tieDye.id).map((x) => x.id));
  const tieCards = st0.cards.filter((c) => tieSlots.has(c.slotId)).map((c) => [c.id, c.slotId]);
  await p.locator('.draft-preview button', { hasText: 'Publish this board' }).click(); await p.waitForTimeout(300);
  if (!/Publish seed 4242\?/.test(await p.locator('dialog[open] h2').innerText())) fail('publish should confirm first');
  await p.locator('dialog[open] button', { hasText: 'Publish this board' }).click(); await p.waitForTimeout(700);
  const st1 = await state();
  if (st1.draft.seed !== 4242) fail('draft seed should be 4242');
  if (placement(st1) === placement(st0)) fail('publish should change the board');
  for (const [id, slot] of tieCards) if (st1.cards.find((c) => c.id === id)?.slotId !== slot) fail('coordinator-only station cards must stay');
  for (const f of st1.families) if (st1.cards.filter((c) => c.familyId === f.id).length < f.shiftsOwed) fail(`${f.displayName} lost cards`);
  if (st1.trades.some((t) => t.status === 'pending')) fail('pending trades should close');
  if (!st1.notifications.some((n) => /re-ran the automatic placement/.test(n.body))) fail('families should be told');
  if (!st1.audit.some((a) => a.action === 'publish' && a.details.rerun && a.details.seed === 4242)) fail('Activity should log the re-run');
  if (!st1.audit.some((a) => a.action === 'ack_reset')) fail('moved families should lose their check-off');
  // Reproducible: previewing the published seed now changes nobody.
  if ((await call('draftPreview', 4242)).changed !== 0) fail('published seed should reproduce the new board');
  // Undo puts the old board back.
  const undo = p.locator('.toast button', { hasText: 'Undo' });
  if (!await undo.count()) fail('publish should offer Undo');
  else { await undo.click(); await p.waitForTimeout(600); if (placement(await state()) !== placement(st0)) fail('Undo should restore the old board'); }

  // Activity wording.
  await call('draftPublish', 777);
  await go('#/admin/activity');
  if (!/re-ran the draft with seed 777/.test(await p.locator('.log').innerText())) fail('Activity should say re-ran the draft');

  // Locked: preview allowed, publish refused.
  await p.evaluate(async () => { const { api } = await import('/js/api.mock.js'); api.demo.setClock('2027-04-15T21:00:00-07:00'); });
  await go('#/admin/draft');
  if (!/Shifts are already locking/.test(await p.locator('.admin-body').innerText())) fail('should warn that shifts are locking');
  await p.locator('button', { hasText: 'Try a new seed' }).click(); await p.waitForTimeout(500);
  if (!await p.locator('.draft-preview button', { hasText: 'Publish this board' }).isDisabled()) fail('publish should be off when locked');
  if (!/locking/.test((await call('draftPublish', 99)).error || '')) fail('server should refuse publish when locked');

  if (errs.length) fail(`page errors: ${errs.join(' | ')}`);
  await b.close();
  console.log(process.exitCode ? 'draft: FAILED' : 'draft: ok');
})();
