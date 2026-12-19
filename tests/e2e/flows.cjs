const { chromium } = require('./signed-in.cjs');
const log = (...a) => console.log(...a);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
  const toastText = async () => (await p.locator('.toast').last().textContent().catch(()=>'')).trim();
  await p.goto('http://localhost:8765/board/#/mine'); await p.waitForTimeout(500);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(600);

  // 1. Move via My shifts → placing mode
  await p.locator('.my-card .btn', { hasText: 'Move' }).first().click(); await p.waitForTimeout(700);
  log('placing bar:', (await p.locator('#placing-bar').textContent()).replace(/\s+/g,' '));
  log('green spots:', await p.locator('.target-ok').count(), 'swap targets:', await p.locator('.target-trade').count(), 'locked:', await p.locator('.target-locked').count(), 'no:', await p.locator('.target-no').count());
  await p.screenshot({ path: require('path').join(__dirname, 'out', 'placing.png') });

  // 2. Drop on a green spot, then Undo
  await p.locator('.open-slot.target-ok').first().click(); await p.waitForTimeout(400);
  if (await p.locator('dialog[open]').count()) { log('warning dialog:', (await p.locator('dialog[open] h2').textContent())); await p.locator('dialog[open] button', { hasText: 'Move it anyway' }).click(); await p.waitForTimeout(500); }
  log('move toast:', await toastText());
  await p.screenshot({ path: require('path').join(__dirname, 'out', 'moved.png') });
  await p.locator('.toast button', { hasText: 'Undo' }).click(); await p.waitForTimeout(500);
  log('undo toast:', await toastText());

  // 3. Locked card
  await p.locator('.strip.mine.pickable').first().click(); await p.waitForTimeout(600);
  if (await p.locator('.strip.target-locked').count()) {
    await p.locator('.strip.target-locked').first().click(); await p.waitForTimeout(300);
    log('locked dialog:', (await p.locator('dialog[open]').textContent()).replace(/\s+/g,' ').slice(0,160));
    await p.locator('dialog[open] button').first().click(); await p.waitForTimeout(200);
  }
  // 4. Blocked spot
  if (await p.locator('.open-slot.target-no').count()) {
    await p.locator('.open-slot.target-no').first().click(); await p.waitForTimeout(300);
    log('blocked toast:', await toastText());
  }
  // 5. Trade request (look across days)
  let found = false;
  for (const d of ['2027-04-18','2027-04-17','2027-04-16','2027-04-19']) {
    await p.evaluate((d) => { location.hash = '#/board/' + d; }, d); await p.waitForTimeout(700);
    if (await p.locator('.strip.target-trade').count()) { found = true; break; }
  }
  log('trade target found:', found);
  if (found) {
    await p.locator('.strip.target-trade').first().click(); await p.waitForTimeout(300);
    await p.screenshot({ path: require('path').join(__dirname, 'out', 'trade-dialog.png') });
    await p.fill('dialog[open] textarea', 'Mornings work better for us!');
    await p.locator('dialog[open] button', { hasText: 'Send trade request' }).click(); await p.waitForTimeout(500);
    log('propose toast:', await toastText());
  }
  await p.goto('http://localhost:8765/board/#/mine'); await p.waitForTimeout(500);
  log('outgoing requests:', await p.locator('.panel.blue .request').count());

  // 6. Relocate the seeded incoming request (reset first: the move above closed it)
  await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(700);
  await p.locator('.request button', { hasText: 'Move mine' }).click(); await p.waitForTimeout(700);
  log('relocate bar:', (await p.locator('#placing-bar').textContent()).replace(/\s+/g,' '));
  const ok = await p.locator('.open-slot.target-ok').count(); log('relocate spots:', ok);
  if (ok) { await p.locator('.open-slot.target-ok').first().click(); await p.waitForTimeout(500); log('relocate toast:', await toastText()); }

  // 7. Mouse drag: pick up a card and drop on a green spot
  await p.goto('http://localhost:8765/board/#/board/2027-04-18'); await p.waitForTimeout(600);
  const card = p.locator('.strip.mine.pickable').first();
  if (await card.count()) {
    const cb = await card.boundingBox();
    await p.mouse.move(cb.x + 30, cb.y + 20); await p.mouse.down(); await p.mouse.move(cb.x + 60, cb.y + 60, { steps: 5 }); await p.waitForTimeout(600);
    log('drag ghost present:', await p.locator('.drag-ghost').count());
    const tgt = p.locator('.open-slot.target-ok').first();
    if (await tgt.count()) { await tgt.scrollIntoViewIfNeeded().catch(()=>{}); const tb = await tgt.boundingBox();
      await p.mouse.move(tb.x + tb.width/2, tb.y + tb.height/2, { steps: 10 }); await p.screenshot({ path: require('path').join(__dirname, 'out', 'drag.png') }); await p.mouse.up(); await p.waitForTimeout(500);
      log('drag toast:', await toastText()); }
    else await p.mouse.up();
  }

  // 8. Accept as the other family: switch viewer to the family we proposed to
  // 9. Lock window
  await p.selectOption('select[aria-label="Demo clock"]', '2027-04-15T21:00:00-07:00'); await p.waitForTimeout(400);
  await p.goto('http://localhost:8765/board/#/mine'); await p.waitForTimeout(500);
  log('closed messages after Apr 15:', await p.locator('.closed-msg').count());
  // 10. Admin view
  const adminId = await p.evaluate(() => [...document.querySelectorAll('select[aria-label="View as"] option')].find(o => o.textContent.includes('Coordinator')).value);
  await p.selectOption('select[aria-label="View as"]', adminId); await p.waitForTimeout(400);
  await p.goto('http://localhost:8765/board/#/board/2027-04-19'); await p.waitForTimeout(500);
  log('admin pickable on Monday:', await p.locator('.strip.pickable').count());
  log('errors:', errs);

  // Phone: long-press drag with touch
  const ph = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const q = await ph.newPage(); q.on('pageerror', e => errs.push('phone ' + e));
  await q.goto('http://localhost:8765/board/#/mine'); await q.waitForTimeout(600);
  await q.locator('.my-card .btn', { hasText: 'Move' }).first().tap(); await q.waitForTimeout(800);
  await q.screenshot({ path: require('path').join(__dirname, 'out', 'phone-placing.png') });
  log('phone green:', await q.locator('.target-ok').count(), 'errors:', errs);
  await b.close();
})();
