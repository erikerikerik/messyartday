import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const boot = readFileSync(new URL('../public/js/theme-boot.js', import.meta.url), 'utf8');
function visit(page, storage) {
  const html = readFileSync(new URL(page.endsWith('/board/') ? '../public/board/index.html' : '../public/index.html', import.meta.url), 'utf8');
  const src = new URL(html.match(/src="([^"]*theme-boot\.js)"/)[1], page).href;
  let theme;
  const context = {
    URL, matchMedia: () => ({ matches: true }),
    localStorage: { getItem: key => storage.get(key) },
    document: { currentScript: { src }, documentElement: { setAttribute: (_, t) => { theme = t; } } }
  };
  runInNewContext(boot, context);
  return { theme, prefix: context.madStoragePrefix };
}

test('root and subdomain preserve keys and default to Playful', () => {
  for (const base of ['https://example.org/', 'https://mad.example.org/']) {
    assert.deepEqual(visit(base, new Map()), { theme: 'playful', prefix: '' });
    assert.equal(visit(base + 'board/', new Map([['mad.theme', 'calm']])).theme, 'calm');
    assert.equal(visit(base, null).theme, 'playful');
  }
});

test('front door and board share a preference only within their install', () => {
  const base = 'https://example.org/events/art/';
  const storage = new Map();
  const { prefix } = visit(base, storage);
  assert.ok(prefix);
  storage.set(prefix + 'mad.theme', 'calm');
  assert.deepEqual(visit(base + 'board/', storage), { theme: 'calm', prefix });
  assert.equal(visit('https://example.org/other/', storage).theme, 'playful');
});

test('session, board and theme writes stay in the install folder', async () => {
  const store = new Map();
  const prefix = visit('https://example.org/events/art/', store).prefix;
  globalThis.madStoragePrefix = prefix;
  globalThis.window = globalThis;
  globalThis.addEventListener = () => {};
  globalThis.document = { documentElement: { dataset: {} }, querySelectorAll: () => [] };
  globalThis.localStorage = {
    getItem: k => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: k => store.delete(k)
  };
  const session = await import('../public/js/session.js');
  const { setTheme } = await import('../public/js/theme.js');
  await import('../public/js/api.mock.js');
  session.setSession('test@example.com');
  setTheme('calm');
  assert.equal(visit('https://example.org/events/art/board/', store).theme, 'calm');
  assert.equal(session.getSession().email, 'test@example.com');
  assert.ok([...store.keys()].some(k => k.startsWith(prefix + 'mad-demo-')));
  assert.ok([...store.keys()].every(k => k.startsWith(prefix)));
  session.signOut();
  assert.equal(session.getSession(), null);
});
