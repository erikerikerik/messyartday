// MAD Shift Board front end. Plain ES modules, no build step.
// Routes: #/mine (home), #/board/<day>, where <day> is YYYY-MM-DD or "extras".
//
// Moving a card works like an air-traffic controller's flight strip:
//   tap your card (or "Move") → it's "held"; every spot on the board lights up
//   green (put it here), dashed orange (ask to swap), or dims with the reason.
//   Tap a spot to drop it. Or long-press the card and drag it there.

import { api } from './api.js';
import { h, dayKey, dayLabel, shiftWhen, timeRange, whenLabel, clock, parts } from './util.js';
import { modal, toast, splat } from './ui.js';
import { snakeBoard } from './snake.js';
import { renderAdmin, tellFamilies } from './admin.js';
import { renderCommittee, myJobsSection } from './committee.js';
import { renderRightNow } from './rightnow.js';
import { getSession, markApplied, signOut } from './session.js';
import { themePicker, isCalm } from './theme.js';

const $ = (sel) => document.querySelector(sel);
const ui = {
  filters: { mine: false, open: false, trade: false },
  compact: false,
  placing: null, // { cardId, fromSlotId, desc, tradeId?, familyId }
  targets: null, // result of api.dropTargets for the current day
  lastMovedCardId: null,
};
let me = null;
let board = null; // last board payload, with lookups

const CLOCK_PRESETS = [
  { iso: '2026-12-19T10:00:00-08:00', label: 'Dec 19 · committee planning' },
  { iso: '2027-03-15T10:00:00-07:00', label: 'Mar 15 · board open' },
  { iso: '2027-04-15T21:00:00-07:00', label: 'Apr 15, 9 pm · weekend locked' },
  { iso: '2027-04-18T10:45:00-07:00', label: 'Apr 18, 10:45 am · on shift' },
  { iso: '2027-04-18T15:20:00-07:00', label: 'Apr 18, 3:20 pm · next soon' },
];
const isAdmin = () => !!me?.canAdmin;
let demoOpen = false; // the phone demo bar starts folded
const dayOfShift = (sh) => (sh.type === 'extra' ? 'extras' : dayKey(sh.start));

// ================================================================ shell
function renderDemoBar() {
  if (!api.demo) return;
  const viewers = api.demo.viewers();
  const clockNow = api.demo.clock();
  // On phones the controls fold behind one "Demo ▾" button so the page itself gets the screen (T1.8/T1.11).
  const bar = $('#demo-bar');
  bar.classList.toggle('open', demoOpen);
  const who = viewers.find((v) => v.id === me.user.id)?.label || '';
  const when = CLOCK_PRESETS.find((p) => p.iso === clockNow)?.label || '';
  const more = h('div', { class: 'demo-more', id: 'demo-more' },
    h('span', { class: 'demo-guide' }, 'Practice only. ',
      h('a', { href: me?.role === 'owner' ? '../help/root.html' : isAdmin() ? '../help/coordinator.html' : '../help/parents.html', target: '_blank', rel: 'noopener' },
        me?.role === 'owner' ? 'Root guide' : isAdmin() ? 'Coordinator guide' : 'Parent guide')),
    h('label', {}, 'View as',
      h('select', { 'aria-label': 'View as', onchange: (e) => { stopPlacing(); if (!api.demo.viewAs(Number(e.target.value))) toast('This account is temporarily locked. Try again later.', { bad: true }); refresh(); } },
        ['Team', 'Parents'].map((g) => h('optgroup', { label: g === 'Team' ? 'Coordinators' : 'Parents (each signs in on their own)' },
          viewers.filter((v) => v.group === g).map((v) => h('option', { value: v.id, selected: v.id === me.user.id }, v.label)))))),
    h('label', {}, 'Clock',
      h('select', { 'aria-label': 'Demo clock', onchange: (e) => { stopPlacing(); api.demo.setClock(e.target.value); refresh(); } },
        CLOCK_PRESETS.map((p) => h('option', { value: p.iso, selected: p.iso === clockNow }, p.label)))),
    h('button', {
      type: 'button',
      onclick: async () => {
        const ok = await modal({ icon: '↺', title: 'Start the demo over?', body: [h('p', {}, 'Every move and trade made in this browser goes back to the starting board.')], actions: [{ label: 'Reset demo', value: true }, { label: 'Keep going', value: false }] });
        if (ok) { stopPlacing(); api.demo.reset(); refresh(); toast('Demo reset to the starting board.'); }
      },
    }, '↺ Reset demo'),
  );
  bar.replaceChildren(
    h('span', { class: 'tag' }, 'DEMO'),
    h('span', { class: 'demo-now' }, who.replace(/ · .*$/, ''), when ? h('small', {}, ` · ${when.split(' · ')[0]}`) : null),
    h('button', { class: 'demo-toggle', type: 'button', 'aria-expanded': String(demoOpen), 'aria-controls': 'demo-more',
      onclick: () => { demoOpen = !demoOpen; renderDemoBar(); } }, demoOpen ? 'Close ▴' : 'Demo ▾'),
    more);
}

