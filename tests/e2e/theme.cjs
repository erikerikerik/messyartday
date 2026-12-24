// Playful is the first-visit default, including with reduced motion.
// Check saved choices and the Calm palette, motion and contrast.
// node tests/e2e/theme.cjs  (against `python3 -m http.server 8765` in public/, or BASE=...)
const { chromium, openDemoBar } = require('./signed-in.cjs');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8765';
const OUT = path.join(__dirname, 'out');
const fail = (m) => { console.error('FAIL', m); process.exitCode = 1; };

const PALETTE = ['#ffffff', '#f4f5f6', '#1a1a1a', '#4f565d', '#c4c9ce', '#1f5fbf', '#e7f0fb', '#1e6e31', '#e6f4ea',
  '#7a4f00', '#fff4d6', '#b3261e', '#fde7e5', '#b88a00', '#3d8b3d', '#2f80c2', '#6f55c9', '#c2477a'];

// Every color the page actually paints (text, backgrounds, borders, outlines, SVG, gradients),
// alpha ignored. Returns { colors: {hex: example}, contrast: [failures] }.
function audit() {
  const hex = (c) => {
    const m = c.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);
    if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return null;
    return '#' + [1, 2, 3].map((i) => Math.round(Number(m[i])).toString(16).padStart(2, '0')).join('');
  };
  const colors = {};
  const add = (c, el, what) => { const h = hex(c); if (h && !colors[h]) colors[h] = `${what} on ${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`; };
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el) || el.closest('[hidden], .sr, .drag-ghost')) continue;
    for (const pseudo of [null, '::before', '::after']) {
      const cs = getComputedStyle(el, pseudo);
      if (pseudo && (cs.content === 'none' || cs.content === 'normal' || cs.display === 'none')) continue;
      if (el.textContent.trim() || pseudo) add(cs.color, el, 'color');
      add(cs.backgroundColor, el, 'background');
      for (const side of ['Top', 'Right', 'Bottom', 'Left']) if (parseFloat(cs[`border${side}Width`]) > 0 && cs[`border${side}Style`] !== 'none') add(cs[`border${side}Color`], el, 'border');
      if (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) add(cs.outlineColor, el, 'outline');
      if (el instanceof SVGGeometryElement) { add(cs.fill, el, 'fill'); add(cs.stroke, el, 'stroke'); }
      for (const c of (cs.backgroundImage.match(/rgba?\([^)]*\)/g) || [])) add(c, el, 'gradient');
    }
  }
  // Contrast of text against the first opaque background behind it.
  const lum = (h) => { const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const contrast = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el) || el.closest('[hidden], .sr, [aria-hidden="true"]')) continue;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && /[A-Za-z0-9]/.test(n.textContent));
    if (!own) continue;
    const cs = getComputedStyle(el);
    let bg = null;
    for (let a = el; a; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (s.backgroundImage !== 'none' && !s.backgroundImage.startsWith('linear')) { bg = 'image'; break; }
      const m = s.backgroundColor.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);
      if (m && (m[4] === undefined || Number(m[4]) > 0.9)) { bg = hex(s.backgroundColor); break; }
    }
    if (!bg || bg === 'image') continue;
    const fg = hex(cs.color); if (!fg) continue;
    const big = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && Number(cs.fontWeight) >= 700);
    const r = ratio(fg, bg);
    if (r < (big ? 3 : 4.5)) contrast.push(`${r.toFixed(2)} ${fg} on ${bg}: "${el.textContent.trim().slice(0, 40)}"`);
  }
  return { colors, contrast };
}

const viewAs = async (p, re) => {
  await openDemoBar(p);
  const sel = p.locator('#demo-bar select').first();
  const label = (await sel.locator('option').allTextContents()).find((o) => re.test(o));
  if (!label) throw new Error(`no viewer ${re}`);
  await sel.selectOption({ label }); await p.waitForTimeout(400);
};

