// Practice site only. A live installation must enforce these decisions on the server.
const DAY = 86400000;
const delays = [300000, 3600000, DAY];
const attempts = 4;

export function accountEmail(input) {
  const email = input.trim().toLowerCase();
  return email === 'sam@example.com' ? 'demo01@example.com' : email;
}
const key = email => (globalThis.madStoragePrefix || '') + 'mad.pin-lock.' + accountEmail(email);

function read(email, now) {
  const saved = JSON.parse(localStorage.getItem(key(email)) || 'null');
  if (saved && now < saved.resetAt) return saved;
  return { failures: 0, tier: 0, until: 0 };
}

export function lockedUntil(email, now = Date.now()) {
  const { until } = read(email, now);
  return until > now ? until : 0;
}

export function checkDemoPin(input, pin, users, now = Date.now()) {
  const email = accountEmail(input);
  if (!users.some(user => user.email.trim().toLowerCase() === email))
    return { status: 'unknown' };
  const state = read(email, now);
  if (now < state.until) return { status: 'locked', until: state.until };
  if (!pin) return { status: 'empty' };
  if (pin === '123456') {
    localStorage.removeItem(key(email));
    return { status: 'ok', email };
  }
  state.failures++;
  if (state.failures >= attempts) {
    state.until = now + delays[state.tier];
    state.tier = Math.min(state.tier + 1, delays.length - 1);
    state.failures = 0;
  }
  state.resetAt = Math.max(now, state.until) + DAY;
  localStorage.setItem(key(email), JSON.stringify(state));
  return state.until > now ? { status: 'locked', until: state.until }
    : { status: 'wrong', remaining: attempts - state.failures };
}
