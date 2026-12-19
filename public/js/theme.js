// Shared page style picker for the event page and board.
// The choice is saved on this device; js/theme-boot.js applies it before first paint.
const KEY = (globalThis.madStoragePrefix || '') + 'mad.theme';

export const isCalm = () => document.documentElement.dataset.theme === 'calm';

let picker;
function syncChoices() {
  picker?.querySelectorAll('[data-look]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.look === document.documentElement.dataset.theme));
  });
}

function apply(theme, save) {
  document.documentElement.dataset.theme = theme;
  if (save) { try { localStorage.setItem(KEY, theme); } catch { /* storage blocked */ } }
  syncChoices();
}

export function setTheme(theme) { apply(theme === 'calm' ? 'calm' : 'playful', true); }

// Reuse the same element and document listeners across board renders.
export function themePicker() {
  if (picker) return picker;
  picker = document.createElement('div');
  picker.className = 'look-picker';
  picker.innerHTML = `<button type="button" class="look-trigger" aria-label="Choose page style" aria-expanded="false" aria-controls="look-options"><span aria-hidden="true">👀</span></button>
  <div id="look-options" role="group" aria-label="Page style" inert>
    <button type="button" data-look="playful">Playful</button>
    <button type="button" data-look="calm">Calm</button>
  </div>`;
  syncChoices();
  // Keep a short pointer bridge between the eyes and the two choices.
  const eyes = picker.querySelector('.look-trigger');
  const options = picker.querySelector('#look-options');
  let lookTimer;
  function showLooks(open) {
    clearTimeout(lookTimer);
    eyes.setAttribute('aria-expanded', String(open));
    options.inert = !open;
  }
  picker.addEventListener('pointerenter', e => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(lookTimer);
    lookTimer = setTimeout(() => showLooks(true), 160);
  });
  picker.addEventListener('pointerleave', e => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(lookTimer);
    if (!options.contains(document.activeElement)) lookTimer = setTimeout(() => showLooks(false), 220);
  });
  eyes.addEventListener('click', () => showLooks(options.inert));
  eyes.addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown') return;
    e.preventDefault();
    showLooks(true);
    options.querySelector('[aria-pressed="true"]').focus();
  });
  function dismissLooks() {
    eyes.focus({ preventScroll: true });
    showLooks(false);
  }
  options.querySelectorAll('[data-look]').forEach(button => button.addEventListener('click', () => {
    setTheme(button.dataset.look);
    dismissLooks();
  }));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !options.inert) {
      if (picker.contains(document.activeElement)) dismissLooks();
      else showLooks(false);
    }
  });
  for (const event of ['pointerdown', 'focusin']) {
    document.addEventListener(event, e => { if (!picker.contains(e.target)) showLooks(false); });
  }
  picker.addEventListener('focusout', e => {
    if (e.relatedTarget && !picker.contains(e.relatedTarget)) showLooks(false);
  });
  return picker;
}

// Another tab changed it: follow along.
addEventListener('storage', (e) => { if (e.key === KEY && (e.newValue === 'calm' || e.newValue === 'playful')) apply(e.newValue, false); });