async function renderHeader(route) {
  const notes = me.family ? await api.notifications() : [];
  const unread = notes.filter((n) => !n.readAt).length;
  const committee = api.committee.access();
  const link = (href, label, icon, active) => h('a', { href, 'aria-current': active ? 'page' : null }, h('span', { 'aria-hidden': 'true' }, icon), label);
  // Leave out what doesn't apply (root has no family, so no My shifts or bell); replaceChildren would print "null".
  $('#header').replaceChildren(...[
    h('a', { class: 'wordmark', href: '#/mine', 'aria-label': 'Messy Art Day shift board, home' },
      h('span', { class: 'mark', 'aria-hidden': 'true' }, '✳'), h('span', {}, 'messy', h('br'), 'art day.', h('small', {}, 'shift board'))),
    h('nav', { class: 'nav', 'aria-label': 'Main' },
      me.family && link('#/mine', 'My shifts', '🃏', route.name === 'mine'),
      link(`#/board/${route.name === 'board' && route.day ? route.day : '2027-04-18'}`, 'The board', '🗂️', route.name === 'board'),
      isAdmin() && link('#/now', 'Right now', '⏱', route.name === 'now'),
      isAdmin() && h('a', { href: '#/admin', 'aria-current': route.name === 'admin' ? 'page' : null }, h('span', { 'aria-hidden': 'true' }, '🧭'), 'Admin',
        me.reminders ? h('span', { class: 'count-dot', 'aria-label': `${me.reminders} families to tell` }, me.reminders) : null),
      committee.canSee && link('#/committee', 'Committee', '📋', route.name === 'committee'),
    ),
    me.family && h('button', { class: 'bell', type: 'button', 'aria-label': `${unread} new alerts`, onclick: () => { location.hash = '#/mine'; } },
      '🔔', unread ? h('span', { class: 'count' }, unread) : null),
    h('div', { class: 'who' },
      h('span', { class: 'avatar', 'aria-hidden': 'true' }, me.family ? me.family.icon : me.role === 'owner' ? '🗝️' : '🧭'),
      h('span', { class: 'who-name' }, h('span', { class: 'who-text' }, me.family ? me.family.displayName : me.user.name), isAdmin() ? h('small', { class: 'role-tag' }, me.role === 'owner' ? 'ROOT' : me.role === 'coadmin' ? 'CO-ADMIN' : 'ADMIN') : null),
      h('button', { class: 'signout', type: 'button', title: 'Sign out of this device', onclick: () => { stopPlacing(); signOut(); location.href = '../'; } }, '🚪 Sign out'),
      themePicker()),
  ].filter(Boolean));
  // Phones scroll the menu sideways: keep the open page's link in sight.
  const cur = $('#header .nav [aria-current]');
  if (cur) cur.parentElement.scrollLeft = cur.offsetLeft - 10;
}

// ================================================================ strip card
function sessionBadge(session) {
  const cls = session === 'PM' ? 'session pm' : session === 'AM/PM' ? 'session ampm' : 'session';
  return h('span', { class: cls, title: `${session} class` }, session);
}

function stripCard(card) {
  const f = card.family;
  // Coordinators can pick up any card, locked ones too (an override; they're reminded to tell the family).
  const canPick = isAdmin() || (!card.lockedReason && card.isMine);
  const cls = ['strip', card.isMine && 'mine', card.openToTrade && 'tradeable', card.lockedReason && 'closed',
    (card.pendingIn || card.pendingOut) && 'pending', canPick && 'pickable'].filter(Boolean).join(' ');
  const status = card.lockedReason ? '🔒' : card.openToTrade ? '⇄' : '🔒';
  const statusLabel = card.lockedReason ? 'Changes closed' : card.openToTrade ? 'Open to trade' : 'Not open to trade';
  return h('article', { class: cls, dataset: { card: card.id }, tabindex: canPick ? '0' : null, 'aria-label': `${f.displayName}, ${statusLabel}${canPick ? '. Press Enter to move.' : ''}` },
    card.isMine && h('span', { class: 'you' }, 'YOU'),
    h('span', { class: 'status', title: statusLabel, 'aria-hidden': 'true' }, status),
    h('span', { class: 'fam-icon', 'aria-hidden': 'true' }, f.icon),
    h('span', { class: 'fam' }, f.displayName),
    h('span', { class: 'kid' }, `🧒 ${f.child}`, sessionBadge(f.session)),
    h('span', { class: 'kid parents' }, f.parents.map((p) => p.name.split(' ')[0]).join(' & ')),
    h('span', { class: 'contact' },
      // Only the small icons are links, so tapping the card itself never starts a call.
      f.parents.map((p, i) => [i ? h('br') : null,
        h('a', { class: 'ic', href: `tel:${p.phone.replace(/[^\d+]/g, '')}`, 'aria-label': `Call ${p.name}` }, '📞'), ` ${p.phone}`, h('br'),
        h('a', { class: 'ic', href: `mailto:${p.email}`, 'aria-label': `Email ${p.name}` }, '✉️'), ` ${p.email}`])),
    card.openToTrade && card.tradeNote && h('span', { class: 'note' }, `“${card.tradeNote}”`),
    (card.pendingIn > 0) && card.isMine && h('a', { class: 'req-link', href: '#/mine' }, `⏳ ${card.pendingIn} request${card.pendingIn > 1 ? 's' : ''}`),
    card.lockedReason && h('span', { class: 'closed-tag' }, '🔒 Changes closed'),
    h('span', { class: 'target-label', 'aria-hidden': 'true' }),
  );
}

