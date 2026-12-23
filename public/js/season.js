// T1.16 End-of-year housekeeping. Root (admin@ecpckids.com) only.
// 1. Download this year's archive.  2. Tick "I opened it".  3. Start fresh (normal) or Full Wipe (danger zone).
// Both resets stay locked until an archive from THIS visit is downloaded and the box is ticked.
// Each one also asks for the typed phrase and Root's reason (T1.19), and is emailed to admin@ and president@ (live only).
import { api } from './api.js';
import { h, whenLabel } from './util.js';
import { toast } from './ui.js';
import { downloadBlob } from './xlsx.js';
import { formDialog, field, val, buildWorkbook, rootNote, ROOT_WHY } from './admin.js';

// Kept for this page load only: last week's download doesn't unlock anything.
const gate = { serial: null, at: null, ticked: false };

const n = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
const fams = (k) => `${k} ${k === 1 ? 'family' : 'families'}`;

async function downloadArchive(rerender) {
  try {
    const [d, board, log] = await Promise.all([api.admin.exportData({ archive: true }), api.committee.board(), api.admin.activity(1000)]);
    const activity = { name: 'Activity', headerRow: 0, widths: [20, 26, 18, 70],
      rows: [['When', 'Who', 'Change', 'Details'], ...log.map((a) => [whenLabel(a.at), a.who, a.action.replace(/_/g, ' '), JSON.stringify(a.details || {})])] };
    downloadBlob(buildWorkbook(d, board, [activity]), `messy-art-day-${d.eventDay.slice(0, 4)}-ARCHIVE-${d.serial}.xlsx`);
    Object.assign(gate, { serial: d.serial, at: d.at, ticked: false });
    toast(`Downloaded the archive (${d.serial}). Open it before you reset anything.`);
    rerender();
  } catch (e) { toast(e.message, { bad: true }); }
}

function confirmReset(kind, info, rerender) {
  const fresh = kind === 'fresh';
  const phrase = fresh ? 'START FRESH' : 'ERASE EVERYTHING';
  return formDialog({
    icon: fresh ? '🌱' : '🧨',
    title: fresh ? `Start fresh for ${info.year + 1}?` : 'Erase everything?',
    intro: fresh ? 'Families, shifts and accounts go. The station layout, station templates and committee job list stay.' : 'This cannot be undone. Station setups and the committee board go too.',
    build: () => [
      field(`Type ${phrase} to confirm`, h('input', { name: 'phrase', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: phrase })),
      field(ROOT_WHY.label, h('textarea', { name: 'reason', rows: 2, maxlength: ROOT_WHY.max, placeholder: fresh ? 'e.g. MAD 2027 is over; the board approved starting 2028' : 'e.g. The board wants a blank system' })),
      rootNote(),
    ],
    submitLabel: fresh ? '🌱 Start fresh' : '🧨 Erase everything',
    submit: async (form) => {
      const r = await api.admin.seasonReset({ kind, phrase: val(form, 'phrase'), reason: val(form, 'reason'), archiveSerial: gate.serial });
      Object.assign(gate, { serial: null, at: null, ticked: false });
      toast(r.message, { ms: 12000 });
      rerender();
    },
  });
}

const list = (cls, items) => h('ul', { class: `keep-list ${cls}` }, items.map(([icon, text]) => h('li', {}, h('span', { 'aria-hidden': 'true' }, icon), text)));

