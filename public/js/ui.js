// Shared UI pieces: <dialog> prompts, toasts with an action, the paint-splat celebration.
import { h } from './util.js';

/**
 * Open a modal <dialog>. Resolves with the chosen action's value (or null on Esc/close).
 *   modal({ icon, title, body: [nodes], actions: [{ label, value, kind }], field: { label, placeholder } })
 * When `field` is given, resolves with { value, text }.
 */
export function modal({ icon, title, body = [], actions = [{ label: 'OK', value: true }], field = null }) {
  return new Promise((resolve) => {
    const input = field ? h('textarea', { rows: 2, maxlength: field.max || 200, placeholder: field.placeholder || '', id: 'dlg-field' }) : null;
    const dlg = h('dialog', { class: 'dlg', 'aria-labelledby': 'dlg-title' },
      h('form', { method: 'dialog' },
        icon && h('div', { class: 'dlg-icon', 'aria-hidden': 'true' }, icon),
        h('h2', { id: 'dlg-title' }, title),
        h('div', { class: 'dlg-body' }, body),
        field && h('label', { for: 'dlg-field', class: 'dlg-label' }, field.label),
        input,
        h('div', { class: 'dlg-actions' }, actions.map((a, i) => h('button', {
          class: `btn ${a.kind || (i === 0 ? '' : 'light')}`, value: String(i), type: 'submit', autofocus: i === 0 && !field ? true : null,
        }, a.label)))));
    dlg.addEventListener('close', () => {
      const i = dlg.returnValue === '' ? -1 : Number(dlg.returnValue);
      const value = i >= 0 ? actions[i].value : null;
      dlg.remove();
      resolve(field ? (value == null ? null : { value, text: input.value.trim() }) : value);
    });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(''); }); // tap outside = cancel
    document.body.append(dlg);
    dlg.showModal();
    if (input) input.focus();
  });
}

/** Toast with an optional action button (e.g. Undo). */
export function toast(text, { bad = false, action = null, ms = 6000 } = {}) {
  const t = h('div', { class: `toast${bad ? ' bad' : ''}`, role: 'status' }, h('span', {}, text));
  if (action) {
    t.append(h('button', { class: 'btn small', type: 'button', onclick: () => { t.remove(); action.run(); } }, action.label));
  }
  const box = document.querySelector('#toasts');
  // Only the newest Undo stays: an older one couldn't be undone safely any more.
  if (action) for (const old of box.querySelectorAll('.toast')) if (old.querySelector('button')) old.remove();
  box.append(t);
  while (box.children.length > 2) box.firstElementChild.remove(); // newest two only
  setTimeout(() => t.remove(), ms);
}

/** A one-shot paint splat at an element (from the MAD website's effects). */
export function splat(el, color = 'var(--orange)') {
  if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.theme === 'calm') return;
  const r = el.getBoundingClientRect();
  const s = h('span', { class: 'splat', 'aria-hidden': 'true', style: `left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px;--splat:${color}` });
  document.body.append(s);
  setTimeout(() => s.remove(), 900);
}
