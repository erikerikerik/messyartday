// "+" add boxes on the coordinator's Stations (one per area) and Families pages.
// node tests/e2e/addbox.cjs  (against `python3 -m http.server 8765` in public/, or BASE=...)
const { chromium } = require('playwright');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8765';
const fail = (m) => { console.error('FAIL', m); process.exitCode = 1; };

(async () => {
  const b = await chromium.launch();
  for (const width of [1400, 390]) {
    const p = await b.newPage({ viewport: { width, height: 900 } });
    const errs = [];
    p.on('pageerror', (e) => errs.push(String(e)));
    await p.goto(`${BASE}/#/mine`); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
    const sel = p.locator('#demo-bar select').first();
    const label = (await sel.locator('option').allTextContents()).find((o) => /Coordinator/.test(o));
    await sel.selectOption({ label }); await p.waitForTimeout(400);
    await p.goto(`${BASE}/#/admin/stations`); await p.waitForTimeout(600);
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
    await p.goto(`${BASE}/#/admin/families`); await p.waitForTimeout(600);
    if (await p.locator('.family-grid .add-box').count() !== 1) fail('families: no add box');
    await p.locator('.family-grid .add-box').click(); await p.waitForTimeout(250);
    if (!/Add a family/.test(await p.locator('dialog[open]').innerText())) fail('families: box did not open the form');
    if (errs.length) fail(errs.join('\n'));
    console.log(width, 'areas', areas, 'boxes', boxes);
    await p.close();
  }
  await b.close();
  if (!process.exitCode) console.log('addbox: ok');
})();
