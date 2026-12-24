// "+" add boxes: Stations (one per area), Families, Team (root), and the Committee board (job groups and role grids).
// node tests/e2e/addbox.cjs  (against `python3 -m http.server 8765` in public/, or BASE=...)
const { chromium, openDemoBar } = require('./signed-in.cjs');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8765';
const fail = (m) => { console.error('FAIL', m); process.exitCode = 1; };
const viewAs = async (p, re) => {
  await openDemoBar(p);
  const sel = p.locator('#demo-bar select').first();
  const label = (await sel.locator('option').allTextContents()).find((o) => re.test(o));
  if (!label) throw new Error(`no viewer ${re}`);
  await sel.selectOption({ label }); await p.waitForTimeout(400);
};

(async () => {
  const b = await chromium.launch();
  for (const width of [1400, 390]) {
    const p = await b.newPage({ viewport: { width, height: 900 } });
    const errs = [];
    p.on('pageerror', (e) => errs.push(String(e)));
    await p.goto(`${BASE}/board/#/mine`); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
    await viewAs(p, /Coordinator/);
    await p.goto(`${BASE}/board/#/admin/stations`); await p.waitForTimeout(600);
    const areas = await p.locator('.area-block').count();
    const boxes = await p.locator('.area-block .add-box').count();
    if (!areas || boxes !== areas) fail(`stations: ${areas} areas, ${boxes} add boxes`);
    // Each box opens the form with its own area picked.
    for (let i = 0; i < areas; i++) {
      const name = (await p.locator('.area-block').nth(i).locator('h2').innerText()).split('\n')[0].trim();
      await p.locator('.area-block .add-box').nth(i).click(); await p.waitForTimeout(250);
      const picked = await p.locator('dialog[open] select[name=area]').evaluate((s) => s.options[s.selectedIndex].text);
      if (!name.includes(picked)) fail(`area ${i}: block "${name}" but form picked "${picked}"`);
      await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    }
    if (width === 1400) await p.locator('.area-block').last().screenshot({ path: path.join(__dirname, 'out', 'addbox-stations.png') });
    const sw = await p.evaluate(() => document.documentElement.scrollWidth);
    if (sw > width) fail(`stations overflow at ${width}: ${sw}`);
    await p.goto(`${BASE}/board/#/admin/families`); await p.waitForTimeout(600);
    if (await p.locator('.family-grid .add-box').count() !== 1) fail('families: no add box');
    await p.locator('.family-grid .add-box').click(); await p.waitForTimeout(250);
    if (!/Add a family/.test(await p.locator('dialog[open]').innerText())) fail('families: box did not open the form');
    await p.keyboard.press('Escape'); await p.waitForTimeout(150);

    // Team page (root only): a slim box under Admin and under Co-admins, each picking its role.
    await viewAs(p, /\(root\)/);
    await p.goto(`${BASE}/board/#/admin/team`); await p.waitForTimeout(500);
    const teamBoxes = p.locator('.add-box.slim');
    if (await teamBoxes.count() !== 2) fail(`team: ${await teamBoxes.count()} boxes`);
    for (const [i, want] of [[0, 'admin'], [1, 'coadmin']]) {
      await teamBoxes.nth(i).click(); await p.waitForTimeout(250);
      const got = await p.locator('dialog[open] input[name=role]:checked').getAttribute('value');
      if (got !== want) fail(`team box ${i}: picked ${got}, wanted ${want}`);
      await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    }
    // Co-admin sees no team boxes.
    await viewAs(p, /co-admin/);
    await p.goto(`${BASE}/board/#/admin/team`); await p.waitForTimeout(400);
    if (await p.locator('.add-box').count()) fail('team: co-admin sees add boxes');

    // Committee board as coordinator: one box per job group, preset to that month or role.
    await viewAs(p, /Coordinator/);
    await p.goto(`${BASE}/board/#/committee`); await p.waitForTimeout(500);
    const groups = await p.locator('.cgroup').count();
    const jobBoxes = await p.locator('.cgroup .add-box').count();
    if (!groups || jobBoxes !== groups) fail(`committee by month: ${groups} groups, ${jobBoxes} boxes`);
    const g0 = (await p.locator('.cgroup h2').first().innerText()).split('\n')[0].trim().replace(/\s+\d+ jobs?.*$/, '');
    await p.locator('.cgroup .add-box').first().click(); await p.waitForTimeout(250);
    const month = await p.locator('dialog[open] select[name=month]').inputValue();
    if (!g0.startsWith(month) && !(month === '' && /No month/.test(g0))) fail(`month box: group "${g0}" form "${month}"`);
    await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    await p.locator('.chip', { hasText: 'By role' }).click(); await p.waitForTimeout(300);
    const rg = await p.locator('.cgroup').count();
    if (await p.locator('.cgroup .add-box').count() !== rg) fail('committee by role: box count');
    const lbl = await p.locator('.cgroup .add-box').first().getAttribute('aria-label');
    await p.locator('.cgroup .add-box').first().click(); await p.waitForTimeout(250);
    const roleTxt = await p.locator('dialog[open] select[name=roleId]').evaluate((s) => s.options[s.selectedIndex].text);
    if (!lbl.includes(roleTxt.replace(/^\S+\s/, '').replace(/ \(empty\)$/, '')) && !/no role/.test(lbl)) fail(`role box: "${lbl}" form "${roleTxt}"`);
    await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    await p.locator('button', { hasText: 'Roles & people' }).click(); await p.waitForTimeout(300);
    const roleBoxes = p.locator('.croles .add-box');
    if (await roleBoxes.count() !== 2) fail(`roles panel: ${await roleBoxes.count()} boxes`);
    for (const [i, want] of [[0, 'committee'], [1, 'floater']]) {
      await roleBoxes.nth(i).click(); await p.waitForTimeout(250);
      const got = await p.locator('dialog[open] select[name=group]').inputValue();
      if (got !== want) fail(`roles box ${i}: ${got}, wanted ${want}`);
      await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    }
    if (width === 1400) await p.locator('.cgroup').first().screenshot({ path: path.join(__dirname, 'out', 'addbox-committee.png') });
    const sw2 = await p.evaluate(() => document.documentElement.scrollWidth);
    if (sw2 > width) fail(`committee overflow at ${width}: ${sw2}`);
    if (errs.length) fail(errs.join('\n'));
    console.log(width, 'areas', areas, 'boxes', boxes);
    await p.close();
  }
  await b.close();
  if (!process.exitCode) console.log('addbox: ok');
})();
