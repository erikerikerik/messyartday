// Coordinator screens: #/admin/<page>. Visual first, one gesture plus one confirmation,
// every refusal explained in one sentence. Talks only to api.js.

import { committeeSheets } from './committee-sheets.js';
import { api } from './api.js';
import { h, whenLabel, dayLabel } from './util.js';
import { modal, toast, splat } from './ui.js';
import { committeeSay, COMMITTEE_ICON } from './committee.js';
import { writeXlsx, readSpreadsheet, downloadBlob, excelDay, excelTime } from './xlsx.js';
import { FAMILY_FIELDS } from './mock-admin.js';
import { printPage } from './printables.js';
import { seasonPage } from './season.js';
import { draftPage } from './draftpage.js';

const $ = (sel) => document.querySelector(sel);
const STATION_ICONS = ['🎨', '🖌️', '🫧', '🧽', '🧰', '🎈', '☕', '🦕', '🎉', '🌀', '🎠', '🛝', '🌋', '🚧', '🧴', '🍳', '☄️', '🥁', '🚗', 'ℹ️', '👕', '🗺️', '🧦', '🌈', '🪣', '🧪', '📋', '🚪', '🤝', '🎪', '🎵', '📸', '🧃', '🪁'];
const FAMILY_ICONS = ['🦦', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐸', '🐧', '🦉', '🦆', '🐺', '🦄', '🐝', '🦋', '🐌', '🐞', '🐢', '🐙', '🦀', '🐬', '🐳', '🦭', '🦓', '🐘', '🦛', '🦒', '🦘', '🦙', '🦌', '🐰', '🦔', '🦡', '🦫', '🦥', '🦝', '🦩', '🦚', '🦜', '🦢'];
const KIND_LABEL = { setup: '🧰 Setup', event: '🎨 MAD day', cleanup: '🧽 Cleanup', extra: '✨ Extra' };
const AREA_COLORS = ['yellow', 'green', 'blue', 'purple', 'pink'];
const ALL_PAGES = [
  ['', '🏠', 'Overview'], ['signins', '👀', 'Sign-ins'], ['stations', '🎪', 'Stations'], ['families', '👪', 'Families'],
  ['sheet', '📊', 'Spreadsheet'], ['print', '🖨️', 'Print'], ['team', '🗝️', 'Team'], ['activity', '📜', 'Activity'],
  ['draft', '🎲', 'Draft', ['owner', 'admin']], // T1.10: re-run the automatic placement
  ['season', '🌱', 'New year', ['owner']], // T1.16: root only; the admin and co-admins never see it
];
let PAGES = ALL_PAGES;
const day12 = (d) => dayLabel(`${d}T12:00:00-07:00`);
const t12 = (hhmm) => { const [H, M] = hhmm.split(':').map(Number); return `${H % 12 || 12}${M ? `:${String(M).padStart(2, '0')}` : ''} ${H < 12 ? 'am' : 'pm'}`; };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

let me = null;
let rerender = () => {};

/** ['families', 1] → '1 family'. */
const kindLabel = ([k, n]) => `${n} ${n === 1 ? k.replace(/ies$/, 'y').replace(/s$/, '') : k}`;

export async function renderAdmin(sub, ctx) {
  me = ctx.me;
  rerender = ctx.refresh;
  if (!me.canAdmin) {
    $('#app').replaceChildren(h('section', { class: 'panel' }, h('h2', {}, '🧭 Coordinators only'), h('p', {}, 'These pages are for the MAD coordinators. Use “View as” in the demo bar to try them as the Coordinator.')));
    return;
  }
  PAGES = ALL_PAGES.filter((p) => !p[3] || p[3].includes(me.role));
  const page = PAGES.find((p) => p[0] === (sub || '')) ? sub || '' : '';
  const nav = h('nav', { class: 'admin-nav', 'aria-label': 'Coordinator pages' }, PAGES.map(([id, icon, label]) =>
    h('a', { href: `#/admin${id ? `/${id}` : ''}`, 'aria-current': id === page ? 'page' : null }, h('span', { 'aria-hidden': 'true' }, icon), label)));
  const body = h('div', { class: 'admin-body' }, h('p', { class: 'empty-note' }, 'Loading…'));
  $('#app').replaceChildren(
    h('div', { class: 'page-title' }, h('div', {}, h('p', { class: 'eyebrow' }, `Coordinator · ${me.roleLabel}`), h('h1', {}, (PAGES.find((p) => p[0] === page) || PAGES[0])[2]))),
    nav, body);
  const render = { '': overview, signins, stations, families, sheet, print: () => printPage({ me, rerender }), team, activity, season: () => seasonPage({ me, rerender }), draft: () => draftPage({ me, rerender }) }[page];
  body.replaceChildren(...[await render()].flat(Infinity).filter((x) => x instanceof Node));
  // On phones the tab row scrolls sideways: keep the open tab in sight.
  const cur = nav.querySelector('[aria-current]');
  if (cur) nav.scrollLeft = cur.offsetLeft - 18;
}

// ================================================================ shared bits
async function run(fn, { undo = true } = {}) {
  try {
    const r = await fn();
    toast(r?.message || 'Done.', { action: undo && r?.undo ? { label: '↩ Undo', run: () => run(() => api.admin.undo(r.undo), { undo: false }) } : null, ms: r?.undo ? 12000 : 6000 });
    rerender();
    return r;
  } catch (e) { toast(e.message || 'Something went wrong.', { bad: true, ms: 8000 }); return null; }
}

/**
 * A form in a <dialog>. build() returns the fields; submit(form) returns a promise.
 * If submit throws, its one-sentence reason shows inside the dialog and the form stays open.
 */
export function formDialog({ icon, title, intro, build, submitLabel, submit, wide = false }) {
  return new Promise((resolve) => {
    const err = h('p', { class: 'form-error', role: 'alert' });
    const form = h('form', { class: 'admin-form', novalidate: true },
      icon && h('div', { class: 'dlg-icon', 'aria-hidden': 'true' }, icon),
      h('h2', {}, title), intro && h('p', { class: 'form-intro' }, intro),
      build(), err,
      h('div', { class: 'dlg-actions' },
        h('button', { class: 'btn green', type: 'submit' }, submitLabel),
        h('button', { class: 'btn light', type: 'button', onclick: () => dlg.close() }, 'Cancel')));
    const dlg = h('dialog', { class: `dlg${wide ? ' wide' : ''}` }, form);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = '';
      try { const r = await submit(form); dlg.close(); resolve(r); } catch (ex) { err.textContent = ex.message; err.scrollIntoView({ block: 'nearest' }); }
    });
    dlg.addEventListener('close', () => { dlg.remove(); resolve(null); });
    document.body.append(dlg);
    dlg.showModal();
    form.querySelector('input,select')?.focus();
  });
}
export const field = (label, input, hint) => h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), input, hint && h('small', {}, hint));
export const val = (form, name) => form.elements[name]?.value?.trim() ?? '';

export function iconPicker(name, icons, current) {
  const box = h('div', { class: 'icon-pick', role: 'radiogroup', 'aria-label': 'Icon' });
  const chosen = current || icons[0];
  for (const ic of icons) {
    box.append(h('label', { class: 'icon-opt' }, h('input', { type: 'radio', name, value: ic, checked: ic === chosen }), h('span', {}, ic)));
  }
  if (!icons.includes(chosen)) box.prepend(h('label', { class: 'icon-opt' }, h('input', { type: 'radio', name, value: chosen, checked: true }), h('span', {}, chosen)));
  return box;
}
function stepper(name, value, min, max) {
  const input = h('input', { type: 'number', name, value: String(value), min: String(min), max: String(max), inputmode: 'numeric', class: 'step-input' });
  const bump = (d) => { input.value = String(Math.min(max, Math.max(min, (Number(input.value) || 0) + d))); };
  return h('span', { class: 'stepper' },
    h('button', { type: 'button', class: 'step', 'aria-label': 'One fewer', onclick: () => bump(-1) }, '−'), input,
    h('button', { type: 'button', class: 'step', 'aria-label': 'One more', onclick: () => bump(1) }, '+'));
}

