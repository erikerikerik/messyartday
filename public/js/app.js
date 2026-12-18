// MAD Shift Board front end. Plain ES modules, no build step.
// Routes: #/mine (home), #/board/<day>, where <day> is YYYY-MM-DD or "extras".

import { api } from './api.js';
import { h, dayLabel, shiftWhen, timeRange, whenLabel, parts } from './util.js';

const $ = (sel) => document.querySelector(sel);
const ui = { filters: { mine: false, open: false, trade: false }, compact: false };
let me = null;

const CLOCK_PRESETS = [
  { iso: '2027-03-15T10:00:00-07:00', label: 'Mar 15 · board open' },
  { iso: '2027-04-15T21:00:00-07:00', label: 'Apr 15, 9 pm · weekend locked' },
  { iso: '2027-04-18T11:15:00-07:00', label: 'Apr 18, 11:15 am · event day' },
];

// ---------------------------------------------------------------- shell
function renderDemoBar() {
  if (!api.demo) return;
  const viewers = api.demo.viewers();
  const clockNow = api.demo.clock();
  $('#demo-bar').replaceChildren(
    h('span', { class: 'tag' }, 'DEMO'),
    h('span', {}, 'Pretend families. Nothing here is real.'),
    h('label', {}, 'View as',
      h('select', { 'aria-label': 'View as', onchange: (e) => { api.demo.viewAs(Number(e.target.value)); refresh(); } },
        viewers.map((v) => h('option', { value: v.id, selected: v.id === me.user.id }, v.label)))),
    h('label', {}, 'Clock',
      h('select', { 'aria-label': 'Demo clock', onchange: (e) => { api.demo.setClock(e.target.value); refresh(); } },
        CLOCK_PRESETS.map((p) => h('option', { value: p.iso, selected: p.iso === clockNow }, p.label)))),
    h('button', { type: 'button', onclick: () => { if (confirm('Reset the demo to its starting state?')) { api.demo.reset(); refresh(); } } }, '↺ Reset demo'),
  );
}

async function renderHeader(route) {
  const notes = me.family ? await api.notifications() : [];
  const unread = notes.filter((n) => !n.readAt).length;
  const link = (href, label, icon, active) => h('a', { href, 'aria-current': active ? 'page' : null }, h('span', { 'aria-hidden': 'true' }, icon), label);
  $('#header').replaceChildren(
    h('a', { class: 'wordmark', href: '#/mine', 'aria-label': 'Messy Art Day shift board, home' },
      h('span', { class: 'mark', 'aria-hidden': 'true' }, '✳'), h('span', {}, 'messy', h('br'), 'art day.', h('small', {}, 'shift board'))),
    h('nav', { class: 'nav', 'aria-label': 'Main' },
      me.family && link('#/mine', 'My shifts', '🃏', route.name === 'mine'),
      link(`#/board/${route.day || '2027-04-18'}`, 'The board', '🗂️', route.name === 'board'),
    ),
    me.family && h('button', { class: 'bell', type: 'button', 'aria-label': `${unread} new alerts`, onclick: () => { location.hash = '#/mine'; } },
      '🔔', unread ? h('span', { class: 'count' }, unread) : null),
    h('div', { class: 'who' },
      h('span', { class: 'avatar', 'aria-hidden': 'true' }, me.family ? me.family.icon : me.role === 'owner' ? '🗝️' : '🧭'),
      h('span', {}, me.family ? me.family.displayName : me.user.name)),
  );
}

// ---------------------------------------------------------------- strip card
function sessionBadge(session) {
  const cls = session === 'PM' ? 'session pm' : session === 'AM/PM' ? 'session ampm' : 'session';
  return h('span', { class: cls, title: `${session} class` }, session);
}

