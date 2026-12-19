// Front page + sign-in pop-up + the board's gate.
// node tests/e2e/frontdoor.cjs  (BASE defaults to the local server)
const { chromium } = require('playwright');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8765';
const OUT = path.join(__dirname, 'out');
const ok = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } };

(async () => {
  require('fs').mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const errs = [];
  for (const width of [1280, 390]) {
    const p = await (await b.newContext({ viewport: { width, height: 860 } })).newPage();
    p.on('pageerror', (e) => errs.push(`${width} ${e}`));
    await p.goto(`${BASE}/`); await p.waitForTimeout(400);
    ok(await p.locator('.signin-btn').isVisible(), `${width}: sign-in button visible at top`);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(over <= 0, `${width}: no sideways scroll (${over}px)`);
    await p.screenshot({ path: path.join(OUT, `front-${width}.png`) });

    await p.click('.signin-btn'); await p.waitForTimeout(150);
    ok(await p.locator('#signin').isVisible(), 'pop-up opens');
    ok(await p.evaluate(() => document.activeElement.id) === 'signin-email', 'focus starts on email');
    await p.fill('#signin-email', 'not-an-email'); await p.fill('#signin-pin', '123456'); await p.click('#signin-submit');
    ok(await p.locator('#signin-email-err').isVisible(), 'bad email explained');
    await p.fill('#signin-email', '1@2.com'); await p.fill('#signin-pin', '12345'); await p.click('#signin-submit'); await p.waitForTimeout(600);
    const alertText = await p.locator('#signin-alert').innerText();
    ok(/PIN is wrong/.test(alertText) && /4 tries left/.test(alertText), `wrong PIN alert: ${alertText}`);
    if (width === 390) await p.screenshot({ path: path.join(OUT, 'front-wrongpin-390.png') });
    await p.fill('#signin-pin', 'abc12'); ok(await p.inputValue('#signin-pin') === '12', 'PIN box keeps digits only');

    await p.click('#to-forgot'); await p.waitForTimeout(100);
    ok(await p.inputValue('#forgot-email') === '1@2.com', 'forgot PIN carries the email over');
    await p.click('#forgot-form button[type=submit]'); await p.waitForTimeout(100);
    ok((await p.locator('#sent-email').innerText()) === '1@2.com', 'sent screen names the email');
    await p.click('[data-pane=sent] [data-back]'); await p.waitForTimeout(100);

    await p.fill('#signin-email', 'admin@ecpckids.com');
    ok(await p.locator('#owner-note').isVisible(), 'root account asks for an emailed code');
    await p.fill('#signin-email', '1@2.com');
    ok(!(await p.locator('#owner-note').isVisible()), 'owner note hides for other emails');

    await p.fill('#signin-pin', '123456'); await p.click('#signin-submit');
    await p.waitForURL(/\/board\/#\/mine/, { timeout: 5000 }); await p.waitForTimeout(700);
    ok(/Welcome, 1@2.com/.test(await p.locator('#toasts').innerText()), 'welcome toast after sign-in');
    ok(await p.locator('.who .signout').isVisible(), 'board has Sign out');
    if (width === 390) await p.screenshot({ path: path.join(OUT, 'board-after-signin-390.png') });
    await p.click('.who .signout'); await p.waitForURL(`${BASE}/`); await p.waitForTimeout(300);
    ok((await p.locator('.signin-label').first().innerText()) === 'Sign in', 'signed out on the front page');
  }

  // Deep link while signed out: gate → front page → sign in → back to that page, as that person.
  const p = await (await b.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
  p.on('pageerror', (e) => errs.push(`gate ${e}`));
  await p.goto(`${BASE}/board/#/admin/stations`); await p.waitForURL(/\?next=/); await p.waitForTimeout(300);
  ok(await p.locator('#signin').isVisible(), 'gate opens sign-in');
  ok(/Sign in to see the shift board/.test(await p.locator('#signin-sub').innerText()), 'gate explains why');
  await p.fill('#signin-email', 'Coordinator@Example.com'); await p.fill('#signin-pin', '654321'); await p.click('#signin-submit');
  await p.waitForURL(/\/board\/#\/admin\/stations/, { timeout: 5000 }); await p.waitForTimeout(700);
  ok(/ADMIN/.test(await p.locator('.who').innerText()), 'known demo email signs in as that person');
  // Old-style link while signed in goes straight through.
  await p.goto(`${BASE}/#/committee`); await p.waitForURL(/\/board\/#\/committee/, { timeout: 5000 });
  // Lockout after 5 wrong tries.
  await p.evaluate(() => localStorage.removeItem('mad.session'));
  await p.goto(`${BASE}/`); await p.click('.signin-btn');
  await p.fill('#signin-email', '1@2.com');
  for (let i = 0; i < 5; i++) { await p.fill('#signin-pin', '1'); await p.click('#signin-submit'); await p.waitForTimeout(550); }
  ok(/Too many wrong PINs/.test(await p.locator('#signin-alert').innerText()), 'locks after 5 wrong');
  ok(await p.locator('#signin-submit').isDisabled(), 'button disabled while locked');

  console.log('frontdoor errors', errs);
  ok(!errs.length, 'no page errors');
  await b.close();
})();