async function check(p, name) {
  await p.waitForTimeout(500);
  const anims = await p.evaluate(() => document.getAnimations().length);
  if (anims) fail(`${name}: ${anims} animations running in Calm`);
  const { colors, contrast } = await p.evaluate(audit);
  const extra = Object.entries(colors).filter(([h]) => !PALETTE.includes(h));
  const n = Object.keys(colors).length;
  if (extra.length) fail(`${name}: ${extra.length} colors outside the Calm palette: ${extra.map(([h, w]) => `${h} (${w})`).join('; ')}`);
  if (n > 18) fail(`${name}: ${n} colors`);
  if (contrast.length) fail(`${name}: low contrast: ${contrast.slice(0, 6).join(' | ')}`);
  console.log(`${name}: ${n} colors, ${contrast.length} contrast problems`);
}

(async () => {
  const b = await chromium.launch();
  const errs = [];

  // 1. First visit is Playful; the switch flips it, and the choice survives a reload and the trip to the board.
  {
    const p = await b.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'no-preference' });
    p.on('pageerror', (e) => errs.push(String(e)));
    await p.goto(`${BASE}/`); await p.evaluate(() => localStorage.removeItem('mad.theme')); await p.reload();
    const eyes = p.locator('.look-trigger');
    const calm = p.locator('[data-look="calm"]');
    if (await p.locator('.signin-btn + .look-picker').count() !== 1) fail('eyes should follow sign in');
    if (await p.locator('.nav-actions a[href="#visit"]').count()) fail('duplicate visit button');
    if (await p.locator('[data-look="playful"]').getAttribute('aria-pressed') !== 'true') fail('Playful should be selected');
    await eyes.hover();
    if (await eyes.getAttribute('aria-expanded') !== 'false') fail('picker opened immediately');
    await p.waitForSelector('#look-options:not([inert])', { state: 'attached' });
    await calm.hover();
    await calm.click();
    if (await calm.getAttribute('aria-pressed') !== 'true') fail('Calm was not selected');
    await eyes.press('ArrowDown');
    if (!await calm.evaluate(el => el === document.activeElement)) fail('keyboard focus');
    await p.keyboard.press('Escape');
    if (await eyes.getAttribute('aria-expanded') !== 'false') fail('Escape did not close picker');
    await p.reload();
    if (await p.evaluate(() => document.documentElement.dataset.theme) !== 'calm') fail('Calm lost on reload');
    await check(p, 'front page');
    await p.screenshot({ path: path.join(OUT, 'calm-front-1280.png') });
    await p.locator('.signin-btn').first().click(); await p.waitForTimeout(300);
    await check(p, 'sign-in pop-up');
    await p.keyboard.press('Escape');

    await p.goto(`${BASE}/board/#/mine`); await p.waitForTimeout(600);
    if (await p.evaluate(() => document.documentElement.dataset.theme) !== 'calm') fail('board did not pick up Calm');
    if (await p.locator('.who .signout + .look-picker:last-child').count() !== 1) fail('board: picker must follow Sign out');
    if (await calm.getAttribute('aria-pressed') !== 'true') fail('board: Calm should be selected');
    await check(p, 'my shifts');
    const filled = await p.locator('.progress i.on').evaluateAll(items => items.every(el =>
      getComputedStyle(el).backgroundColor === 'rgb(30, 110, 49)' &&
      getComputedStyle(el, '::after').borderBottomWidth === '2px'));
    if (!filled) fail('placed shifts need green fills and white checks');
    if (!(await p.locator('.needs').count())) console.log('(no "needs you" items for this viewer)');
    await p.screenshot({ path: path.join(OUT, 'calm-mine-1280.png'), fullPage: true });
    // The event-day card (T1.17), on shift and with a shift ending.
    for (const [iso, name] of [['2027-04-18T10:45:00-07:00', 'event-day card'], ['2027-04-18T12:50:00-07:00', 'event-day card, ending']]) {
      await p.evaluate(async (t) => { const { api } = await import('/js/api.mock.js'); api.demo.setClock(t); }, iso);
      await p.goto(`${BASE}/board/#/mine`); await p.reload(); await p.waitForTimeout(600);
      if (!await p.locator('.now-card').count()) fail(`${name}: no NOW card`);
      await check(p, name);
    }
    await p.screenshot({ path: path.join(OUT, 'calm-today-1280.png') });
    await p.evaluate(async () => { const { api } = await import('/js/api.mock.js'); api.demo.setClock('2027-03-15T10:00:00-07:00'); });
    await viewAs(p, /Coordinator/);
    for (const [route, name] of [['#/board/2027-04-18', 'board'], ['#/admin', 'admin'], ['#/admin/stations', 'stations'], ['#/admin/families', 'families'], ['#/admin/print', 'print sheets'], ['#/admin/activity', 'activity'], ['#/admin/draft', 'draft'], ['#/committee', 'committee']]) {
      await p.goto(`${BASE}/board/${route}`); await p.waitForTimeout(700);
      await check(p, name);
      if (name === 'draft') { await p.locator('button', { hasText: 'Try a new seed' }).click(); await check(p, 'draft preview'); }
      if (name === 'board') await p.screenshot({ path: path.join(OUT, 'calm-board-1280.png') });
    }
    // Root's New year page (T1.16), with the danger zone showing.
    await viewAs(p, /root/);
    await p.goto(`${BASE}/board/#/admin/season`); await p.waitForTimeout(700);
    if (!await p.locator('.danger-zone').count()) fail('new year: no danger zone');
    await check(p, 'new year');
    await viewAs(p, /Coordinator/);
    // The coordinator's Right now screen on event day (T1.18).
    await p.evaluate(async () => { const { api } = await import('/js/api.mock.js'); api.demo.setClock('2027-04-18T10:45:00-07:00'); });
    await p.goto(`${BASE}/board/#/now`); await p.reload(); await p.waitForTimeout(700);
    if (!await p.locator('.fire').count()) fail('right now: no cards to audit');
    await check(p, 'right now');
    await p.screenshot({ path: path.join(OUT, 'calm-rightnow-1280.png'), fullPage: true });
    await p.evaluate(async () => { const { api } = await import('/js/api.mock.js'); api.demo.setClock('2027-03-15T10:00:00-07:00'); });
    // And back: one tap restores Playful.
    await eyes.hover();
    await p.waitForSelector('#look-options:not([inert])', { state: 'attached' });
    await p.locator('[data-look="playful"]').click();
    if (await p.evaluate(() => document.documentElement.dataset.theme) !== 'playful') fail('switch did not go back to Playful');
    await p.context().close();
  }

  // 2. Check Playful with reduced motion, then audit the mobile Calm layout.
  {
    const p = await b.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', hasTouch: true });
    p.on('pageerror', (e) => errs.push(String(e)));
    await p.goto(`${BASE}/`);
    if (await p.evaluate(() => document.documentElement.dataset.theme) !== 'playful') fail('reduced motion changed the default theme');
    if (await p.evaluate(() => document.getAnimations().some(a => a.playState === 'running'))) fail('motion is still running');
    await p.locator('.look-trigger').tap();
    if (await p.evaluate(() => document.getAnimations().length)) fail('reduced motion picker animated');
    const box = await p.locator('#look-options').boundingBox();
    if (!box || box.x < 0 || box.x + box.width > 390) fail('picker outside phone viewport');
    await p.locator('[data-look="calm"]').tap();
    if (await p.evaluate(() => document.documentElement.dataset.theme) !== 'calm') fail('mobile Calm choice failed');
    const scroll = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (scroll > 0) fail(`front page scrolls sideways by ${scroll}px at 390`);
    const menuRight = await p.evaluate(() => document.querySelector('.menu-toggle').getBoundingClientRect().right);
    if (menuRight > 390) fail(`front page Menu button is cut off at 390 (right edge ${menuRight})`);
    await p.screenshot({ path: path.join(OUT, 'calm-front-390.png') });
    await p.goto(`${BASE}/board/#/mine`); await p.waitForTimeout(600);
    await p.locator('.look-trigger').tap();
    const boardBox = await p.locator('#look-options').boundingBox();
    if (!boardBox || boardBox.height > 70 || boardBox.x < 0 || boardBox.x + boardBox.width > 390) fail('board picker outside phone viewport');
    await p.locator('[data-look="calm"]').tap();
    const scroll2 = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (scroll2 > 0) fail(`board scrolls sideways by ${scroll2}px at 390`);
    await p.screenshot({ path: path.join(OUT, 'calm-mine-390.png'), fullPage: true });
    await p.context().close();
  }

  if (errs.length) fail(`page errors: ${errs.join(' | ')}`);
  await b.close();
  console.log(process.exitCode ? 'theme: FAILED' : 'theme: ok');
})();