function stripCard(card) {
  const f = card.family;
  const cls = ['strip', card.isMine && 'mine', card.openToTrade && 'tradeable', card.lockedReason && 'closed', (card.pendingIn || card.pendingOut) && 'pending'].filter(Boolean).join(' ');
  const status = card.lockedReason ? '🔒' : card.openToTrade ? '⇄' : '🔒';
  const statusLabel = card.lockedReason ? 'Changes closed' : card.openToTrade ? 'Open to trade' : 'Not open to trade';
  return h('article', { class: cls, dataset: { card: card.id }, 'aria-label': `${f.displayName}, ${statusLabel}` },
    card.isMine && h('span', { class: 'you' }, 'YOU'),
    h('span', { class: 'status', title: statusLabel, 'aria-hidden': 'true' }, status),
    h('span', { class: 'fam-icon', 'aria-hidden': 'true' }, f.icon),
    h('span', { class: 'fam' }, f.displayName),
    h('span', { class: 'kid' }, `🧒 ${f.child}`, sessionBadge(f.session)),
    h('span', { class: 'kid', style: 'font-weight:600' }, f.parents.map((p) => p.name.split(' ')[0]).join(' & ')),
    h('span', { class: 'contact' },
      f.parents.map((p, i) => [i ? h('br') : null, '📞 ', h('a', { href: `tel:${p.phone.replace(/[^\d+]/g, '')}` }, p.phone), h('br'), '✉️ ', h('a', { href: `mailto:${p.email}` }, p.email)])),
    card.openToTrade && card.tradeNote && h('span', { class: 'note' }, `“${card.tradeNote}”`),
    card.lockedReason && h('span', { class: 'closed-tag' }, '🔒 Changes closed'),
  );
}

// ---------------------------------------------------------------- board
async function renderBoard(day) {
  const days = await api.days();
  if (!days.includes(day)) day = days.includes('2027-04-18') ? '2027-04-18' : days[0];
  const b = await api.board(day);

  const tabs = h('nav', { class: 'tabs', 'aria-label': 'Days' }, days.map((d) => {
    const label = d === 'extras' ? ['Extras', 'test day · at home'] : [dayLabel(`${d}T12:00:00-07:00`), d === '2027-04-18' ? 'MAD day!' : d === '2027-04-16' || d === '2027-04-17' ? 'setup' : 'cleanup'];
    return h('a', { class: 'tab', href: `#/board/${d}`, 'aria-current': d === day ? 'page' : null }, label[0], h('small', {}, label[1]));
  }));
  const chip = (key, label) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(ui.filters[key]), onclick: () => { ui.filters[key] = !ui.filters[key]; renderBoard(day); } }, label);
  const toolbar = h('div', { class: 'toolbar' }, tabs,
    h('div', { class: 'filters', role: 'group', 'aria-label': 'Filters' },
      chip('mine', '🃏 Only mine'), chip('open', '◻️ Open spots'), chip('trade', '⇄ Open to trade'),
      h('button', { class: 'chip', type: 'button', 'aria-pressed': String(ui.compact), onclick: () => { ui.compact = !ui.compact; renderBoard(day); } }, '↕ Compact'),
      h('button', { class: 'chip', type: 'button', onclick: () => window.print() }, '🖨️ Print')));

  const cardBySlot = new Map(b.cards.map((c) => [c.slotId, c]));
  const shiftsSorted = b.shifts.slice().sort((x, y) => new Date(x.start) - new Date(y.start) || x.code.localeCompare(y.code));
  const areas = b.areas.slice().sort((x, y) => x.sort - y.sort).map((area) => {
    const stations = b.stations.filter((s) => s.area === area.id).sort((x, y) => x.sort - y.sort);
    if (!stations.length) return null;
    const racks = stations.map((st) => {
      const stSlots = b.slots.filter((s) => s.stationId === st.id);
      const filled = stSlots.filter((s) => cardBySlot.has(s.id)).length;
      const body = [];
      for (const sh of shiftsSorted) {
        const ss = stSlots.filter((s) => s.shiftId === sh.id).sort((x, y) => x.position - y.position);
        if (!ss.length) continue;
        const items = ss.map((sl) => {
          const card = cardBySlot.get(sl.id);
          if (card) {
            if (ui.filters.open) return null;
            if (ui.filters.mine && !card.isMine) return null;
            if (ui.filters.trade && !card.openToTrade) return null;
            return stripCard(card);
          }
          if (ui.filters.mine || ui.filters.trade) return null;
          return h('div', { class: 'open-slot', dataset: { slot: sl.id } }, h('span', {}, 'Open', sl.note ? h('small', {}, sl.note) : null));
        }).filter(Boolean);
        if (!items.length) continue;
        body.push(h('div', { class: 'shift-divider' }, sh.flexible ? 'Any time that week' : timeRange(sh.start, sh.end)), h('div', { class: 'slots' }, items));
      }
      if (!body.length && Object.values(ui.filters).some(Boolean)) return null;
      const countCls = filled === stSlots.length ? 'count full' : filled === 0 ? 'count short' : 'count';
      return h('section', { class: 'rack', 'aria-label': st.name },
        h('div', { class: 'rack-head' },
          h('span', { class: 'icon', 'aria-hidden': 'true' }, st.icon),
          h('span', { class: 'name' }, st.name),
          h('span', { class: countCls }, `${filled} of ${stSlots.length} filled`),
          st.adminOnly && h('span', { class: 'admin-only' }, 'Coordinator assigns')),
        body);
    }).filter(Boolean);
    if (!racks.length) return null;
    return h('section', { class: `area ${area.color}`, 'aria-label': area.name },
      h('h2', {}, h('span', { class: 'dot', 'aria-hidden': 'true' }), area.name), h('div', { class: 'racks' }, racks));
  }).filter(Boolean);

  const title = day === 'extras' ? 'Extras' : dayLabel(`${day}T12:00:00-07:00`);
  $('#app').replaceChildren(
    h('div', { class: 'page-title' },
      h('div', {}, h('p', { class: 'eyebrow' }, 'The board'), h('h1', {}, title)),
      h('div', { class: 'legend' }, h('span', {}, '🟧 Yours'), h('span', {}, '⇄ Open to trade'), h('span', {}, '🔒 Not open to trade'), h('span', {}, '◻️ Open spot'))),
    toolbar,
    h('div', { class: `board${ui.compact ? ' compact' : ''}` }, areas.length ? areas : h('p', { class: 'empty-note' }, 'Nothing matches those filters on this day.')),
  );
}