/** After a lock override: who to tell, with one-tap call, text and email. */
export async function tellFamilies(list) {
  for (const f of list) {
    const msg = `Hi from Messy Art Day! Heads-up: the coordinator changed your shift: ${f.what}. Questions? Just reply.`;
    const choice = await modal({
      icon: '📣',
      title: `Remember to tell the ${f.displayName}`,
      body: [
        h('p', {}, `${f.what}. This was inside the lock window, so they may not check the app. A quick call or text is best.`),
        h('ul', { class: 'tell-list' }, f.parents.map((p) => h('li', {},
          h('b', {}, p.name),
          h('span', { class: 'tell-actions' },
            p.phone && h('a', { class: 'btn small light', href: `tel:${p.phone.replace(/[^\d+]/g, '')}` }, '📞 Call'),
            p.phone && h('a', { class: 'btn small light', href: `sms:${p.phone.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(msg)}` }, '💬 Text'),
            h('a', { class: 'btn small light', href: `mailto:${p.email}?subject=${encodeURIComponent('Your Messy Art Day shift changed')}&body=${encodeURIComponent(msg)}` }, '✉️ Email'))))),
        h('p', { class: 'form-intro' }, 'It’s on your Overview page as a reminder until you tick it off.'),
      ],
      actions: [{ label: '👍 I’ll tell them', value: 'later' }, { label: '✓ Already told them', value: 'done', kind: 'green' }],
    });
    if (choice === 'done') {
      const r = (await api.admin.reminders()).find((x) => x.familyId === f.id && !x.doneAt);
      if (r) await api.admin.setReminderDone(r.id, true);
    }
  }
}

// ================================================================ overview
async function overview() {
  const [d, reminders] = await Promise.all([api.admin.dashboard(), api.admin.reminders()]);
  const tile = (href, icon, big, label, sub, color = '') => h('a', { class: `tile ${color}`, href },
    h('span', { class: 'tile-icon', 'aria-hidden': 'true' }, icon), h('span', { class: 'tile-big' }, big), h('span', { class: 'tile-label' }, label), sub && h('small', {}, sub));
  const open = reminders.filter((r) => !r.doneAt);
  return [
    open.length ? h('section', { class: 'panel pink tell-panel' },
      h('h2', {}, `📣 Families to tell (${open.length})`),
      h('p', { class: 'form-intro' }, 'You changed these inside the lock window. Tick each one once you’ve told them.'),
      h('ul', { class: 'reminders' }, open.map((r) => h('li', {},
        h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: () => run(() => api.admin.setReminderDone(r.id, true).then(() => ({ message: `Ticked off: ${r.family?.displayName}.` })), { undo: false }) }),
          h('span', { 'aria-hidden': 'true', class: 'rem-icon' }, r.family?.icon || '❔'),
          h('span', {}, h('b', {}, r.family?.displayName || 'A removed family'), ` ${r.text}`)),
        r.family && h('span', { class: 'tell-actions' }, r.family.parents.map((p) => [
          p.phone && h('a', { class: 'ic', href: `tel:${p.phone.replace(/[^\d+]/g, '')}`, 'aria-label': `Call ${p.name}` }, '📞'),
          h('a', { class: 'ic', href: `mailto:${p.email}`, 'aria-label': `Email ${p.name}` }, '✉️')]))))))
      : null,
    h('div', { class: 'tiles' },
      tile('#/admin/signins', '👀', `${d.signedIn}/${d.parents}`, 'parents signed in', `${d.acked} checked off their shifts · ${d.familiesAllAcked} of ${d.families} families fully`, 'blue'),
      tile('#/board/2027-04-18', '◻️', d.openSpots, 'open spots', `${d.lockedOpen} inside the lock window · ${d.trayCards} cards still in trays`, d.openSpots ? 'yellow' : 'green'),
      tile('#/admin/stations', '🎪', d.stations, 'stations', `${d.spots} spots in all`, 'purple'),
      tile('#/admin/families', '👪', d.families, 'families', `${d.parents} parent logins`, 'green'),
      tile('#/admin/sheet', '📊', d.lastExport ? d.lastExport.changes : '–', d.lastExport ? 'changes since the last spreadsheet' : 'no spreadsheet yet', d.lastExport ? `${d.lastExport.serial} · ${whenLabel(d.lastExport.at)}` : 'Download one any time', 'pink'),
      tile('#/mine', '⇄', d.pendingTrades, 'trade requests waiting', 'Families answer these themselves', ''),
    ),
    h('section', { class: 'panel' }, h('h2', {}, '🧭 What you can do here'),
      h('ul', { class: 'how' },
        h('li', {}, '🔓 ', h('b', {}, 'Override a locked shift: '), 'on the board, tap any card, even a 🔒 one, and drop it. You’ll be reminded to tell the family.'),
        h('li', {}, '👀 ', h('b', {}, 'See who’s looked: '), 'each parent signs in with their own email and checks off their shifts, so one parent can’t sign off for both.'),
        h('li', {}, '🎪 ', h('b', {}, 'Stations and families: '), 'add, change, delete (with a confirm and an Undo), and save them as templates for next year.'),
        h('li', {}, '📊 ', h('b', {}, 'Spreadsheet: '), 'download everything as one Excel file, let someone edit it, then upload it back. Each file has a serial, so the site knows how out of date it is.'))),
  ];
}

