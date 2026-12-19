// The Playful / Calm switch. On = Playful (today's look), off = Calm (css/calm.css).
// The choice is saved on this device; js/theme-boot.js applies it before first paint.
const KEY = (globalThis.madStoragePrefix || '') + 'mad.theme';

export const isCalm = () => document.documentElement.dataset.theme === 'calm';

function sync(btn) {
  const playful = !isCalm();
  btn.setAttribute('aria-checked', String(playful));
  btn.title = playful ? 'Switch to Calm: plain colors, high contrast, no motion' : 'Switch to Playful: the full Messy Art Day look';
}

function syncChoices() {
  document.querySelectorAll('[data-look]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.look === document.documentElement.dataset.theme));
  });
}
syncChoices();

function apply(theme, save) {
  document.documentElement.dataset.theme = theme;
  if (save) { try { localStorage.setItem(KEY, theme); } catch { /* storage blocked */ } }
  syncChoices();
  document.querySelectorAll('.theme-switch').forEach(sync);
}

export function setTheme(theme) { apply(theme === 'calm' ? 'calm' : 'playful', true); }

/** A new switch button. Safe to call on every re-render. */
export function themeSwitch() {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'theme-switch';
  b.setAttribute('role', 'switch');
  b.setAttribute('aria-label', 'Playful look');
  b.innerHTML = '<span class="ts-word ts-play" aria-hidden="true">🎨 <span class="ts-word-text">Playful</span></span>'
    + '<span class="ts-track" aria-hidden="true"><span class="ts-knob"></span></span>'
    + '<span class="ts-word ts-calm ts-word-text" aria-hidden="true">Calm</span>';
  b.addEventListener('click', () => setTheme(isCalm() ? 'playful' : 'calm'));
  sync(b);
  return b;
}

// Another tab changed it: follow along.
addEventListener('storage', (e) => { if (e.key === KEY && (e.newValue === 'calm' || e.newValue === 'playful')) apply(e.newValue, false); });