// ================================================================ board
async function renderBoard(day) {
  const days = await api.days();
  if (!days.includes(day)) day = days.includes('2027-04-18') ? '2027-04-18' : days[0];
  const b = await api.board(day);
  board = { ...b, day, cardById: new Map(b.cards.map((c) => [c.id, c])), cardBySlot: new Map(b.cards.map((c) => [c.slotId, c])),
    slotById: new Map(b.slots.map((s) => [s.id, s])), shiftById: new Map(b.shifts.map((s) => [s.id, s])), stationById: new Map(b.stations.map((s) => [s.id, s])) };

  const tabs = h('nav', { class: 'tabs', 'aria-label': 'Days' }, days.map((d) => {
    const label = d === 'extras' ? ['Extras', 'test day · at home'] : [dayLabel(`${d}T12:00:00-07:00`), d === '2027-04-18' ? 'MAD day!' : d < '2027-04-18' ? 'setup' : 'cleanup'];
    return h('a', { class: 'tab', href: `#/board/${d}`, 'aria-current': d === day ? 'page' : null }, label[0], h('small', {}, label[1]));
  }));
  const chip = (key, label) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(ui.filters[key]), onclick: () => { ui.filters[key] = !ui.filters[key]; renderBoard(day); } }, label);
  const toolbar = h('div', { class: 'toolbar' }, tabs,
    h('div', { class: 'filters', role: 'group', 'aria-label': 'Filters' },
      chip('mine', '🃏 Only mine'), chip('open', '◻️ Open spots'), chip('trade', '⇄ Open to trade'),
      h('button', { class: 'chip', type: 'button', 'aria-pressed': String(ui.compact), onclick: () => { ui.compact = !ui.compact; renderBoard(day); } }, '↕ Compact'),
      h('button', { class: 'chip', type: 'button', onclick: () => window.print() }, '🖨️ Print')));

  const shiftsSorted = b.shifts.slice().sort((x, y) => new Date(x.start) - new Date(y.start) || x.code.localeCompare(y.code));
  const areas = b.areas.slice().sort((x, y) => x.sort - y.sort).map((area) => {
    const stations = b.stations.filter((s) => s.area === area.id).sort((x, y) => x.sort - y.sort);
    const racks = stations.map((st) => {
      const stSlots = b.slots.filter((s) => s.stationId === st.id);
      const filled = stSlots.filter((s) => board.cardBySlot.has(s.id)).length;
      const body = [];
      for (const sh of shiftsSorted) {
        const ss = stSlots.filter((s) => s.shiftId === sh.id).sort((x, y) => x.position - y.position);
        const items = ss.map((sl) => {
          const card = board.cardBySlot.get(sl.id);
          const keepWhilePlacing = ui.placing; // while placing, show every spot so targets stay visible
          if (card) {
            if (!keepWhilePlacing && (ui.filters.open || (ui.filters.mine && !card.isMine) || (ui.filters.trade && !card.openToTrade))) return null;
            return stripCard(card);
          }
          if (!keepWhilePlacing && (ui.filters.mine || ui.filters.trade)) return null;
          return h('button', { type: 'button', class: 'open-slot', dataset: { slot: sl.id }, 'aria-label': `Open spot, ${st.name}, ${timeRange(sh.start, sh.end)}` },
            h('span', { class: 'open-word' }, 'Open'), sl.note ? h('small', {}, sl.note) : null, h('span', { class: 'target-label', 'aria-hidden': 'true' }));
        }).filter(Boolean);
        if (!items.length) continue;
        body.push(h('div', { class: 'shift-divider', dataset: { start: sh.start, end: sh.end, flexible: sh.flexible ? '1' : '' } }, sh.flexible ? 'Any time that week' : timeRange(sh.start, sh.end)), h('div', { class: 'slots' }, items));
      }
      if (!body.length) return null;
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
  const boardEl = h('div', { class: `board${ui.compact ? ' compact' : ''}${ui.placing ? ' placing' : ''}`, id: 'board' },
    areas.length ? areas : h('p', { class: 'empty-note' }, 'Nothing matches those filters on this day.'));
  wireBoard(boardEl);
  $('#app').replaceChildren(
    h('div', { class: 'page-title' },
      h('div', {}, h('p', { class: 'eyebrow' }, 'The board'), h('h1', {}, title)),
      h('div', { class: 'legend' }, h('span', {}, '🟧 Yours'), h('span', {}, '⇄ Open to trade'), h('span', {}, '🔒 Not open to trade'), h('span', {}, '◻️ Open spot'),
        !ui.placing && me.family && h('span', { class: 'hint' }, '👆 Tap one of your cards to move it'))),
    toolbar,
    boardEl,
  );
  snakeBoard(boardEl);
  if (ui.placing) {
    await showTargets(boardEl);
    // Arriving from My shifts (or a phone): bring the first green spot into view.
    const first = boardEl.querySelector('.target-ok, .target-trade');
    if (first && !ui.lastMovedCardId) first.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
  } else renderPlacingBar();
  if (ui.lastMovedCardId) {
    const el = boardEl.querySelector(`[data-card="${ui.lastMovedCardId}"]`);
    ui.lastMovedCardId = null;
    if (el) { el.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); setTimeout(() => splat(el), 250); }
  }
}

// ---------------------------------------------------------------- placing mode
async function startPlacing(card, { tradeId = null, desc } = {}) {
  ui.placing = { cardId: card.id, fromSlotId: card.slotId, familyId: card.familyId ?? card.family?.id, tradeId, desc };
  const boardEl = $('#board');
  if (boardEl && location.hash.startsWith('#/board')) {
    boardEl.classList.add('placing');
    await showTargets(boardEl);
  }
}
function stopPlacing() {
  ui.placing = null; ui.targets = null;
  renderPlacingBar();
  const boardEl = $('#board');
  if (boardEl) {
    boardEl.classList.remove('placing');
    for (const el of boardEl.querySelectorAll('.target-ok,.target-no,.target-trade,.target-locked,.target-admin,.held')) {
      el.classList.remove('target-ok', 'target-no', 'target-trade', 'target-locked', 'target-admin', 'held');
      const lab = el.querySelector('.target-label'); if (lab) lab.textContent = '';
    }
  }
}

/** Ask the API where the held card can go, then paint every spot on the current board. */
async function showTargets(boardEl) {
  const p = ui.placing;
  try { ui.targets = await api.dropTargets(p.cardId, board.day, p.tradeId); }
  catch (e) { toast(e.message, { bad: true }); stopPlacing(); return; }
  let okCount = 0, tradeCount = 0;
  for (const el of boardEl.querySelectorAll('[data-slot]')) {
    const t = ui.targets.slots[el.dataset.slot];
    const label = el.querySelector('.target-label');
    el.classList.remove('target-ok', 'target-no');
    if (t?.kind === 'empty') { el.classList.add('target-ok'); label.textContent = p.tradeId ? 'Move mine here ✓' : 'Put it here ✓'; okCount++; }
    else if (t) { el.classList.add('target-no'); label.textContent = 'Not here'; }
  }
  for (const el of boardEl.querySelectorAll('[data-card]')) {
    const id = Number(el.dataset.card);
    const label = el.querySelector('.target-label');
    el.classList.remove('target-trade', 'target-locked', 'target-no', 'target-admin', 'held');
    if (id === p.cardId) { el.classList.add('held'); label.textContent = '✋ Holding this one'; continue; }
    const t = ui.targets.cards[id];
    if (!t) continue;
    if (isAdmin() && !p.tradeId) { el.classList.add('target-admin'); label.textContent = '⇄ Swap or bump'; }
    else if (t.kind === 'tradeable') { el.classList.add('target-trade'); label.textContent = '⇄ Ask to swap'; tradeCount++; }
    else if (t.kind === 'locked') { el.classList.add('target-locked'); label.textContent = '🔒 Not open to trade'; }
    else { el.classList.add('target-no'); label.textContent = 'Can’t swap'; }
  }
  renderPlacingBar(okCount, tradeCount);
}

function renderPlacingBar(okCount, tradeCount) {
  document.body.classList.toggle('is-placing', !!ui.placing);
  let bar = $('#placing-bar');
  if (!ui.placing) { bar?.remove(); return; }
  if (!bar) { bar = h('div', { id: 'placing-bar', class: 'placing-bar', role: 'region', 'aria-label': 'Moving a card' }); document.body.append(bar); }
  const p = ui.placing;
  const what = p.tradeId
    ? `Pick an open spot for your card. Then the other family gets your old spot.`
    : `Tap a green spot to move it${tradeCount ? ', or a dashed card to ask for a swap' : ''}.`;
  bar.replaceChildren(
    h('span', { class: 'held-chip', 'aria-hidden': 'true' }, '✋'),
    h('div', { class: 'placing-text' },
      h('b', {}, `Moving: ${p.desc || 'your card'}`),
      h('span', {}, okCount === 0 && !tradeCount ? 'No open spots work on this day. Try another day tab.' : `${what} ${okCount} open spot${okCount === 1 ? '' : 's'} fit today.`)),
    h('button', { class: 'btn light small', type: 'button', onclick: () => { stopPlacing(); toast('Nothing moved.'); } }, '✕ Cancel'),
  );
}

/** The heart of it: something was dropped on (or tapped while holding a card). */
async function dropOn(el) {
  const p = ui.placing;
  if (!p || !ui.targets) return;
  if (el.dataset.slot) {
    const slotId = Number(el.dataset.slot);
    const t = ui.targets.slots[slotId];
    if (!t) return;
    if (t.kind !== 'empty' && !isAdmin()) { shake(el); toast(t.message, { bad: true, ms: 7000 }); return; }
    if (isAdmin() && !p.tradeId && !(await adminConfirm(p.cardId, slotId))) return;
    if (!p.tradeId && !(await confirmDropsRequests(p.cardId))) return;
    try {
      const r = p.tradeId ? await api.relocate(p.tradeId, slotId) : isAdmin() ? await api.adminMove(p.cardId, slotId) : await api.move(p.cardId, slotId);
      const undo = !p.tradeId && r.undo?.slotId != null ? r.undo : null;
      ui.lastMovedCardId = p.cardId;
      stopPlacing();
      toast(r.message, { action: undo ? { label: '↩ Undo', run: () => act(() => (isAdmin() ? api.adminMove(undo.cardId, undo.slotId) : api.move(undo.cardId, undo.slotId)), 'Undone. Your card is back.') } : null, ms: 10000 });
      await refresh();
      if (r.tell?.length) { await tellFamilies(r.tell); refresh(); }
      return;
    } catch (e) { stopPlacing(); toast(e.message, { bad: true }); }
    refresh();
    return;
  }
  const cardId = Number(el.dataset.card);
  if (cardId === p.cardId) { stopPlacing(); toast('Put it back. Nothing moved.'); return; }
  const t = ui.targets.cards[cardId];
  if (!t) return;
  const target = board.cardById.get(cardId);
  if (isAdmin() && !p.tradeId) return adminFilledDrop(p, target);
  if (t.kind === 'locked') {
    await modal({ icon: '🔒', title: 'Not open to trade', body: [h('p', {}, t.message)], actions: [{ label: 'OK', value: true }] });
    return;
  }
  if (t.kind !== 'tradeable') { shake(el); toast(t.message, { bad: true, ms: 7000 }); return; }
  const sl = board.slotById.get(target.slotId);
  const get = `${shiftWhen(board.shiftById.get(sl.shiftId))}, ${board.stationById.get(sl.stationId).name}`;
  const res = await modal({
    icon: target.family.icon,
    title: `The ${target.family.displayName} is open to trading this spot`,
    body: [
      h('div', { class: 'swap' },
        h('div', { class: 'side' }, h('b', {}, 'You’d give'), p.desc),
        h('span', { class: 'arrow', 'aria-hidden': 'true' }, '⇄'),
        h('div', { class: 'side get' }, h('b', {}, 'You’d get'), get)),
      target.tradeNote && h('p', { class: 'msg' }, `Their note: “${target.tradeNote}”`),
      h('p', {}, 'They have to accept. Until then, both cards stay where they are.'),
    ],
    field: { label: 'Add a note (optional)', placeholder: 'e.g. Our kiddo’s nap moved, mornings are rough.', max: 300 },
    actions: [{ label: '⇄ Send trade request', value: true, kind: 'green' }, { label: 'Cancel', value: false }],
  });
  if (!res || !res.value) return;
  try {
    await api.propose(p.cardId, cardId, res.text);
    stopPlacing();
    toast(`Request sent to the ${target.family.displayName}. We’ll let you know when they answer.`);
    refresh();
  } catch (e) { toast(e.message, { bad: true }); }
}

/** Moving a card closes trade requests waiting on it (spec: superseded). Say so first. */
async function confirmDropsRequests(cardId) {
  const waiting = (await api.trades('in')).filter((t) => t.toCardId === cardId);
  if (!waiting.length) return true;
  const who = waiting.map((t) => `the ${t.fromFamily}`).join(' and ');
  return modal({ icon: '⏳', title: 'Someone asked to trade for this card', body: [h('p', {}, `Moving it will close the request from ${who}. They’ll be told.`)],
    actions: [{ label: 'Move it anyway', value: true }, { label: 'Keep it here', value: false }] });
}

async function adminConfirm(cardId, slotId) {
  const held = board.cardById.get(cardId);
  const target = board.cardBySlot.get(slotId);
  const lockedTarget = target ? !!target.lockedReason : isLockedSlot(slotId);
  if (held?.lockedReason || lockedTarget) {
    const ok = await modal({ icon: '🔓', title: 'Override the lock?', body: [
      h('p', {}, 'This shift starts within 72 hours, so families can’t change it any more. You can.'),
      h('p', {}, 'They may not look at the app this close to the day, so you’ll be reminded to call or text them.')],
    actions: [{ label: '🔓 Override and move', value: true }, { label: 'Cancel', value: false }] });
    if (!ok) return false;
  }
  const warning = await api.adminWarning(cardId, slotId);
  if (!warning) return true;
  return modal({ icon: '⚠️', title: 'A parent couldn’t do this', body: [h('p', {}, warning), h('p', {}, 'You’re the coordinator, so you can do it anyway.')],
    actions: [{ label: 'Do it anyway', value: true }, { label: 'Cancel', value: false }] });
}
async function adminFilledDrop(p, target) {
  if (!(await adminConfirm(p.cardId, target.slotId))) return;
  const choice = await modal({ icon: '🧭', title: `This spot belongs to the ${target.family.displayName}`, body: [h('p', {}, 'Swap the two cards, or send theirs back to their tray? They’ll be told either way.')],
    actions: [{ label: '⇄ Swap', value: 'swap', kind: 'green' }, { label: 'Send theirs to their tray', value: 'bump' }, { label: 'Cancel', value: null }] });
  if (!choice) return;
  try {
    const r = await api.adminMove(p.cardId, target.slotId, choice); ui.lastMovedCardId = p.cardId; stopPlacing(); toast(r.message);
    await refresh();
    if (r.tell?.length) { await tellFamilies(r.tell); refresh(); }
    return;
  } catch (e) { toast(e.message, { bad: true }); }
  refresh();
}

/** An empty slot is locked if any card on the same shift says so, or the shift starts within the lock window. */
function isLockedSlot(slotId) {
  const sl = board.slotById.get(slotId);
  const sh = sl && board.shiftById.get(sl.shiftId);
  if (!sh) return false;
  if (sh.locked) return true;
  if (sh.flexible) return false;
  return new Date(me.now).getTime() >= new Date(sh.start).getTime() - me.settings.lock_hours * 3600e3;
}

function shake(el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }

// ---------------------------------------------------------------- board input: tap, keyboard, long-press drag
function cardDesc(card) {
  const sl = board.slotById.get(card.slotId);
  return `${shiftWhen(board.shiftById.get(sl.shiftId))}, ${board.stationById.get(sl.stationId).name}`;
}
function pickFromBoard(el) {
  const card = board.cardById.get(Number(el.dataset.card));
  if (!card || !(isAdmin() || (card.isMine && !card.lockedReason))) return false;
  startPlacing(card, { desc: `${isAdmin() && !card.isMine ? `${card.family.displayName}: ` : ''}${cardDesc(card)}` });
  return true;
}

function wireBoard(boardEl) {
  boardEl.addEventListener('click', (e) => {
    if (drag.justDropped) { drag.justDropped = false; return; }
    if (e.target.closest('a')) return; // phone/email links
    const el = e.target.closest('[data-slot],[data-card]');
    if (!el) return;
    if (ui.placing) { dropOn(el); return; }
    if (el.dataset.card) {
      if (!pickFromBoard(el)) {
        const c = board.cardById.get(Number(el.dataset.card));
        if (c?.lockedReason && c.isMine) toast('This shift starts soon, so changes now go through the coordinator.', { bad: true });
      }
    } else if (me.family) {
      toast('First tap one of your own cards, then tap a spot for it.');
    }
  });
  boardEl.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const el = e.target.closest('[data-card]');
    if (!el || e.target.closest('a')) return;
    e.preventDefault();
    if (ui.placing) dropOn(el); else pickFromBoard(el);
  });
  boardEl.addEventListener('pointerdown', onPointerDown);
}