// ================================================================ sign-ins
const signinFilter = { show: 'all' };
async function signins() {
  const data = await api.admin.signins();
  const parents = data.families.flatMap((f) => f.parents);
  const signed = parents.filter((p) => p.signIns > 0).length;
  const acked = parents.filter((p) => p.ackAt).length;
  const famState = (f) => (f.parents.every((p) => p.ackAt) ? 'done' : f.parents.some((p) => p.ackAt) ? 'half' : f.parents.some((p) => p.signIns) ? 'looked' : 'none');
  const counts = { done: 0, half: 0, looked: 0, none: 0 };
  for (const f of data.families) counts[famState(f)]++;
  const filters = [['all', `All (${data.families.length})`], ['none', `🚫 Never signed in (${counts.none})`], ['looked', `👀 Looked, not checked off (${counts.looked})`], ['half', `½ One parent still to go (${counts.half})`], ['done', `✅ Everyone checked off (${counts.done})`]];
  const list = data.families.filter((f) => signinFilter.show === 'all' || famState(f) === signinFilter.show);
  const missing = data.families.flatMap((f) => f.parents.filter((p) => !p.ackAt).map((p) => p.email));
  const pill = (p) => h('div', { class: `who-pill ${p.ackAt ? 'acked' : p.resetAt ? 'reset' : p.signIns ? 'seen' : 'never'}` },
    h('span', { class: 'who-mark', 'aria-hidden': 'true' }, p.ackAt ? '✅' : p.resetAt ? '🔁' : p.signIns ? '👀' : '⬜'),
    h('span', {}, h('b', {}, p.name.split(' ')[0]), h('small', {}, p.email),
      h('small', {}, p.ackAt ? `Checked off ${whenLabel(p.ackAt)}` : p.resetAt ? `Shifts changed ${whenLabel(p.resetAt)} · needs to check off again` : p.signIns ? `Signed in ${plural(p.signIns, 'time')}, last ${whenLabel(p.lastSignIn)} · not checked off` : 'Never signed in')));
  return [
    h('div', { class: 'meters' },
      meter('Parents signed in', signed, parents.length, 'blue'),
      meter('Parents who checked off their shifts', acked, parents.length, 'green'),
      meter('Families where every parent checked off', counts.done, data.families.length, 'yellow')),
    h('p', { class: 'form-intro' }, 'Every parent signs in with their own email and taps “I’ve seen our shifts”. A family is only done when each parent has, so one parent can’t sign off for both.'),
    h('div', { class: 'filters', role: 'group', 'aria-label': 'Show' },
      filters.map(([k, label]) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(signinFilter.show === k), onclick: () => { signinFilter.show = k; rerender(); } }, label)),
      h('button', { class: 'chip', type: 'button', onclick: async () => {
        try { await navigator.clipboard.writeText(missing.join(', ')); toast(`Copied ${plural(missing.length, 'email')} of parents who haven’t checked off. Paste them into a reminder email.`); }
        catch { modal({ icon: '📋', title: 'Emails to remind', body: [h('textarea', { rows: 6, readonly: true, class: 'copy-box' }, missing.join(', '))] }); }
      } }, '📋 Copy emails still to check off')),
    h('div', { class: 'signin-grid' }, list.map((f) => h('article', { class: `signin-card ${famState(f)}` },
      h('div', { class: 'signin-head' }, h('span', { class: 'fam-icon', 'aria-hidden': 'true' }, f.icon), h('span', {}, h('b', {}, f.displayName), h('small', {}, `🧒 ${f.child}`))),
      f.parents.map(pill)))),
    h('section', { class: 'panel' }, h('h2', {}, '🕑 Latest sign-ins and page views'),
      h('ul', { class: 'log' }, data.log.slice(0, 40).map((e) => h('li', {},
        h('span', { class: 'log-when' }, whenLabel(e.at)), h('span', { 'aria-hidden': 'true' }, e.icon || '👤'),
        h('span', {}, h('b', {}, e.name), e.family ? ` (${e.family})` : '', e.kind === 'sign_in' ? ' signed in' : ` looked at ${e.page === 'mine' ? 'their shifts' : e.page === 'board' ? 'the board' : e.page}`))))),
  ];
}
function meter(label, n, of, color) {
  const pct = of ? Math.round((n / of) * 100) : 0;
  return h('div', { class: `meter ${color}` }, h('span', { class: 'meter-num' }, `${n}`, h('small', {}, ` of ${of}`)), h('span', { class: 'meter-label' }, label),
    h('span', { class: 'meter-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${pct}%` })));
}

// A big dashed "+" tile at the end of a grid: the obvious way to add one more.
export function addBox(label, onclick, { slim = false } = {}) {
  return h('button', { class: `add-box${slim ? ' slim' : ''}`, type: 'button', 'aria-label': label, title: label, onclick },
    h('span', { class: 'add-plus', 'aria-hidden': 'true' }, '+'), h('span', { class: 'add-label' }, label));
}

// ================================================================ stations
async function stations() {
  const [lay, templates] = await Promise.all([api.admin.layout(), api.admin.templates()]);
  const byArea = lay.areas.map((a) => ({ a, list: lay.stations.filter((s) => s.area === a.id) })).filter((x) => x.list.length);
  return [
    h('div', { class: 'admin-actions' },
      h('button', { class: 'btn green', type: 'button', onclick: () => stationForm(lay) }, '➕ Add a station'),
      h('button', { class: 'btn light', type: 'button', onclick: () => saveTemplate('stations') }, '💾 Save these stations as a template')),
    byArea.map(({ a, list }) => h('section', { class: `area-block ${a.color}` },
      h('h2', {}, h('span', { class: 'dot', 'aria-hidden': 'true' }), a.name, h('small', {}, plural(list.length, 'station'))),
      h('div', { class: 'station-grid' }, list.map((s) => h('article', { class: 'station-card' },
        h('div', { class: 'station-top' }, h('span', { class: 'big', 'aria-hidden': 'true' }, s.icon), h('span', {}, h('b', {}, s.name), h('small', {}, `${s.filled} of ${s.spots} spots filled${s.adminOnly ? ' · coordinator assigns' : ''}`))),
        h('ul', { class: 'times' }, s.times.map((t) => h('li', {}, h('span', { class: `kind ${t.kind}` }, KIND_LABEL[t.kind] || t.kind),
          h('span', {}, t.flexible ? `Week of ${day12(t.day)}` : `${day12(t.day)}, ${t12(t.start)}–${t12(t.end)}`), h('b', {}, `× ${t.needed}`)))),
        s.notes && h('p', { class: 'station-notes' }, s.notes),
        h('div', { class: 'card-actions' },
          h('button', { class: 'btn small light', type: 'button', onclick: () => stationForm(lay, s) }, '✏️ Edit'),
          h('button', { class: 'btn small ghost danger', type: 'button', onclick: () => deleteStation(s) }, '🗑️ Delete')))),
        addBox(`Add a station to ${a.name}`, () => stationForm(lay, null, a.name))))),
    templateList(templates.filter((t) => t.kind === 'stations'), 'stations', lay.eventDay),
  ];
}

function stationForm(lay, s = null, area = null) {
  const timesBox = h('div', { class: 'time-rows' });
  const addRow = (t = {}) => {
    const row = h('div', { class: 'time-row', dataset: { shift: t.shiftId || '' } },
      field('Day', h('input', { type: 'date', name: 'day', value: t.day || lay.eventDay, required: true })),
      field('From', h('input', { type: 'time', name: 'start', value: t.start || '09:30', step: '900', required: true })),
      field('To', h('input', { type: 'time', name: 'end', value: t.end || '12:30', step: '900', required: true })),
      field('Families', stepper('needed', t.needed || 1, 1, 40)),
      field('Kind', h('select', { name: 'kind' }, Object.entries(KIND_LABEL).map(([k, l]) => h('option', { value: k, selected: k === (t.kind || guessKind(t.day || lay.eventDay, lay.eventDay)) }, l)))),
      h('button', { type: 'button', class: 'btn small ghost row-x', 'aria-label': 'Remove this time', onclick: () => { row.remove(); } }, '✕'));
    // Changing the day or time means a different shift: forget the old one.
    row.addEventListener('change', (e) => { if (['day', 'start', 'end'].includes(e.target.name)) row.dataset.shift = ''; if (e.target.name === 'day') row.querySelector('[name=kind]').value = guessKind(e.target.value, lay.eventDay); });
    timesBox.append(row);
  };
  (s?.times?.length ? s.times : [{}]).forEach(addRow);
  const quick = lay.shifts.filter((x) => !x.flexible);
  const areaSel = h('select', { name: 'area' },
    lay.areas.map((a) => h('option', { value: a.name, selected: s ? s.location === a.name : a.name === area }, a.name)),
    h('option', { value: '__new' }, '➕ A new location…'));
  const newArea = h('div', { class: 'new-area', hidden: true },
    field('New location name', h('input', { name: 'newArea', placeholder: 'e.g. Side Yard' })),
    h('div', { class: 'color-pick', role: 'radiogroup', 'aria-label': 'Color' }, AREA_COLORS.map((c, i) => h('label', { class: `swatch ${c}` }, h('input', { type: 'radio', name: 'color', value: c, checked: i === 0 }), h('span', { class: 'sr' }, c)))));
  areaSel.addEventListener('change', () => { newArea.hidden = areaSel.value !== '__new'; });
  return formDialog({
    icon: s ? s.icon : '🎪', wide: true,
    title: s ? `Edit ${s.name}` : 'Add a station',
    intro: s ? 'Fewer families than spots filled? The newest spots go first, and those families get their card back in their tray with a note.' : 'What it’s called, where it is, and when you need families there.',
    build: () => [
      h('div', { class: 'form-grid' },
        field('Station name', h('input', { name: 'name', value: s?.name || '', placeholder: 'e.g. Bubble Wall', required: true, maxlength: 60 })),
        field('Location', areaSel)),
      newArea,
      field('Icon', iconPicker('icon', STATION_ICONS, s?.icon)),
      h('fieldset', { class: 'times-field' }, h('legend', {}, 'When, and how many families per shift'),
        timesBox,
        h('div', { class: 'quick' },
          h('button', { type: 'button', class: 'btn small light', onclick: () => addRow({}) }, '➕ Add a time'),
          quick.length ? h('span', { class: 'quick-label' }, 'or copy a time other stations use:') : null,
          quick.slice(0, 12).map((x) => h('button', { type: 'button', class: 'chip', onclick: () => addRow({ day: x.day, start: x.start, end: x.end, kind: x.type, shiftId: x.id }) }, `${day12(x.day)} ${t12(x.start)}–${t12(x.end)}`)))),
      h('div', { class: 'form-grid' },
        field('Notes for families (optional)', h('input', { name: 'notes', value: s?.notes || '', placeholder: 'e.g. Ear muffs at the station.', maxlength: 200 })),
        h('label', { class: 'check big-check' }, h('input', { type: 'checkbox', name: 'adminOnly', checked: !!s?.adminOnly }), h('span', {}, '🧭 Only coordinators put families here'))),
    ],
    submitLabel: s ? '✓ Save station' : '➕ Add station',
    submit: async (form) => {
      const loc = form.elements.area.value === '__new' ? val(form, 'newArea') : form.elements.area.value;
      const times = [...form.querySelectorAll('.time-row')].map((r) => ({
        day: r.querySelector('[name=day]').value, start: r.querySelector('[name=start]').value, end: r.querySelector('[name=end]').value,
        needed: Number(r.querySelector('[name=needed]').value), kind: r.querySelector('[name=kind]').value, shiftId: Number(r.dataset.shift) || null,
      }));
      const spec = { name: val(form, 'name'), icon: form.querySelector('[name=icon]:checked')?.value, location: loc, color: form.querySelector('[name=color]:checked')?.value,
        notes: val(form, 'notes'), adminOnly: form.elements.adminOnly.checked, times };
      if (s) {
        const lose = s.filled - Math.min(s.filled, times.reduce((a, t) => a + t.needed, 0));
        if (lose > 0 && !(await modal({ icon: '⚠️', title: 'Some families will lose this spot', body: [h('p', {}, `${plural(lose, 'family')} on ${s.name} will get their card back in their tray, and they’ll be told.`)], actions: [{ label: 'Save anyway', value: true }, { label: 'Go back', value: false }] }))) throw new Error('Nothing saved yet.');
        const r = await api.admin.updateStation(s.id, spec);
        toast(r.message, { action: { label: '↩ Undo', run: () => run(() => api.admin.undo(r.undo), { undo: false }) }, ms: 12000 });
      } else {
        const r = await api.admin.addStation(spec);
        toast(r.message, { action: { label: '↩ Undo', run: () => run(() => api.admin.undo(r.undo), { undo: false }) }, ms: 12000 });
      }
      rerender();
    },
  });
}
function guessKind(day, eventDay) { return day < eventDay ? 'setup' : day > eventDay ? 'cleanup' : 'event'; }

async function deleteStation(s) {
  if (!me.canFullAdmin) { toast('Only the admin can delete stations. Ask them, or set its families needed lower instead.', { bad: true }); return; }
  const impact = await api.admin.stationImpact(s.id);
  const ok = await modal({
    icon: '🗑️', title: `Delete ${s.name}?`,
    body: [h('p', {}, `Its ${plural(impact.spots, 'spot')} come off the board.`),
      impact.families.length ? h('p', {}, `${impact.families.join(', ')} ${impact.families.length === 1 ? 'gets its card' : 'get their cards'} back in the tray, and they’ll be told.`) : h('p', {}, 'No families are on it right now.'),
      h('p', { class: 'form-intro' }, 'You can Undo right after.')],
    actions: [{ label: `🗑️ Delete ${s.name}`, value: true, kind: 'danger' }, { label: 'Keep it', value: false }],
  });
  if (ok) run(() => api.admin.deleteStation(s.id));
}

// ---------------------------------------------------------------- templates
async function saveTemplate(kind) {
  const res = await modal({ icon: '💾', title: kind === 'stations' ? 'Save the stations as a template' : 'Save the family list as a template',
    body: [h('p', {}, kind === 'stations' ? 'Keeps every station, its times (relative to MAD day) and how many families each needs, so next year starts from this.' : 'Keeps every family and their parents’ contact details (not their shifts), for returning families next year.')],
    field: { label: 'Template name', placeholder: kind === 'stations' ? 'e.g. MAD 2027 final layout' : 'e.g. Returning families 2028', max: 80 },
    actions: [{ label: '💾 Save template', value: true, kind: 'green' }, { label: 'Cancel', value: false }] });
  if (res?.value) run(() => api.admin.saveTemplate(kind, res.text), { undo: false });
}
function templateList(list, kind, eventDay) {
  return h('section', { class: 'panel blue' }, h('h2', {}, '💾 Templates'),
    list.length ? h('div', { class: 'template-list' }, list.map((t) => h('article', { class: 'template' },
      h('span', { class: 'big', 'aria-hidden': 'true' }, kind === 'stations' ? '🎪' : '👪'),
      h('span', {}, h('b', {}, t.name), h('small', {}, `${plural(t.count, kind === 'stations' ? 'station' : 'family')} · saved ${whenLabel(t.savedAt)}${t.by ? ` by ${t.by}` : ''}`)),
      h('span', { class: 'card-actions' },
        h('button', { class: 'btn small', type: 'button', onclick: () => useTemplate(t, kind, eventDay) }, '✨ Use'),
        h('button', { class: 'btn small ghost danger', type: 'button', onclick: async () => {
          if (await modal({ icon: '🗑️', title: `Delete the template “${t.name}”?`, body: [h('p', {}, 'The stations and families on the board stay as they are.')], actions: [{ label: 'Delete template', value: true, kind: 'danger' }, { label: 'Keep it', value: false }] })) run(() => api.admin.deleteTemplate(t.id), { undo: false });
        } }, '🗑️')))))
      : h('p', { class: 'empty-note' }, 'No templates yet. Save one with the button at the top.'));
}
async function useTemplate(t, kind, eventDay) {
  if (!me.canFullAdmin) { toast('Only the admin can apply a template.', { bad: true }); return; }
  if (kind === 'families') {
    if (await modal({ icon: '👪', title: `Add the families from “${t.name}”?`, body: [h('p', {}, 'Families already on the site (same email) are skipped. New ones start with 0 shifts owed; set that per family after.')], actions: [{ label: '➕ Add families', value: true, kind: 'green' }, { label: 'Cancel', value: false }] })) run(() => api.admin.applyTemplate(t.id, {}));
    return;
  }
  await formDialog({
    icon: '✨', title: `Use “${t.name}”`,
    intro: 'Times move with MAD day: a Friday-before shift stays on the Friday before.',
    build: () => [
      field('MAD day', h('input', { type: 'date', name: 'eventDay', value: eventDay })),
      h('label', { class: 'check big-check' }, h('input', { type: 'radio', name: 'mode', value: 'add', checked: true }), h('span', {}, '➕ Add the stations that aren’t on the board yet')),
      h('label', { class: 'check big-check' }, h('input', { type: 'radio', name: 'mode', value: 'replace' }), h('span', {}, '🔁 Replace every station (all cards go back to trays: for a new year)')),
    ],
    submitLabel: '✨ Use template',
    submit: async (form) => {
      const mode = form.querySelector('[name=mode]:checked').value;
      if (mode === 'replace' && !(await modal({ icon: '🔁', title: 'Replace every station?', body: [h('p', {}, 'Every card on the board goes back to its family’s tray. Use this when starting a new year. You can Undo right after.')], actions: [{ label: '🔁 Replace everything', value: true, kind: 'danger' }, { label: 'Go back', value: false }] }))) throw new Error('Nothing changed yet.');
      await run(() => api.admin.applyTemplate(t.id, { mode, eventDay: form.elements.eventDay.value }));
    },
  });
}

// ================================================================ families
const famUi = { q: '' };
async function families() {
  const [list, templates] = await Promise.all([api.admin.families(), api.admin.templates()]);
  const q = famUi.q.toLowerCase();
  const shown = list.filter((f) => !q || [f.name, f.child, f.p1name, f.p2name, f.p1email, f.p2email].join(' ').toLowerCase().includes(q));
  const search = h('input', { type: 'search', class: 'search', placeholder: '🔎 Find a family, child, parent or email', value: famUi.q, 'aria-label': 'Search families' });
  search.addEventListener('input', () => { famUi.q = search.value; const pos = search.selectionStart; rerender().then?.(() => { const s = $('.search'); s?.focus(); s?.setSelectionRange(pos, pos); }); });
  return [
    h('div', { class: 'admin-actions' },
      h('button', { class: 'btn green', type: 'button', onclick: () => familyForm() }, '➕ Add a family'),
      h('button', { class: 'btn light', type: 'button', onclick: () => saveTemplate('families') }, '💾 Save the family list as a template'),
      search),
    h('p', { class: 'form-intro' }, `${plural(list.length, 'family')} · ${list.reduce((a, f) => a + f.cards, 0)} shifts owed in all`),
    h('div', { class: 'family-grid' }, shown.map((f) => h('article', { class: 'family-card' },
      h('div', { class: 'signin-head' }, h('span', { class: 'fam-icon', 'aria-hidden': 'true' }, f.icon),
        h('span', {}, h('b', {}, f.name), h('small', {}, '🧒 ', f.child, ' ', h('span', { class: `session ${f.session === 'PM' ? 'pm' : f.session === 'AM/PM' ? 'ampm' : ''}` }, f.session)))),
      h('div', { class: 'progress', 'aria-label': `${f.placed} of ${f.cards} shifts placed` }, Array.from({ length: f.cards }, (_, i) => h('i', { class: i < f.placed ? 'on' : '' }))),
      h('small', { class: 'eyebrow' }, `${f.placed} of ${f.cards} placed`),
      h('ul', { class: 'parent-list' }, f.parents.map((p) => h('li', {}, h('span', { 'aria-hidden': 'true' }, p.acked ? '✅' : p.signedIn ? '👀' : '⬜'), ` ${p.name}`, p.role && p.role !== 'parent' ? h('small', { class: 'role-tag inline' }, p.role.toUpperCase()) : null, h('small', {}, p.email)))),
      f.notes && h('p', { class: 'station-notes' }, f.notes),
      h('div', { class: 'card-actions' },
        h('button', { class: 'btn small light', type: 'button', onclick: () => familyForm(f) }, '✏️ Edit'),
        h('button', { class: 'btn small ghost danger', type: 'button', onclick: () => deleteFamily(f) }, '🗑️ Delete')))),
      addBox('Add a family', () => familyForm())),
    templateList(templates.filter((t) => t.kind === 'families'), 'families'),
  ];
}

function familyForm(f = null) {
  const parentBlock = (n, req) => h('fieldset', { class: 'parent-field' }, h('legend', {}, `Parent ${n}${req ? '' : ' (optional)'}`),
    h('div', { class: 'form-grid three' },
      field('Name', h('input', { name: `p${n}name`, value: f?.[`p${n}name`] || '', autocomplete: 'off', maxlength: 80 })),
      field('Email (their login)', h('input', { name: `p${n}email`, type: 'email', value: f?.[`p${n}email`] || '', autocomplete: 'off', maxlength: 120 })),
      field('Phone', h('input', { name: `p${n}phone`, type: 'tel', value: f?.[`p${n}phone`] || '', autocomplete: 'off', maxlength: 30 }))));
  return formDialog({
    icon: f ? f.icon : '👪', wide: true,
    title: f ? `Edit the ${f.name}` : 'Add a family',
    intro: f ? 'Lowering shifts owed only removes cards still in their tray.' : 'Their cards start in their tray. Each parent signs in with their own email.',
    build: () => [
      h('div', { class: 'form-grid' },
        field('Family name', h('input', { name: 'name', value: f?.name || '', placeholder: 'e.g. Otter family', maxlength: 60 })),
        field('Child’s first name', h('input', { name: 'child', value: f?.child || '', maxlength: 40 }))),
      h('div', { class: 'form-grid' },
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Class'),
          h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Class' }, ['AM', 'PM', 'AM/PM'].map((x) => h('label', { class: 'seg-opt' }, h('input', { type: 'radio', name: 'session', value: x, checked: (f?.session || 'AM') === x }), h('span', {}, x))))),
        field('Shifts owed', stepper('owed', f ? f.owed : 1, 0, 10))),
      field('Icon', iconPicker('icon', FAMILY_ICONS, f?.icon || FAMILY_ICONS[Math.floor(Math.random() * FAMILY_ICONS.length)])),
      parentBlock(1, true), parentBlock(2, false),
      field('Notes (coordinators only)', h('input', { name: 'notes', value: f?.notes || '', placeholder: 'e.g. Tie-Dye family job', maxlength: 200 })),
    ],
    submitLabel: f ? '✓ Save family' : '➕ Add family',
    submit: async (form) => {
      const rec = Object.fromEntries(FAMILY_FIELDS.map(([k]) => [k, val(form, k)]));
      rec.session = form.querySelector('[name=session]:checked')?.value || '';
      rec.icon = form.querySelector('[name=icon]:checked')?.value || '';
      const r = f ? await api.admin.updateFamily(f.id, rec) : await api.admin.addFamily(rec);
      toast(r.message, { action: { label: '↩ Undo', run: () => run(() => api.admin.undo(r.undo), { undo: false }) }, ms: 12000 });
      rerender();
    },
  });
}
async function deleteFamily(f) {
  if (!me.canFullAdmin) { toast('Only the admin can delete families.', { bad: true }); return; }
  const ok = await modal({
    icon: '🗑️', title: `Delete the ${f.name}?`,
    body: [h('p', {}, `Their ${plural(f.cards, 'card')} come off the board${f.placed ? `, so ${plural(f.placed, 'spot')} open up` : ''}. ${f.parents.map((p) => p.name).join(' and ')} can’t sign in any more.`),
      h('p', { class: 'form-intro' }, 'You can Undo right after.')],
    actions: [{ label: `🗑️ Delete the ${f.name}`, value: true, kind: 'danger' }, { label: 'Keep them', value: false }],
  });
  if (ok) run(() => api.admin.deleteFamily(f.id));
}

// ================================================================ spreadsheet
const uploadTime = iso => new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'medium' });

async function confirmRestore(entry) {
  const ok = await modal({
    icon: '↩️', title: 'Undo this upload?',
    body: [h('p', {}, 'Return to the moment before ', h('b', {}, entry.file), ' was applied on ', uploadTime(entry.at), '?'),
      h('p', {}, 'This reverses ' + entry.added + ' additions, ' + entry.updated + ' updates and ' + entry.removed + ' removals. Downloaded files stay unchanged.')],
    actions: [{ label: 'Cancel', value: false, kind: 'light' }, { label: 'Undo upload', value: true, kind: 'green' }]
  });
  if (ok) await run(() => api.admin.restoreImport(entry.id));
}

function uploadHistory(entries) {
  const row = e => h('li', { class: 'panel' },
    h('b', {}, e.file),
    h('p', {}, uploadTime(e.at) + ' · ' + e.by + (e.serial ? ' · ' + e.serial : '')),
    h('p', {}, [e.added + ' added', e.updated + ' updated', e.removed + ' removed', e.skipped + ' skipped', e.failed + ' failed'].join(' · ')),
    e.restoredAt ? h('strong', {}, 'Undone by ' + e.restoredBy + ' · ' + uploadTime(e.restoredAt))
      : e.canRestore ? h('button', { type: 'button', class: 'btn light', onclick: () => confirmRestore(e) }, '↩ Undo upload')
      : h('small', {}, me.canFullAdmin ? 'No direct undo available for this upload.' : 'Only the admin or owner can undo uploads.'));
  return h('section', { class: 'panel upload-history' }, h('h2', {}, 'Upload history'),
    h('p', { class: 'form-intro' }, 'This browser keeps the last 20 applied uploads. Undo up to three consecutive uploads, newest first. Later board edits lock recovery to protect newer work. Resetting the demo or clearing site data removes these backups.'),
    entries.length ? h('ul', {}, row(entries[0])) : h('p', {}, 'No uploads applied yet.'),
    entries.length > 1 && h('details', {}, h('summary', {}, 'Earlier uploads (' + (entries.length - 1) + ')'), h('ul', {}, entries.slice(1).map(row))));
}

async function sheet() {
  const [exportsList, uploads] = await Promise.all([api.admin.exports(), api.admin.importHistory()]);
  const drop = h('label', { class: 'dropzone' },
    h('span', { class: 'big', 'aria-hidden': 'true' }, '📥'),
    h('b', {}, me.canFullAdmin ? 'Upload a spreadsheet' : 'Only the admin can upload'),
    h('small', {}, '.xlsx from this site, Excel or Google Sheets, or a .csv family list'),
    h('input', { type: 'file', accept: '.xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv', disabled: !me.canFullAdmin, onchange: (e) => e.target.files[0] && importFile(e.target.files[0]) }));
  for (const ev of ['dragover', 'dragenter']) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); if (me.canFullAdmin && e.dataTransfer.files[0]) importFile(e.dataTransfer.files[0]); });
  return [
    h('div', { class: 'grid2' },
      h('section', { class: 'panel green' }, h('h2', {}, '⬇️ Download'),
        h('p', {}, 'One Excel workbook with families, stations, shifts, sign-ins and three filterable Committee tabs for jobs, family follow-up and role coverage. The Board tab has a Signature column, so it prints as a sign-in sheet too.'),
        h('p', { class: 'form-intro' }, 'Each download gets its own serial (like MAD-7KQ4-X9P2). When it comes back, the site knows what changed on the site since, and what changed in the sheet.'),
        h('button', { class: 'btn', type: 'button', onclick: () => downloadWorkbook() }, '⬇️ Download Excel workbook')),
      h('section', { class: 'panel yellow-ish' }, h('h2', {}, '⬆️ Upload'), drop,
        h('p', { class: 'form-intro' }, 'Review the preview first. Apply automatically saves a dated backup in this browser. ',
          h('a', { href: '../help/coordinator.html#recovery', target: '_blank', rel: 'noopener' }, 'How to undo an upload')))),
    uploadHistory(uploads),
    h('section', { class: 'panel' }, h('h2', {}, '🧾 Spreadsheets handed out'),
      exportsList.length ? h('ul', { class: 'exports' }, exportsList.map((e) => h('li', {},
        h('span', { class: 'serial' }, e.serial),
        h('span', {}, `${whenLabel(e.at)}${e.by ? ` by ${e.by}` : ''}`),
        h('span', { class: `behind ${e.changes ? 'stale' : 'fresh'}` }, e.changes ? `${plural(e.changes, 'change')} behind the site` : '✓ Up to date'),
        e.changes ? h('small', {}, Object.entries(e.kinds).map(kindLabel).join(' · ')) : null)))
        : h('p', { class: 'empty-note' }, 'None yet. Download one above.')),
    h('div', { id: 'import-preview' }),
  ];
}

