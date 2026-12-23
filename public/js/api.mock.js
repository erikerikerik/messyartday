// Mock backend for the demo at mad.silicalayer.ai: the whole "server" lives in
// localStorage and enforces the same rules as docs/blueprint/02. Method names
// mirror docs/blueprint/05-api.md so api.http.js can drop in later.

import { checkDemoPin, lockedUntil } from './pin-lock.js';
import { buildDemoState, OWNER_EMAIL, ROOT_WATCHERS, seedEventDay } from './seed-demo.js';
import { checkDrop, checkMoves, indexState, inLockWindow, placementCheck, swapCheck } from './rules.js';
import { dayKey, shiftWhen } from './util.js';
import { makeAdmin, ROLE_LABEL } from './mock-admin.js';
import { makeCommittee } from './mock-committee.js';

const KEY = (globalThis.madStoragePrefix || '') + 'mad-demo-v2'; // v2: admin side (sign-ins, templates, exports)
let freshSeed = false;
let state = load();
const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* fall through to a fresh seed */ }
  const s = buildDemoState();
  seedEventDay(s);
  freshSeed = true;
  localStorage.setItem(KEY, JSON.stringify(s));
  return s;
}
/** What a family would see on My shifts: each placed card's shift times + station. A swap between two
 *  identical spots changes nothing; a new time, station or tray trip does. */
function placementSigs(st) {
  const ix = indexState(st);
  const by = new Map();
  for (const c of st.cards) {
    if (c.slotId == null) continue;
    const sl = ix.slot.get(c.slotId); const sh = sl && ix.shift.get(sl.shiftId);
    if (!sh) continue;
    if (!by.has(c.familyId)) by.set(c.familyId, []);
    by.get(c.familyId).push(`${sh.start}|${sh.end}|${sl.stationId}`);
  }
  const out = {};
  for (const f of st.families) out[f.id] = (by.get(f.id) || []).sort().join(',');
  return out;
}
/** Erik: a family's shifts changed → every parent's check-off is cleared, so nobody can say they never saw
 *  the new spot. Runs on every commit, so moves, trades, admin moves, station edits and imports all count. */
function resetAcksOnMoves() {
  const sigs = placementSigs(state);
  const old = state.placeSigs;
  state.placeSigs = sigs;
  if (!old) return; // first run after seeding or an upgrade: just take a baseline
  state.ackResets ||= {};
  const at = new Date(now()).toISOString();
  for (const f of state.families) {
    if (!(f.id in old) || old[f.id] === sigs[f.id]) continue;
    for (const p of f.parents) {
      const u = state.users.find((x) => x.email === p.email);
      if (!u || !state.acks[u.id]) continue;
      state.ackResets[u.id] = { at, was: state.acks[u.id] };
      delete state.acks[u.id];
      state.audit.unshift({ id: nid(), v: state.v + 1, at, userId: null, action: 'ack_reset', familyId: f.id, details: { email: u.email, name: p.name } });
    }
  }
}
function commit(changed = true) {
  if (state.acks) resetAcksOnMoves();
  if (changed) state.v++;
  localStorage.setItem(KEY, JSON.stringify(state));
}
// Another tab changed the demo: tell the page (stands in for the real app's polling).
window.addEventListener('storage', (e) => {
  if (e.key === KEY && e.newValue) { state = JSON.parse(e.newValue); for (const fn of listeners) fn(state.v); }
});

class ApiError extends Error {
  constructor(code, message, status = 409) { super(message); this.code = code; this.status = status; }
}
const clone = (x) => structuredClone(x);
const now = () => state.demo.now;
const viewer = () => state.users.find((u) => u.id === state.demo.viewerUserId);
const isAdmin = () => ['admin', 'coadmin', 'owner'].includes(viewer()?.role);
const famName = (id) => state.families.find((f) => f.id === id)?.displayName;
const nid = () => state.nextId++;