const drag = { pending: null, active: false, ghost: null, hover: null, justDropped: false, timer: 0, x: 0, y: 0, el: null, scroller: 0 };

function onPointerDown(e) {
  if (e.button > 0 || e.target.closest('a')) return;
  const el = e.target.closest('.strip.pickable');
  if (!el) return;
  drag.el = el; drag.x = e.clientX; drag.y = e.clientY; drag.pointerId = e.pointerId;
  // Touch: hold still for 250 ms to pick up (so a swipe still scrolls the board). Mouse: start on movement.
  if (e.pointerType === 'touch') drag.timer = setTimeout(() => beginDrag(e), 250);
  window.addEventListener('pointermove', onPointerMove, { passive: false });
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', cancelDrag);
}
function onPointerMove(e) {
  if (!drag.active) {
    const moved = Math.hypot(e.clientX - drag.x, e.clientY - drag.y);
    if (e.pointerType === 'touch') { if (moved > 10) cancelDrag(); return; }
    if (moved > 6) beginDrag(e); else return;
  }
  e.preventDefault();
  drag.ghost.style.transform = `translate(${e.clientX - drag.offX}px, ${e.clientY - drag.offY}px) ${isCalm() ? '' : 'rotate(-3deg) '}scale(1.04)`;
  const under = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-slot],[data-card]');
  if (under !== drag.hover) { drag.hover?.classList.remove('hover'); drag.hover = under; under?.classList.add('hover'); }
  // Edge auto-scroll so a card can travel across the whole wide board.
  const bEl = $('#board'), r = bEl.getBoundingClientRect();
  cancelAnimationFrame(drag.scroller);
  const edge = 70, dx = e.clientX < r.left + edge ? -14 : e.clientX > r.right - edge ? 14 : 0;
  const dy = e.clientY < 90 ? -14 : e.clientY > innerHeight - 90 ? 14 : 0;
  if (dx || dy) { const step = () => { bEl.scrollLeft += dx; scrollBy(0, dy); drag.scroller = requestAnimationFrame(step); }; drag.scroller = requestAnimationFrame(step); }
}
async function beginDrag(e) {
  clearTimeout(drag.timer);
  if (!drag.el) return;
  drag.active = true;
  const r = drag.el.getBoundingClientRect();
  drag.offX = drag.x - r.left; drag.offY = drag.y - r.top;
  drag.ghost = drag.el.cloneNode(true);
  drag.ghost.classList.add('drag-ghost'); drag.ghost.removeAttribute('data-card');
  drag.ghost.style.width = `${r.width}px`;
  drag.ghost.style.transform = `translate(${r.left}px, ${r.top}px) ${isCalm() ? '' : 'rotate(-3deg) '}scale(1.04)`;
  document.body.append(drag.ghost);
  document.body.classList.add('dragging');
  navigator.vibrate?.(15);
  if (!ui.placing || ui.placing.cardId !== Number(drag.el.dataset.card)) pickFromBoard(drag.el);
}
function onPointerUp(e) {
  clearTimeout(drag.timer);
  if (drag.active) {
    const under = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-slot],[data-card]');
    endDrag();
    drag.justDropped = true; setTimeout(() => { drag.justDropped = false; }, 50);
    if (under && ui.placing) dropOn(under);
    // Dropped on nothing: keep holding, so tapping a spot still works.
  } else endDrag();
}
function cancelDrag() { clearTimeout(drag.timer); endDrag(); }
function endDrag() {
  cancelAnimationFrame(drag.scroller);
  drag.ghost?.remove(); drag.hover?.classList.remove('hover');
  Object.assign(drag, { active: false, ghost: null, hover: null, el: null });
  document.body.classList.remove('dragging');
  window.removeEventListener('pointermove', onPointerMove);
  window.removeEventListener('pointerup', onPointerUp);
  window.removeEventListener('pointercancel', cancelDrag);
}
// iOS: once a drag has started, stop the page from scrolling under the finger.
document.addEventListener('touchmove', (e) => { if (drag.active) e.preventDefault(); }, { passive: false });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.placing && !document.querySelector('dialog[open]')) { stopPlacing(); toast('Nothing moved.'); } });

