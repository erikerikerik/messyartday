// Committee board: who sees it, who can change what, and that every change is in the history.
// node tests/e2e/committee.cjs   (BASE defaults to the local server)
const { chromium } = require('./signed-in.cjs');
const BASE = process.env.BASE || 'http://localhost:8765';
const OUT = `${__dirname}/out`;
const fail = (m) => { console.error('FAIL', m); process.exitCode = 1; };

(async () => {
  require('fs').mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1200, height: 900 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(`${BASE}/board/#/mine`); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(600);
  const run = (fn, arg) => p.evaluate(fn, arg);
  const viewAs = async (pick) => {
    await run(async (pick) => {
      const { api } = await import('/js/api.mock.js');
      const u = api.demo.viewers().find((x) => (pick.role ? x.role === pick.role : x.label.includes(`, ${pick.animal} family`)));
      api.demo.viewAs(u.id);
    }, pick);
    await p.goto(`${BASE}/board/#/mine`); await p.reload(); await p.waitForTimeout(500);
  };
  const navHas = async () => (await p.locator('nav.nav a[href="#/committee"]').count()) > 0;

  // 1. A family with no MAD job (Zebra) sees no link, and the page refuses in one sentence.
  await viewAs({ animal: 'Zebra' });
  if (await navHas()) fail('Zebra family sees the Committee link');
  if (await p.locator('.cmine').count()) fail('Zebra family sees a "Your MAD jobs" panel');
  await p.goto(`${BASE}/board/#/committee`); await p.waitForTimeout(400);
  const refusal = await p.locator('#app').textContent();
  if (!/is for the MAD coordinators/i.test(refusal)) fail(`route did not refuse a family with no job: ${refusal.slice(0, 120)}`);
  const zebra = await run(async () => { const { api } = await import('/js/api.mock.js'); try { await api.committee.board(); return 'allowed'; } catch (e) { return e.code; } });
  if (zebra !== 'FORBIDDEN') fail(`board() for Zebra: ${zebra}`);

  // 2. The admin sees the board with the task list loaded and the gap tiles.
  await viewAs({ role: 'admin' });
  if (!(await navHas())) fail('admin has no Committee link');
  await p.goto(`${BASE}/board/#/committee`); await p.waitForTimeout(500);
  const jobs = await p.locator('.cjob').count();
  if (jobs < 50) fail(`only ${jobs} open jobs on the admin board`);
  if (!(await p.getByText('City of El Cerrito Arts & Culture mini-grant').count())) fail('grant job missing');
  await p.screenshot({ path: `${OUT}/committee-admin.png`, fullPage: false });

  // Admin adds a job with no one on it: it counts as a gap.
  const before = await run(async () => { const { api } = await import('/js/api.mock.js'); return (await api.committee.board()).counts.noOwner; });
  await p.getByRole('button', { name: '＋ New job' }).click();
  await p.locator('dialog input[name=title]').fill('Book the bubble machine');
  await p.locator('dialog input[name=due]').fill('2027-03-20');
  await p.locator('dialog input[name=hard]').check();
  await p.getByRole('button', { name: 'Add the job' }).click(); await p.waitForTimeout(400);
  const after = await run(async () => { const { api } = await import('/js/api.mock.js'); return (await api.committee.board()).counts.noOwner; });
  if (after !== before + 1) fail(`new unowned job is not a gap (${before} -> ${after})`);

  // Admin puts the Zebra family on it, and makes an empty role.
  const ids = await run(async () => {
    const { api } = await import('/js/api.mock.js');
    const bd = await api.committee.board();
    const j = bd.jobs.find((x) => x.title === 'Book the bubble machine');
    const zebraId = bd.families.find((f) => f.name === 'Zebra family').id;
    await api.committee.saveJob({ id: j.id, ownerFamilyIds: [zebraId] });
    const r = await api.committee.saveRole({ name: 'Photographer', icon: '📸', group: 'floater', familyIds: [] });
    const bd2 = await api.committee.board();
    return { jobId: j.id, roleId: r.id, openRoles: bd2.counts.openRoles };
  });
  if (ids.openRoles < 1) fail('empty role not counted');

  // 3. Now Zebra has a job: the link and the home panel show up, and they can update their own job.
  await viewAs({ animal: 'Zebra' });
  if (!(await navHas())) fail('Zebra (now on a job) has no Committee link');
  if (!(await p.locator('.cmine').count())) fail('no "Your MAD jobs" panel for Zebra');
  await p.locator('.cmine .chip', { hasText: 'Waiting on someone' }).first().click(); await p.waitForTimeout(400);
  const zr = await run(async (jobId) => {
    const { api } = await import('/js/api.mock.js');
    const out = {};
    out.status = (await api.committee.board()).jobs.find((j) => j.id === jobId).status;
    await api.committee.saveJob({ id: jobId, state: 'Called the rental place.', next: 'Pick it up Friday.' });
    try { await api.committee.saveJob({ id: jobId, due: '2027-05-01' }); out.dateChange = 'allowed'; } catch (e) { out.dateChange = e.message; }
    const other = (await api.committee.board()).jobs.find((j) => !j.mine);
    try { await api.committee.saveJob({ id: other.id, state: 'hi' }); out.other = 'allowed'; } catch (e) { out.other = e.code; }
    try { await api.committee.deleteJob(jobId); out.del = 'allowed'; } catch (e) { out.del = e.code; }
    return out;
  }, ids.jobId);
  if (zr.status !== 'waiting') fail(`quick status did not save: ${zr.status}`);
  if (!/coordinators can change the date/i.test(zr.dateChange)) fail(`member changed the date: ${zr.dateChange}`);
  if (zr.other !== 'FORBIDDEN') fail(`member changed someone else's job: ${zr.other}`);
  if (zr.del !== 'FORBIDDEN') fail(`member deleted a job: ${zr.del}`);
  await p.screenshot({ path: `${OUT}/committee-family-home.png`, fullPage: false });

  // A role holder (Panda, Fundraiser / Marketer) can update a grant job through the role.
  await viewAs({ animal: 'Panda' });
  const pr = await run(async () => {
    const { api } = await import('/js/api.mock.js');
    const j = (await api.committee.board()).jobs.find((x) => x.title.startsWith('Walmart Spark Good'));
    try { await api.committee.saveJob({ id: j.id, status: 'doing', state: 'Account found.' }); return 'ok'; } catch (e) { return e.message; }
  });
  if (pr !== 'ok') fail(`role holder could not update a role job: ${pr}`);

  // 4. An invited viewer (Giraffe) sees the board but can't change it.
  await viewAs({ role: 'admin' });
  const email = await run(async () => {
    const { api } = await import('/js/api.mock.js');
    const u = api.demo.viewers().find((x) => x.label.includes(', Giraffe family'));
    const st = JSON.parse(localStorage.getItem('mad-demo-v2')); const email = st.users.find((x) => x.id === u.id).email; await api.committee.invite(email); return email;
  });
  await viewAs({ animal: 'Giraffe' });
  if (!(await navHas())) fail('invited viewer has no Committee link');
  const gr = await run(async () => {
    const { api } = await import('/js/api.mock.js');
    const bd = await api.committee.board();
    try { await api.committee.saveJob({ id: bd.jobs[0].id, state: 'x' }); return `${bd.level}:allowed`; } catch (e) { return `${bd.level}:${e.code}`; }
  });
  if (gr !== 'view:FORBIDDEN') fail(`viewer: ${gr}`);

  // 5. The history shows who did what, and the Activity page words it.
  await viewAs({ role: 'admin' });
  const hist = await run(async (jobId) => { const { api } = await import('/js/api.mock.js'); return (await api.committee.history(jobId)).map((a) => `${a.who}:${a.action}`); }, ids.jobId);
  if (!hist.some((x) => /Zebra:cjob_update/.test(x))) fail(`history lacks Zebra's update: ${hist}`);
  if (!hist.some((x) => /cjob_add/.test(x))) fail('history lacks the add');
  await p.goto(`${BASE}/board/#/committee`); await p.waitForTimeout(400);
  await p.locator('.cjob', { hasText: 'Book the bubble machine' }).click(); await p.waitForTimeout(400);
  await p.locator('dialog .chistory summary').click(); await p.waitForTimeout(300);
  const histText = await p.locator('dialog .chistory').textContent();
  if (!/Zebra/.test(histText) || !/waiting on someone/i.test(histText)) fail(`dialog history: ${histText.slice(0, 200)}`);
  await p.screenshot({ path: `${OUT}/committee-dialog.png` });
  // Admin deletes it, with a confirmation.
  await p.getByRole('button', { name: '🗑️ Delete this job' }).click(); await p.waitForTimeout(200);
  await p.getByRole('button', { name: 'Delete it' }).click(); await p.waitForTimeout(400);
  if (await p.locator('.cjob', { hasText: 'Book the bubble machine' }).count()) fail('job not deleted');
  await p.goto(`${BASE}/board/#/admin/activity`); await p.waitForTimeout(400);
  const act = await p.locator('.log').textContent();
  if (!/deleted the committee job “Book the bubble machine”/.test(act)) fail('activity lacks the delete');
  if (!/let .* Giraffe see the Committee board/.test(act)) fail('activity lacks the invite');

  // 6. Phone width renders without errors.
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(`${BASE}/board/#/committee`); await p.waitForTimeout(500);
  await p.screenshot({ path: `${OUT}/committee-phone.png` });
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 2) fail(`phone page is ${overflow}px too wide`);

  console.log(JSON.stringify({ jobs, gaps: [before, after], email, hist: hist.length, errors: errs }));
  if (errs.length) fail(errs.join('\n'));
  await b.close();
})();