export async function seasonPage({ me, rerender }) {
  if (me.role !== 'owner') return h('section', { class: 'panel' }, h('h2', {}, '🗝️ Root only'), h('p', {}, 'Only admin@ecpckids.com can reset the year.'));
  const info = await api.admin.seasonInfo();
  const c = info.counts;
  const next = info.year + 1;
  const unlocked = !!gate.serial && gate.ticked;
  const lockLine = !gate.serial ? '🔒 Locked: download the archive first (step 1).' : !gate.ticked ? '🔒 Locked: tick “I opened the archive” (step 2).' : null;

  const step = (num, title, ...body) => h('section', { class: 'panel season-step' }, h('h2', {}, h('span', { class: 'step-num', 'aria-hidden': 'true' }, num), title), ...body);

  const tick = h('input', { type: 'checkbox', disabled: !gate.serial, checked: gate.ticked, onchange: (e) => { gate.ticked = e.target.checked; rerender(); } });

  const justReset = info.pastSeasons.length && !c.families;
  return [
    justReset ? h('section', { class: 'panel season-next' }, h('h2', {}, `🌱 ${info.year} is ready. Next:`),
      h('ol', {},
        h('li', {}, h('a', { href: '#/admin/team' }, '🗝️ Team'), ': pick this year’s MAD admin.'),
        h('li', {}, h('a', { href: '#/admin/sheet' }, '📊 Spreadsheet'), ' or ', h('a', { href: '#/admin/families' }, '👪 Families'), ': import the new family list.'),
        info.counts.stations ? h('li', {}, h('a', { href: '#/admin/stations' }, '🎪 Stations'), `: check the times moved to ${info.eventDay} are right.`) : h('li', {}, h('a', { href: '#/admin/stations' }, '🎪 Stations'), ': add stations and their times.'),
        h('li', {}, h('a', { href: '#/committee' }, '📋 Committee'), ': put names on this year’s jobs.'))) : null,
    h('section', { class: 'panel root-card' },
      h('p', { class: 'form-intro' }, `🗝️ Only root sees this page. This year: ${info.year} · MAD day ${info.eventDay}.`),
      h('p', { class: 'season-counts' }, [fams(c.families), n(c.placed, 'shift') + ' filled', n(c.accounts, 'account') + ' besides root', n(c.stations, 'station'), n(c.templates, 'station template'), n(c.jobs, 'committee job')].join(' · '))),

    step('1', 'Download this year’s complete archive',
      h('p', {}, 'This saves everything — families, shifts, stations, and notes — so you can look it up later if needed.'),
      h('button', { class: 'btn green', type: 'button', onclick: () => downloadArchive(rerender) }, `⬇️ Download the ${info.year} archive`),
      h('p', { class: 'root-note' }, '🔐 It has every family’s phone and email. Keep this file somewhere private, like ECPC’s shared drive.'),
      gate.serial ? h('p', { class: 'season-done' }, `✓ Downloaded ${gate.serial} at ${whenLabel(gate.at)}`) : null),

    step('2', 'Open it and check',
      h('label', { class: `check big-check${gate.serial ? '' : ' is-off'}` }, tick, h('span', {}, 'I opened the archive and can read it.')),
      gate.serial ? null : h('p', { class: 'empty-note' }, 'Download it first.')),

    step('3', `Start fresh for ${next}`,
      h('p', {}, 'This clears all families, shifts and accounts, and empties every committee job of names and progress. Station templates and the committee job list stay so you don’t have to rebuild them. You will need to import the new family list afterward.'),
      h('div', { class: 'grid2 keep-grid' },
        h('div', {}, h('h3', {}, '✕ Cleared'), list('gone', [['👪', `${fams(c.families)} and their cards`], ['🔑', `${n(c.accounts, 'account')}, including the admin and co-admins`], ['📜', 'This year’s Activity, sign-ins and trades'], ['📋', 'Names, status, to-do ticks and notes on committee jobs']])),
        h('div', {}, h('h3', {}, '✓ Kept'), list('kept', [['🗝️', 'admin@ecpckids.com (root)'], ['🎪', `${n(c.stations, 'station')}, moved to ${info.nextEventDay} (same weekday)`], ['🧩', n(c.templates, 'station template')], ['📋', `${n(c.jobs, 'committee job')}, dates a year later`], ['📊', 'Anonymous totals for this year']]))),
      h('button', { class: 'btn green', type: 'button', disabled: !unlocked, onclick: () => confirmReset('fresh', info, rerender) }, `🌱 Start fresh for ${next}…`),
      lockLine && h('p', { class: 'lock-line' }, lockLine)),

    h('section', { class: 'panel danger-zone' },
      h('h2', {}, '⚠️ Danger zone'),
      h('h3', {}, 'Full Wipe – erase everything'),
      h('p', {}, 'This removes ', h('em', {}, 'everything'), ', including station templates. Only use this if you want a completely blank system. This cannot be undone.'),
      h('p', { class: 'danger-line' }, 'Station setups will also be deleted. Next year will start from zero.'),
      h('button', { class: 'btn danger', type: 'button', disabled: !unlocked, onclick: () => confirmReset('wipe', info, rerender) }, '🧨 Erase everything…'),
      lockLine && h('p', { class: 'lock-line' }, lockLine)),

    info.pastSeasons.length ? h('section', { class: 'panel' }, h('h2', {}, '📊 Past years'),
      h('ul', { class: 'team' }, info.pastSeasons.map((p) => h('li', { class: 'team-person' },
        h('span', { class: 'big', 'aria-hidden': 'true' }, p.kind === 'wipe' ? '🧨' : '🌱'),
        h('span', {}, h('b', {}, `MAD ${p.year}`), h('small', {}, `${fams(p.families)} · ${p.shiftsFilled} of ${p.shiftsOwed} shifts filled · ${n(p.trades, 'trade')} · ${n(p.checkIns, 'check-in')} · reset ${whenLabel(p.resetAt)} · archive ${p.archive}`)))))) : null,
  ];
}
