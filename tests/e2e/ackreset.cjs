// A family's cards change spot -> every parent's "I've seen our shifts" check-off is cleared.
// node tests/e2e/ackreset.cjs   (BASE defaults to the local server)
const { chromium, openDemoBar } = require('./signed-in.cjs');
const BASE = process.env.BASE || 'http://localhost:8765';
const fail = (m) => { console.error('FAIL', m); process.exitCode = 1; };

(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(`${BASE}/board/#/mine`); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(600);
  const txt = async (sel) => (await p.locator(sel).first().textContent()).replace(/\s+/g, ' ').trim();

  // Sam Otter (the default demo parent) checks off.
  await p.locator('.ack button').click(); await p.waitForTimeout(300);
  if (!/checked|seen/i.test(await txt('.ack'))) fail('ack did not stick');

  const run = (fn) => p.evaluate(fn);
  // A change that doesn't touch the Otters keeps the check-off.
  const r1 = await run(async () => {
    const { api } = await import('/js/api.mock.js');
    const me = await api.me(); return me.acks.find((a) => a.isMe).ackAt;
  });
  if (!r1) fail('no ackAt after check-off');

  // Coordinator moves an Otter card to the first free slot that takes it.
  const moved = await run(async () => {
    const { api } = await import('/js/api.mock.js');
    const users = api.demo.viewers(); const coord = users.find((u) => u.role === 'admin');
    const sam = (await api.me()).user;
    api.demo.viewAs(coord.id);
    for (const day of await api.days()) {
      const bd = await api.board(day);
      const mine = bd.cards.find((c) => c.familyId === sam.familyId && c.slotId);
      if (!mine) continue;
      const cur = bd.slots.find((x) => x.id === mine.slotId);
      // Same time, another station: the overlap rule allows it.
      for (const sl of [...bd.slots].sort((a, b) => (b.shiftId === cur.shiftId) - (a.shiftId === cur.shiftId))) {
        if (sl.id === mine.slotId || bd.cards.some((c) => c.slotId === sl.id)) continue;
        try { await api.adminMove(mine.id, sl.id); api.demo.viewAs(sam.id); return { ok: true, me: await api.me() }; } catch { /* try the next slot */ }
      }
    }
    api.demo.viewAs(sam.id); return { ok: false };
  });
  if (!moved.ok) fail('could not move an Otter card');
  const mine = moved.me.acks.find((a) => a.isMe);
  console.log('after move:', JSON.stringify({ ackAt: mine.ackAt, resetAt: mine.resetAt }));
  if (mine.ackAt || !mine.resetAt) fail('check-off was not cleared by the move');

  await p.reload(); await p.waitForTimeout(600);
  const banner = await txt('.ack'); console.log('banner:', banner.slice(0, 140));
  if (!/changed/i.test(banner)) fail('banner does not say the shifts changed');
  await p.locator('.ack button').click(); await p.waitForTimeout(300);
  const again = await run(async () => { const { api } = await import('/js/api.mock.js'); return (await api.me()).acks.find((a) => a.isMe); });
  if (!again.ackAt || again.resetAt) fail('checking off again did not clear the reset');

  // Coordinator sees it in the activity log.
  await openDemoBar(p); await p.locator('#demo-bar select').first().selectOption({ label: (await p.locator('#demo-bar select option').allTextContents()).find((o) => /Coordinator · admin/.test(o)) });
  await p.goto(`${BASE}/board/#/admin/activity`); await p.waitForTimeout(500);
  const act = await p.locator('body').textContent();
  console.log('activity has reset line:', /cleared .*check-off/.test(act));
  if (!/cleared .*check-off/.test(act)) fail('no activity line');

  console.log('errors', errs); if (errs.length) process.exitCode = 1;
  await b.close();
})();
