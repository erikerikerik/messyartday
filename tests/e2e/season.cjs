// T1.16 End-of-year housekeeping (root only): archive gate in the same visit, typed phrase, Root's reason,
// what "Start fresh" keeps and clears, Full Wipe, and every page still opens on an empty year.
// node tests/e2e/season.cjs   (BASE defaults to the local server)
const { chromium } = require('./signed-in.cjs');
const BASE = process.env.BASE || 'http://localhost:8765';
const fail = (m) => { console.error('FAIL', m); process.exitCode = 1; };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  const as = (role) => p.evaluate(async (r) => { const { api } = await import('/js/api.mock.js'); api.demo.viewAs(api.demo.viewers().find((v) => v.role === r).id); }, role);
  const go = async (hash) => { await p.goto(`${BASE}/board/${hash}`); await p.reload(); await p.waitForTimeout(600); };
  const state = () => p.evaluate(() => JSON.parse(localStorage.getItem('mad-demo-v2')));
  const tab = async (label) => { await p.locator('.admin-nav a', { hasText: label }).click(); await p.waitForTimeout(500); };
  const btn = (re) => p.locator('.admin-body button', { hasText: re });
  const download = async () => {
    const [dl] = await Promise.all([p.waitForEvent('download'), btn(/Download the \d{4} archive/).click()]);
    await p.waitForTimeout(400);
    return dl.suggestedFilename();
  };
  await p.goto(`${BASE}/board/#/mine`); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  const before = await state();

  // The admin and co-admins don't see it, and the server refuses them.
  for (const r of ['admin', 'coadmin']) {
    await as(r); await go('#/admin');
    if (await p.locator('.admin-nav a', { hasText: 'New year' }).count()) fail(`${r} sees the New year tab`);
    const no = await p.evaluate(async () => { const { api } = await import('/js/api.mock.js'); try { await api.admin.seasonInfo(); return 'allowed'; } catch (e) { return e.message; } });
    if (!/root account/.test(no)) fail(`${r}: seasonInfo should be refused (${no})`);
  }

  // Root: everything starts locked.
  await as('owner'); await go('#/admin'); await tab('New year');
  if (!await btn(/Start fresh for 2028/).isDisabled() || !await btn(/Erase everything/).isDisabled()) fail('resets should start locked');
  if (!await p.locator('.big-check input').isDisabled()) fail('checkbox should wait for the download');
  if (!/Keep this file somewhere private/.test(await p.locator('.admin-body').innerText())) fail('privacy line missing');
  const noArchive = await p.evaluate(async () => { const { api } = await import('/js/api.mock.js'); try { await api.admin.seasonReset({ kind: 'fresh', phrase: 'START FRESH', reason: 'testing it' }); return 'allowed'; } catch (e) { return e.message; } });
  if (!/Download this year’s archive first/.test(noArchive)) fail(`server should need the archive: ${noArchive}`);

  // An archive from an earlier visit doesn't count.
  await download(); await go('#/admin/season');
  if (!await p.locator('.big-check input').isDisabled()) fail('a reload should lock it again (same visit only)');

  // Download, tick, unlock.
  const file = await download();
  if (!/^messy-art-day-2027-ARCHIVE-MAD-.+\.xlsx$/.test(file)) fail(`archive file name: ${file}`);
  if (!await btn(/Start fresh/).isDisabled()) fail('still locked until the box is ticked');
  await p.locator('.big-check input').check(); await p.waitForTimeout(300);
  if (await btn(/Start fresh/).isDisabled()) fail('should unlock after download + tick');

  // Start fresh: wrong phrase, then no reason, then the real thing.
  await btn(/Start fresh for 2028/).click(); await p.waitForTimeout(300);
  const dlg = p.locator('dialog[open]');
  await dlg.locator('[name=phrase]').fill('start fresh'); await dlg.locator('[name=reason]').fill('MAD 2027 is over');
  await dlg.locator('button[type=submit]').click(); await p.waitForTimeout(300);
  if (!/Type START FRESH/.test(await dlg.locator('.form-error').innerText())) fail('lowercase phrase should be refused');
  await dlg.locator('[name=phrase]').fill('START FRESH'); await dlg.locator('[name=reason]').fill('');
  await dlg.locator('button[type=submit]').click(); await p.waitForTimeout(300);
  if (!/why you’re using Root/.test(await dlg.locator('.form-error').innerText())) fail('reason should be required');
  await dlg.locator('[name=reason]').fill('MAD 2027 is over; the board said go');
  await dlg.locator('button[type=submit]').click(); await p.waitForTimeout(700);
  if (await p.locator('dialog[open]').count()) fail('form should close after a good reset');

  const st = await state();
  const plus364 = (iso) => { const d = new Date(iso.slice(0, 10) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 364); return d.toISOString().slice(0, 10) + iso.slice(10); };
  if (st.families.length || st.cards.length || Object.keys(st.preferences).length || st.trades.length || st.signins.length) fail('families, cards, preferences, trades and sign-ins should be gone');
  if (st.users.length !== 1 || st.users[0].email !== 'admin@ecpckids.com') fail('only root should survive');
  if (st.stations.length !== before.stations.length || st.slots.length !== before.slots.length || st.templates.length !== before.templates.length) fail('stations, spots and templates should stay');
  if (st.shifts.some((sh, i) => sh.start !== plus364(before.shifts[i].start))) fail('shifts should move 52 weeks, same weekday and time');
  if (st.season.year !== 2028 || st.season.eventDay !== '2028-04-16') fail(`season should be 2028-04-16 (${JSON.stringify(st.season)})`);
  const bj = before.committee?.jobs || [];
  const jobs = st.committee.jobs;
  if (!bj.length || jobs.length !== bj.length) fail('committee jobs should all stay');
  if (jobs.some((j) => j.ownerFamilyIds.length || j.status !== 'todo' || j.state || j.next || j.outcome || j.todos.some((t) => t.done))) fail('committee jobs should be emptied of names and progress');
  const dj = bj.find((j) => j.due); const nj = jobs.find((j) => j.id === dj.id);
  if (nj.due !== `${Number(dj.due.slice(0, 4)) + 1}${dj.due.slice(4)}`) fail(`job dates should move a calendar year (${dj.due} → ${nj.due})`);
  if (st.committee.roles.some((r) => r.familyIds.length) || st.committee.roles.length !== before.committee.roles.length) fail('roles stay, holders cleared');
  if (st.audit.length !== 1 || st.audit[0].action !== 'season_fresh' || !st.audit[0].rootEmail) fail('Activity should hold one root-emailed "started fresh" line');
  if (st.pastSeasons?.[0]?.families !== before.families.length || st.pastSeasons[0].year !== 2027) fail('anonymous totals for 2027 should be kept');
  if (JSON.stringify(st.pastSeasons).match(/@|\d{3}-\d{4}/)) fail('past-year totals must not hold emails or phones');

  // Locked again, and the page shows the past year.
  await p.waitForTimeout(300);
  if (!await btn(/Erase everything/).isDisabled()) fail('should lock again after a reset');
  if (!/MAD 2027/.test(await p.locator('.admin-body').innerText())) fail('Past years should list 2027');
  if (!/2028 is ready\. Next:[\s\S]*pick this year’s MAD admin[\s\S]*import the new family list/.test(await p.locator('.admin-body').innerText())) fail('next-steps card missing after reset');

  // Every page still opens on an empty year.
  const tour = async (label) => {
    for (const r of ['#/admin', '#/admin/signins', '#/admin/stations', '#/admin/families', '#/admin/sheet', '#/admin/print', '#/admin/team', '#/admin/activity', '#/admin/season', '#/board/2028-04-16', '#/now', '#/committee', '#/mine']) {
      await go(r);
      if (/Loading…/.test(await p.locator('#app').innerText())) fail(`${label}: ${r} stuck on Loading`);
    }
  };
  await tour('after start fresh');
  await go('#/admin/activity');
  if (!/started fresh for 2028\. Why: “MAD 2027 is over; the board said go”/.test(await p.locator('.log').innerText())) fail('Activity should say started fresh, with the reason');

  // Full Wipe.
  await go('#/admin/season'); await download();
  await p.locator('.big-check input').check(); await p.waitForTimeout(300);
  await btn(/Erase everything/).click(); await p.waitForTimeout(300);
  await p.fill('dialog[open] [name=phrase]', 'START FRESH'); await p.fill('dialog[open] [name=reason]', 'The board wants a blank system');
  await p.locator('dialog[open] button[type=submit]').click(); await p.waitForTimeout(300);
  if (!/Type ERASE EVERYTHING/.test(await p.locator('dialog[open] .form-error').innerText())) fail('wipe needs its own phrase');
  await p.fill('dialog[open] [name=phrase]', 'ERASE EVERYTHING');
  await p.locator('dialog[open] button[type=submit]').click(); await p.waitForTimeout(700);
  const w = await state();
  if (w.stations.length || w.slots.length || w.shifts.length || w.templates.length || w.committee.jobs.length || w.committee.roles.length) fail('wipe should remove stations, templates and the committee board');
  if (w.users.length !== 1 || w.users[0].role !== 'owner') fail('root survives the wipe');
  if (w.season.year !== 2029 || w.pastSeasons.length !== 2 || w.audit[0].action !== 'season_wipe') fail('wipe should log and move to 2029');
  await tour('after wipe');

  if (errs.length) fail(`page errors: ${errs.join(' | ')}`);
  await b.close();
  console.log(process.exitCode ? 'season: FAILED' : 'season: ok');
})();