// ================================================================ my shifts
async function renderMine(view) {
  if (!me.family) { location.hash = me.canAdmin ? '#/admin' : '#/board/2027-04-18'; return; }
  const eventDays = (await api.days()).filter((d) => d !== 'extras');
  const isEventDay = eventDays.includes(dayKey(me.now));
  if (isEventDay && view !== 'all') { await renderToday(); return; }
  const [cards, incoming, outgoing, jobsPanel] = await Promise.all([api.myCards(), api.trades('in'), api.trades('out'), myJobsSection(refresh)]);
  const placed = cards.filter((c) => c.slotId != null).length;
  const myAck = me.acks.find((a) => a.isMe);
  // A card the coordinator (or ECPC admin) moved needs a look until this parent checks off again.
  const movedByAdmin = (c) => c.adminMovedAt && !(myAck?.ackAt && myAck.ackAt >= c.adminMovedAt);
  const descOf = (c) => (c.shift ? `${shiftWhen(c.shift)}, ${c.station.name}` : 'a card from your tray');
  const goPlace = (c, tradeId = null) => {
    const day = c.shift ? dayOfShift(c.shift) : '2027-04-18';
    ui.placing = { cardId: c.id, fromSlotId: c.slotId, familyId: c.familyId, tradeId, desc: descOf(c) };
    location.hash = `#/board/${day}`;
  };

  const myCard = (c) => h('article', { class: `my-card${c.slotId ? '' : ' tray'}${movedByAdmin(c) ? ' needs' : ''}` },
    c.noShow ? h('span', { class: 'moved-tag' }, `🚫 Marked not here for ${c.noShow.what}. If you were there, tell the coordinator.`)
      : movedByAdmin(c) && h('span', { class: 'moved-tag' }, '🧭 Moved by the coordinator. Please look it over.'),
    h('span', { class: 'big-icon', 'aria-hidden': 'true' }, c.station ? c.station.icon : '🃏'),
    h('span', { class: 'when' }, c.shift ? shiftWhen(c.shift) : 'Not placed yet'),
    h('span', { class: 'where' }, c.station ? c.station.name : 'This card is in your tray. Pick an open spot on the board.'),
    h('span', { class: 'eyebrow' }, c.shift ? c.shift.label : ''),
    c.lockedReason
      ? h('p', { class: 'closed-msg' }, '🔒 This shift starts soon, so changes now go through the coordinator. Find a sub and let the Site Coordinator know.')
      : h('div', { class: 'actions' },
        h('button', { class: 'btn small', type: 'button', onclick: () => goPlace(c) }, c.slotId ? '✋ Move' : '✋ Place it'),
        c.slotId && h('button', {
          class: `btn small ${c.openToTrade ? 'green' : 'light'}`, type: 'button', 'aria-pressed': String(c.openToTrade),
          onclick: async () => {
            if (c.openToTrade) { await api.setOpen(c.id, false); toast('Closed to trades. Nobody can ask for this card now.'); refresh(); return; }
            const res = await modal({ icon: '⇄', title: 'Open this card to trades?', body: [h('p', {}, `${descOf(c)}. Other families can then ask to swap with you. Nothing changes unless you accept.`)],
              field: { label: 'A note for other families (optional)', placeholder: 'e.g. Can only do mornings' }, actions: [{ label: '⇄ Open to trade', value: true, kind: 'green' }, { label: 'Cancel', value: false }] });
            if (!res?.value) return;
            await api.setOpen(c.id, true, res.text);
            toast('Open to trade. Other families can now ask to swap.');
            refresh();
          },
        }, c.openToTrade ? '⇄ Open to trade: ON' : '⇄ Open to trade: off'),
        c.openToTrade && c.tradeNote && h('span', { class: 'empty-note' }, `“${c.tradeNote}”`)));

  const request = (t, dir) => h('article', { class: `request${dir === 'in' ? ' needs' : ''}` },
    h('p', { class: 'who-line' }, h('span', { 'aria-hidden': 'true', class: 'req-icon' }, dir === 'in' ? t.fromIcon : t.toIcon),
      dir === 'in' ? `The ${t.fromFamily} wants to swap` : `Waiting on the ${t.toFamily}`),
    h('div', { class: 'swap' },
      h('div', { class: 'side' }, h('b', {}, 'You’d give'), dir === 'in' ? t.toWhat : t.fromWhat),
      h('span', { class: 'arrow', 'aria-hidden': 'true' }, '⇄'),
      h('div', { class: 'side get' }, h('b', {}, 'You’d get'), dir === 'in' ? t.fromWhat : t.toWhat)),
    t.message && h('p', { class: 'msg' }, `“${t.message}”`),
    h('p', { class: 'expires' }, `Expires ${whenLabel(t.expiresAt)}`),
    dir === 'in'
      ? h('div', { class: 'req-actions' },
        h('button', { class: 'btn green', type: 'button', onclick: () => act(async () => { const r = await api.accept(t.id); ui.celebrate = true; return r; }) }, '✓ Accept'),
        h('button', { class: 'btn light', type: 'button', onclick: () => {
          const c = cards.find((x) => x.id === t.toCardId);
          goPlace(c, t.id);
        } }, '↪ Move mine to an open spot…'),
        h('button', { class: 'btn ghost', type: 'button', onclick: async () => {
          const res = await modal({ icon: '✕', title: `Say no thanks to the ${t.fromFamily}?`, body: [h('p', {}, 'Nothing changes. They’ll be told.')],
            field: { label: 'A short reply (optional)', placeholder: 'e.g. Sorry, we need this time.' }, actions: [{ label: 'Decline', value: true }, { label: 'Keep it waiting', value: false }] });
          if (res?.value) act(() => api.decline(t.id, res.text), 'Declined. They’ll be told.');
        } }, '✕ No thanks'))
      : h('button', { class: 'btn light small', type: 'button', onclick: () => act(() => api.cancel(t.id), 'Request cancelled.') }, 'Cancel request'));

  const notes = await api.notifications();
  const unread = notes.filter((n) => !n.readAt);
  if (unread.length) api.markRead(unread.map((n) => n.id));

  const app = $('#app');
  const others = me.acks.filter((a) => !a.isMe);
  const ackBox = h('section', { class: `ack ${myAck?.ackAt ? 'done' : myAck?.resetAt ? 'reset needs' : 'needs'}` },
    myAck?.ackAt
      ? [h('span', { class: 'ack-icon', 'aria-hidden': 'true' }, '✅'), h('div', {}, h('b', {}, `Thanks, ${me.user.name.split(' ')[0]}! You checked off your shifts.`),
        others.length ? h('small', {}, others.map((o) => (o.ackAt ? `${o.name.split(' ')[0]} has too ✓` : `Still waiting on ${o.name.split(' ')[0]}: they check off with their own email.`)).join(' ')) : null)]
      : [h('span', { class: 'ack-icon', 'aria-hidden': 'true' }, myAck?.resetAt ? '🔁' : '👋'), h('div', {}, h('b', {}, myAck?.resetAt ? `${me.user.name.split(' ')[0]}, your shifts changed!` : `${me.user.name.split(' ')[0]}, have you seen your family’s shifts?`),
        h('small', {}, myAck?.resetAt ? 'Your shifts changed since you last checked them. Please look them over and check off again.' : others.length ? `Each parent checks off with their own email, so the coordinator knows you’ve ${others.length === 1 ? 'both' : 'all'} seen them.` : 'Tap to let the coordinator know you’ve seen them.')),
        h('button', { class: 'btn green', type: 'button', onclick: async (e) => { await api.acknowledge(); splat(e.currentTarget, 'var(--green)'); toast('Checked off. Thank you!'); refresh(); } }, '✓ I’ve seen our shifts')]);
  app.replaceChildren(
    isEventDay && h('a', { class: 'back-today', href: '#/mine' }, '⏱ Back to today’s card'),
    h('div', { class: 'page-title' }, h('div', {},
      h('p', { class: 'eyebrow' }, 'Messy Art Day 2027 · Sun 4/18'),
      h('h1', { class: 'big-hello' }, 'Hi, ', h('span', { class: 'messy' }, me.family.displayName.replace(' family', '')), ' family!'))),
    ackBox,
    h('div', { class: 'grid2' },
      h('section', { class: 'panel' },
        h('h2', {}, 'Your shifts'),
        h('div', { class: 'progress', 'aria-label': `${placed} of ${me.family.shiftsOwed} placed` }, cards.map((c) => h('i', { class: c.slotId ? 'on' : '' }))),
        h('p', { class: 'eyebrow', style: 'margin-bottom:12px' }, `${placed} of ${me.family.shiftsOwed} placed`),
        cards.map(myCard),
        h('a', { class: 'btn', href: '#/board/2027-04-18' }, '🗂️ Open the board')),
      h('div', { class: 'side-col' },
        jobsPanel,
        h('section', { class: 'panel pink' }, h('h2', {}, 'Waiting for you'),
          incoming.length ? incoming.map((t) => request(t, 'in')) : h('p', { class: 'empty-note' }, 'No trade requests right now. 🎨')),
        outgoing.length ? h('section', { class: 'panel blue' }, h('h2', {}, 'Requests you sent'), outgoing.map((t) => request(t, 'out'))) : null,
        notes.length ? h('section', { class: 'panel green' }, h('h2', {}, '🔔 Recent'), h('ul', { class: 'notes' }, notes.slice(0, 6).map((n) => h('li', { class: n.readAt ? '' : 'unread' }, n.body)))) : null)),
  );
  calmOnTouch(app);
  if (ui.celebrate) { ui.celebrate = false; splat(app.querySelector('.my-card'), 'var(--green)'); }
}