export async function downloadWorkbook(refresh = rerender) {
  try {
    const [d, board] = await Promise.all([api.admin.exportData(), api.committee.board()]);
    downloadBlob(buildWorkbook(d, board), `messy-art-day-${d.eventDay.slice(0, 4)}-${d.serial}.xlsx`);
    toast(`Downloaded ${d.serial}. Share it only with coordinators. It contains contact details.`);
    refresh();
  } catch (error) { toast(error.message, { bad: true }); }
}

export function buildWorkbook(d, board, extraSheets = []) {
  const stamp = `Serial ${d.serial} · exported ${whenLabel(d.at)}${d.by ? ` by ${d.by}` : ''} · keep this row so the site can match the file`;
  const famHead = ['Site ID (don’t change)', 'Family', 'Icon', 'Child', 'Class (AM, PM, AM/PM)', 'Shifts owed', 'Parent 1', 'Parent 1 email', 'Parent 1 phone', 'Parent 2', 'Parent 2 email', 'Parent 2 phone', 'Notes', 'Shifts placed (info only)'];
  const stnHead = ['Site ID (don’t change)', 'Station', 'Icon', 'Location', 'Day (YYYY-MM-DD)', 'Start (24h, like 09:30)', 'End (24h)', 'Kind (setup, event, cleanup, extra)', 'Families needed', 'Coordinator assigns (yes or blank)', 'Notes'];
  return writeXlsx([
    { name: 'Read me', widths: [24, 90], noteRows: [], rows: [
      ['Messy Art Day shift board', 'A copy of the board for people who like spreadsheets.'],
      [],
      ['Serial', d.serial], ['Exported', whenLabel(d.at)], ['Exported by', d.by || ''], ['Site version', d.v], ['MAD day', d.eventDay],
      [],
      ['How to use it', '1. Edit the Families and Stations tabs. Add new rows at the bottom and leave “Site ID” blank for them.'],
      ['', '2. Keep the top row of each tab: it holds the serial, so the site knows which copy this is.'],
      ['', '3. Upload it on the Spreadsheet page. You’ll see every change first, including anything that also changed on the site since this file was made.'],
      ['', '4. Board, Sign-ins and Committee tabs are for review only. Make changes on the site.'],
      ['', '5. Filter Committee jobs by Follow up. Find contact details in Committee families and vacant roles in Committee roles.'],
      ['', 'Contact details are private: share this file only with MAD coordinators.'],
    ] },
    { name: 'Families', headerRow: 1, noteRows: [0], widths: [10, 22, 6, 12, 10, 8, 20, 28, 16, 20, 28, 16, 30, 10],
      rows: [[stamp], famHead, ...d.families.map((f) => [f.id, f.name, f.icon, f.child, f.session, Number(f.owed), f.p1name, f.p1email, f.p1phone, f.p2name, f.p2email, f.p2phone, f.notes, f.placed])] },
    { name: 'Stations', headerRow: 1, noteRows: [0], widths: [10, 30, 6, 14, 14, 10, 10, 12, 10, 12, 30],
      rows: [[stamp], stnHead, ...d.stations.flatMap((s) => s.times.map((t) => [s.id, s.name, s.icon, s.location, t.day, t.start, t.end, t.kind, t.needed, s.adminOnly ? 'yes' : '', s.notes]))] },
    { name: 'Board', headerRow: 1, noteRows: [0], widths: [12, 8, 8, 12, 28, 6, 18, 12, 24, 30, 36, 22],
      rows: [[`${stamp} · info only`], ['Day', 'Start', 'End', 'Location', 'Station', 'Spot', 'Family', 'Child', 'Parents', 'Phones', 'Emails', 'Signature'],
        ...d.board.map((b) => [b.day, b.start, b.end, b.location, b.station, b.spot, b.family || 'OPEN', b.child, b.parents, b.phones, b.emails, ''])] },
    { name: 'Sign-ins', headerRow: 1, noteRows: [0], widths: [22, 22, 30, 22, 22],
      rows: [[`${stamp} · info only`], ['Family', 'Parent', 'Email', 'Last signed in', 'Checked off their shifts'],
        ...d.signins.map((s) => [s.family, s.parent, s.email, s.lastSignIn ? whenLabel(s.lastSignIn) : 'never', s.ackAt ? whenLabel(s.ackAt) : 'not yet'])] },
    ...committeeSheets(board, d.families, stamp),
    ...extraSheets,
  ]);
}

