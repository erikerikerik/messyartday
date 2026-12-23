// T1.15 printable sign-in sheets (docs/blueprint/07). Two kinds, both plain HTML + @media print:
//   Station sheets: one page per station per day, the sheet that sits on the station's table.
//   Shift roster:   one page per shift, every station sorted by area, for the coordinator's clipboard.
// Each row has a Signature and a Time in column for parents to sign by hand. Names and phone numbers
// on paper are fine (Erik, 2026-12-23: printed day-of sheets have always had them).
// Open spots print as blank rows so a walk-up volunteer can write in.

import { api } from './api.js';
import { h, parts, dayLabel, whenLabel, timeRange } from './util.js';

const choice = { day: null, kind: 'station' };
const dayName = (d) => (d === 'extras' ? 'Extra days' : dayLabel(`${d}T12:00:00-07:00`));
const firstNames = (f) => f.parents.map((p) => p.name.split(' ')[0]).join(' & ');
const phones = (f) => f.parents.map((p, i) => [i ? h('br') : null, p.phone]);

function head(cols) { return h('thead', {}, h('tr', {}, cols.map((c) => h('th', { scope: 'col', class: c.cls || null }, c.label)))); }
const SIGN = [{ label: 'Signature', cls: 'sig' }, { label: 'Time in', cls: 'tin' }];

function rowFor(card, lead) {
  const f = card?.family;
  return h('tr', { class: f ? null : 'open' }, lead,
    f ? [h('td', { class: 'fam' }, h('b', {}, f.displayName), h('br'), firstNames(f)),
      h('td', { class: 'ph' }, phones(f)),
      h('td', { class: 'kid' }, f.child, h('small', {}, ` ${f.session}`))]
      : [h('td', { class: 'fam', colspan: '3' }, h('span', { class: 'open-label' }, 'Open spot · write your name and phone'))],
    h('td', { class: 'sig' }), h('td', { class: 'tin' }));
}

function footer(printedAt) {
  return h('p', { class: 'sheet-foot' }, `Printed ${whenLabel(printedAt)} from the MAD shift board. Changes after this aren’t on paper: check the board or Right now.`);
}

function stationSheets(bd, printedAt) {
  const shifts = new Map(bd.shifts.filter((s) => !s.flexible).map((s) => [s.id, s]));
  const areas = new Map(bd.areas.map((a) => [a.id, a]));
  const stations = bd.stations.slice().sort((a, b) => (areas.get(a.area)?.sort ?? 9) - (areas.get(b.area)?.sort ?? 9) || a.sort - b.sort || a.name.localeCompare(b.name));
  return stations.map((st) => {
    const slots = bd.slots.filter((s) => s.stationId === st.id && shifts.has(s.shiftId))
      .sort((a, b) => new Date(shifts.get(a.shiftId).start) - new Date(shifts.get(b.shiftId).start) || a.position - b.position);
    if (!slots.length) return null;
    return h('section', { class: 'sheet' },
      h('header', { class: 'sheet-head' },
        h('span', { class: 'sheet-icon', 'aria-hidden': 'true' }, st.icon),
        h('div', {}, h('h2', {}, st.name), h('p', {}, `${areas.get(st.area)?.name || ''} · ${dayName(bd.day)} · Messy Art Day ${parts(bd.shifts[0].start).year}`))),
      st.description ? h('p', { class: 'sheet-note' }, st.description) : null,
      h('table', { class: 'sign-table' },
        head([{ label: 'Time', cls: 'time' }, { label: 'Family' }, { label: 'Phone' }, { label: 'Child' }, ...SIGN]),
        h('tbody', {}, slots.map((sl) => {
          const sh = shifts.get(sl.shiftId);
          return rowFor(bd.cards.find((c) => c.slotId === sl.id), h('td', { class: 'time' }, timeRange(sh.start, sh.end), sl.note ? h('small', {}, h('br'), sl.note) : null));
        }))),
      footer(printedAt));
  }).filter(Boolean);
}

function shiftRosters(bd, printedAt) {
  const areas = new Map(bd.areas.map((a) => [a.id, a]));
  const stations = new Map(bd.stations.map((s) => [s.id, s]));
  return bd.shifts.filter((s) => !s.flexible).slice().sort((a, b) => new Date(a.start) - new Date(b.start)).map((sh) => {
    const slots = bd.slots.filter((s) => s.shiftId === sh.id).sort((a, b) => {
      const sa = stations.get(a.stationId), sb = stations.get(b.stationId);
      return (areas.get(sa.area)?.sort ?? 9) - (areas.get(sb.area)?.sort ?? 9) || sa.sort - sb.sort || sa.name.localeCompare(sb.name) || a.position - b.position;
    });
    if (!slots.length) return null;
    const filled = slots.filter((sl) => bd.cards.some((c) => c.slotId === sl.id)).length;
    return h('section', { class: 'sheet' },
      h('header', { class: 'sheet-head' },
        h('span', { class: 'sheet-icon', 'aria-hidden': 'true' }, '🗂️'),
        h('div', {}, h('h2', {}, sh.label), h('p', {}, `${dayName(bd.day)} · ${timeRange(sh.start, sh.end)} · ${filled} of ${slots.length} spots filled`))),
      h('table', { class: 'sign-table' },
        head([{ label: 'Station', cls: 'stn' }, { label: 'Family' }, { label: 'Phone' }, { label: 'Child' }, ...SIGN]),
        h('tbody', {}, slots.map((sl) => {
          const st = stations.get(sl.stationId);
          return rowFor(bd.cards.find((c) => c.slotId === sl.id), h('td', { class: 'stn' }, `${st.icon} ${st.name}`, h('small', {}, h('br'), areas.get(st.area)?.name || '')));
        }))),
      footer(printedAt));
  }).filter(Boolean);
}

/** The Admin "Print" tab: pick a day and a kind, see the pages, print them. */
export async function printPage({ me, rerender }) {
  const days = await api.days();
  if (!choice.day || !days.includes(choice.day)) choice.day = days.includes(me.eventDay) ? me.eventDay : days[0];
  const bd = await api.board(choice.day);
  const pages = choice.kind === 'station' ? stationSheets(bd, me.now) : shiftRosters(bd, me.now);
  const pick = (key, value, label) => h('button', { class: `chip${choice[key] === value ? ' on' : ''}`, type: 'button', 'aria-pressed': String(choice[key] === value),
    onclick: () => { choice[key] = value; rerender(); } }, label);
  return [
    h('section', { class: 'panel print-controls' },
      h('h2', {}, '🖨️ Sign-in sheets'),
      h('p', {}, 'Parents sign in on paper at their station; the paper is the official record. Print the night before so late changes are on it.'),
      h('div', { class: 'print-pick', role: 'group', 'aria-label': 'Day' }, days.map((d) => pick('day', d, dayName(d)))),
      h('div', { class: 'print-pick', role: 'group', 'aria-label': 'Kind of sheet' },
        pick('kind', 'station', '🎪 Station sheets (one per station)'), pick('kind', 'roster', '🗂️ Shift roster (one per shift)')),
      h('button', { class: 'btn green', type: 'button', disabled: pages.length ? null : true, onclick: () => window.print() },
        pages.length ? `🖨️ Print ${pages.length} sheet${pages.length > 1 ? 's' : ''}` : 'Nothing to print for this day')),
    h('div', { class: 'sheets', 'aria-label': 'Print preview' }, pages),
  ];
}