function audit(action, details) {
  const entry = { id: nid(), v: state.v + 1, at: new Date(now()).toISOString(), userId: viewer()?.id ?? null, action, ...details };
  // T1.19: anything the root account does is emailed to admin@ and president@. Nobody can turn this off.
  // The demo only records what it would send (state.outbox); it never sends email.
  if (viewer()?.role === 'owner') {
    entry.rootEmail = { to: ROOT_WATCHERS, sent: false };
    state.outbox ||= [];
    state.outbox.unshift({ id: nid(), at: entry.at, to: ROOT_WATCHERS, auditId: entry.id, subject: `Root used the MAD shift board: ${action.replace(/_/g, ' ')}`, sent: false });
    state.outbox.length = Math.min(state.outbox.length, 50);
  }
  state.audit.unshift(entry);
  state.audit.length = Math.min(state.audit.length, 1000);
}
function notify(familyId, kind, body, link = '#/mine') {
  if (familyId == null) return;
  state.notifications.unshift({ id: nid(), familyId, kind, body, link, readAt: null, createdAt: new Date(now()).toISOString() });
}
function describeCard(card) {
  const ix = indexState(state);
  if (card.slotId == null) return 'in your tray';
  const sl = ix.slot.get(card.slotId);
  return `${shiftWhen(ix.shift.get(sl.shiftId))}, ${ix.station.get(sl.stationId).name}`;
}
/** Any card that moves closes every pending request touching it (state machine: SUPERSEDED). */
function supersede(cardIds, exceptTradeId) {
  for (const t of state.trades) {
    if (t.status !== 'pending' || t.id === exceptTradeId) continue;
    if (cardIds.includes(t.fromCardId) || cardIds.includes(t.toCardId)) {
      t.status = 'superseded'; t.closedAt = new Date(now()).toISOString();
      notify(t.fromFamilyId, 'trade_result', `Your trade request with the ${famName(t.toFamilyId)} closed because a card moved.`);
      notify(t.toFamilyId, 'trade_result', `The ${famName(t.fromFamilyId)}’s trade request closed because a card moved.`);
    }
  }
}
function expireTrades() {
  const ix = indexState(state);
  let changed = false;
  for (const t of state.trades) {
    if (t.status !== 'pending') continue;
    const shifts = [t.fromSlotId, t.toSlotId].map((id) => ix.shift.get(ix.slot.get(id).shiftId));
    if (new Date(now()) >= new Date(t.expiresAt) || shifts.some((sh) => inLockWindow(sh, now(), state.settings))) {
      t.status = 'expired'; t.closedAt = new Date(now()).toISOString(); changed = true;
      notify(t.fromFamilyId, 'trade_result', `Your trade request to the ${famName(t.toFamilyId)} expired.`);
    }
  }
  if (changed) commit();
}
function ruleOpts(extra = {}) {
  return { now: now(), asAdmin: isAdmin() && extra.asAdmin !== false, actorFamilyId: viewer()?.familyId ?? null, ...extra };
}
function ownCard(cardId) {
  const card = state.cards.find((c) => c.id === cardId);
  if (!card) throw new ApiError('NOT_FOUND', 'That card no longer exists.', 404);
  if (card.familyId !== viewer()?.familyId && !isAdmin()) throw new ApiError('NOT_YOURS', 'You can only change your own family’s cards.', 403);
  return card;
}

const admin = makeAdmin({
  checkSaved() {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!saved || saved.v !== state.v || saved.imports?.[0]?.id !== state.imports?.[0]?.id)
      throw new ApiError('STALE', 'Another tab changed the board. Refresh before continuing.');
  },
  S: () => state, replace: (s) => { state = s; }, commit, audit, notify, viewer, nid, now, ApiError, clone,
});
if (freshSeed) { admin.seedTemplates(); commit(false); }
if (!state.placeSigs) { state.placeSigs = placementSigs(state); commit(false); }
const committee = makeCommittee({ S: () => state, commit, audit, viewer, nid, now, ApiError, clone });
if (!state.committee) { committee.ensure(); commit(false); }
if (!state.eventDaySeeded) { seedEventDay(state); commit(false); } // older saved demos predate event-day practice data // older saved demos predate the Committee board

const CHECKIN_OPENS_MIN = 30;
/** A check-in counts while the card is still in the spot it was made for, and once the clock has passed it. */
function checkinOf(card) {
  const chk = state.checkins?.[card.id];
  return chk && chk.slotId === card.slotId && new Date(chk.at) <= new Date(now()) ? chk : null;
}
const openReports = () => (state.shortReports || []).filter((r) => !r.resolvedAt && new Date(r.at) <= new Date(now()));
function lastNoShow(card) {
  const n = (state.noShows || []).filter((x) => x.cardId === card.id).pop();
  return n && card.slotId == null ? { what: n.what, at: n.at } : null;
}
/** My placed card whose shift is on now (or starts within 30 minutes). */
function onShiftCard(cardId) {
  const card = ownCard(cardId);
  if (card.slotId == null) throw new ApiError('NOT_PLACED', 'This card isn’t on a shift yet.');
  const sl = state.slots.find((x) => x.id === card.slotId);
  const sh = state.shifts.find((x) => x.id === sl.shiftId);
  const t = new Date(now()).getTime();
  if (sh.flexible || t < new Date(sh.start).getTime() - CHECKIN_OPENS_MIN * 60e3) throw new ApiError('NOT_YET', 'Check-in opens 30 minutes before your shift.');
  if (t >= new Date(sh.end).getTime()) throw new ApiError('OVER', 'This shift has already ended.');
  return { card, sl, sh };
}

