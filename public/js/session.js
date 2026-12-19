// Who is signed in on this device. Demo only: the real app (api.http.js) uses a
// server session cookie set after the email + PIN check, and this file goes away.
const KEY = (globalThis.madStoragePrefix || '') + 'mad.session';

export function getSession() {
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); return s && s.email ? s : null; } catch { return null; }
}
export function setSession(email) {
  localStorage.setItem(KEY, JSON.stringify({ email: String(email).trim().toLowerCase(), at: new Date().toISOString(), applied: false }));
}
export function markApplied() {
  const s = getSession(); if (s) localStorage.setItem(KEY, JSON.stringify({ ...s, applied: true }));
}
export function signOut() { localStorage.removeItem(KEY); }
