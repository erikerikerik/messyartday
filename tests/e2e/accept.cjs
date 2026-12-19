const { chromium } = require('./signed-in.cjs');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.goto('http://localhost:8765/board/#/mine'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(600);
  const before = (await p.locator('.my-card .where').allTextContents());
  await p.locator('.request button', { hasText: 'Accept' }).click(); await p.waitForTimeout(700);
  const after = (await p.locator('.my-card .where').allTextContents());
  console.log('before', before, 'after', after, 'toast', await p.locator('.toast').last().textContent());
  // proposer side sees the result
  const uni = await p.evaluate(() => [...document.querySelectorAll('select[aria-label="View as"] option')].find(o => o.textContent.includes('Unicorn')).value);
  await p.selectOption('select[aria-label="View as"]', uni); await p.waitForTimeout(500);
  console.log('unicorn bell:', await p.locator('.bell .count').textContent().catch(()=>'none'), '| recent:', (await p.locator('.notes li').first().textContent()));
  await p.screenshot({ path: require('path').join(__dirname, 'out', 'unicorn.png') });
  console.log('errors', errs); await b.close();
})();