// ================================================================ event day (T1.17)
// On event days My shifts is one big card: where to be now, for how long, and what's next.
// Everything else is one tap away ("See all my shifts").
const CHECKIN_OPENS_MIN = 30;
const ENDING_SOON_MIN = 15;
const minsBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 60e3);
function duration(min) {
  const hr = Math.floor(min / 60), m = min % 60;
  return hr ? `${hr} hr${m ? ` ${m} min` : ''}` : `${Math.max(m, 1)} min`;
}
const clockAt = (iso) => `${clock(iso)} ${parts(iso).dayPeriod.toLowerCase()}`;

async function renderToday() {
  const cards = await api.myCards();
  const nowIso = me.now, today = dayKey(nowIso);
  const t = new Date(nowIso);
  const timed = cards.filter((c) => c.shift && !c.shift.flexible);
  const onNow = timed.filter((c) => new Date(c.shift.start) <= t && t < new Date(c.shift.end));
  const upcoming = timed.filter((c) => new Date(c.shift.start) > t);
  const next = upcoming[0] || null;
  const where = (c) => h('p', { class: 'today-where' }, h('span', { 'aria-hidden': 'true' }, '📍 '),
    c.area ? c.area.name : '', c.shift.label && !(c.area && c.shift.label.startsWith(c.area.name)) ? ` · ${c.shift.label}` : '');

  const checkInBtn = (c) => (c.checkedInAt
    ? h('p', { class: 'checked-in' }, `✓ Checked in at ${clockAt(c.checkedInAt)}`)
    : h('button', { class: 'btn green big-btn', type: 'button', onclick: (e) => act(async () => { await api.checkIn(c.id); splat(e.currentTarget, 'var(--green)'); }, 'Checked in. Thank you!') }, '👋 I’m here'));
  const shortBtn = (c) => (c.shortReportedAt
    ? h('p', { class: 'short-told' }, `📣 Coordinator told at ${clockAt(c.shortReportedAt)}`)
    : h('button', { class: 'btn light small', type: 'button', onclick: async () => {
      const ok = await modal({ icon: '📣', title: `Tell the coordinator ${c.station.name} is short?`, body: [h('p', {}, 'They’ll see it on their phone and send help when they can.')],
        actions: [{ label: '📣 Yes, we’re short', value: true }, { label: 'Cancel', value: false }] });
      if (ok) act(() => api.reportShort(c.id), 'The coordinator has been told.');
    } }, '📣 We’re short here'));

  const nowCard = (c) => {
    const total = minsBetween(c.shift.start, c.shift.end), left = minsBetween(nowIso, c.shift.end);
    const pct = Math.min(100, Math.max(0, Math.round(((total - left) / total) * 100)));
    const ending = left <= ENDING_SOON_MIN;
    return h('article', { class: `now-card${ending ? ' ending' : ''}`, 'aria-label': `Now: ${c.station.name}, until ${clockAt(c.shift.end)}, ${duration(left)} left` },
      h('p', { class: 'today-tag' }, 'NOW', ending ? h('span', { class: 'soon' }, 'Ending soon') : null),
      h('div', { class: 'today-head' }, h('span', { class: 'big-icon', 'aria-hidden': 'true' }, c.station.icon), h('h2', {}, c.station.name)),
      h('p', { class: 'today-time' }, `until ${clockAt(c.shift.end)} · `, h('b', {}, `${duration(left)} left`)),
      h('div', { class: 'time-bar', role: 'progressbar', 'aria-label': 'Shift time used', 'aria-valuenow': String(pct), 'aria-valuemin': '0', 'aria-valuemax': '100' },
        h('i', { style: `width:${pct}%` })),
      where(c),
      c.station.description ? h('p', { class: 'today-note' }, c.station.description) : null,
      h('div', { class: 'today-actions' }, checkInBtn(c), shortBtn(c)));
  };

  const nextCard = (c) => {
    const inMin = minsBetween(nowIso, c.shift.start);
    const sameDay = dayKey(c.shift.start) === today;
    const soon = inMin <= CHECKIN_OPENS_MIN;
    return h('article', { class: `next-card${soon ? ' soon' : ''}`, 'aria-label': `Next: ${c.station.name}` },
      h('p', { class: 'today-tag' }, 'NEXT', soon ? h('span', { class: 'soon' }, 'Starting soon') : null),
      h('div', { class: 'today-head' }, h('span', { class: 'big-icon', 'aria-hidden': 'true' }, c.station.icon), h('h2', {}, c.station.name)),
      h('p', { class: 'today-time' }, sameDay ? `${timeRange(c.shift.start, c.shift.end)} · ` : `${dayLabel(c.shift.start)}, ${timeRange(c.shift.start, c.shift.end)} · `,
        h('b', {}, sameDay ? `in ${duration(inMin)}` : dayKey(new Date(t.getTime() + 864e5).toISOString()) === dayKey(c.shift.start) ? 'tomorrow' : `in ${Math.round(inMin / 1440)} days`)),
      where(c),
      soon ? h('div', { class: 'today-actions' }, checkInBtn(c)) : null);
  };

  const empty = (icon, title, text) => h('article', { class: 'next-card quiet' },
    h('div', { class: 'today-head' }, h('span', { class: 'big-icon', 'aria-hidden': 'true' }, icon), h('h2', {}, title)), text && h('p', { class: 'today-time' }, text));

  const app = $('#app');
  app.replaceChildren(h('div', { class: 'today' },
    h('p', { class: 'eyebrow today-clock' }, `${dayLabel(nowIso)} · ${clockAt(nowIso)}`),
    cards.filter((c) => c.noShow && dayKey(c.noShow.at) === today).map((c) => h('p', { class: 'today-noshow' },
      `🚫 The coordinator marked you as not here for ${c.noShow.what}. If you’re here, please find the coordinator.`)),
    onNow.map(nowCard),
    !onNow.length && !next && empty('🎉', timed.length ? 'All done. Thank you!' : 'No shifts on your card', timed.length ? 'Your family’s shifts are finished.' : 'Open My shifts to see your family’s cards.'),
    !onNow.length && next && dayKey(next.shift.start) !== today && empty('☀️', 'No shift right now', 'Nothing for you today.'),
    next && nextCard(next),
    h('a', { class: 'btn light all-shifts', href: '#/mine/all' }, '🃏 See all my shifts')));
}

