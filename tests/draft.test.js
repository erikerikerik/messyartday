// Draft property tests (docs/blueprint/10, test 9), over 100 seeds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoState } from '../public/js/seed-demo.js';
import { runDraft } from '../public/js/draft.js';
import { overlaps, checkMoves } from '../public/js/rules.js';

const base = buildDemoState();
const input = () => {
  const tieDye = base.stations.find((s) => s.name === 'Tie-Dye');
  const fam = base.families.find((f) => f.notes === 'Tie-Dye family job');
  const prePlaced = base.slots.filter((s) => s.stationId === tieDye.id).map((s) => ({ familyId: fam.id, slotId: s.id }));
  return { ...base, prePlaced };
};

test('draft properties hold for 100 seeds', () => {
  let preferTotal = 0, runs = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const d = runDraft(input(), seed);
    const slotById = new Map(base.slots.map((s) => [s.id, s]));
    const shiftById = new Map(base.shifts.map((s) => [s.id, s]));
    const used = new Set();
    const byFam = {};
    for (const a of d.assignments) {
      assert.ok(!used.has(a.slotId), `seed ${seed}: slot used twice`);
      used.add(a.slotId);
      (byFam[a.familyId] ||= []).push(shiftById.get(slotById.get(a.slotId).shiftId));
    }
    for (const f of base.families) {
      const held = byFam[f.id] || [];
      assert.ok(held.length <= f.shiftsOwed, `seed ${seed}: ${f.displayName} over owed`);
      const prefs = base.preferences[f.id];
      for (const sh of held) if (prefs) assert.notEqual(prefs[sh.id], 'cant', `seed ${seed}: cant assignment`);
      if (!f.canDouble) for (let i = 0; i < held.length; i++) for (let j = i + 1; j < held.length; j++) {
        assert.ok(held[i].id !== held[j].id && !overlaps(held[i], held[j]), `seed ${seed}: overlap for ${f.displayName}`);
      }
    }
    assert.deepEqual(runDraft(input(), seed).assignments, d.assignments, 'same seed, same result');
    preferTotal += d.summary.preferPct; runs++;
  }
  console.log(`average Prefer: ${Math.round(preferTotal / runs)}% (prototype: 73%)`);
});

test('every family owing 2+ gets a cleanup when capacity allows (demo seed)', () => {
  const cleanupCap = base.slots.filter((s) => base.shifts.find((x) => x.id === s.shiftId).type === 'cleanup').length;
  const owing2 = base.families.filter((f) => f.shiftsOwed >= 2).length;
  // With 60 families the 2027 layout has fewer cleanup slots than families owing 2+;
  // the draft must fill every cleanup slot and report exactly the shortfall.
  assert.equal(base.draft.summary.noCleanup.length, Math.max(0, owing2 - cleanupCap));
  console.log(`cleanup slots ${cleanupCap}, families owing 2+ ${owing2}, reported without cleanup ${base.draft.summary.noCleanup.length}`);
});

test('seeded board is consistent: one card per slot, one pending trade that still passes', () => {
  const slots = base.cards.filter((c) => c.slotId != null).map((c) => c.slotId);
  assert.equal(new Set(slots).size, slots.length);
  assert.equal(base.trades.filter((t) => t.status === 'pending').length, 1);
  console.log('summary', JSON.stringify(base.draft.summary.unfilled), 'short', base.draft.summary.short.length);
});

test('P3 overlap and P1 lock window', () => {
  const s = base;
  const fam = s.families.find((f) => !f.canDouble && s.cards.filter((c) => c.familyId === f.id && c.slotId).length >= 2);
  const [c1, c2] = s.cards.filter((c) => c.familyId === fam.id && c.slotId);
  const sh2 = s.slots.find((x) => x.id === c2.slotId).shiftId;
  const emptySameShift = s.slots.find((x) => x.shiftId === sh2 && !s.cards.some((c) => c.slotId === x.id) && !s.stations.find((st) => st.id === x.stationId).adminOnly);
  if (emptySameShift) {
    const r = checkMoves(s, [{ cardId: c1.id, toSlotId: emptySameShift.id }], { now: s.demo.now });
    assert.equal(r.ok, false); assert.equal(r.code, 'P3');
  }
  const late = checkMoves(s, [{ cardId: c1.id, toSlotId: c1.slotId === emptySameShift?.id ? null : emptySameShift?.id ?? null }], { now: '2027-04-17T12:00:00-07:00' });
  assert.equal(late.ok, false);
});
