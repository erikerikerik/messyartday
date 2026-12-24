// Admin side of the mock backend (the demo's "server"): roles, the sign-in log,
// stations and families, templates, spreadsheet export/import with serials,
// and the "tell the family" reminders after a lock override.
//
// Roles, highest first:
//   owner   admin@ecpckids.com, hard-baked. Assigns and revokes the admin and co-admins. Can't be changed.
//   admin   the MAD coordinator for the year. Everything except the team.
//   coadmin helpers. Board moves and overrides, add and edit stations and families, export.
//           Not: delete stations or families, import a spreadsheet, apply a template.
//   parent  everyone else.

import { indexState, inLockWindow } from './rules.js';
import { dayKey, parts, shiftWhen } from './util.js';
import { OWNER_EMAIL, ROOT_WATCHERS } from './seed-demo.js';
import { runDraft } from './draft.js';

export const ROLE_LABEL = { owner: 'Root (ECPC)', admin: 'Admin', coadmin: 'Co-admin', parent: 'Parent' };
const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
const SESSIONS = ['AM', 'PM', 'AM/PM'];
const KINDS = ['setup', 'event', 'cleanup', 'extra'];
const AREA_COLORS = ['yellow', 'green', 'blue', 'purple', 'pink'];
const SERIAL_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I

export const FAMILY_FIELDS = [
  ['name', 'Family'], ['icon', 'Icon'], ['child', 'Child'], ['session', 'Class'], ['owed', 'Shifts owed'],
  ['p1name', 'Parent 1'], ['p1email', 'Parent 1 email'], ['p1phone', 'Parent 1 phone'],
  ['p2name', 'Parent 2'], ['p2email', 'Parent 2 email'], ['p2phone', 'Parent 2 phone'], ['notes', 'Notes'],
];

/** Pacific ISO time for a calendar day and a 24-hour "HH:MM". */
export function pacificIso(day, hhmm) {
  const probe = new Date(`${day}T12:00:00Z`);
  const off = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', timeZoneName: 'longOffset' })
    .formatToParts(probe).find((p) => p.type === 'timeZoneName').value.replace('GMT', '') || '+00:00';
  return `${day}T${hhmm}:00${off}`;
}
export function hhmm(iso) {
  const p = parts(iso);
  let h = Number(p.hour) % 12;
  if (p.dayPeriod.toUpperCase() === 'PM') h += 12;
  return `${String(h).padStart(2, '0')}:${p.minute}`;
}
const norm = (v) => String(v ?? '').trim();
// Date moves for the yearly reset. They change only the YYYY-MM-DD part of a string, so local times and offsets stay as written.
const shiftDate = (str, fn) => String(str).replace(/^(\d{4})-(\d{2})-(\d{2})/, (_, y, m, d) => { const t = new Date(Date.UTC(+y, +m - 1, +d)); fn(t); return t.toISOString().slice(0, 10); });
const plusWeeks = (str, w) => shiftDate(str, (t) => t.setUTCDate(t.getUTCDate() + 7 * w)); // same weekday: MAD is a Sunday
const plusYear = (str) => shiftDate(str, (t) => t.setUTCFullYear(t.getUTCFullYear() + 1)); // calendar deadlines
const addDays = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const dayDiff = (a, b) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 864e5);

