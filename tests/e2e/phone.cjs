// T1.8/T1.11 phone pass: the demo bar folds behind "Demo ▾", the header is one short row plus a
// sideways menu, nothing is wider than a 360 px screen, and touch buttons are at least 44 px tall.
// node tests/e2e/phone.cjs   (BASE defaults to the local server)
const { chromium } = require('./signed-in.cjs');
const BASE = process.env.BASE || 'http://localhost:8765';
const fail = (m) => { console.error('FAIL', m); process.exitCode = 1; };

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true });
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  const go = async (hash) => { await p.goto(`${BASE}/board/${hash}`); await p.reload(); await p.waitForTimeout(700); };
  await p.goto(`${BASE}/board/#/mine`); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(500);

  // Folded demo bar, short header.
  if (await p.locator('#demo-bar select').first().isVisible()) fail('demo menus should start folded on a phone');
  if (!/Sam, Otter family/.test(await p.locator('.demo-now').innerText())) fail('folded bar should say who you are viewing as');
  const bottom = await p.evaluate(() => document.querySelector('.header').getBoundingClientRect().bottom);
  if (bottom > 175) fail(`demo bar + header take ${bottom}px; should be under 175`);
  // Open it, switch viewer, it still works.
  await p.locator('.demo-toggle').click(); await p.waitForTimeout(200);
  if (!await p.locator('#demo-bar select').first().isVisible()) fail('Demo ▾ should open the menus');
  if ((await p.locator('.demo-toggle').getAttribute('aria-expanded')) !== 'true') fail('toggle should say it is open');
  const sel = p.locator('#demo-bar select').first();
  const label = (await sel.locator('option').allTextContents()).find((o) => /Coordinator · admin/.test(o));
  await sel.selectOption({ label }); await p.waitForTimeout(500);
  if (!/MAD Coordinator/.test(await p.locator('.demo-now').innerText())) fail('folded line should follow View as');
  await p.locator('.demo-toggle').click(); await p.waitForTimeout(200);
  if (await p.locator('#demo-bar select').first().isVisible()) fail('Close ▴ should fold it again');

  // The open page's menu link is in sight, and every page fits 360 px.
  for (const r of ['#/mine', '#/board/2027-04-18', '#/now', '#/admin', '#/admin/stations', '#/admin/families', '#/admin/print', '#/admin/activity', '#/admin/draft', '#/committee']) {
    await go(r);
    const res = await p.evaluate(() => {
      const cur = document.querySelector('#header .nav [aria-current]');
      const cr = cur?.getBoundingClientRect();
      const small = [...document.querySelectorAll('#app .btn, #header .signout')].filter((el) => { const x = el.getBoundingClientRect(); return x.width && x.height < 44; }).map((el) => el.innerText.trim().slice(0, 20));
      return { wide: document.documentElement.scrollWidth - innerWidth, curOk: !cr || (cr.left >= 0 && cr.right <= innerWidth + 1), small };
    });
    if (res.wide > 0) fail(`${r}: page is ${res.wide}px wider than the screen`);
    if (!res.curOk) fail(`${r}: the open page's menu link is off screen`);
    if (res.small.length) fail(`${r}: buttons under 44px on touch: ${res.small.slice(0, 4).join(', ')}`);
  }

  // Desktop keeps the full bar, no toggle.
  const d = await b.newPage({ viewport: { width: 1280, height: 800 } });
  await d.goto(`${BASE}/board/#/mine`); await d.waitForTimeout(600);
  if (await d.locator('.demo-toggle').isVisible() || !await d.locator('#demo-bar select').first().isVisible()) fail('desktop should show the full demo bar');

  if (errs.length) fail(`page errors: ${errs.join(' | ')}`);
  await b.close();
  console.log(process.exitCode ? 'phone: FAILED' : 'phone: ok');
})();