// ---------------------------------------------------------------- reading an uploaded sheet
const normHead = (s) => String(s).toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9#]+/g, ' ').trim();
const FAM_ALIASES = {
  id: ['site id', 'id'], name: ['family', 'display name', 'family name'], icon: ['icon'], child: ['child', 'student', 'student name', 'chiild alumni etc'],
  session: ['class', 'session', 'am pm', 'am/pm'], owed: ['shifts owed', '# of shifts', 'total shifts', 'shifts'],
  p1name: ['parent 1', 'parent name', 'parent names', 'parent', 'family names', 'name'], p1email: ['parent 1 email', 'email', 'email 1', 'email address'], p1phone: ['parent 1 phone', 'phone', 'phone 1', 'phone number'],
  p2name: ['parent 2'], p2email: ['parent 2 email', 'email 2'], p2phone: ['parent 2 phone', 'phone 2'], notes: ['notes', 'job', 'mad floater'],
};
const STN_ALIASES = {
  id: ['site id', 'id'], name: ['station', 'station name', 'name'], icon: ['icon'], location: ['location', 'area', 'where'], day: ['day', 'date'],
  start: ['start', 'from', 'start time'], end: ['end', 'to', 'end time'], kind: ['kind', 'type'], needed: ['families needed', 'families', 'slots', 'needed', 'count'],
  adminOnly: ['coordinator assigns', 'admin only'], notes: ['notes', 'description'],
};
function mapHeader(rows, aliases, mustHave) {
  for (let r = 0; r < Math.min(rows.length, 6); r++) {
    const heads = (rows[r] || []).map(normHead);
    const map = {};
    for (const [k, names] of Object.entries(aliases)) {
      const i = heads.findIndex((x) => names.includes(x));
      if (i >= 0 && !Object.values(map).includes(i)) map[k] = i;
    }
    if (mustHave.every((k) => k in map)) return { row: r, map };
  }
  return null;
}
function splitMulti(v) { return String(v || '').split(/\r?\n|;/).map((x) => x.trim()).filter(Boolean); }
function sessionOf(v) {
  const s = String(v || '').toUpperCase().replace(/\s/g, '');
  if (!s) return '';
  if (/AM.*PM|BOTH/.test(s)) return 'AM/PM';
  return s.startsWith('P') ? 'PM' : s.startsWith('A') ? 'AM' : s;
}
function readFamilies(rows) {
  const hm = mapHeader(rows, FAM_ALIASES, ['p1email']);
  if (!hm) return null;
  const get = (r, k) => (hm.map[k] != null ? String(r[hm.map[k]] ?? '').trim() : '');
  return rows.slice(hm.row + 1).filter((r) => r.some((c) => String(c).trim())).map((r) => {
    const rec = Object.fromEntries(Object.keys(FAM_ALIASES).map((k) => [k, get(r, k)]));
    // The 2027 contact sheet puts both parents in one cell, one per line.
    for (const k of ['name', 'email', 'phone']) {
      const parts = splitMulti(rec[`p1${k}`]);
      if (parts.length > 1 && !rec[`p2${k}`]) { rec[`p1${k}`] = parts[0]; rec[`p2${k}`] = parts[1]; }
    }
    if (!rec.name && rec.p1name) rec.name = `${rec.p1name.split(' ').slice(-1)[0]} family`;
    rec.session = sessionOf(rec.session);
    rec.owed = rec.owed === '' ? '' : String(Math.round(Number(rec.owed)));
    return rec;
  });
}
function readStations(rows) {
  const hm = mapHeader(rows, STN_ALIASES, ['name', 'day', 'start', 'end']);
  if (!hm) return null;
  const get = (r, k) => (hm.map[k] != null ? String(r[hm.map[k]] ?? '').trim() : '');
  const groups = new Map();
  for (const r of rows.slice(hm.row + 1)) {
    if (!r.some((c) => String(c).trim())) continue;
    const id = get(r, 'id'), name = get(r, 'name'), location = get(r, 'location');
    const key = id || `${name.toLowerCase()}|${location.toLowerCase()}`;
    if (!groups.has(key)) groups.set(key, { id: id || null, name, icon: get(r, 'icon'), location, adminOnly: /^(y|yes|true|x|1)$/i.test(get(r, 'adminOnly')), notes: get(r, 'notes'), times: [] });
    const kind = get(r, 'kind').toLowerCase() || 'event';
    groups.get(key).times.push({ day: excelDay(get(r, 'day')), start: excelTime(get(r, 'start')), end: excelTime(get(r, 'end')), kind: ['setup', 'event', 'cleanup', 'extra'].includes(kind) ? kind : 'event', needed: Number(get(r, 'needed')) || 0 });
  }
  return [...groups.values()];
}

