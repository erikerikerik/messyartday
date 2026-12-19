// Boxes that need a parent's attention wiggle until pointed at or tapped:
// the "I've seen our shifts" box, incoming swap requests, and cards the coordinator moved.
// node tests/e2e/attention.cjs   (BASE defaults to the local server)
const { chromium } = require('./signed-in.cjs');
const BASE = process.env.BASE || 'http://localhost:8765';
const fail = (m) => { console.error('FAIL', m); process.exitCode = 1; };

(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(`${BASE}/board/#/mine`); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(600);
  const anim = (sel) => p.locator(sel).first().evaluate((el) => getComputedStyle(el).animationName);
  const count = (sel) => p.locator(sel).count();
  const out = {};

  // Sam Otter starts unchecked, with an incoming swap request.
  out.ackWiggles = await anim('.ack');
  out.requestsWiggling = await count('.request.needs');
  if (out.ackWiggles !== 'wiggle') fail('check-off box does not wiggle');
  if (out.requestsWiggling < 1) fail('incoming request does not wiggle');
  if (await count('.request:not(.needs)') !== await count('.panel.blue .request')) fail('sent requests should not wiggle');

  // Pointing at a box stops it, and only that one.
  await p.locator('.ack').hover(); await p.waitForTimeout(100);
  out.ackAfterHover = await anim('.ack');
  out.requestAfterAckHover = await anim('.request.needs');
  if (out.ackAfterHover !== 'none') fail('hover did not stop the check-off wiggle');
  if (out.requestAfterAckHover !== 'wiggle') fail('hovering one box stopped another');
  await p.locator('.request.needs').first().dispatchEvent('pointerdown'); await p.waitForTimeout(100);
  out.requestAfterTap = await anim('.request.needs');
  if (out.requestAfterTap !== 'none') fail('tap did not stop the request wiggle');

  // Checking off: the box stops needing attention.
  await p.locator('.ack button').click(); await p.waitForTimeout(400);
  if (await count('.ack.needs')) fail('checked-off box still marked as needing attention');

  // Coordinator moves an Otter card: that card wiggles with a tag, and so does the check-off box.
  const moved = await p.evaluate(async () => {
    const { api } = await import('/js/api.mock.js');
    const coord = api.demo.viewers().find((u) => u.role === 'admin');
    const sam = (await api.me()).user;
    api.demo.viewAs(coord.id);
    for (const day of await api.days()) {
      const bd = await api.board(day);
      const mine = bd.cards.find((c) => c.familyId === sam.familyId && c.slotId);
      if (!mine) continue;
      const cur = bd.slots.find((x) => x.id === mine.slotId);
      for (const sl of [...bd.slots].sort((a, b2) => (b2.shiftId === cur.shiftId) - (a.shiftId === cur.shiftId))) {
        if (sl.id === mine.slotId || bd.cards.some((c) => c.slotId === sl.id)) continue;
        try { await api.adminMove(mine.id, sl.id); api.demo.viewAs(sam.id); return true; } catch { /* next */ }
      }
    }
    api.demo.viewAs(sam.id); return false;
  });
  if (!moved) fail('could not move an Otter card');
  await p.reload(); await p.waitForTimeout(600);
  out.movedCards = await count('.my-card.needs');
  out.movedTag = (await p.locator('.moved-tag').first().textContent().catch(() => '')).trim();
  out.ackAgain = await anim('.ack');
  if (out.movedCards !== 1) fail('expected exactly one moved card to wiggle');
  if (!/coordinator/i.test(out.movedTag)) fail('moved card has no tag saying who moved it');
  if (out.ackAgain !== 'wiggle') fail('check-off box should wiggle again after a move');
  await p.locator('.my-card.needs').screenshot({ path: 'tests/e2e/out/attention-moved.png' }).catch(() => {});

  // Checking off again clears the moved marker.
  await p.locator('.ack button').click(); await p.waitForTimeout(400);
  out.movedAfterAck = await count('.my-card.needs');
  if (out.movedAfterAck) fail('moved card still wiggles after checking off');

  // Reduced motion: no wiggle at all, the words still say it.
  const rm = await (await b.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } })).newPage();
  await rm.goto(`${BASE}/board/#/mine`); await rm.waitForTimeout(600);
  out.reducedMotion = await rm.locator('.ack').evaluate((el) => getComputedStyle(el).animationName);
  if (out.reducedMotion !== 'none') fail('wiggles even with reduced motion');

  out.errors = errs; if (errs.length) process.exitCode = 1;
  console.log(JSON.stringify(out));
  await b.close();
})();
