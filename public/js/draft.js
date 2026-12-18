// The fair snake draft from docs/blueprint/02-business-rules.md, kept as the
// tested Google Sheets prototype did it: shifts first, then stations.

import { mulberry32, shuffle } from './util.js';
import { overlaps } from './rules.js';

/**
 * @param state  { families, shifts, stations, slots, preferences, settings, prePlaced? }
 *               preferences: { [familyId]: { [shiftId]: 'prefer'|'ok'|'cant' } }
 *               prePlaced:   [{ familyId, slotId }] (admin-only stations, placed by hand first)
 * @param seed   integer; the same seed always gives the same draft
 * @returns { seed, assignments: [{ familyId, slotId, source }], summary }
 */
export function runDraft(state, seed) {
  const rng = mulberry32(seed);
  const s = state.settings;
  const shifts = state.shifts.filter((x) => x.type !== 'extra');
  const shiftById = new Map(shifts.map((x) => [x.id, x]));
  const stationById = new Map(state.stations.map((x) => [x.id, x]));
  const prePlaced = state.prePlaced || [];
  const preSlots = new Set(prePlaced.map((p) => p.slotId));

  // Draftable slots: not admin-only, not pre-placed.
  const openSlots = state.slots.filter((sl) => shiftById.has(sl.shiftId) && !stationById.get(sl.stationId).adminOnly && !preSlots.has(sl.id));
  const total = {}, cap = {};
  for (const sh of shifts) total[sh.id] = cap[sh.id] = 0;
  for (const sl of openSlots) { total[sl.shiftId]++; cap[sl.shiftId]++; }

  const families = state.families.filter((f) => f.shiftsOwed > 0 && f.active !== false);
  const held = {}, need = {}, owed = {}, source = {};
  for (const f of families) { held[f.id] = []; need[f.id] = f.shiftsOwed; owed[f.id] = f.shiftsOwed; }
  for (const p of prePlaced) {
    const sl = state.slots.find((x) => x.id === p.slotId);
    held[p.familyId]?.push(sl.shiftId);
    if (need[p.familyId] != null) need[p.familyId]--;
  }

  const prefs = state.preferences || {};
  const responds = (f) => prefs[f.id] && Object.keys(prefs[f.id]).length > 0;
  const score = (f, sh) => {
    if (!responds(f)) return 1;
    const r = prefs[f.id][sh.id];
    return r === 'prefer' ? 2 : r === 'ok' ? 1 : 0;
  };
  const fits = (f, sh) => cap[sh.id] > 0 && !held[f.id].includes(sh.id)
    && (f.canDouble || held[f.id].every((hid) => !overlaps(shiftById.get(hid), sh)));
  const hasCleanup = (f) => held[f.id].some((hid) => shiftById.get(hid).type === 'cleanup');

  const pick = (f, hardOnly) => {
    let best = null, bestKey = null;
    for (const sh of shifts) {
      if (!fits(f, sh)) continue;
      const sc = score(f, sh);
      if (sc <= 0) continue;
      if (hardOnly && sh.type !== 'cleanup') continue;
      const penalty = !hardOnly && sh.type === 'cleanup' && hasCleanup(f) ? 1.5 : 0;
      const key = [sc - penalty, cap[sh.id] / total[sh.id], rng()];
      if (!bestKey || key[0] > bestKey[0] || (key[0] === bestKey[0] && (key[1] > bestKey[1] || (key[1] === bestKey[1] && key[2] > bestKey[2])))) {
        best = sh; bestKey = key;
      }
    }
    return best;
  };

  const picks = []; // [familyId, shiftId] in draft order
  const give = (f, sh, src) => { held[f.id].push(sh.id); need[f.id]--; cap[sh.id]--; picks.push([f.id, sh.id]); source[`${f.id}:${sh.id}`] = src; };
  const noCleanup = [];

  const runGroup = (group, src) => {
    const order = shuffle(group, rng);
    for (const f of order) {
      if (need[f.id] > 0 && owed[f.id] >= s.cleanup_min_owed && !hasCleanup(f)) {
        const sh = pick(f, true);
        if (sh) give(f, sh, src); else noCleanup.push(f.id);
      }
    }
    const dropped = new Set();
    let active = order.filter((f) => need[f.id] > 0), forward = true;
    while (active.length) {
      for (const f of forward ? active : active.slice().reverse()) {
        if (need[f.id] <= 0) continue;
        const sh = pick(f, false);
        if (sh) give(f, sh, src); else dropped.add(f.id);
      }
      active = order.filter((f) => need[f.id] > 0 && !dropped.has(f.id));
      forward = !forward;
    }
  };
  runGroup(families.filter(responds), 'draft');
  runGroup(families.filter((f) => !responds(f)), 'draft (no form)');

  // Stations inside each shift: min_people >= 2 stations first, then the emptiest.
  const freeByShift = {};
  for (const sl of openSlots) (freeByShift[sl.shiftId] ||= []).push(sl);
  const assignments = prePlaced.map((p) => ({ familyId: p.familyId, slotId: p.slotId, source: 'admin' }));
  for (const [familyId, shiftId] of picks) {
    const free = freeByShift[shiftId];
    const fam = families.find((f) => f.id === familyId);
    const interest = (fam.stationInterest || '').toLowerCase();
    const countFree = (stId) => free.filter((x) => x.stationId === stId).length;
    const stationIds = [...new Set(free.map((x) => x.stationId))];
    const ranked = stationIds.map((id) => {
      const st = stationById.get(id);
      return { id, k: [interest && interest.includes(st.name.toLowerCase()) ? 1 : 0, (st.minPeople || 1) >= 2 ? 1 : 0, countFree(id), rng()] };
    }).sort((a, b) => b.k[0] - a.k[0] || b.k[1] - a.k[1] || b.k[2] - a.k[2] || b.k[3] - a.k[3]);
    const stId = ranked[0].id;
    const slotIdx = free.findIndex((x) => x.stationId === stId);
    const [slot] = free.splice(slotIdx, 1);
    assignments.push({ familyId, slotId: slot.id, source: source[`${familyId}:${shiftId}`] });
  }

  // Summary for the admin.
  const prefCount = { prefer: 0, ok: 0, noform: 0 };
  for (const [fid, shid] of picks) {
    const f = families.find((x) => x.id === fid);
    if (!responds(f)) prefCount.noform++; else if (prefs[fid][shid] === 'prefer') prefCount.prefer++; else prefCount.ok++;
  }
  const short = families.filter((f) => need[f.id] > 0).map((f) => ({ familyId: f.id, missing: need[f.id] }));
  const unfilled = shifts.map((sh) => ({ shiftId: sh.id, code: sh.code, open: cap[sh.id] })).filter((x) => x.open > 0);
  return {
    seed,
    assignments,
    summary: {
      families: families.length,
      assigned: picks.length,
      preferPct: picks.length ? Math.round((100 * prefCount.prefer) / (prefCount.prefer + prefCount.ok || 1)) : 0,
      noForm: prefCount.noform,
      short,
      noCleanup: [...new Set(noCleanup)],
      unfilled,
    },
  };
}