async function importFile(file) {
  const box = $('#import-preview');
  if (/\.xls$/i.test(file.name)) {
    box.replaceChildren(h('p', { class: 'form-error' }, 'Save this older Excel file as .xlsx first, then upload that copy.'));
    return;
  }
  box.replaceChildren(h('p', { class: 'empty-note' }, `Reading ${file.name}…`));
  let sheets;
  try { sheets = await readSpreadsheet(file); } catch (e) { box.replaceChildren(h('p', { class: 'form-error' }, e.message)); return; }
  let serial = null;
  for (const s of sheets) for (const r of s.rows.slice(0, 12)) for (const c of r) { const m = String(c).match(/MAD-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}/); if (m && !serial) serial = m[0]; }
  // Never treat an informational tab as a replacement roster, even if tabs were reordered.
  sheets = sheets.filter(s => !/^committee (jobs|families|roles)$/i.test(s.name.trim()) &&
    !String(s.rows[0]?.[0] || '').includes('· review only ·'));
  const famSheet = sheets.find((s) => /famil/i.test(s.name) && readFamilies(s.rows)) || sheets.find((s) => !/board|sign/i.test(s.name) && readFamilies(s.rows));
  const stnSheet = sheets.find((s) => /station/i.test(s.name) && readStations(s.rows)) || sheets.find((s) => s !== famSheet && !/board/i.test(s.name) && readStations(s.rows));
  const fams = famSheet ? readFamilies(famSheet.rows) : null;
  const stns = stnSheet ? readStations(stnSheet.rows) : null;
  if (!fams && !stns) {
    box.replaceChildren(h('section', { class: 'panel pink' }, h('h2', {}, '🤔 Nothing to import'), h('p', {}, 'No tab had a families header (with an Email column) or a stations header (Station, Day, Start, End). Download a workbook from this page to see the layout.')));
    return;
  }
  let plan;
  try { plan = await api.admin.planImport({ serial, file: file.name, families: fams, stations: stns }); } catch (e) { box.replaceChildren(h('p', { class: 'form-error' }, e.message)); return; }
  renderPlan(box, plan, file.name, { fams: fams?.length, stns: stns?.length });
}

