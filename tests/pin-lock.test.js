import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDemoPin, lockedUntil } from '../public/js/pin-lock.js';

const store = new Map();
globalThis.localStorage = {
  getItem: k => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, v),
  removeItem: k => store.delete(k)
};
const users = [{email:'demo01@example.com'}, {email:'coordinator@example.com'}];
const parent = users[0].email;
const attempt = (t, pin = '000000', email = parent) => checkDemoPin(email, pin, users, t);
function lock(t, wait) {
  for (const remaining of [3,2,1]) assert.deepEqual(attempt(t), {status:'wrong', remaining});
  assert.deepEqual(attempt(t), {status:'locked', until:t+wait});
  assert.equal(attempt(t+wait-1, '123456').status, 'locked');
  assert.equal(attempt(t+wait-1).until, t+wait);
  assert.equal(lockedUntil(parent,t+wait),0);
  return t+wait;
}
test('escalates at exact expiry and caps at 24 hours', () => {
  store.clear();
  let t = 1000;
  for (const duration of [300000,3600000,86400000,86400000]) t = lock(t,duration);
  assert.equal(attempt(t,'123456').status,'ok');
  lock(t,300000);
});
test('isolates accounts, shares aliases across reloads, ignores unknown and blank submissions', async () => {
  store.clear();
  assert.equal(attempt(1,'000000','nobody@example.com').status,'unknown');
  assert.equal(attempt(1,'').status,'empty');
  assert.equal(store.size,0);
  lock(2,300000);
  const reloaded = await import('../public/js/pin-lock.js?reload');
  assert.equal(reloaded.lockedUntil(' SAM@Example.com ',3),300002);
  assert.equal(attempt(3,'123456',users[1].email).status,'ok');
  assert.equal(lockedUntil(parent,4),300002);
});
test('resets after a clean day while unlocked or a correct partial-round login', () => {
  store.clear();
  const end = lock(5,300000);
  lock(end+86400000,300000);
  const t=end+86400000+300000;
  attempt(t);
  assert.equal(attempt(t,'123456').status,'ok');
  lock(t,300000);
});