export function makeAdmin(ctx) {
  const { S, commit, audit, notify, viewer, nid, now, ApiError, clone } = ctx;
  const role = () => viewer()?.role;
  const need = (...roles) => {
    if (!roles.includes(role())) {
      const who = roles.includes('coadmin') ? 'the coordinators' : roles.includes('admin') ? 'the admin' : 'the root account (admin@ecpckids.com)';
      throw new ApiError('FORBIDDEN', `Only ${who} can do that.`, 403);
    }
  };
  const ANY = ['owner', 'admin', 'coadmin'], FULL = ['owner', 'admin'];
  const undos = new Map(); // token -> { v, snapshot }
  const plans = new Map(); // planId -> import plan
  const lastView = new Map(); // userId|page -> real ms, to keep the log readable

  function undoable(label) {
    const token = `u${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
    undos.set(token, { v: S().v, snapshot: JSON.stringify(S()), label });
    return token;
  }
  // Never include older snapshots, audit, sign-ins, exports or the demo clock.
  const restoreKeys = ['areas', 'stations', 'shifts', 'slots', 'families', 'users', 'cards',
    'preferences', 'trades', 'notifications', 'acks', 'ackResets', 'placeSigs', 'committee'];
  const canRestore = id => !!id && S().recoveries?.[0]?.id === id && S().recoveryVersion === S().v;
  function persistImport(previous) {
    try { commit(); }
    catch {
      ctx.replace(previous);
      throw new ApiError('SAVE', 'Nothing changed. This browser could not save the board and its backup. Check available storage.');
    }
  }
  function recover(id) {
    need(...FULL);
    ctx.checkSaved?.();
    if (!canRestore(id)) throw new ApiError('STALE', 'Only the latest unchanged import can be restored. Refresh to see the current history.');
    const previous = S(), st = clone(previous);
    const point = st.recoveries.shift(), entry = st.imports.find(e => e.id === id);
    const logins = new Map(st.users.map(u => [u.id, u.lastLoginAt]));
    const reads = new Map(st.notifications.map(n => [n.id, n.readAt]));
    for (const key of restoreKeys) st[key] = point.before[key];
    for (const u of st.users) if (logins.get(u.id)) u.lastLoginAt = logins.get(u.id);
    for (const n of st.notifications) if (reads.get(n.id)) n.readAt = reads.get(n.id);
    entry.restoredAt = new Date().toISOString();
    entry.restoredBy = viewer().name;
    st.recoveryVersion = st.v + 1;
    ctx.replace(st);
    audit('import_restore', { details: { file: entry.file, id } });
    persistImport(previous);
    plans.clear();
    undos.clear();
    return { message: 'Restored the board to just before ' + entry.file + '.' };
  }
  const famName = (id) => S().families.find((f) => f.id === id)?.displayName;

  // ---------------------------------------------------------------- shared helpers
  function areaByName(name) { return S().areas.find((a) => a.name.toLowerCase() === norm(name).toLowerCase()); }
  function ensureArea(name, color) {
    const found = areaByName(name);
    if (found) return found;
    const st = S();
    const a = { id: `a${nid()}`, name: norm(name), color: AREA_COLORS.includes(color) ? color : AREA_COLORS[st.areas.length % AREA_COLORS.length], sort: st.areas.length + 1 };
    st.areas.push(a);
    return a;
  }
  function findOrCreateShift(t) {
    const st = S();
    const start = pacificIso(t.day, t.start), end = pacificIso(t.day, t.end);
    const s0 = Date.parse(start), e0 = Date.parse(end);
    const found = st.shifts.find((s) => Date.parse(s.start) === s0 && Date.parse(s.end) === e0 && (t.kind !== 'extra') === (s.type !== 'extra'));
    if (found) return found;
    const wd = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', weekday: 'long' }).format(new Date(start));
    const sh = { id: nid(), code: `S${st.nextId}`, type: KINDS.includes(t.kind) ? t.kind : 'event', label: `${wd} ${t.kind || 'shift'}`, start, end, locked: false };
    st.shifts.push(sh);
    return sh;
  }
  function pruneShifts() {
    const st = S();
    const used = new Set(st.slots.map((s) => s.shiftId));
    st.shifts = st.shifts.filter((s) => used.has(s.id));
    const usedAreas = new Set(st.stations.map((s) => s.area));
    st.areas = st.areas.filter((a) => usedAreas.has(a.id) || a.keep);
  }
  /** Close pending trades that touch these cards (the cards are going away or moving). */
  function closeTrades(cardIds, why) {
    for (const t of S().trades) {
      if (t.status !== 'pending') continue;
      if (cardIds.includes(t.fromCardId) || cardIds.includes(t.toCardId)) {
        t.status = 'superseded'; t.closedAt = new Date(now()).toISOString();
        notify(t.fromFamilyId, 'trade_result', `Your trade request with the ${famName(t.toFamilyId)} closed: ${why}`);
      }
    }
  }
  /** Remove slots; any card on them goes back to its family's tray, and the family is told. */
  function dropSlots(slotIds, why) {
    const st = S();
    const ids = new Set(slotIds);
    const bumped = st.cards.filter((c) => ids.has(c.slotId));
    closeTrades(bumped.map((c) => c.id), why);
    for (const c of bumped) {
      c.slotId = null; c.openToTrade = false; c.tradeNote = ''; c.version++; c.source = 'admin';
      notify(c.familyId, 'admin_moved', `${why} One of your cards went back to your tray: please pick a new spot.`);
    }
    st.slots = st.slots.filter((s) => !ids.has(s.id));
    return bumped;
  }

  // ---------------------------------------------------------------- stations
  function stationSpec(stn) {
    const st = S();
    const ix = indexState(st);
    const times = {};
    for (const sl of st.slots.filter((s) => s.stationId === stn.id)) {
      const sh = ix.shift.get(sl.shiftId);
      const day = dayKey(sh.start);
      const key = `${day}|${hhmm(sh.start)}|${hhmm(sh.end)}`;
      times[key] ??= { day, start: hhmm(sh.start), end: hhmm(sh.end), kind: sh.type, needed: 0, shiftId: sh.id, label: sh.label, flexible: !!sh.flexible };
      times[key].needed++;
    }
    const area = st.areas.find((a) => a.id === stn.area);
    return { id: stn.id, name: stn.name, icon: stn.icon, location: area?.name || '', color: area?.color, adminOnly: !!stn.adminOnly, minPeople: stn.minPeople || 1, notes: stn.description || '',
      times: Object.values(times).sort((a, b) => (a.day + a.start).localeCompare(b.day + b.start)) };
  }
  function validStation(spec) {
    if (!norm(spec.name)) return 'Give the station a name.';
    if (!norm(spec.location)) return 'Pick where the station is (its location).';
    if (!spec.times?.length) return 'Add at least one shift time with how many families are needed.';
    for (const t of spec.times) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(t.day)) return 'Each shift needs a day.';
      if (!/^\d{2}:\d{2}$/.test(t.start) || !/^\d{2}:\d{2}$/.test(t.end)) return 'Each shift needs a start and end time.';
      if (t.end <= t.start && !t.flexible) return `A shift on ${t.day} ends before it starts.`;
      const n = Number(t.needed);
      if (!Number.isInteger(n) || n < 1 || n > 40) return 'Families needed must be a whole number from 1 to 40.';
    }
    return null;
  }
  /** Make a station match a spec. Returns the cards sent back to trays. */
  function applyStationSpec(stn, spec) {
    const st = S();
    const area = ensureArea(spec.location, spec.color);
    Object.assign(stn, { name: norm(spec.name), icon: norm(spec.icon) || '🎨', area: area.id, adminOnly: !!spec.adminOnly, minPeople: Number(spec.minPeople) || 1, description: norm(spec.notes) });
    // Keep a time on the shift it already uses (that's how week-long "any time" shifts survive an edit).
    const known = new Map(stationSpec(stn).times.map((t) => [`${t.day}|${t.start}|${t.end}`, t.shiftId]));
    const wanted = new Map();
    for (const t of spec.times) {
      const sid = (t.shiftId && st.shifts.some((s) => s.id === t.shiftId)) ? t.shiftId : known.get(`${t.day}|${t.start}|${t.end}`);
      const sh = sid ? st.shifts.find((s) => s.id === sid) : findOrCreateShift(t);
      wanted.set(sh.id, (wanted.get(sh.id) || 0) + Number(t.needed));
    }
    const mine = st.slots.filter((s) => s.stationId === stn.id);
    const toDrop = [];
    for (const shiftId of new Set(mine.map((s) => s.shiftId))) {
      if (!wanted.has(shiftId)) toDrop.push(...mine.filter((s) => s.shiftId === shiftId).map((s) => s.id));
    }
    for (const [shiftId, n] of wanted) {
      const have = mine.filter((s) => s.shiftId === shiftId).sort((a, b) => a.position - b.position);
      if (have.length < n) {
        for (let p = have.length + 1; p <= n; p++) st.slots.push({ id: nid(), shiftId, stationId: stn.id, position: p, note: '' });
      } else if (have.length > n) {
        // Drop empty spots first, from the bottom; only then filled ones.
        const filled = new Set(st.cards.filter((c) => c.slotId != null).map((c) => c.slotId));
        const order = [...have.filter((s) => !filled.has(s.id)).reverse(), ...have.filter((s) => filled.has(s.id)).reverse()];
        toDrop.push(...order.slice(0, have.length - n).map((s) => s.id));
      }
    }
    const bumped = dropSlots(toDrop, `${stn.name} changed.`);
    // Renumber positions so they stay 1..n.
    for (const shiftId of wanted.keys()) st.slots.filter((s) => s.stationId === stn.id && s.shiftId === shiftId).sort((a, b) => a.position - b.position).forEach((s, i) => { s.position = i + 1; });
    pruneShifts();
    return bumped;
  }
  function addStationFromSpec(spec) {
    const st = S();
    const stn = { id: nid(), area: null, name: '', icon: '', adminOnly: false, minPeople: 1, description: '', sort: Math.max(0, ...st.stations.map((s) => s.sort)) + 1 };
    st.stations.push(stn);
    applyStationSpec(stn, spec);
    return stn;
  }
  function removeStation(stn, why) {
    const st = S();
    const bumped = dropSlots(st.slots.filter((s) => s.stationId === stn.id).map((s) => s.id), why);
    st.stations = st.stations.filter((s) => s.id !== stn.id);
    pruneShifts();
    return bumped;
  }

  // ---------------------------------------------------------------- families
  function famRecord(f) {
    const [p1 = {}, p2 = {}] = f.parents;
    return { id: f.id, name: f.displayName, icon: f.icon, child: f.child, session: f.session, owed: String(f.shiftsOwed),
      p1name: p1.name || '', p1email: p1.email || '', p1phone: p1.phone || '', p2name: p2.name || '', p2email: p2.email || '', p2phone: p2.phone || '',
      notes: f.notes || '' };
  }
  function validFamily(rec, selfId = null) {
    if (!norm(rec.name)) return 'Give the family a name, like “Otter family”.';
    if (!norm(rec.child)) return 'Add the child’s first name, so parents can find their card.';
    if (!SESSIONS.includes(rec.session)) return 'Pick the child’s class: AM, PM or AM/PM.';
    const owed = Number(rec.owed);
    if (!Number.isInteger(owed) || owed < 0 || owed > 10) return 'Shifts owed must be a whole number from 0 to 10.';
    if (!norm(rec.p1name) || !norm(rec.p1email)) return 'Parent 1 needs a name and an email (the email is how they sign in).';
    const emails = [rec.p1email, rec.p2email].map((e) => norm(e).toLowerCase()).filter(Boolean);
    for (const e of emails) {
      if (!EMAIL_RE.test(e)) return `“${e}” doesn’t look like an email address.`;
      if (e === OWNER_EMAIL) return `${OWNER_EMAIL} is the root account and can’t be a parent login.`;
      const u = S().users.find((x) => x.email.toLowerCase() === e);
      if (u && u.familyId != null && u.familyId !== selfId) return `${e} already belongs to the ${famName(u.familyId)}.`;
    }
    if (emails.length === 2 && emails[0] === emails[1]) return 'The two parents need different emails, so each can sign in and check off on their own.';
    if (norm(rec.p2email) && !norm(rec.p2name)) return 'Parent 2 has an email but no name.';
    return null;
  }
  /** Write a family record onto a family: details, parent logins, and cards for a new owed count. */
  function applyFamilyRecord(f, rec) {
    const st = S();
    const owed = Number(rec.owed);
    const cards = st.cards.filter((c) => c.familyId === f.id);
    if (owed < cards.length) {
      const tray = cards.filter((c) => c.slotId == null);
      const drop = cards.length - owed;
      if (tray.length < drop) {
        throw new ApiError('OWED', `The ${f.displayName} already has ${cards.length - tray.length} shifts placed. Move ${drop - tray.length} of their cards off the board first, then lower shifts owed.`);
      }
      const gone = new Set(tray.slice(0, drop).map((c) => c.id));
      st.cards = st.cards.filter((c) => !gone.has(c.id));
    }
    for (let k = cards.length; k < owed; k++) st.cards.push({ id: nid(), familyId: f.id, slotId: null, openToTrade: false, tradeNote: '', source: 'admin', version: 0 });
    Object.assign(f, { displayName: norm(rec.name), icon: norm(rec.icon) || f.icon || '🎨', child: norm(rec.child), session: rec.session, shiftsOwed: owed, notes: norm(rec.notes) });
    f.parents = [1, 2].map((n) => ({ name: norm(rec[`p${n}name`]), email: norm(rec[`p${n}email`]).toLowerCase(), phone: norm(rec[`p${n}phone`]) })).filter((p) => p.email);
    const keep = new Set(f.parents.map((p) => p.email));
    for (const u of st.users.filter((x) => x.familyId === f.id && !keep.has(x.email.toLowerCase()))) {
      if (u.role === 'parent') st.users = st.users.filter((x) => x !== u);
      else u.familyId = null; // a coordinator who left the family keeps their role
    }
    for (const p of f.parents) {
      let u = st.users.find((x) => x.email.toLowerCase() === p.email);
      if (!u) { u = { id: nid(), familyId: f.id, email: p.email, name: p.name, phone: p.phone, role: 'parent' }; st.users.push(u); }
      Object.assign(u, { familyId: f.id, name: p.name, phone: p.phone });
    }
  }
  function addFamilyFromRecord(rec) {
    const f = { id: nid(), animal: '', icon: '', displayName: '', child: '', session: 'AM', shiftsOwed: 0, canDouble: !!rec.canDouble, parents: [], notes: '', stationInterest: '', active: true };
    S().families.push(f);
    applyFamilyRecord(f, rec);
    return f;
  }
  function removeFamily(f) {
    const st = S();
    const cardIds = st.cards.filter((c) => c.familyId === f.id).map((c) => c.id);
    closeTrades(cardIds, `the ${f.displayName} left the board.`);
    st.cards = st.cards.filter((c) => c.familyId !== f.id);
    for (const u of st.users.filter((x) => x.familyId === f.id)) {
      if (u.role === 'parent') st.users = st.users.filter((x) => x !== u); else u.familyId = null;
    }
    st.trades = st.trades.filter((t) => t.status !== 'pending' || (t.fromFamilyId !== f.id && t.toFamilyId !== f.id));
    st.notifications = st.notifications.filter((n) => n.familyId !== f.id);
    delete st.preferences[f.id];
    st.families = st.families.filter((x) => x !== f);
    return cardIds.length;
  }

  // ---------------------------------------------------------------- spreadsheet records
  function stationFlat(spec) {
    const out = { name: norm(spec.name), icon: norm(spec.icon), location: norm(spec.location), adminOnly: spec.adminOnly ? 'yes' : '', notes: norm(spec.notes) };
    for (const t of spec.times) out[`t:${t.day}|${t.start}|${t.end}`] = `${t.kind}:${t.needed}`;
    return out;
  }
  function flatToSpec(flat, base = {}) {
    const times = Object.entries(flat).filter(([k, v]) => k.startsWith('t:') && v).map(([k, v]) => {
      const [day, start, end] = k.slice(2).split('|');
      const [kind, needed] = v.split(':');
      return { day, start, end, kind, needed: Number(needed) };
    });
    return { ...base, name: flat.name, icon: flat.icon, location: flat.location, adminOnly: flat.adminOnly === 'yes', notes: flat.notes, times };
  }
  const famFlat = (rec) => Object.fromEntries(FAMILY_FIELDS.map(([k]) => [k, k.endsWith('email') ? norm(rec[k]).toLowerCase() : norm(rec[k])]));
  /** One family's placed shifts as a sortable signature ("shiftId,shiftId"). */
  function placedShifts(st, famId) {
    const slot = new Map(st.slots.map((x) => [x.id, x]));
    return st.cards.filter((c) => c.familyId === famId && c.slotId != null && slot.get(c.slotId)).map((c) => slot.get(c.slotId).shiftId).sort((x, y) => x - y).join(',');
  }
  /** Run the draft on today's data. Same state + same seed = same board, so publish re-runs it instead of trusting a stored preview. */
  function draftRun(seed) {
    const st = S();
    const n = Number(seed);
    const useSeed = Number.isInteger(n) && n > 0 && n < 1e9 ? n : 1 + Math.floor(Math.random() * 99999);
    const stationById = new Map(st.stations.map((x) => [x.id, x]));
    const slot = new Map(st.slots.map((x) => [x.id, x]));
    // Cards on coordinator-only stations (like Tie-Dye) were placed by hand: the draft keeps them.
    const pre = st.cards.filter((c) => c.slotId != null && slot.get(c.slotId) && stationById.get(slot.get(c.slotId).stationId)?.adminOnly);
    const result = runDraft({ families: st.families, shifts: st.shifts, stations: st.stations, slots: st.slots, preferences: st.preferences, settings: st.settings,
      prePlaced: pre.map((c) => ({ familyId: c.familyId, slotId: c.slotId })) }, useSeed);
    result.prePlacedCardIds = pre.map((c) => c.id);
    // What it would do to each family.
    const shiftOf = (slotId) => slot.get(slotId)?.shiftId;
    const fam = new Map(st.families.map((f) => [f.id, f]));
    let same = 0, changed = 0;
    for (const f of st.families) {
      const next = result.assignments.filter((a) => a.familyId === f.id).map((a) => shiftOf(a.slotId)).sort((x, y) => x - y).join(',');
      if (next === placedShifts(st, f.id)) same++; else changed++;
    }
    const fill = st.shifts.filter((sh) => sh.type !== 'extra').sort((a, b) => a.start.localeCompare(b.start)).map((sh) => {
      const total = st.slots.filter((x) => x.shiftId === sh.id).length;
      const filled = result.assignments.filter((a) => shiftOf(a.slotId) === sh.id).length;
      return { label: sh.label || shiftWhen(sh), when: shiftWhen(sh), filled, total };
    }).filter((x) => x.total);
    const lockedNow = st.shifts.filter((sh) => sh.type !== 'extra' && inLockWindow(sh, now(), st.settings)).sort((a, b) => a.start.localeCompare(b.start));
    const name = (id) => fam.get(id)?.displayName || 'A family';
    return { result, view: {
      seed: useSeed, same, changed, fill, locked: lockedNow.length ? shiftWhen(lockedNow[0]) : null,
      summary: { ...result.summary,
        short: result.summary.short.map((x) => ({ name: name(x.familyId), missing: x.missing })),
        noCleanup: result.summary.noCleanup.map(name) },
      kept: pre.length,
    } };
  }
  function snapshotNow() {
    const st = S();
    return {
      families: Object.fromEntries(st.families.map((f) => [f.id, famFlat(famRecord(f))])),
      stations: Object.fromEntries(st.stations.map((s) => [s.id, stationFlat(stationSpec(s))])),
    };
  }
  /** Three-way compare one record: what the sheet changed since export, against what the site changed. */
  function diff(sheet, base, cur) {
    const keys = new Set([...Object.keys(sheet), ...Object.keys(base || {}), ...Object.keys(cur || {})]);
    const changes = {}, conflicts = {};
    for (const k of keys) {
      if (base && !(k in sheet) && !k.startsWith('t:')) continue; // a column the sheet dropped: leave it
      const s = sheet[k] ?? '', c = cur?.[k] ?? '';
      if (base) {
        const b = base[k] ?? '';
        if (s === b) continue; // sheet didn't touch it
        if (c === b || c === s) { if (c !== s) changes[k] = { from: c, to: s }; continue; }
        conflicts[k] = { site: c, sheet: s, was: b };
      } else if (s !== c) {
        if (!(k in sheet) && !k.startsWith('t:')) continue;
        changes[k] = { from: c, to: s };
      }
    }
    return { changes, conflicts };
  }
  function exportById(serial) { return (S().exports || []).find((e) => e.serial === serial); }
  function behindSummary(exp) {
    const since = S().audit.filter((a) => (a.v ?? 0) > exp.v);
    const kinds = {};
    for (const a of since) {
      const k = /trade/.test(a.action) ? 'trades' : /move/.test(a.action) ? 'moves' : /station|template|layout/.test(a.action) ? 'stations' : /family|import/.test(a.action) ? 'families' : 'other';
      kinds[k] = (kinds[k] || 0) + 1;
    }
    return { changes: S().v - exp.v, kinds };
  }

  // ================================================================ the API
  return {
    /** First load of the demo: keep the starting layout as a template, like a coordinator would. */
    seedTemplates() {
      const st = S();
      const data = st.stations.map((s) => { const sp = stationSpec(s); return { ...sp, id: undefined, times: sp.times.map((t) => ({ offset: dayDiff(t.day, st.season.eventDay), start: t.start, end: t.end, kind: t.kind, needed: t.needed, flexible: t.flexible })) }; });
      st.templates.push({ id: nid(), kind: 'stations', name: 'MAD 2027 starting layout', savedAt: '2027-01-10T19:00:00-08:00', by: 'MAD Coordinator (demo)', eventDay: st.season.eventDay, data });
    },
    // ---------------------------------------------------------------- sign-ins
    recordSignIn(userId) {
      const st = S();
      const u = st.users.find((x) => x.id === userId);
      if (!u) return;
      st.signins.unshift({ id: nid(), userId, email: u.email, at: new Date(now()).toISOString(), kind: 'sign_in', page: '' });
      u.lastLoginAt = new Date(now()).toISOString();
      st.signins.length = Math.min(st.signins.length, 600);
    },
    recordView(page) {
      const u = viewer();
      if (!u) return;
      const key = `${u.id}|${page}`;
      if (Date.now() - (lastView.get(key) || 0) < 10 * 60e3) return;
      lastView.set(key, Date.now());
      S().signins.unshift({ id: nid(), userId: u.id, email: u.email, at: new Date(now()).toISOString(), kind: 'view', page });
      commit(false);
    },
    /** "I've seen our shifts": one check-off per parent email, so one parent can't sign off for both. */
    async acknowledge() {
      const u = viewer();
      if (!u?.familyId) throw new ApiError('NO_FAMILY', 'Only parents check off their shifts.');
      S().acks[u.id] = new Date(now()).toISOString();
      if (S().ackResets) delete S().ackResets[u.id];
      audit('ack_shifts', { details: { email: u.email } });
      commit();
      return { at: S().acks[u.id] };
    },
    async signins() {
      need(...ANY);
      const st = S();
      const lastBy = new Map(), countBy = new Map(), viewBy = new Map();
      for (const e of st.signins) {
        if (e.kind === 'sign_in') { if (!lastBy.has(e.userId)) lastBy.set(e.userId, e.at); countBy.set(e.userId, (countBy.get(e.userId) || 0) + 1); }
        else if (!viewBy.has(e.userId)) viewBy.set(e.userId, e.at);
      }
      const families = st.families.map((f) => ({
        id: f.id, displayName: f.displayName, icon: f.icon, child: f.child,
        parents: f.parents.map((p) => {
          const u = st.users.find((x) => x.email.toLowerCase() === p.email.toLowerCase());
          return { name: p.name, email: p.email, phone: p.phone, userId: u?.id, lastSignIn: lastBy.get(u?.id) || null, signIns: countBy.get(u?.id) || 0, lastView: viewBy.get(u?.id) || null, ackAt: st.acks[u?.id] || null, resetAt: (!st.acks[u?.id] && st.ackResets?.[u?.id]?.at) || null };
        }),
      }));
      const users = new Map(st.users.map((u) => [u.id, u]));
      const log = st.signins.slice(0, 80).map((e) => {
        const u = users.get(e.userId);
        return { ...e, name: u?.name || e.email, role: u?.role, family: u?.familyId ? famName(u.familyId) : null, icon: u?.familyId ? st.families.find((f) => f.id === u.familyId)?.icon : '🧭' };
      });
      return clone({ families, log });
    },

    // ---------------------------------------------------------------- reminders (after a lock override)
    addReminder(familyId, text) {
      S().reminders.unshift({ id: nid(), familyId, text, createdAt: new Date(now()).toISOString(), doneAt: null, by: viewer()?.id });
    },
    async reminders() {
      need(...ANY);
      const st = S();
      return clone(st.reminders.slice(0, 40).map((r) => {
        const f = st.families.find((x) => x.id === r.familyId);
        return { ...r, family: f ? { displayName: f.displayName, icon: f.icon, parents: f.parents } : null };
      }));
    },
    async setReminderDone(id, done) {
      need(...ANY);
      const r = S().reminders.find((x) => x.id === id);
      if (r) { r.doneAt = done ? new Date(now()).toISOString() : null; commit(); }
    },

    // ---------------------------------------------------------------- dashboard
    async dashboard() {
      need(...ANY);
      const st = S();
      const famEmails = new Set(st.families.flatMap((f) => f.parents.map((p) => p.email.toLowerCase())));
      const parentUsers = st.users.filter((u) => famEmails.has(u.email.toLowerCase()));
      const signedIn = new Set(st.signins.filter((e) => e.kind === 'sign_in').map((e) => e.userId));
      const ix = indexState(st);
      const filled = new Set(st.cards.filter((c) => c.slotId != null).map((c) => c.slotId));
      return {
        families: st.families.length,
        parents: parentUsers.length,
        signedIn: parentUsers.filter((u) => signedIn.has(u.id)).length,
        acked: parentUsers.filter((u) => st.acks[u.id]).length,
        familiesAllAcked: st.families.filter((f) => f.parents.length && f.parents.every((p) => { const u = parentUsers.find((x) => x.email === p.email); return u && st.acks[u.id]; })).length,
        stations: st.stations.length,
        spots: st.slots.length,
        openSpots: st.slots.filter((s) => !filled.has(s.id)).length,
        lockedOpen: st.slots.filter((s) => !filled.has(s.id) && inLockWindow(ix.shift.get(s.shiftId), now(), st.settings)).length,
        trayCards: st.cards.filter((c) => c.slotId == null).length,
        pendingTrades: st.trades.filter((t) => t.status === 'pending').length,
        reminders: st.reminders.filter((r) => !r.doneAt).length,
        lastExport: (st.exports || [])[0] ? { serial: st.exports[0].serial, at: st.exports[0].at, ...behindSummary(st.exports[0]) } : null,
        role: role(),
      };
    },
    async activity(limit = 60) {
      need(...ANY);
      const st = S();
      const users = new Map(st.users.map((u) => [u.id, u]));
      return clone(st.audit.slice(0, limit).map((a) => ({ ...a, who: users.get(a.userId)?.name || (a.userId ? 'Someone (removed)' : 'System') })));
    },

    // ---------------------------------------------------------------- stations
    async layout() {
      need(...ANY);
      const st = S();
      const filled = new Set(st.cards.filter((c) => c.slotId != null).map((c) => c.slotId));
      const stations = st.stations.slice().sort((a, b) => a.sort - b.sort).map((s) => {
        const spec = stationSpec(s);
        const mine = st.slots.filter((x) => x.stationId === s.id);
        return { ...spec, area: s.area, spots: mine.length, filled: mine.filter((x) => filled.has(x.id)).length };
      });
      const shifts = st.shifts.slice().sort((a, b) => Date.parse(a.start) - Date.parse(b.start)).map((s) => ({ id: s.id, label: s.label, type: s.type, day: dayKey(s.start), start: hhmm(s.start), end: hhmm(s.end), when: shiftWhen(s), flexible: !!s.flexible }));
      return clone({ areas: st.areas.slice().sort((a, b) => a.sort - b.sort), stations, shifts, eventDay: st.season.eventDay });
    },
    async addStation(spec) {
      need(...ANY);
      const bad = validStation(spec);
      if (bad) throw new ApiError('INVALID', bad, 422);
      if (S().stations.some((s) => s.name.toLowerCase() === norm(spec.name).toLowerCase() && areaByName(spec.location)?.id === s.area)) {
        throw new ApiError('DUP', `There’s already a station called “${norm(spec.name)}” in ${norm(spec.location)}.`, 422);
      }
      const undo = undoable('add station');
      const stn = addStationFromSpec(spec);
      const n = spec.times.reduce((a, t) => a + Number(t.needed), 0);
      audit('station_add', { details: { stationId: stn.id, name: stn.name, spots: n } });
      commit();
      return { id: stn.id, undo, message: `Added ${stn.name}: ${n} spot${n === 1 ? '' : 's'} on the board.` };
    },
    async updateStation(id, spec) {
      need(...ANY);
      const stn = S().stations.find((s) => s.id === id);
      if (!stn) throw new ApiError('NOT_FOUND', 'That station is gone. Someone may have deleted it.', 404);
      const bad = validStation(spec);
      if (bad) throw new ApiError('INVALID', bad, 422);
      const undo = undoable('edit station');
      const bumped = applyStationSpec(stn, spec);
      audit('station_edit', { details: { stationId: id, name: stn.name, bumped: bumped.length } });
      commit();
      return { undo, message: bumped.length ? `Saved. ${bumped.length} card${bumped.length === 1 ? '' : 's'} went back to their family’s tray; they’ve been told.` : `Saved ${stn.name}.` };
    },
    /** What deleting or shrinking would do, for the confirm dialog. */
    async stationImpact(id) {
      need(...ANY);
      const st = S();
      const slotIds = new Set(st.slots.filter((s) => s.stationId === id).map((s) => s.id));
      const cards = st.cards.filter((c) => slotIds.has(c.slotId));
      return { spots: slotIds.size, families: [...new Set(cards.map((c) => famName(c.familyId)))] };
    },
    async deleteStation(id) {
      need(...FULL);
      const stn = S().stations.find((s) => s.id === id);
      if (!stn) throw new ApiError('NOT_FOUND', 'That station is already gone.', 404);
      const undo = undoable('delete station');
      const bumped = removeStation(stn, `${stn.name} was removed from the board.`);
      audit('station_delete', { details: { stationId: id, name: stn.name, bumped: bumped.length } });
      commit();
      return { undo, message: `Deleted ${stn.name}.${bumped.length ? ` ${bumped.length} card${bumped.length === 1 ? '' : 's'} went back to trays.` : ''}` };
    },

    // ---------------------------------------------------------------- families
    async families() {
      need(...ANY);
      const st = S();
      const signedIn = new Set(st.signins.filter((e) => e.kind === 'sign_in').map((e) => e.userId));
      return clone(st.families.slice().sort((a, b) => a.displayName.localeCompare(b.displayName)).map((f) => {
        const cards = st.cards.filter((c) => c.familyId === f.id);
        return { ...famRecord(f), placed: cards.filter((c) => c.slotId != null).length, cards: cards.length,
          parents: f.parents.map((p) => { const u = st.users.find((x) => x.email === p.email); return { ...p, signedIn: !!u && signedIn.has(u.id), acked: !!u && !!st.acks[u.id], role: u?.role }; }) };
      }));
    },
    async addFamily(rec) {
      need(...ANY);
      const bad = validFamily(rec);
      if (bad) throw new ApiError('INVALID', bad, 422);
      const undo = undoable('add family');
      const f = addFamilyFromRecord(rec);
      audit('family_add', { details: { familyId: f.id, name: f.displayName } });
      commit();
      return { id: f.id, undo, message: `Added the ${f.displayName} with ${f.shiftsOwed} card${f.shiftsOwed === 1 ? '' : 's'} in their tray.` };
    },
    async updateFamily(id, rec) {
      need(...ANY);
      const f = S().families.find((x) => x.id === id);
      if (!f) throw new ApiError('NOT_FOUND', 'That family is gone. Someone may have deleted it.', 404);
      const bad = validFamily(rec, id);
      if (bad) throw new ApiError('INVALID', bad, 422);
      const undo = undoable('edit family');
      applyFamilyRecord(f, rec);
      audit('family_edit', { details: { familyId: id, name: f.displayName } });
      commit();
      return { undo, message: `Saved the ${f.displayName}.` };
    },
    async deleteFamily(id) {
      need(...FULL);
      const f = S().families.find((x) => x.id === id);
      if (!f) throw new ApiError('NOT_FOUND', 'That family is already gone.', 404);
      if (S().users.some((u) => u.familyId === id && u.id === viewer()?.id)) throw new ApiError('SELF', 'That’s your own family. Ask another coordinator to remove it.');
      const undo = undoable('delete family');
      const n = removeFamily(f);
      audit('family_delete', { details: { familyId: id, name: f.displayName, cards: n } });
      commit();
      return { undo, message: `Removed the ${f.displayName}.${n ? ` Their ${n} spot${n === 1 ? '' : 's'} on the board ${n === 1 ? 'is' : 'are'} open now.` : ''}` };
    },

    // ---------------------------------------------------------------- undo
    async undo(token) {
      if (typeof token === 'string' && token.startsWith('import:')) return recover(token);
      need(...ANY);
      const u = undos.get(token);
      if (!u) throw new ApiError('GONE', 'That can’t be undone any more.');
      if (S().v !== u.v + 1) throw new ApiError('STALE', 'Something else changed since, so this can’t be undone safely. Fix it by hand instead.');
      undos.delete(token);
      ctx.replace(JSON.parse(u.snapshot));
      audit('undo', { details: { what: u.label } });
      commit();
      return { message: 'Undone.' };
    },

    // ---------------------------------------------------------------- templates
    async templates() {
      need(...ANY);
      return clone(S().templates.map(({ data, ...t }) => ({ ...t, count: data.length })));
    },
    async saveTemplate(kind, name) {
      need(...ANY);
      const st = S();
      if (!norm(name)) throw new ApiError('INVALID', 'Give the template a name, like “MAD 2027 layout”.', 422);
      let data;
      if (kind === 'stations') {
        data = st.stations.map((s) => { const sp = stationSpec(s); return { ...sp, id: undefined, times: sp.times.map((t) => ({ offset: dayDiff(t.day, st.season.eventDay), start: t.start, end: t.end, kind: t.kind, needed: t.needed, flexible: t.flexible })) }; });
      } else if (kind === 'families') {
        data = st.families.map((f) => ({ ...famRecord(f), id: undefined, owed: '0' }));
      } else throw new ApiError('INVALID', 'Unknown template kind.', 422);
      const t = { id: nid(), kind, name: norm(name).slice(0, 80), savedAt: new Date(now()).toISOString(), by: viewer()?.name, eventDay: st.season.eventDay, data };
      st.templates.unshift(t);
      audit('template_save', { details: { kind, name: t.name, count: data.length } });
      commit();
      return { message: `Saved “${t.name}” (${data.length} ${kind === 'stations' ? 'stations' : 'families'}).` };
    },
    async deleteTemplate(id) {
      need(...FULL);
      const st = S();
      const t = st.templates.find((x) => x.id === id);
      if (!t) return { message: 'Already gone.' };
      st.templates = st.templates.filter((x) => x !== t);
      audit('template_delete', { details: { name: t.name } });
      commit();
      return { message: `Deleted the template “${t.name}”.` };
    },
    /** Stations: mode 'add' (skip ones already there) or 'replace' (everything off the board first). Families: add missing ones. */
    async applyTemplate(id, { mode = 'add', eventDay } = {}) {
      need(...FULL);
      const st = S();
      const t = st.templates.find((x) => x.id === id);
      if (!t) throw new ApiError('NOT_FOUND', 'That template is gone.', 404);
      const undo = undoable('apply template');
      let added = 0, skipped = 0, bumped = 0;
      if (t.kind === 'stations') {
        const day0 = /^\d{4}-\d{2}-\d{2}$/.test(eventDay || '') ? eventDay : st.season.eventDay;
        if (mode === 'replace') for (const s of st.stations.slice()) bumped += removeStation(s, 'The coordinator replaced the station layout.').length;
        st.season.eventDay = day0;
        for (const sp of t.data) {
          if (st.stations.some((s) => s.name === sp.name && areaByName(sp.location)?.id === s.area)) { skipped++; continue; }
          addStationFromSpec({ ...sp, times: sp.times.map((x) => ({ ...x, day: addDays(day0, x.offset) })) });
          added++;
        }
      } else {
        for (const rec of t.data) {
          if (validFamily(rec)) { skipped++; continue; }
          addFamilyFromRecord(rec);
          added++;
        }
      }
      audit('template_apply', { details: { name: t.name, mode, added, skipped, bumped } });
      commit();
      return { undo, message: `Applied “${t.name}”: ${added} added${skipped ? `, ${skipped} already there or incomplete` : ''}${bumped ? `, ${bumped} cards back to trays` : ''}.` };
    },

    // ---------------------------------------------------------------- team (root only)
    async team() {
      need(...ANY);
      const st = S();
      return clone({
        owner: OWNER_EMAIL,
        members: st.users.filter((u) => ['admin', 'coadmin'].includes(u.role)).map((u) => ({ id: u.id, email: u.email, name: u.name, role: u.role, family: u.familyId ? famName(u.familyId) : null })),
        canEdit: role() === 'owner',
      });
    },
    async setRole(email, newRole, reason = '') {
      need('owner');
      const st = S();
      const e = norm(email).toLowerCase();
      if (!EMAIL_RE.test(e)) throw new ApiError('INVALID', 'That doesn’t look like an email address.', 422);
      if (e === OWNER_EMAIL) throw new ApiError('ROOT', `${OWNER_EMAIL} is the root account. It can’t be changed or removed.`);
      if (!['admin', 'coadmin', 'parent'].includes(newRole)) throw new ApiError('INVALID', 'Unknown role.', 422);
      const why = norm(reason);
      if (why.length < 4) throw new ApiError('REASON', 'Say in a few words why you’re using Root. It goes in the Activity log and is emailed to admin@ and president@.', 422);
      let u = st.users.find((x) => x.email.toLowerCase() === e);
      if (!u && newRole === 'parent') throw new ApiError('NOT_FOUND', 'That email has no role to remove.', 404);
      const notes = [];
      if (newRole === 'admin') {
        for (const other of st.users.filter((x) => x.role === 'admin' && x.email.toLowerCase() !== e)) { other.role = other.familyId ? 'parent' : 'gone'; notes.push(`${other.email} is no longer the admin.`); }
        st.users = st.users.filter((x) => x.role !== 'gone');
      }
      if (!u) { u = { id: nid(), familyId: null, email: e, name: e.split('@')[0], phone: '', role: newRole }; st.users.push(u); }
      const before = u.role;
      if (newRole === 'parent' && !u.familyId) st.users = st.users.filter((x) => x !== u);
      else u.role = newRole;
      audit('role_change', { details: { email: e, from: before, to: newRole, reason: why.slice(0, 300) } });
      commit();
      const mail = ` Logged with your reason. On the live site this is emailed to ${ROOT_WATCHERS.join(' and ')}; the demo sends nothing.`;
      return { message: (newRole === 'parent' ? `${e} is no longer ${ROLE_LABEL[before].toLowerCase()}.` : `${e} is now ${ROLE_LABEL[newRole].toLowerCase()}. ${notes.join(' ')}`.trim()) + mail };
    },

    // ---------------------------------------------------------------- draft re-run (T1.10)
    /** The last published draft, and what a re-run would throw away. */
    async draftInfo() {
      need(...FULL);
      const st = S();
      const since = st.draft?.publishedAt || '';
      const famMoves = st.audit.filter((a) => ['move', 'trade_accept'].includes(a.action) && a.at > since).length;
      const lockedNow = st.shifts.filter((sh) => sh.type !== 'extra' && inLockWindow(sh, now(), st.settings));
      return clone({
        draft: st.draft ? { seed: st.draft.seed, publishedAt: st.draft.publishedAt, summary: st.draft.summary } : null,
        families: st.families.filter((f) => f.shiftsOwed > 0 && f.active !== false).length,
        forms: st.families.filter((f) => Object.keys(st.preferences[f.id] || {}).length).length,
        famMoves, pendingTrades: st.trades.filter((t) => t.status === 'pending').length,
        locked: lockedNow.length ? shiftWhen(lockedNow.sort((a, b) => a.start.localeCompare(b.start))[0]) : null,
      });
    },
    /** Run the draft on the current families, preferences and stations without changing anything. */
    async draftPreview(seed) {
      need(...FULL);
      return clone(draftRun(seed).view);
    },
    /** Replace the board with the draft for this seed. Cards on coordinator-only stations stay put. */
    async draftPublish(seed) {
      need(...FULL);
      const st = S();
      const { result, view } = draftRun(seed);
      if (view.locked) throw new ApiError('LOCKED', `Shifts are already locking (${view.locked}). Re-running now would move locked cards; move them by hand on the board instead.`, 409);
      if (!result.assignments.length) throw new ApiError('EMPTY', 'There’s nothing to place: add families and stations first.', 409);
      const undo = undoable(`draft seed ${result.seed}`);
      const keep = new Set(result.prePlacedCardIds);
      const moving = st.cards.filter((c) => !keep.has(c.id));
      closeTrades(moving.map((c) => c.id), 'the coordinator re-ran the draft.');
      const before = new Map(st.families.map((f) => [f.id, placedShifts(st, f.id)]));
      const byFam = new Map();
      for (const a of result.assignments) if (a.source !== 'admin') (byFam.get(a.familyId) || byFam.set(a.familyId, []).get(a.familyId)).push(a.slotId);
      for (const f of st.families) {
        const mine = moving.filter((c) => c.familyId === f.id);
        const slots = byFam.get(f.id) || [];
        while (mine.length < slots.length) { const c = { id: nid(), familyId: f.id, slotId: null, openToTrade: false, tradeNote: '', source: 'draft', version: 0 }; st.cards.push(c); mine.push(c); }
        mine.forEach((c, i) => { c.slotId = slots[i] ?? null; c.openToTrade = false; c.tradeNote = ''; c.source = slots[i] ? 'draft' : 'admin'; c.version++; });
      }
      let changed = 0;
      for (const f of st.families) {
        if (before.get(f.id) === placedShifts(st, f.id)) continue;
        changed++;
        notify(f.id, 'admin_moved', 'The coordinator re-ran the automatic placement. Your shifts changed: check them and tick “I’ve seen our shifts” again.');
      }
      st.draft = { seed: result.seed, summary: result.summary, publishedAt: new Date(now()).toISOString() };
      audit('publish', { details: { seed: result.seed, rerun: true, changed, ...result.summary } });
      commit();
      return { undo, message: `Published the draft with seed ${result.seed}. ${changed} ${changed === 1 ? 'family’s' : 'families’'} shifts changed; they’ll need to check them off again.` };
    },

    // ---------------------------------------------------------------- end-of-year housekeeping (T1.16, root only)
    /** What each reset clears and keeps, plus whether an archive was downloaded. */
    async seasonInfo() {
      need('owner');
      const st = S();
      const c = st.committee || { roles: [], jobs: [] };
      return clone({
        year: st.season.year, eventDay: st.season.eventDay, nextEventDay: plusWeeks(st.season.eventDay, 52),
        counts: { families: st.families.length, cards: st.cards.length, placed: st.cards.filter((x) => x.slotId != null).length,
          accounts: st.users.filter((u) => u.role !== 'owner').length, stations: st.stations.length, templates: st.templates.length,
          jobs: c.jobs.length, roles: c.roles.length, activity: st.audit.length },
        lastArchive: st.exports.find((e) => e.archive) ? { serial: st.exports.find((e) => e.archive).serial, at: st.exports.find((e) => e.archive).at } : null,
        pastSeasons: st.pastSeasons || [],
      });
    },
    /**
     * kind 'fresh': clear families, cards, accounts, sign-ins, trades and this year's Activity; keep the
     * station layout (moved 52 weeks on, same weekday), station templates and the committee job list
     * (dates a year on, names and progress cleared). kind 'wipe': all of that plus stations, templates and
     * the committee board. Root always survives. Needs the archive serial from this visit, the typed
     * phrase and a reason (T1.19).
     */
    async seasonReset({ kind, phrase, reason, archiveSerial } = {}) {
      need('owner');
      const st = S();
      const WANT = { fresh: 'START FRESH', wipe: 'ERASE EVERYTHING' };
      if (!WANT[kind]) throw new ApiError('INVALID', 'Unknown reset.', 422);
      const arch = st.exports.find((e) => e.archive);
      if (!archiveSerial || !arch || arch.serial !== archiveSerial) throw new ApiError('ARCHIVE', 'Download this year’s archive first, open it, and tick the box.', 409);
      if (norm(phrase) !== WANT[kind]) throw new ApiError('PHRASE', `Type ${WANT[kind]} in capitals to confirm.`, 422);
      const why = norm(reason);
      if (why.length < 4) throw new ApiError('REASON', 'Say in a few words why you’re using Root. It goes in the Activity log and is emailed to admin@ and president@.', 422);

      const year = st.season.year;
      const ix = indexState(st);
      const summary = {
        year, eventDay: st.season.eventDay, kind, resetAt: new Date(now()).toISOString(), archive: arch.serial,
        families: st.families.length, shiftsOwed: st.cards.length, shiftsFilled: st.cards.filter((c) => c.slotId != null && ix.slot.get(c.slotId)).length,
        trades: st.audit.filter((a) => a.action === 'trade_accept').length, checkIns: Object.keys(st.checkins || {}).length,
      };
      const root = st.users.find((u) => u.role === 'owner');
      // People and this year's records.
      st.families = []; st.users = [root]; st.cards = []; st.preferences = {}; st.trades = []; st.notifications = [];
      st.signins = []; st.acks = {}; st.ackResets = {}; st.reminders = []; st.exports = [];
      st.checkins = {}; st.shortReports = []; st.noShows = []; st.audit = [];
      st.draft = null; st.recoveryVersion = null; st.recoveries = []; st.imports = []; st.placeSigs = {};
      st.demo.viewerUserId = root.id;
      if (kind === 'wipe') {
        st.stations = []; st.slots = []; st.shifts = []; st.templates = [];
        st.committee = { roles: [], jobs: [], viewers: [] };
      } else {
        for (const sh of st.shifts) { sh.start = plusWeeks(sh.start, 52); sh.end = plusWeeks(sh.end, 52); sh.locked = false; }
        for (const t of st.templates) if (t.eventDay) t.eventDay = plusWeeks(t.eventDay, 52);
        const c = st.committee || { roles: [], jobs: [], viewers: [] };
        for (const r of c.roles) r.familyIds = [];
        for (const j of c.jobs) Object.assign(j, { ownerFamilyIds: [], status: 'todo', state: '', next: '', outcome: '', notes: '', due: j.due ? plusYear(j.due) : j.due,
          todos: (j.todos || []).map((t) => ({ ...t, done: false })), updatedAt: new Date(now()).toISOString(), updatedBy: null, history: [] });
        c.viewers = [];
        st.committee = c;
      }
      st.season = { year: year + 1, eventDay: kind === 'wipe' ? `${year + 1}-${st.season.eventDay.slice(5)}` : plusWeeks(st.season.eventDay, 52) };
      st.pastSeasons = [summary, ...(st.pastSeasons || [])].slice(0, 20);
      audit(kind === 'wipe' ? 'season_wipe' : 'season_fresh', { details: { year: year + 1, archive: arch.serial, reason: why.slice(0, 300), families: summary.families, shiftsFilled: summary.shiftsFilled } });
      commit();
      const mail = ` On the live site this is emailed to ${ROOT_WATCHERS.join(' and ')}; the demo sends nothing.`;
      return { message: (kind === 'wipe' ? `Everything is erased. ${year + 1} starts from zero.` : `Started fresh for ${year + 1}. Next: pick the admin on Team, then import the new family list.`) + mail };
    },

    // ---------------------------------------------------------------- spreadsheet export / import
    /** Everything for the workbook. Each export gets a serial; the site remembers what it sent. */
    async exportData({ archive = false } = {}) {
      need(...ANY);
      if (archive) need('owner');
      const st = S();
      let serial;
      do serial = `MAD-${[0, 1].map(() => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => SERIAL_ABC[b % SERIAL_ABC.length]).join('')).join('-')}`;
      while (exportById(serial));
      const at = new Date(now()).toISOString();
      st.exports.unshift({ serial, at, v: st.v + 1, by: viewer()?.name, snapshot: snapshotNow(), ...(archive ? { archive: true } : {}) });
      st.exports.length = Math.min(st.exports.length, 12);
      if (st.recoveryVersion === st.v) st.recoveryVersion++;
      audit(archive ? 'archive' : 'export', { details: { serial } });
      commit();
      const ix = indexState(st);
      const signedIn = new Map();
      for (const e of st.signins) if (e.kind === 'sign_in' && !signedIn.has(e.userId)) signedIn.set(e.userId, e.at);
      const fams = st.families.slice().sort((a, b) => a.displayName.localeCompare(b.displayName));
      return clone({
        serial, at, by: viewer()?.name, eventDay: st.season.eventDay, v: st.v,
        families: fams.map((f) => {
          const cards = st.cards.filter((c) => c.familyId === f.id);
          return { ...famRecord(f), placed: cards.filter((c) => c.slotId != null).length };
        }),
        stations: st.stations.slice().sort((a, b) => a.sort - b.sort).map(stationSpec),
        board: st.slots.map((sl) => {
          const sh = ix.shift.get(sl.shiftId), stn = ix.station.get(sl.stationId), card = st.cards.find((c) => c.slotId === sl.id);
          const f = card ? ix.family.get(card.familyId) : null;
          return { day: dayKey(sh.start), start: hhmm(sh.start), end: hhmm(sh.end), location: st.areas.find((a) => a.id === stn.area)?.name, station: stn.name, spot: sl.position,
            family: f?.displayName || '', child: f?.child || '', parents: f ? f.parents.map((p) => p.name).join(' & ') : '', phones: f ? f.parents.map((p) => p.phone).join(', ') : '', emails: f ? f.parents.map((p) => p.email).join(', ') : '' };
        }).sort((a, b) => (a.day + a.start + a.location + a.station).localeCompare(b.day + b.start + b.location + b.station) || a.spot - b.spot),
        signins: fams.flatMap((f) => f.parents.map((p) => {
          const u = st.users.find((x) => x.email === p.email);
          return { family: f.displayName, parent: p.name, email: p.email, lastSignIn: signedIn.get(u?.id) || '', ackAt: st.acks[u?.id] || '' };
        })),
      });
    },
    async importHistory() {
      need(...ANY);
      return clone((S().imports || []).map(e => ({ ...e, canRestore: FULL.includes(role()) && canRestore(e.id) })));
    },
    async restoreImport(id) { return recover(id); },
    async exports() {
      need(...ANY);
      return clone(S().exports.map((e) => ({ serial: e.serial, at: e.at, by: e.by, ...behindSummary(e) })));
    },
    /**
     * Compare an uploaded sheet with the site. families: [record] or null; stations: [spec] or null.
     * With a known serial it's a three-way compare (sheet vs. export vs. now), so edits made on the
     * site after the export aren't undone by an old sheet.
     */
    async planImport({ serial = null, file = 'Spreadsheet', families = null, stations = null }) {
      need(...FULL);
      const st = S();
      const exp = serial ? exportById(serial) : null;
      const items = [];
      const key = () => `i${items.length + 1}`;
      if (families) {
        const seen = new Set();
        const byEmail = (e) => st.families.find((f) => f.parents.some((p) => p.email.toLowerCase() === e));
        for (const raw of families) {
          const rec = famFlat(raw);
          const id = Number(raw.id) || null;
          let cur = id ? st.families.find((f) => f.id === id) : null;
          if (!cur && !id) cur = byEmail(rec.p1email) || (rec.p2email && byEmail(rec.p2email)) || null;
          const base = exp && cur ? exp.snapshot.families[cur.id] : null;
          if (id && !cur) {
            const wasThere = exp?.snapshot.families[id];
            items.push({ key: key(), kind: 'family', op: 'conflict', label: rec.name, note: wasThere ? 'Deleted on the site after this sheet was exported. Tick to add it back.' : 'Has a Site ID this site doesn’t know. Tick to add it as a new family.', record: rec, checked: false });
            continue;
          }
          if (cur) {
            if (seen.has(cur.id)) { items.push({ key: key(), kind: 'family', op: 'problem', label: rec.name, note: `This family appears twice in the sheet. Only the first row is used.` }); continue; }
            seen.add(cur.id);
            const { changes, conflicts } = diff(rec, base, famFlat(famRecord(cur)));
            if (!Object.keys(changes).length && !Object.keys(conflicts).length) continue;
            const merged = { ...famFlat(famRecord(cur)), ...Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.to])) };
            const bad = validFamily(merged, cur.id);
            items.push({ key: key(), kind: 'family', op: Object.keys(conflicts).length ? 'conflict' : 'update', id: cur.id, label: cur.displayName, changes, conflicts, problem: bad, checked: !bad });
          } else {
            const bad = validFamily(rec);
            items.push({ key: key(), kind: 'family', op: bad ? 'problem' : 'add', label: rec.name || '(no name)', note: bad, record: rec, checked: !bad });
          }
        }
        if (exp) {
          for (const fid of Object.keys(exp.snapshot.families)) {
            const f = st.families.find((x) => x.id === Number(fid));
            if (f && !seen.has(f.id) && !families.some((r) => Number(r.id) === f.id)) {
              items.push({ key: key(), kind: 'family', op: 'remove', id: f.id, label: f.displayName, note: 'Not in the sheet any more. Tick to remove this family from the site.', checked: false });
            }
          }
        }
      }
      if (stations) {
        const seen = new Set();
        for (const spec of stations) {
          const sheet = stationFlat(spec);
          const id = Number(spec.id) || null;
          let cur = id ? st.stations.find((s) => s.id === id) : null;
          if (!cur && !id) cur = st.stations.find((s) => s.name.toLowerCase() === sheet.name.toLowerCase() && areaByName(sheet.location)?.id === s.area) || null;
          if (id && !cur) {
            items.push({ key: key(), kind: 'station', op: 'conflict', label: sheet.name, note: exp?.snapshot.stations[id] ? 'Deleted on the site after this sheet was exported. Tick to add it back.' : 'Has a Site ID this site doesn’t know. Tick to add it as a new station.', spec, checked: false });
            continue;
          }
          if (cur) {
            seen.add(cur.id);
            const base = exp ? exp.snapshot.stations[cur.id] : null;
            const { changes, conflicts } = diff(sheet, base, stationFlat(stationSpec(cur)));
            if (!Object.keys(changes).length && !Object.keys(conflicts).length) continue;
            items.push({ key: key(), kind: 'station', op: Object.keys(conflicts).length ? 'conflict' : 'update', id: cur.id, label: cur.name, changes, conflicts, checked: true });
          } else {
            const bad = validStation(spec);
            items.push({ key: key(), kind: 'station', op: bad ? 'problem' : 'add', label: sheet.name || '(no name)', note: bad, spec, checked: !bad });
          }
        }
        if (exp) {
          for (const sid of Object.keys(exp.snapshot.stations)) {
            const s = st.stations.find((x) => x.id === Number(sid));
            if (s && !seen.has(s.id)) items.push({ key: key(), kind: 'station', op: 'remove', id: s.id, label: s.name, note: 'Not in the sheet any more. Tick to remove it (cards on it go back to trays).', checked: false });
          }
        }
      }
      const planId = `p${nid()}`;
      plans.set(planId, { items, v: st.v, serial, file: String(file).slice(0, 255) });
      const meta = exp
        ? { known: true, serial, exportedAt: exp.at, by: exp.by, ...behindSummary(exp) }
        : { known: false, serial };
      return clone({ planId, meta, items });
    },
    /** decisions: { [itemKey]: { apply: bool, take: { field: 'sheet'|'site' } } } */
    async applyImport(planId, decisions) {
      need(...FULL);
      ctx.checkSaved?.();
      const previous = S();
      const plan = plans.get(planId);
      if (!plan) throw new ApiError('GONE', 'That import preview expired. Upload the file again.');
      if (plan.v !== previous.v) throw new ApiError('STALE', 'The site changed while you were looking at the preview. Upload the file again to see a fresh comparison.');
      const undo = 'import:' + crypto.randomUUID();
      const at = new Date().toISOString(), by = viewer().name;
      const before = Object.fromEntries(restoreKeys.map(k => [k, previous[k]]));
      // Isolate row edits. One localStorage write saves the draft and its recovery point together.
      const st = clone(previous);
      ctx.replace(st);
      try {
        const done = { added: 0, updated: 0, removed: 0, skipped: 0, errors: [] };
        for (const it of plan.items) {
          const d = decisions[it.key];
          if (!d?.apply || it.op === 'problem') { done.skipped++; continue; }
          try {
            if (it.kind === 'family') {
              if (it.op === 'remove') { const f = st.families.find((x) => x.id === it.id); if (f) { removeFamily(f); done.removed++; } continue; }
              if (it.record) { const bad = validFamily(it.record); if (bad) throw new ApiError('INVALID', bad); addFamilyFromRecord(it.record); done.added++; continue; }
              const f = st.families.find((x) => x.id === it.id);
              const rec = famFlat(famRecord(f));
              for (const [k, v] of Object.entries(it.changes)) rec[k] = v.to;
              for (const [k, v] of Object.entries(it.conflicts)) if (d.take?.[k] === 'sheet') rec[k] = v.sheet;
              const bad = validFamily(rec, f.id);
              if (bad) throw new ApiError('INVALID', bad);
              applyFamilyRecord(f, rec);
              done.updated++;
            } else {
              if (it.op === 'remove') { const s = st.stations.find((x) => x.id === it.id); if (s) { removeStation(s, `${s.name} was removed from the board.`); done.removed++; } continue; }
              if (it.spec) { const bad = validStation(it.spec); if (bad) throw new ApiError('INVALID', bad); addStationFromSpec(it.spec); done.added++; continue; }
              const s = st.stations.find((x) => x.id === it.id);
              const flat = stationFlat(stationSpec(s));
              for (const [k, v] of Object.entries(it.changes)) flat[k] = v.to;
              for (const [k, v] of Object.entries(it.conflicts)) if (d.take?.[k] === 'sheet') flat[k] = v.sheet;
              const spec = flatToSpec(flat, { color: undefined });
              const bad = validStation(spec);
              if (bad) throw new ApiError('INVALID', bad);
              applyStationSpec(s, spec);
              done.updated++;
            }
          } catch (e) { done.errors.push(`${it.label}: ${e.message}`); }
        }
        plans.delete(planId);
        if (!done.added && !done.updated && !done.removed) {
          ctx.replace(previous);
          return { ...done, message: 'No rows were applied. The board has not changed.' };
        }
        const entry = { id: undo, file: plan.file, serial: plan.serial, at, by, added: done.added,
          updated: done.updated, removed: done.removed, skipped: done.skipped, failed: done.errors.length };
        st.imports = [entry, ...(st.imports || [])].slice(0, 20);
        const prior = st.recoveryVersion === st.v ? st.recoveries : [];
        st.recoveries = [{ id: undo, before }, ...prior.slice(0, 2)];
        st.recoveryVersion = st.v + 1;
        audit('import', { details: { ...entry } });
        persistImport(previous);
        undos.clear();
        return { undo, ...done, message: `Imported: ${done.added} added, ${done.updated} updated, ${done.removed} removed, ${done.skipped} left alone.${done.errors.length ? ` ${done.errors.length} couldn’t be applied.` : ''}` };
      } catch (error) {
        ctx.replace(previous);
        throw error;
      }
    },
  };
}