const FIELD_LABEL = Object.fromEntries([...FAMILY_FIELDS, ['location', 'Location'], ['adminOnly', 'Coordinator assigns'], ['notes', 'Notes'], ['name', 'Name']]);
function fieldLabel(k) {
  if (!k.startsWith('t:')) return FIELD_LABEL[k] || k;
  const [d, s, e] = k.slice(2).split('|');
  return `${day12(d)} ${t12(s)}–${t12(e)}`;
}
function showVal(k, v) {
  if (v === '') return k.startsWith('t:') ? 'not there' : '(blank)';
  if (k.startsWith('t:')) { const [kind, n] = v.split(':'); return `${n} families (${kind})`; }
  return v;
}

function renderPlan(box, plan, fileName, counts) {
  const m = plan.meta;
  const decisions = {};
  for (const it of plan.items) decisions[it.key] = { apply: !!it.checked, take: {} };
  const OP = { add: ['➕', 'New'], update: ['✏️', 'Changed in the sheet'], remove: ['➖', 'Missing from the sheet'], conflict: ['⚠️', 'Changed in both places'], problem: ['⛔', 'Can’t import'] };
  const item = (it) => {
    const cb = h('input', { type: 'checkbox', checked: decisions[it.key].apply, disabled: it.op === 'problem' || !!it.problem, onchange: (e) => { decisions[it.key].apply = e.target.checked; updateBtn(); } });
    return h('li', { class: `plan-item ${it.op}` },
      h('label', { class: 'check' }, cb, h('span', { 'aria-hidden': 'true' }, OP[it.op][0]), h('span', {}, h('b', {}, it.label), h('small', {}, `${it.kind === 'family' ? 'Family' : 'Station'} · ${OP[it.op][1]}`))),
      it.note && h('p', { class: 'plan-note' }, it.note),
      it.problem && h('p', { class: 'form-error' }, it.problem),
      it.changes && Object.keys(it.changes).length ? h('ul', { class: 'changes' }, Object.entries(it.changes).map(([k, c]) => h('li', {}, h('b', {}, fieldLabel(k)), ': ', h('s', {}, showVal(k, c.from)), ' → ', showVal(k, c.to)))) : null,
      it.conflicts && Object.keys(it.conflicts).length ? h('ul', { class: 'changes conflicts' }, Object.entries(it.conflicts).map(([k, c]) => h('li', {},
        h('b', {}, fieldLabel(k)), ' was ', showVal(k, c.was), '. ',
        h('span', { class: 'seg small', role: 'radiogroup', 'aria-label': `Keep which ${fieldLabel(k)}` },
          h('label', { class: 'seg-opt' }, h('input', { type: 'radio', name: `${it.key}-${k}`, checked: true, onchange: () => { decisions[it.key].take[k] = 'site'; } }), h('span', {}, `Site: ${showVal(k, c.site)}`)),
          h('label', { class: 'seg-opt' }, h('input', { type: 'radio', name: `${it.key}-${k}`, onchange: () => { decisions[it.key].take[k] = 'sheet'; decisions[it.key].apply = true; cb.checked = true; updateBtn(); } }), h('span', {}, `Sheet: ${showVal(k, c.sheet)}`)))))) : null);
  };
  const applyBtn = h('button', { class: 'btn green', type: 'button' });
  const updateBtn = () => { const n = Object.values(decisions).filter((d) => d.apply).length; applyBtn.textContent = n ? `✓ Apply ${plural(n, 'change')}` : 'Nothing ticked'; applyBtn.disabled = !n; };
  applyBtn.addEventListener('click', async () => {
    const r = await run(() => api.admin.applyImport(plan.planId, decisions));
    if (r?.errors?.length) modal({ icon: '⚠️', title: 'Some rows couldn’t be applied', body: [h('ul', {}, r.errors.map((e) => h('li', {}, e)))] });
    if (r) splat($('.admin-body'), 'var(--green)');
  });
  updateBtn();
  const groups = ['conflict', 'update', 'add', 'remove', 'problem'].map((op) => plan.items.filter((i) => i.op === op)).filter((g) => g.length);
  box.replaceChildren(h('section', { class: 'panel plan' },
    h('h2', {}, `🔍 Preview: ${fileName}`),
    h('div', { class: `serial-banner ${m.known ? (m.changes ? 'stale' : 'fresh') : 'unknown'}` },
      m.known
        ? [h('b', {}, `${m.serial}, downloaded ${whenLabel(m.exportedAt)}${m.by ? ` by ${m.by}` : ''}.`), ' ',
          m.changes ? `The site has changed ${plural(m.changes, 'time')} since (${Object.entries(m.kinds).map(kindLabel).join(', ') || 'small things'}). Those edits are kept unless you pick the sheet below.` : 'Nothing has changed on the site since, so the sheet’s edits go straight in.']
        : [h('b', {}, m.serial ? `${m.serial} isn’t one of this site’s downloads.` : 'This file has no serial.'), ' So it’s compared with the site as it is now: anything different in the sheet shows as a change.']),
    h('p', { class: 'form-intro' }, `Read ${counts.fams != null ? plural(counts.fams, 'family row') : 'no family tab'} and ${counts.stns != null ? plural(counts.stns, 'station') : 'no station tab'}. ${plan.items.length ? `${plural(plan.items.length, 'difference')} found.` : 'No differences: the site already matches this file.'}`),
    groups.map((g) => h('ul', { class: 'plan-list' }, g.map(item))),
    plan.items.length ? h('div', { class: 'dlg-actions' }, applyBtn, h('button', { class: 'btn light', type: 'button', onclick: () => box.replaceChildren() }, 'Cancel')) : null));
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ================================================================ team
// T1.19: Root says why before it changes the team. The answer goes in the Activity log,
// and every root action is emailed to admin@ and president@ (live only; the demo sends nothing).
export const ROOT_WHY = { label: 'Why are you using Root?', placeholder: 'e.g. The MAD board asked me to add Ben as co-admin', max: 300 };
export const rootNote = () => h('p', { class: 'root-note' }, '📧 This goes in the Activity log and is emailed to admin@ecpckids.com and president@ecpckids.com.', api.demo ? ' (Demo: nothing is sent.)' : '');

async function team() {
  const t = await api.admin.team();
  const admins = t.members.filter((m) => m.role === 'admin'), co = t.members.filter((m) => m.role === 'coadmin');
  const person = (m) => h('li', { class: 'team-person' },
    h('span', { class: 'big', 'aria-hidden': 'true' }, m.role === 'admin' ? '🧭' : '🤝'),
    h('span', {}, h('b', {}, m.name), h('small', {}, m.email, m.family ? ` · ${m.family}` : '')),
    t.canEdit && h('button', { class: 'btn small ghost danger', type: 'button', onclick: async () => {
      const res = await modal({ icon: '✋', title: `Remove ${m.name} as ${m.role === 'admin' ? 'admin' : 'co-admin'}?`, body: [h('p', {}, m.family ? 'They stay a parent in their family.' : 'They won’t be able to sign in any more.'), rootNote()],
        field: ROOT_WHY, actions: [{ label: 'Remove role', value: true, kind: 'danger' }, { label: 'Keep', value: false }] });
      if (res?.value) run(() => api.admin.setRole(m.email, 'parent', res.text), { undo: false });
    } }, 'Revoke'));
  const addForm = (preset = 'coadmin') => formDialog({
    icon: '🗝️', title: 'Give someone a role',
    intro: 'If they’re a parent, use the email they sign in with. The admin runs MAD this year; co-admins help with the board.',
    build: () => [field('Email', h('input', { type: 'email', name: 'email', placeholder: 'name@example.com' })),
      h('label', { class: 'check big-check' }, h('input', { type: 'radio', name: 'role', value: 'coadmin', checked: preset !== 'admin' }), h('span', {}, '🤝 Co-admin: board moves and overrides, add and edit stations and families, download the spreadsheet')),
      h('label', { class: 'check big-check' }, h('input', { type: 'radio', name: 'role', value: 'admin', checked: preset === 'admin' }), h('span', {}, '🧭 Admin: all of that, plus deleting, uploading spreadsheets and templates. Only one admin at a time.')),
      field(ROOT_WHY.label, h('textarea', { name: 'reason', rows: 2, maxlength: 300, placeholder: ROOT_WHY.placeholder })), rootNote()],
    submitLabel: '✓ Give role',
    submit: async (form) => {
      const role = form.querySelector('[name=role]:checked').value;
      if (role === 'admin' && admins.length && !(await modal({ icon: '🔁', title: 'Replace the admin?', body: [h('p', {}, `${admins[0].name} stops being the admin.`)], actions: [{ label: 'Replace', value: true }, { label: 'Go back', value: false }] }))) throw new Error('Nothing changed yet.');
      const r = await api.admin.setRole(val(form, 'email'), role, val(form, 'reason'));
      toast(r.message); rerender();
    },
  });
  return [
    h('section', { class: 'panel root-card' },
      h('div', { class: 'team-person' }, h('span', { class: 'big', 'aria-hidden': 'true' }, '🗝️'),
        h('span', {}, h('b', {}, t.owner), h('small', {}, 'Root account. Above everyone, including whoever built this site. Hard-baked: it can’t be removed or changed.'))),
      h('p', { class: 'form-intro' }, t.canEdit ? 'You’re signed in as root, so you can give and take away the roles below.' : `Only ${t.owner} can change the team. Ask ECPC if someone needs a role.`)),
    h('div', { class: 'grid2' },
      h('section', { class: 'panel yellow-ish' }, h('h2', {}, '🧭 Admin'), admins.length ? h('ul', { class: 'team' }, admins.map(person)) : h('p', { class: 'empty-note' }, 'Nobody yet.'),
        t.canEdit && addBox(admins.length ? 'Pick a new admin' : 'Pick the admin', () => addForm('admin'), { slim: true })),
      h('section', { class: 'panel blue' }, h('h2', {}, '🤝 Co-admins'), co.length ? h('ul', { class: 'team' }, co.map(person)) : h('p', { class: 'empty-note' }, 'Nobody yet.'),
        t.canEdit && addBox('Add a co-admin', () => addForm('coadmin'), { slim: true }))),
    t.canEdit && h('button', { class: 'btn green', type: 'button', onclick: addForm }, '➕ Give someone a role'),
  ];
}

// ================================================================ activity
const ACT_ICON = { archive: '🗄️', season_fresh: '🌱', season_wipe: '🧨', move: '🃏', admin_move: '🧭', lock_override: '🔓', trade_propose: '⇄', trade_accept: '🤝', trade_decline: '✕', trade_cancel: '↩', trade_relocate: '↪', open_trade: '⇄', close_trade: '🔒',
  station_add: '🎪', station_edit: '✏️', station_delete: '🗑️', family_add: '👪', family_edit: '✏️', family_delete: '🗑️', template_save: '💾', template_apply: '✨', template_delete: '🗑️',
  export: '⬇️', import: '⬆️', check_in: '👋', short_report: '📣', no_show: '🚫', short_resolved: '🙌', role_change: '🗝️', ack_shifts: '✅', ack_reset: '🔁', undo: '↩', publish: '📣' };
// T1.20: filter by person and by kind of change.
const ACT_KINDS = [
  ['moves', '🃏 Moves and trades', /^(move|admin_move|lock_override|undo|trade_|open_trade|close_trade)/],
  ['event', '👋 Event day', /^(check_in|short_report|short_resolved|no_show)/],
  ['checkoff', '✅ Check-offs', /^ack_/],
  ['setup', '🎪 Stations, families, templates, draft', /^(station_|family_|template_|publish)/],
  ['sheets', '📊 Spreadsheets', /^(export|import)/],
  ['team', '🗝️ Team roles and new year', /^(role_change|archive|season_)/],
  ['committee', '📋 Committee', /^c(job|role|view)_/],
];
const actFilter = { who: '', kind: '' };
async function activity() {
  const list = await api.admin.activity(1000);
  const say = (a) => {
    const d = a.details || {};
    switch (a.action) {
      case 'lock_override': return 'moved a card inside the lock window';
      case 'admin_move': return 'moved a card on the board';
      case 'move': return 'moved their card';
      case 'station_add': return `added the station ${d.name}`;
      case 'station_edit': return `changed ${d.name}${d.bumped ? ` (${d.bumped} back to trays)` : ''}`;
      case 'station_delete': return `deleted the station ${d.name}`;
      case 'family_add': return `added the ${d.name}`;
      case 'family_edit': return `changed the ${d.name}`;
      case 'family_delete': return `deleted the ${d.name}`;
      case 'export': return `downloaded spreadsheet ${d.serial}`;
      case 'import_restore': return 'undid the upload of ' + d.file;
      case 'import': return `uploaded a spreadsheet: ${d.added} added, ${d.updated} updated, ${d.removed} removed`;
      case 'archive': return `downloaded the year’s archive (${d.serial})`;
      case 'season_fresh': return `started fresh for ${d.year}${d.reason ? `. Why: “${d.reason}”` : ''}. Archive ${d.archive}; ${d.families} families and ${d.shiftsFilled} filled shifts last year`;
      case 'season_wipe': return `erased everything for ${d.year}${d.reason ? `. Why: “${d.reason}”` : ''}. Archive ${d.archive}`;
      case 'role_change': return `made ${d.email} ${{ parent: 'a parent again', coadmin: 'a co-admin', admin: 'the admin' }[d.to] || d.to}${d.reason ? `. Why: “${d.reason}”` : ''}`;
      case 'ack_shifts': return 'checked off their shifts';
      case 'check_in': return `checked in: ${d.what}`;
      case 'short_report': return `said they’re short: ${d.what}`;
      case 'no_show': return `marked the ${d.family} as not here: ${d.what}`;
      case 'short_resolved': return `sent help to ${d.station}`;
      case 'ack_reset': return `cleared ${d.name}’s check-off: their family’s shifts changed, so they need to look again`;
      case 'template_save': return `saved the template “${d.name}”`;
      case 'template_apply': return `used the template “${d.name}”`;
      case 'publish': return d.rerun ? `re-ran the draft with seed ${d.seed}: ${d.assigned} cards placed, ${d.changed} families got new shifts` : 'published the draft';
      case 'undo': return `undid: ${d.what}`;
      default: return committeeSay(a) || a.action.replace(/_/g, ' ');
    }
  };
  const kindOf = (a) => (ACT_KINDS.find(([, , re]) => re.test(a.action)) || ['other'])[0];
  const people = [...new Set(list.map((a) => a.who))].sort((x, y) => x.localeCompare(y));
  const box = h('div', {});
  const draw = () => {
    const shown = list.filter((a) => (!actFilter.who || a.who === actFilter.who)
      && (!actFilter.kind || (actFilter.kind === 'root' ? a.rootEmail : kindOf(a) === actFilter.kind)));
    box.replaceChildren(
      h('p', { class: 'eyebrow log-count' }, shown.length === list.length ? `${list.length} changes, newest first` : `${shown.length} of ${list.length} changes`),
      shown.length ? h('ul', { class: 'log' }, shown.slice(0, 200).map((a) => h('li', {},
        h('span', { class: 'log-when' }, whenLabel(a.at)), h('span', { 'aria-hidden': 'true' }, ACT_ICON[a.action] || COMMITTEE_ICON[a.action] || '•'),
        h('span', {}, h('b', {}, a.who), ' ', say(a),
          a.rootEmail ? h('small', { class: 'root-mail' }, ` 📧 ${api.demo ? 'Would be emailed' : 'Emailed'} to ${a.rootEmail.to.join(' and ')}`) : null))))
        : h('p', { class: 'empty-note' }, 'Nothing matches. Try “Everyone” or “Every kind”.'),
      ...(shown.length > 200 ? [h('p', { class: 'empty-note' }, 'Showing the newest 200. Narrow it down to see older ones.')] : []));
  };
  const sel = (label, key, opts) => h('label', { class: 'log-filter' }, label,
    h('select', { 'aria-label': label, onchange: (e) => { actFilter[key] = e.target.value; draw(); } },
      opts.map(([v, t]) => h('option', { value: v, selected: actFilter[key] === v }, t))));
  if (actFilter.who && !people.includes(actFilter.who)) actFilter.who = '';
  draw();
  return h('section', { class: 'panel' },
    h('div', { class: 'log-filters' },
      sel('Who', 'who', [['', 'Everyone'], ...people.map((p) => [p, p])]),
      sel('What kind', 'kind', [['', 'Every kind'], ...ACT_KINDS.map(([k, t]) => [k, t]), ['root', '🗝️ Anything Root did']])),
    box);
}

