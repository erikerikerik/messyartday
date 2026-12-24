// Admin side, end to end, against `python3 -m http.server 8765` in public/.
// node tests/e2e/admin.cjs
const { chromium, openDemoBar } = require('./signed-in.cjs');
const path = require('path');
const fs = require('fs');
const out = (f) => path.join(__dirname, 'out', f);
const log = (...a) => console.log(...a);
const BASE = process.env.BASE || 'http://localhost:8765';

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  p.on('console', (m) => { if (m.type() === 'error' && !/Content Security Policy|cloudflareinsights/.test(m.text())) errs.push(m.text()); });
  const toast = async () => (await p.locator('.toast').last().textContent().catch(() => '')).replace(/\s+/g, ' ').trim();
  const viewAs = async (re) => {
    await openDemoBar(p);
    const sel = p.locator('#demo-bar select').first();
    const opts = await sel.locator('option').allTextContents();
    const label = opts.find((o) => re.test(o));
    if (!label) throw new Error(`no viewer ${re}`);
    await sel.selectOption({ label }); await p.waitForTimeout(400);
  };
  const dlgButton = (re) => p.locator('dialog[open] button', { hasText: re });

  await p.goto(`${BASE}/board/#/mine`); await p.waitForTimeout(400);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(600);

  // --- parent check-off (per email)
  log('ack banner:', (await p.locator('.ack').textContent()).replace(/\s+/g, ' ').trim().slice(0, 120));
  await p.locator('.ack button').click(); await p.waitForTimeout(400);
  log('after ack:', (await p.locator('.ack').textContent()).replace(/\s+/g, ' ').trim().slice(0, 120));

  // --- coordinator overview
  await viewAs(/Coordinator · admin/);
  await p.goto(`${BASE}/board/#/admin`); await p.waitForTimeout(500);
  log('tiles:', (await p.locator('.tile').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim().slice(0, 50)).join(' | '));
  await p.screenshot({ path: out('admin-overview.png') });

  // --- sign-ins
  await p.goto(`${BASE}/board/#/admin/signins`); await p.waitForTimeout(500);
  log('meters:', (await p.locator('.meter').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim()).join(' | '));
  log('otter card:', (await p.locator('.signin-card', { hasText: 'Otter family' }).textContent()).replace(/\s+/g, ' ').trim().slice(0, 160));
  await p.screenshot({ path: out('admin-signins.png') });

  // --- add a station
  await p.goto(`${BASE}/board/#/admin/stations`); await p.waitForTimeout(500);
  const before = await p.locator('.station-card').count();
  await p.locator('.admin-actions button', { hasText: 'Add a station' }).click(); await p.waitForTimeout(300);
  await p.fill('dialog[open] [name=name]', 'Bubble Wall');
  await p.selectOption('dialog[open] [name=area]', { label: 'Backyard' });
  await p.locator('dialog[open] .icon-opt', { hasText: '🫧' }).click();
  await p.locator('dialog[open] .step[aria-label="One more"]').first().click();
  await p.locator('dialog[open] .chip').filter({ hasText: /Sun 4\/18 12:30/ }).first().click();
  await p.screenshot({ path: out('admin-station-form.png') });
  await dlgButton(/Add station/).click(); await p.waitForTimeout(500);
  log('add station:', await toast(), '| cards', before, '->', await p.locator('.station-card').count());
  // a refusal stays in the dialog, one sentence
  await p.locator('.admin-actions button', { hasText: 'Add a station' }).click(); await p.waitForTimeout(300);
  await dlgButton(/Add station/).click(); await p.waitForTimeout(200);
  log('empty form says:', await p.locator('dialog[open] .form-error').textContent());
  await dlgButton(/Cancel/).click();

  // --- edit it, then delete it and undo
  const bw = p.locator('.station-card', { hasText: 'Bubble Wall' });
  log('bubble wall:', (await bw.textContent()).replace(/\s+/g, ' ').trim());
  await bw.locator('button', { hasText: 'Delete' }).click(); await p.waitForTimeout(300);
  log('delete dialog:', (await p.locator('dialog[open]').textContent()).replace(/\s+/g, ' ').trim().slice(0, 140));
  await dlgButton(/Delete Bubble Wall/).click(); await p.waitForTimeout(400);
  log('delete toast:', await toast(), '| still there?', await p.locator('.station-card', { hasText: 'Bubble Wall' }).count());
  await p.locator('.toast button', { hasText: 'Undo' }).click(); await p.waitForTimeout(400);
  log('undo:', await toast(), '| back?', await p.locator('.station-card', { hasText: 'Bubble Wall' }).count());

  // on the board?
  await p.goto(`${BASE}/board/#/board/2027-04-18`); await p.waitForTimeout(600);
  log('board rack:', (await p.locator('.rack', { hasText: 'Bubble Wall' }).first().locator('.rack-head').textContent()).replace(/\s+/g, ' ').trim());

  // --- templates
  await p.goto(`${BASE}/board/#/admin/stations`); await p.waitForTimeout(400);
  log('templates:', (await p.locator('.template').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim().slice(0, 70)).join(' | '));

  // --- add a family, then delete it
  await p.goto(`${BASE}/board/#/admin/families`); await p.waitForTimeout(400);
  await p.locator('.admin-actions button', { hasText: 'Add a family' }).click(); await p.waitForTimeout(300);
  await p.fill('dialog[open] [name=name]', 'Narwhal family');
  await p.fill('dialog[open] [name=child]', 'Pickle');
  await p.locator('dialog[open] .seg-opt', { hasText: 'PM' }).first().click();
  await p.fill('dialog[open] [name=p1name]', 'Robin Narwhal');
  await p.fill('dialog[open] [name=p1email]', 'demo61@example.com');
  await p.fill('dialog[open] [name=p1phone]', '(510) 555-0300');
  await p.fill('dialog[open] [name=p2name]', 'Alex Narwhal');
  await p.fill('dialog[open] [name=p2email]', 'demo61@example.com');
  await dlgButton(/Add family/).click(); await p.waitForTimeout(200);
  log('same-email refusal:', await p.locator('dialog[open] .form-error').textContent());
  await p.fill('dialog[open] [name=p2email]', 'demo61b@example.com');
  await dlgButton(/Add family/).click(); await p.waitForTimeout(400);
  log('add family:', await toast());
  await p.fill('.search', 'narwhal'); await p.waitForTimeout(400);
  log('found:', await p.locator('.family-card').count());
  await p.screenshot({ path: out('admin-families.png') });

  // --- spreadsheet: download, re-upload unchanged, then upload an edited copy
  await p.goto(`${BASE}/board/#/admin/sheet`); await p.waitForTimeout(400);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('button', { hasText: 'Download Excel' }).click()]);
  const file = out(dl.suggestedFilename()); await dl.saveAs(file);
  log('downloaded:', path.basename(file), fs.statSync(file).size, 'bytes');
  await p.waitForTimeout(400);
  await p.setInputFiles('.dropzone input', file); await p.waitForTimeout(800);
  log('re-upload:', (await p.locator('.plan').textContent()).replace(/\s+/g, ' ').trim().slice(0, 220));

  // the site changes after the export...
  await p.goto(`${BASE}/board/#/admin/families`); await p.waitForTimeout(300);
  await p.fill('.search', 'Fox'); await p.waitForTimeout(300);
  await p.locator('.family-card', { hasText: 'Fox family' }).locator('button', { hasText: 'Edit' }).click(); await p.waitForTimeout(300);
  await p.fill('dialog[open] [name=notes]', 'Site note'); await dlgButton(/Save family/).click(); await p.waitForTimeout(400);
  // ...and someone edits the spreadsheet: Fox notes (conflict), Bear phone (clean change), a new family, a station count
  const buf = fs.readFileSync(file).toString('base64');
  const edited = await p.evaluate(async (b64) => {
    const x = await import('/js/xlsx.js');
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const sheets = await x.readSpreadsheet(new File([bytes], 'in.xlsx'));
    const fam = sheets.find((s) => s.name === 'Families'), stn = sheets.find((s) => s.name === 'Stations');
    const fox = fam.rows.find((r) => r[1] === 'Fox family'); fox[12] = 'Sheet note';
    const bear = fam.rows.find((r) => r[1] === 'Bear family'); bear[8] = '(510) 555-9999';
    fam.rows.push(['', 'Yak family', '🐂', 'Tuba', 'AM', '2', 'Pat Yak', 'yak@example.com', '', '', '', '', 'From the sheet']);
    const sock = stn.rows.find((r) => r[1] === 'Sock Drop'); sock[8] = '3';
    const blob = x.writeXlsx(sheets.map((s) => ({ name: s.name, rows: s.rows })));
    const ab = new Uint8Array(await blob.arrayBuffer());
    let s = ''; for (const c of ab) s += String.fromCharCode(c); return btoa(s);
  }, buf);
  const file2 = out('edited.xlsx'); fs.writeFileSync(file2, Buffer.from(edited, 'base64'));
  await p.goto(`${BASE}/board/#/admin/sheet`); await p.waitForTimeout(400);
  await p.setInputFiles('.dropzone input', file2); await p.waitForTimeout(800);
  log('banner:', (await p.locator('.serial-banner').textContent()).replace(/\s+/g, ' ').trim());
  log('items:', (await p.locator('.plan-item').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim().slice(0, 110)).join('\n   '));
  await p.screenshot({ path: out('admin-import.png'), fullPage: true });
  await p.locator('.plan .btn.green').click(); await p.waitForTimeout(500);
  log('apply:', await toast());
  log('exports:', (await p.locator('.exports li').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim()).join(' | '));

  // --- co-admin can't delete; team page is root-only
  await viewAs(/Helper · co-admin/);
  await p.goto(`${BASE}/board/#/admin/team`); await p.waitForTimeout(400);
  log('team as co-admin:', (await p.locator('.root-card .form-intro').textContent()).trim());
  await p.goto(`${BASE}/board/#/admin/families`); await p.waitForTimeout(400);
  await p.locator('.family-card').first().locator('button', { hasText: 'Delete' }).click(); await p.waitForTimeout(300);
  log('co-admin delete:', await toast());

  // --- root assigns a co-admin
  await viewAs(/root/);
  await p.goto(`${BASE}/board/#/admin/team`); await p.waitForTimeout(400);
  await p.locator('button', { hasText: 'Give someone a role' }).click(); await p.waitForTimeout(300);
  await p.fill('dialog[open] [name=email]', 'admin@ecpckids.com'); await dlgButton(/Give role/).click(); await p.waitForTimeout(300);
  log('root refusal:', await p.locator('dialog[open] .form-error').textContent());
  await p.fill('dialog[open] [name=email]', 'demo02@example.com'); await p.fill('dialog[open] [name=reason]', 'Test: the MAD board asked for a helper'); await dlgButton(/Give role/).click(); await p.waitForTimeout(400);
  log('give role:', await toast());
  log('co-admins:', (await p.locator('.team-person').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim().slice(0, 60)).join(' | '));
  await p.screenshot({ path: out('admin-team.png') });

  // --- lock override, with the tell-the-family reminder
  await viewAs(/Coordinator · admin/);
  await openDemoBar(p); await p.locator('#demo-bar select').nth(1).selectOption('2027-04-15T21:00:00-07:00'); await p.waitForTimeout(400); // Apr 15, 9 pm: weekend locked
  await p.goto(`${BASE}/board/#/board/2027-04-18`); await p.waitForTimeout(700);
  const locked = p.locator('.strip.closed.pickable').first();
  log('locked cards pickable by admin:', await p.locator('.strip.closed.pickable').count());
  const name = (await locked.locator('.fam').textContent()).trim();
  await locked.click(); await p.waitForTimeout(600);
  await p.locator('.open-slot').first().click(); await p.waitForTimeout(400);
  log('override dialog:', (await p.locator('dialog[open] h2').textContent()).trim());
  await dlgButton(/Override and move/).click(); await p.waitForTimeout(400);
  if (await dlgButton(/Do it anyway/).count()) { await dlgButton(/Do it anyway/).click(); await p.waitForTimeout(400); }
  log('tell dialog:', (await p.locator('dialog[open]').textContent()).replace(/\s+/g, ' ').trim().slice(0, 200), '| moved:', name);
  await p.screenshot({ path: out('admin-tell.png') });
  await dlgButton(/I’ll tell them/).click(); await p.waitForTimeout(400);
  await p.goto(`${BASE}/board/#/admin`); await p.waitForTimeout(500);
  log('to tell:', (await p.locator('.tell-panel').textContent().catch(() => 'none')).replace(/\s+/g, ' ').trim().slice(0, 160));
  log('nav badge:', await p.locator('.nav .count-dot').textContent().catch(() => 'none'));
  await p.locator('.tell-panel input[type=checkbox]').first().click(); await p.waitForTimeout(400);
  log('after tick:', await toast());

  // --- activity
  await p.goto(`${BASE}/board/#/admin/activity`); await p.waitForTimeout(400);
  log('activity:', (await p.locator('.log li').allTextContents()).slice(0, 8).map((t) => t.replace(/\s+/g, ' ').trim()).join('\n   '));

  // --- phone width
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(`${BASE}/board/#/admin/stations`); await p.waitForTimeout(400);
  await p.locator('.admin-actions button', { hasText: 'Add a station' }).click(); await p.waitForTimeout(300);
  await p.screenshot({ path: out('admin-phone-form.png') });
  const wide = await p.evaluate(() => document.documentElement.scrollWidth);
  log('phone page width:', wide);

  log('errors', errs);
  await b.close();
})();