/** Boxes that need attention wiggle; pointing at, tapping or tabbing into one stops it for this visit. */
function calmOnTouch(root) {
  root.querySelectorAll('.needs').forEach((el) => {
    const calm = () => el.classList.add('calm');
    for (const ev of ['pointerenter', 'pointerdown', 'focusin']) el.addEventListener(ev, calm, { once: true });
  });
}

// ================================================================ actions
async function act(fn, okText) {
  try { const r = await fn(); toast(okText || r?.message || 'Done.'); }
  catch (e) { toast(e.message || 'Something went wrong.', { bad: true }); }
  refresh();
}

// ================================================================ router
function parseRoute() {
  const [, name = 'mine', day] = location.hash.split('/');
  return { name, day };
}
async function refresh() {
  me = await api.me();
  const route = parseRoute();
  if (route.name !== 'board' && ui.placing) stopPlacing();
  renderDemoBar();
  await renderHeader(route);
  api.track?.(route.name);
  if (route.name === 'board') await renderBoard(route.day);
  else if (route.name === 'admin') await renderAdmin(route.day, { me, refresh });
  else if (route.name === 'committee') await renderCommittee({ me, refresh });
  else if (route.name === 'now') await renderRightNow({ me });
  else await renderMine(route.day);
  clearInterval(ui.tick);
  // The event-day card counts down, so redraw it every minute (skipped while a dialog or drag is open).
  // The coordinator's Right now screen too.
  if (document.querySelector('.today, .rightnow')) ui.tick = setInterval(() => {
    if (document.querySelector('dialog[open]') || drag.active) return;
    if (document.querySelector('.today')) api.me().then((m) => { me = m; return renderToday(); });
    else if (document.querySelector('.rightnow')) renderRightNow({ me });
  }, 60e3);
}
// The board lives behind the public page's sign-in. No session: back to the front door,
// remembering where you were headed.
function boot() {
  const s = getSession();
  if (!s) { location.replace(`../${location.hash.startsWith('#/') ? `?next=${encodeURIComponent(location.hash)}` : ''}`); return; }
  window.addEventListener('hashchange', refresh);
  api.onChange(() => { if (!ui.placing && !drag.active && !document.querySelector('dialog[open]')) refresh(); });
  if (!s.applied && api.demo?.signInAs) {
    const r = api.demo.signInAs(s.email);
    if (!r.matched) { signOut(); location.replace('../'); return; }
    markApplied();
    refresh().then(() => toast(`Welcome! You're signed in as ${s.email}.`));
    return;
  }
  refresh();
}
boot();