/** Did this move go through a lock (72-hour window or a locked shift)? Then the coordinator owes the family a heads-up. */
function lockedSlot(slotId) {
  if (slotId == null) return false;
  const sl = state.slots.find((x) => x.id === slotId);
  return inLockWindow(state.shifts.find((x) => x.id === sl.shiftId), now(), state.settings);
}

export const api = {
  kind: 'mock',
  admin,
  committee,
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },

  // --- Auth / session -----------------------------------------------------
  async me() {
    expireTrades();
    const u = viewer();
    const fam = state.families.find((f) => f.id === u.familyId) || null;
    const acks = fam ? fam.parents.map((p) => {
      const pu = state.users.find((x) => x.email.toLowerCase() === p.email.toLowerCase());
      return { name: p.name, email: p.email, isMe: pu?.id === u.id, ackAt: (pu && state.acks[pu.id]) || null, resetAt: (pu && !state.acks[pu.id] && state.ackResets?.[pu.id]?.at) || null };
    }) : [];
    return clone({ user: u, family: fam, role: u.role, roleLabel: ROLE_LABEL[u.role], canAdmin: isAdmin(), canFullAdmin: ['admin', 'owner'].includes(u.role),
      phase: state.settings.phase, now: now(), settings: state.settings, ownerEmail: OWNER_EMAIL, acks, eventDay: state.season.eventDay,
      reminders: isAdmin() ? state.reminders.filter((r) => !r.doneAt).length : 0 });
  },

  // --- Board ----------------------------------------------------------------
  async version() { return { v: state.v }; },
  async days() {
    const keys = [...new Set(state.shifts.filter((s) => s.type !== 'extra').map((s) => dayKey(s.start)))].sort();
    return [...keys, 'extras'];
  },
  /** Everything for one day ('extras' for extra shifts). Contact details are visible to signed-in parents (Erik, 2026-12-18). */
  async board(day) {
    const fam = viewer()?.familyId;
    const shifts = state.shifts.filter((s) => (day === 'extras' ? s.type === 'extra' : s.type !== 'extra' && dayKey(s.start) === day));
    const shiftIds = new Set(shifts.map((s) => s.id));
    const slots = state.slots.filter((s) => shiftIds.has(s.shiftId));
    const slotIds = new Set(slots.map((s) => s.id));
    const stationIds = new Set(slots.map((s) => s.stationId));
    const pending = state.trades.filter((t) => t.status === 'pending');
    const cards = state.cards.filter((c) => slotIds.has(c.slotId)).map((c) => {
      const sh = shifts.find((s) => s.id === state.slots.find((x) => x.id === c.slotId).shiftId);
      const f = state.families.find((x) => x.id === c.familyId);
      return {
        ...c,
        isMine: c.familyId === fam,
        family: { id: f.id, displayName: f.displayName, icon: f.icon, child: f.child, session: f.session, parents: f.parents },
        lockedReason: inLockWindow(sh, now(), state.settings) ? 'Changes closed: this shift starts within 72 hours.' : null,
        pendingIn: pending.filter((t) => t.toCardId === c.id).length,
        pendingOut: pending.some((t) => t.fromCardId === c.id),
      };
    });
    return clone({ v: state.v, day, areas: state.areas, stations: state.stations.filter((s) => stationIds.has(s.id)), shifts, slots, cards });
  },
  async myCards() {
    const fam = viewer()?.familyId;
    const ix = indexState(state);
    const cards = state.cards.filter((c) => c.familyId === fam).map((c) => {
      const sl = c.slotId != null ? ix.slot.get(c.slotId) : null;
      const station = sl ? ix.station.get(sl.stationId) : null;
      const chk = checkinOf(c);
      const short = sl && openReports().find((r) => r.slotShiftId === sl.shiftId && r.stationId === sl.stationId);
      return { ...c, slot: sl, shift: sl ? ix.shift.get(sl.shiftId) : null, station, area: station ? state.areas.find((a) => a.id === station.area) || null : null,
        lockedReason: sl && inLockWindow(ix.shift.get(sl.shiftId), now(), state.settings) ? 'Changes closed' : null,
        checkedInAt: chk ? chk.at : null, shortReportedAt: short ? short.at : null, noShow: lastNoShow(c) };
    }).sort((a, b) => (a.shift ? new Date(a.shift.start) : Infinity) - (b.shift ? new Date(b.shift.start) : Infinity));
    return clone(cards);
  },

  // --- Event day (T1.17) ---------------------------------------------------------
  /** "I'm here" for one of my family's cards. Opens 30 minutes before the shift and closes when it ends. */
  async checkIn(cardId) {
    const { card, sl, sh } = onShiftCard(cardId);
    state.checkins ||= {};
    const prev = checkinOf(card);
    if (prev) return clone(prev);
    state.checkins[cardId] = { at: new Date(now()).toISOString(), userId: viewer().id, slotId: card.slotId, shiftId: sh.id, stationId: sl.stationId };
    audit('check_in', { cardId, familyId: card.familyId, what: describeCard(card) });
    commit();
    return clone(state.checkins[cardId]);
  },
  /** "We're short here": tells the coordinator a station needs more hands right now. One open report per station and shift. */
  async reportShort(cardId) {
    const { card, sl, sh } = onShiftCard(cardId);
    state.shortReports ||= [];
    const open = openReports().find((r) => r.slotShiftId === sh.id && r.stationId === sl.stationId);
    if (open) return clone(open);
    const r = { id: nid(), stationId: sl.stationId, slotShiftId: sh.id, at: new Date(now()).toISOString(), userId: viewer().id, familyId: card.familyId, resolvedAt: null };
    state.shortReports.push(r);
    audit('short_report', { cardId, familyId: card.familyId, what: describeCard(card) });
    commit();
    return clone(r);
  },

  // --- Coordinator "Right now" (T1.18) ----------------------------------------------
  /** Only what needs the coordinator: stations short of people, "We're short" reports, empty spots in the next hour. */
  async rightNow() {
    if (!isAdmin()) throw new ApiError('FORBIDDEN', 'Only the coordinators can do that.', 403);
    const ix = indexState(state);
    const t = new Date(now()).getTime();
    const famOf = (id) => { const f = state.families.find((x) => x.id === id); return { id: f.id, displayName: f.displayName, icon: f.icon, parents: f.parents }; };
    const onNow = state.shifts.filter((sh) => !sh.flexible && new Date(sh.start).getTime() <= t && t < new Date(sh.end).getTime());
    const soon = state.shifts.filter((sh) => !sh.flexible && new Date(sh.start).getTime() > t && new Date(sh.start).getTime() <= t + 3600e3);
    const reports = openReports();
    const spots = (sh) => {
      const byStation = new Map();
      for (const sl of state.slots.filter((x) => x.shiftId === sh.id)) {
        const st = ix.station.get(sl.stationId);
        if (!byStation.has(st.id)) byStation.set(st.id, { station: st, area: state.areas.find((a) => a.id === st.area) || null, shift: sh, needed: 0, here: [], missing: [], empty: 0, noShows: [] });
        const g = byStation.get(st.id);
        g.needed++;
        const card = state.cards.find((c) => c.slotId === sl.id);
        if (!card) { g.empty++; const ns = (state.noShows || []).filter((n) => n.slotId === sl.id); g.noShows.push(...ns.map((n) => ({ ...n, family: famOf(n.familyId) }))); continue; }
        const chk = checkinOf(card);
        (chk ? g.here : g.missing).push({ cardId: card.id, family: famOf(card.familyId), checkedInAt: chk?.at || null });
      }
      return [...byStation.values()];
    };
    const GRACE = 10 * 60e3;
    const items = [];
    let assigned = 0, here = 0;
    for (const sh of onNow) {
      const started = t - new Date(sh.start).getTime();
      for (const g of spots(sh)) {
        assigned += g.here.length + g.missing.length; here += g.here.length;
        const report = reports.find((r) => r.stationId === g.station.id && r.slotShiftId === sh.id) || null;
        const short = started >= GRACE ? g.needed - g.here.length : g.empty;
        if (short <= 0 && !report) continue;
        items.push({ kind: short > 0 ? 'short' : 'report', ...g, short, startedMin: Math.round(started / 60e3), report: report && { ...report, family: famOf(report.familyId) }, graceOver: started >= GRACE });
      }
    }
    for (const sh of soon) for (const g of spots(sh)) if (g.empty) items.push({ kind: 'empty', ...g, short: g.empty, startsInMin: Math.round((new Date(sh.start).getTime() - t) / 60e3) });
    const rank = { short: 0, report: 1, empty: 2 };
    items.sort((a, b) => rank[a.kind] - rank[b.kind] || b.short - a.short || (b.startedMin || 0) - (a.startedMin || 0));
    const changes = state.shifts.flatMap((sh) => [sh.start, sh.end]).map((x) => new Date(x).getTime()).filter((x) => x > t).sort((a, b) => a - b);
    const eventDays = [...new Set(state.shifts.filter((s) => s.type !== 'extra').map((s) => dayKey(s.start)))].sort();
    return clone({ now: now(), isEventDay: eventDays.includes(dayKey(now())), eventDays, items, onNowCount: onNow.length, assigned, here,
      nextChange: changes.length ? new Date(changes[0]).toISOString() : null });
  },
  /** Families with no shift on right now; anyone who checked in earlier today is listed first (they're on site). */
  async whoIsFree() {
    if (!isAdmin()) throw new ApiError('FORBIDDEN', 'Only the coordinators can do that.', 403);
    const ix = indexState(state);
    const t = new Date(now()).getTime(), today = dayKey(now());
    const busy = new Set(), onSite = new Map();
    for (const c of state.cards) {
      if (c.slotId == null) continue;
      const sh = ix.shift.get(ix.slot.get(c.slotId).shiftId);
      if (sh.flexible) continue;
      if (new Date(sh.start).getTime() - 30 * 60e3 <= t && t < new Date(sh.end).getTime()) busy.add(c.familyId);
      const chk = checkinOf(c);
      if (chk && dayKey(chk.at) === today) onSite.set(c.familyId, chk.at);
    }
    return clone(state.families.filter((f) => !busy.has(f.id)).map((f) => ({ id: f.id, displayName: f.displayName, icon: f.icon, parents: f.parents, onSiteSince: onSite.get(f.id) || null }))
      .sort((a, b) => (!!b.onSiteSince - !!a.onSiteSince) || a.displayName.localeCompare(b.displayName)).slice(0, 12));
  },
  /** No-show: the card goes back to the family's tray, the spot opens, and who was there stays on record. */
  async markNoShow(cardId) {
    if (!isAdmin()) throw new ApiError('FORBIDDEN', 'Only the coordinators can do that.', 403);
    const card = state.cards.find((c) => c.id === cardId);
    if (!card || card.slotId == null) throw new ApiError('GONE', 'That card isn’t on a shift any more.');
    if (checkinOf(card)) throw new ApiError('HERE', 'They already checked in.');
    const sl = state.slots.find((x) => x.id === card.slotId);
    const what = describeCard(card);
    state.noShows ||= [];
    const rec = { id: nid(), cardId, familyId: card.familyId, slotId: sl.id, shiftId: sl.shiftId, stationId: sl.stationId, what, at: new Date(now()).toISOString(), by: viewer().id };
    state.noShows.push(rec);
    card.slotId = null; card.openToTrade = false; card.tradeNote = ''; card.version++; card.source = 'admin'; card.adminMovedAt = rec.at;
    supersede([card.id]);
    notify(card.familyId, 'no_show', `The coordinator marked you as not here for ${what}. If you are here, please find the coordinator.`);
    audit('no_show', { cardId, familyId: card.familyId, family: famName(card.familyId), what });
    commit();
    return { message: `Marked not here. ${what.split(', ').pop()} has an open spot now.` };
  },
  /** The coordinator sent help for a "We're short" report. */
  async resolveShort(reportId) {
    if (!isAdmin()) throw new ApiError('FORBIDDEN', 'Only the coordinators can do that.', 403);
    const r = (state.shortReports || []).find((x) => x.id === reportId);
    if (!r || r.resolvedAt) throw new ApiError('GONE', 'That report was already handled.');
    r.resolvedAt = new Date(now()).toISOString(); r.resolvedBy = viewer().id;
    audit('short_resolved', { station: state.stations.find((x) => x.id === r.stationId)?.name });
    commit();
    return { message: 'Marked as handled.' };
  },

  // --- Card actions -----------------------------------------------------------
  async checkDrop(cardId, slotId) {
    ownCard(cardId);
    return checkDrop(state, cardId, slotId, ruleOpts());
  },
  /**
   * Where can this card go on this day? One call that scores every slot, so the
   * board can light up valid spots while a card is held. In relocate mode
   * (answering trade tradeId with "move mine instead") only empty slots count,
   * checked together with the proposer's card filling the freed spot.
   * Real app: GET /api/cards/{id}/targets?day=...&trade=... (to add to 05-api.md).
   */
  async dropTargets(cardId, day, tradeId = null) {
    ownCard(cardId);
    const b = await this.board(day);
    const out = { slots: {}, cards: {} };
    const t = tradeId ? state.trades.find((x) => x.id === tradeId) : null;
    for (const sl of b.slots) {
      const occ = state.cards.find((c) => c.slotId === sl.id);
      if (t) {
        if (occ) continue;
        const r = checkMoves(state, [{ cardId: t.toCardId, toSlotId: sl.id }, { cardId: t.fromCardId, toSlotId: t.toSlotId }], ruleOpts({ asAdmin: false, exemptTradeId: t.id }));
        out.slots[sl.id] = r.ok ? { kind: 'empty' } : { kind: 'blocked', message: r.message };
      } else if (occ) {
        if (occ.id !== cardId) out.cards[occ.id] = checkDrop(state, cardId, sl.id, ruleOpts());
      } else {
        out.slots[sl.id] = checkDrop(state, cardId, sl.id, ruleOpts());
      }
    }
    return out;
  },
  async move(cardId, slotId) {
    const card = ownCard(cardId);
    const r = placementCheck(state, cardId, slotId, ruleOpts());
    if (!r.ok) throw new ApiError(r.code, r.message);
    const from = card.slotId;
    card.slotId = slotId; card.source = isAdmin() && card.familyId !== viewer().familyId ? 'admin' : 'self'; card.version++;
    supersede([card.id]);
    audit(isAdmin() && card.familyId !== viewer().familyId ? 'admin_move' : 'move', { cardId, fromSlotId: from, toSlotId: slotId });
    if (card.familyId !== viewer().familyId) notify(card.familyId, 'admin_moved', `The coordinator moved your card to ${describeCard(card)}.`);
    commit();
    return { v: state.v, message: `Moved to ${describeCard(card)}`, undo: { cardId, slotId: from } };
  },
  /** For the admin: what parent rules would this move break? Shown as a warning with "Do it anyway". */
  async adminWarning(cardId, slotId) {
    const card = state.cards.find((c) => c.id === cardId);
    const other = state.cards.find((c) => c.slotId === slotId);
    const opts = { now: now(), asAdmin: false, actorFamilyId: card.familyId, forCoordinator: true };
    const r = other ? swapCheck(state, cardId, other.id, opts) : placementCheck(state, cardId, slotId, opts);
    return r.ok ? null : r.message;
  },
  /** Admin drop on a filled slot: swap the two cards, or send the other card to its tray. Rules are warnings for the admin. */
  async adminMove(cardId, slotId, onConflict = 'swap') {
    if (!isAdmin()) throw new ApiError('FORBIDDEN', 'Only the coordinator can do that.', 403);
    const card = state.cards.find((c) => c.id === cardId);
    const other = state.cards.find((c) => c.slotId === slotId);
    const from = card.slotId;
    const overrode = lockedSlot(from) || lockedSlot(slotId);
    if (other && onConflict === 'swap') {
      card.slotId = null; other.slotId = from; card.slotId = slotId;
      notify(other.familyId, 'admin_moved', `The coordinator moved your card to ${describeCard(other)}.`);
    } else if (other) {
      other.slotId = null; card.slotId = slotId;
      notify(other.familyId, 'admin_moved', 'The coordinator moved one of your shifts. Please pick a new spot from your tray.');
    } else {
      card.slotId = slotId;
    }
    const movedAt = new Date(now()).toISOString();
    for (const x of [card, other].filter(Boolean)) { x.version++; x.source = 'admin'; x.adminMovedAt = movedAt; }
    if (card.familyId !== viewer().familyId) notify(card.familyId, 'admin_moved', `The coordinator moved your card to ${describeCard(card)}.`);
    supersede([card.id, other?.id].filter(Boolean));
    audit(overrode ? 'lock_override' : 'admin_move', { cardId, fromSlotId: from, toSlotId: slotId, details: { onConflict: other ? onConflict : null, otherCardId: other?.id } });
    const tell = overrode ? [card, other].filter(Boolean).map((x) => x.familyId).filter((id, i, a) => a.indexOf(id) === i) : [];
    for (const fid of tell) {
      const c = [card, other].find((x) => x?.familyId === fid);
      admin.addReminder(fid, c.slotId != null ? `Moved to ${describeCard(c)} (inside the lock window).` : 'A card went back to their tray (inside the lock window).');
    }
    commit();
    return { v: state.v, tell: tell.map((fid) => { const f = state.families.find((x) => x.id === fid); return { id: f.id, displayName: f.displayName, icon: f.icon, parents: f.parents, what: describeCard([card, other].find((x) => x?.familyId === fid)) }; }), message: other ? (onConflict === 'swap' ? 'Swapped.' : `Moved. The ${famName(other.familyId)}’s card went back to their tray.`) : `Moved to ${describeCard(card)}`, undo: other ? null : { cardId, slotId: from } };
  },
  async setOpen(cardId, open, note = '') {
    const card = ownCard(cardId);
    card.openToTrade = !!open; card.tradeNote = open ? String(note).slice(0, 200) : ''; card.version++;
    audit(open ? 'open_trade' : 'close_trade', { cardId });
    commit();
    return clone(card);
  },

  // --- Trades -------------------------------------------------------------------
  async trades(box = 'in') {
    expireTrades();
    const fam = viewer()?.familyId;
    const list = state.trades.filter((t) => box === 'in' ? t.toFamilyId === fam && t.status === 'pending'
      : box === 'out' ? t.fromFamilyId === fam && t.status === 'pending'
        : (t.toFamilyId === fam || t.fromFamilyId === fam) && t.status !== 'pending');
    return clone(list.map((t) => ({
      ...t,
      fromFamily: famName(t.fromFamilyId), toFamily: famName(t.toFamilyId),
      fromIcon: state.families.find((f) => f.id === t.fromFamilyId).icon,
      toIcon: state.families.find((f) => f.id === t.toFamilyId).icon,
      fromWhat: describeCard(state.cards.find((c) => c.id === t.fromCardId)),
      toWhat: describeCard(state.cards.find((c) => c.id === t.toCardId)),
    })));
  },
  async propose(fromCardId, toCardId, message = '') {
    const from = ownCard(fromCardId);
    const to = state.cards.find((c) => c.id === toCardId);
    if (!to.openToTrade) throw new ApiError('LOCKED', `That card belongs to the ${famName(to.familyId)} and isn’t open to trade.`);
    if (state.trades.some((t) => t.status === 'pending' && t.fromCardId === fromCardId)) throw new ApiError('P6', 'This card already has a trade request waiting. Cancel it first.');
    const r = swapCheck(state, fromCardId, toCardId, ruleOpts({ asAdmin: false }));
    if (!r.ok) throw new ApiError(r.code, r.message);
    const expires = Math.min(new Date(now()).getTime() + state.settings.trade_expiry_hours * 3600e3, ...[from.slotId, to.slotId].map((sid) => {
      const sh = state.shifts.find((s) => s.id === state.slots.find((x) => x.id === sid).shiftId);
      return new Date(sh.start).getTime() - state.settings.lock_hours * 3600e3;
    }));
    const t = { id: nid(), fromCardId, toCardId, fromFamilyId: from.familyId, toFamilyId: to.familyId, fromSlotId: from.slotId, toSlotId: to.slotId,
      status: 'pending', message: String(message).slice(0, 300), createdAt: new Date(now()).toISOString(), expiresAt: new Date(expires).toISOString(), closedAt: null };
    state.trades.push(t);
    audit('trade_propose', { cardId: fromCardId, details: { tradeId: t.id } });
    notify(to.familyId, 'trade_request', `The ${famName(from.familyId)} wants to trade with you.`);
    commit();
    return clone(t);
  },
  async accept(tradeId) {
    const t = pendingFor(tradeId, 'to');
    const r = swapCheck(state, t.fromCardId, t.toCardId, ruleOpts({ asAdmin: false, exemptTradeId: t.id }));
    if (!r.ok) {
      t.status = 'superseded'; t.closedAt = new Date(now()).toISOString();
      notify(t.fromFamilyId, 'trade_result', `Your trade with the ${famName(t.toFamilyId)} couldn’t happen: ${r.message}`);
      commit();
      throw new ApiError(r.code, `This trade can’t happen any more: ${r.message}`);
    }
    const c = state.cards.find((x) => x.id === t.fromCardId), d = state.cards.find((x) => x.id === t.toCardId);
    const cSlot = c.slotId;
    c.slotId = null; d.slotId = cSlot; c.slotId = t.toSlotId; // through NULL, as the unique index requires
    for (const x of [c, d]) { x.source = 'trade'; x.version++; x.openToTrade = false; x.tradeNote = ''; }
    t.status = 'accepted'; t.closedAt = new Date(now()).toISOString();
    supersede([c.id, d.id], t.id);
    audit('trade_accept', { cardId: d.id, details: { tradeId } });
    notify(t.fromFamilyId, 'trade_result', `The ${famName(t.toFamilyId)} accepted! You’re now on ${describeCard(c)}.`);
    commit();
    return { v: state.v, message: `Traded. You’re now on ${describeCard(d)}.` };
  },
  async relocate(tradeId, slotId) {
    const t = pendingFor(tradeId, 'to');
    const r = checkMoves(state, [{ cardId: t.toCardId, toSlotId: slotId }, { cardId: t.fromCardId, toSlotId: t.toSlotId }], ruleOpts({ asAdmin: false, exemptTradeId: t.id }));
    if (!r.ok) throw new ApiError(r.code, r.message);
    const c = state.cards.find((x) => x.id === t.fromCardId), d = state.cards.find((x) => x.id === t.toCardId);
    d.slotId = slotId; c.slotId = t.toSlotId;
    for (const x of [c, d]) { x.source = 'relocate'; x.version++; x.openToTrade = false; x.tradeNote = ''; }
    t.status = 'relocated'; t.relocateSlotId = slotId; t.closedAt = new Date(now()).toISOString();
    supersede([c.id, d.id], t.id);
    audit('trade_relocate', { cardId: d.id, details: { tradeId } });
    notify(t.fromFamilyId, 'trade_result', `The ${famName(t.toFamilyId)} moved to an open spot, so you got their spot: ${describeCard(c)}.`);
    commit();
    return { v: state.v, message: `Done. You’re now on ${describeCard(d)}.` };
  },
  async decline(tradeId, message = '') {
    const t = pendingFor(tradeId, 'to');
    t.status = 'declined'; t.closedAt = new Date(now()).toISOString();
    notify(t.fromFamilyId, 'trade_result', `The ${famName(t.toFamilyId)} said no thanks to your trade.${message ? ` “${message}”` : ''}`);
    audit('trade_decline', { details: { tradeId } });
    commit();
    return { v: state.v };
  },
  async cancel(tradeId) {
    const t = pendingFor(tradeId, 'from');
    t.status = 'cancelled'; t.closedAt = new Date(now()).toISOString();
    audit('trade_cancel', { details: { tradeId } });
    commit();
    return { v: state.v };
  },

  /** A page was looked at (for the coordinator's sign-in log). */
  track(page) { admin.recordView(page); },
  /** "I've seen our shifts", for the signed-in parent only. */
  acknowledge() { return admin.acknowledge(); },

  // --- Notifications ----------------------------------------------------------
  async notifications() {
    const fam = viewer()?.familyId;
    return clone(state.notifications.filter((n) => n.familyId === fam).slice(0, 30));
  },
  async markRead(ids) {
    for (const n of state.notifications) if (ids.includes(n.id) && !n.readAt) n.readAt = new Date(now()).toISOString();
    commit(false);
  },

  // --- Demo-only controls (never in api.http.js) ---------------------------------
  demo: {
    /** Everyone you can be in the demo: the team first, then every parent (each parent signs in on their own). */
    viewers() {
      const fams = new Map(state.families.map((f) => [f.id, f]));
      const order = { owner: 0, admin: 1, coadmin: 2, parent: 3 };
      return state.users.slice().sort((a, b) => order[a.role] - order[b.role] || (fams.get(a.familyId)?.displayName || '').localeCompare(fams.get(b.familyId)?.displayName || '') || a.email.localeCompare(b.email))
        .map((u) => {
          const f = fams.get(u.familyId);
          const label = u.role === 'owner' ? `🗝️ ${u.email} (root)`
            : u.role !== 'parent' ? `🧭 ${u.name.replace(' (demo)', '')} · ${ROLE_LABEL[u.role].toLowerCase()}`
              : `${f.icon} ${u.name.split(' ')[0]}, ${f.displayName}`;
          return { id: u.id, role: u.role, group: u.role === 'parent' ? 'Parents' : 'Team', label };
        });
    },
    checkPin(email, pin) { return checkDemoPin(email, pin, state.users); },
    viewAs(userId) {
      const user = state.users.find(u => u.id === userId);
      if (!user || lockedUntil(user.email)) return false;
      state.demo.viewerUserId = userId;
      admin.recordSignIn(userId);
      commit(false);
      return true;
    },
    /** Demo sign-in: if the email belongs to a pretend account, view the board as that person. */
    signInAs(email) {
      const u = state.users.find((x) => x.email.toLowerCase() === String(email).trim().toLowerCase());
      if (!u || !this.viewAs(u.id)) return { matched: false };
      return { matched: !!u, label: (this.viewers().find((v) => v.id === viewer()?.id) || {}).label || '' };
    },
    setClock(iso) { state.demo.now = iso; expireTrades(); commit(); },
    clock: () => state.demo.now,
    reset() { localStorage.removeItem(KEY); state = load(); commit(false); },
  },
};

function pendingFor(tradeId, side) {
  const t = state.trades.find((x) => x.id === tradeId);
  if (!t || t.status !== 'pending') throw new ApiError('GONE', 'That request isn’t waiting any more.');
  const fam = viewer()?.familyId;
  if ((side === 'to' ? t.toFamilyId : t.fromFamilyId) !== fam) throw new ApiError('NOT_YOURS', 'Only the other family can answer this request.', 403);
  return t;
}
