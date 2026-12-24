// Playwright's chromium, but every page starts signed in to the demo (the board at
// /board/ sends signed-out visitors to the front page). Tests that check the
// front door itself use require('playwright') directly.
const { chromium } = require('playwright');
const SESSION = JSON.stringify({ email: 'test@example.com', at: '2027-01-01T00:00:00Z', applied: true });
const signIn = (target) => target.addInitScript((s) => { if (!localStorage.getItem('mad.session')) localStorage.setItem('mad.session', s); }, SESSION);

module.exports.chromium = {
  async launch(opts) {
    const b = await chromium.launch(opts);
    const newContext = b.newContext.bind(b);
    b.newContext = async (o) => { const c = await newContext(o); await signIn(c); return c; };
    b.newPage = async (o) => { const c = await b.newContext(o); return c.newPage(); };
    return b;
  },
};

// On phone widths the demo controls fold behind "Demo ▾". Open them before using View as or Clock.
module.exports.openDemoBar = async (p) => {
  const t = p.locator('#demo-bar .demo-toggle');
  if (await t.isVisible() && (await t.getAttribute('aria-expanded')) !== 'true') { await t.click(); await p.waitForTimeout(150); }
};