// ---------------------------------------------------------------- my shifts
async function renderMine() {
  if (!me.family) { location.hash = '#/board/2027-04-18'; return; }
  const [cards, incoming, outgoing] = await Promise.all([api.myCards(), api.trades('in'), api.trades('out')]);
  const placed = cards.filter((c) => c.slotId != null).length;

  const myCard = (c) => h('article', { class: `my-card${c.slotId ? '' : ' tray'}` },
    h('span', { class: 'big-icon', 'aria-hidden': 'true' }, c.station ? c.station.icon : '🃏'),
    h('span', { class: 'when' }, c.shift ? shiftWhen(c.shift) : 'Not placed yet'),
    h('span', { class: 'where' }, c.station ? c.station.name : 'This card is in your tray. Pick an open spot on the board.'),
    h('span', { class: 'eyebrow' }, c.shift ? c.shift.label : ''),
    c.lockedReason
      ? h('p', { class: 'closed-msg' }, '🔒 This shift starts soon, so changes now go through the coordinator. Find a sub and let the Site Coordinator know.')
      : h('div', { class: 'actions' },
        h('button', { class: 'btn small', type: 'button', disabled: true, title: 'Coming in the next build' }, '✋ Move'),
        c.slotId && h('button', {
          class: `btn small ${c.openToTrade ? 'green' : 'light'}`, type: 'button', 'aria-pressed': String(c.openToTrade),
          onclick: async () => {
            const note = c.openToTrade ? '' : prompt('Add a note for other families (optional), e.g. “Can only do mornings”:', '') ?? null;
            if (note === null) return;
            await api.setOpen(c.id, !c.openToTrade, note);
            toast(c.openToTrade ? 'Closed to trades.' : 'Open to trade. Other families can now ask to swap.');
            refresh();
          },
        }, c.openToTrade ? '⇄ Open to trade: ON' : '⇄ Open to trade: off'),
        c.openToTrade && c.tradeNote && h('span', { class: 'empty-note' }, `“${c.tradeNote}”`)));

  const request = (t, dir) => h('article', { class: 'request' },
    h('p', { class: 'who-line' }, h('span', { 'aria-hidden': 'true', style: 'font-size:28px' }, dir === 'in' ? t.fromIcon : t.toIcon),
      dir === 'in' ? `The ${t.fromFamily} wants to swap` : `Waiting on the ${t.toFamily}`),
    h('div', { class: 'swap' },
      h('div', { class: 'side' }, h('b', {}, dir === 'in' ? 'You’d give' : 'You’d give'), dir === 'in' ? t.toWhat : t.fromWhat),
      h('span', { class: 'arrow', 'aria-hidden': 'true' }, '⇄'),
      h('div', { class: 'side' }, h('b', {}, 'You’d get'), dir === 'in' ? t.fromWhat : t.toWhat)),
    t.message && h('p', { class: 'msg' }, `“${t.message}”`),
    h('p', { class: 'expires' }, `Expires ${whenLabel(t.expiresAt)}`),
    dir === 'in'
      ? h('div', { class: 'actions', style: 'display:flex;gap:10px;flex-wrap:wrap' },
        h('button', { class: 'btn green', type: 'button', onclick: () => act(() => api.accept(t.id)) }, '✓ Accept'),
        h('button', { class: 'btn light', type: 'button', disabled: true, title: 'Coming in the next build' }, '↪ Move mine to an open spot…'),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => act(() => api.decline(t.id), 'Declined. They’ll be told.') }, '✕ No thanks'))
      : h('button', { class: 'btn light small', type: 'button', onclick: () => act(() => api.cancel(t.id), 'Request cancelled.') }, 'Cancel request'));

  const notes = await api.notifications();
  const unread = notes.filter((n) => !n.readAt);
  if (unread.length) api.markRead(unread.map((n) => n.id));

  $('#app').replaceChildren(
    h('div', { class: 'page-title' }, h('div', {},
      h('p', { class: 'eyebrow' }, `Messy Art Day ${parts(me.now).year === '2027' ? '2027' : ''} · Sun 4/18`),
      h('h1', { class: 'big-hello' }, 'Hi, ', h('span', { class: 'messy' }, me.family.displayName.replace(' family', '')), ' family!'))),
    h('div', { class: 'grid2' },
      h('section', { class: 'panel' },
        h('h2', {}, 'Your shifts'),
        h('div', { class: 'progress', 'aria-label': `${placed} of ${me.family.shiftsOwed} placed` }, cards.map((c) => h('i', { class: c.slotId ? 'on' : '' }))),
        h('p', { class: 'eyebrow', style: 'margin-bottom:12px' }, `${placed} of ${me.family.shiftsOwed} placed`),
        cards.map(myCard),
        h('a', { class: 'btn', href: '#/board/2027-04-18' }, '🗂️ Open the board')),
      h('div', { style: 'display:grid;gap:22px' },
        h('section', { class: 'panel pink' }, h('h2', {}, 'Waiting for you'),
          incoming.length ? incoming.map((t) => request(t, 'in')) : h('p', { class: 'empty-note' }, 'No trade requests right now. 🎨')),
        outgoing.length ? h('section', { class: 'panel blue' }, h('h2', {}, 'Requests you sent'), outgoing.map((t) => request(t, 'out'))) : null,
        notes.length ? h('section', { class: 'panel green' }, h('h2', {}, '🔔 Recent'), h('ul', {}, notes.slice(0, 6).map((n) => h('li', { style: n.readAt ? '' : 'font-weight:800' }, n.body)))) : null)),
  );
}

// ---------------------------------------------------------------- toasts, actions
function toast(text, bad = false) {
  const t = h('div', { class: `toast${bad ? ' bad' : ''}`, role: 'status' }, h('span', {}, text));
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 6000);
}
async function act(fn, okText) {
  try { const r = await fn(); toast(okText || r?.message || 'Done.'); }
  catch (e) { toast(e.message || 'Something went wrong.', true); }
  refresh();
}

// ---------------------------------------------------------------- router
function parseRoute() {
  const [, name = 'mine', day] = location.hash.split('/');
  return { name, day };
}
async function refresh() {
  me = await api.me();
  const route = parseRoute();
  renderDemoBar();
  await renderHeader(route);
  if (route.name === 'board') await renderBoard(route.day);
  else await renderMine();
}
window.addEventListener('hashchange', refresh);
api.onChange(() => { /* another tab changed the demo */ });
refresh();
