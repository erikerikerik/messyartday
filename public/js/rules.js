// Business rules from docs/blueprint/02-business-rules.md, ported to JS once.
// The mock adapter uses them as the authority; the real app uses them for
// instant feedback while the PHP server stays the final word.

import { shiftWhen } from './util.js';

export const DEFAULT_SETTINGS = {
  phase: 'board_open',
  assignment_mode: 'draft',
  lock_hours: 72,
  trade_expiry_hours: 72,
  require_cleanup_card: true,
  cleanup_min_owed: 2,
  timezone: 'America/Los_Angeles',
  self_round: 0,
  email_per_hour: 90,
};

/** Lookup maps over a state snapshot. Cheap enough to rebuild per request. */
export function indexState(state) {
  const by = (list) => new Map(list.map((x) => [x.id, x]));
  return {
    state,
    shift: by(state.shifts),
    station: by(state.stations),
    slot: by(state.slots),
    family: by(state.families),
    card: by(state.cards),
    area: by(state.areas),
  };
}

export function overlaps(a, b) {
  if (a.flexible || b.flexible) return false;
  return new Date(a.start) < new Date(b.end) && new Date(b.start) < new Date(a.end);
}

export function inLockWindow(shift, now, settings) {
  if (shift.locked) return true;
  if (shift.flexible) return false;
  const lockStart = new Date(shift.start).getTime() - settings.lock_hours * 3600e3;
  return new Date(now).getTime() >= lockStart;
}

const MSG = {
  P1: 'This shift starts soon, so changes now go through the coordinator. Find a sub and let the Site Coordinator know.',
  P2: (st) => `Only the coordinator assigns people to ${st.name}.`,
  P3_self: (sh, st) => `You already have a shift then: ${shiftWhen(sh)}, ${st.name}.`,
  P3_other: 'They already have a shift then, so they can’t take yours.',
  P4_self: 'Every family with 2 or more shifts keeps one cleanup shift. Trade it for another cleanup shift instead.',
  P4_other: 'That would leave them without a cleanup shift, and every family with 2 or more shifts keeps one.',
  P5: (n) => `You can place ${n} card${n === 1 ? '' : 's'} for now. The next round opens soon.`,
  P6: 'This card has a trade request waiting. Cancel it first.',
  P6_other: 'Their card has its own trade request waiting, so it can’t move right now.',
  P7: 'Someone just took that spot. The board has been refreshed.',
  TRAY: 'Place this card first, then you can trade it.',
  PHASE: 'The board isn’t open for changes right now.',
  NOT_YOURS: 'You can only move your own family’s cards.',
};

/**
 * Check a set of simultaneous moves: [{ cardId, toSlotId }] (toSlotId null = tray).
 * Every family's card set is evaluated AFTER all moves, as the swap check requires.
 * opts: { now, asAdmin, actorFamilyId, exemptTradeId, forCoordinator }
 * forCoordinator: check only the rules that still matter when a coordinator overrides
 * (overlap, cleanup card, one per spot), for the "a parent couldn't do this" warning.
 * Returns { ok: true } or { ok: false, code, message, cardId }.
 */
export function checkMoves(state, moves, opts) {
  const ix = indexState(state);
  const s = state.settings;
  const after = new Map(state.cards.map((c) => [c.id, c.slotId]));
  for (const m of moves) after.set(m.cardId, m.toSlotId);

  // P7: one card per slot after the moves.
  const seen = new Map();
  for (const [cardId, slotId] of after) {
    if (slotId == null) continue;
    if (seen.has(slotId)) {
      const movedHere = moves.find((m) => m.toSlotId === slotId);
      return fail('P7', MSG.P7, movedHere?.cardId);
    }
    seen.set(slotId, cardId);
  }

  for (const m of moves) {
    const card = ix.card.get(m.cardId);
    const mine = opts.actorFamilyId == null || card.familyId === opts.actorFamilyId;
    const fam = ix.family.get(card.familyId);

    if (!opts.asAdmin && !mine && opts.requireOwnership) return fail('NOT_YOURS', MSG.NOT_YOURS, card.id);
    if (!opts.asAdmin && !opts.forCoordinator && s.phase !== 'board_open' && !(s.phase === 'preferences' && s.assignment_mode === 'self_rounds')) {
      return fail('PHASE', MSG.PHASE, card.id);
    }

    const fromShift = card.slotId != null ? ix.shift.get(ix.slot.get(card.slotId).shiftId) : null;
    const toSlot = m.toSlotId != null ? ix.slot.get(m.toSlotId) : null;
    const toShift = toSlot ? ix.shift.get(toSlot.shiftId) : null;
    const toStation = toSlot ? ix.station.get(toSlot.stationId) : null;

    // P1: lock window, on both the target and the card's current shift.
    if (!opts.asAdmin && !opts.forCoordinator && ((toShift && inLockWindow(toShift, opts.now, s)) || (fromShift && inLockWindow(fromShift, opts.now, s)))) {
      return fail('P1', MSG.P1, card.id);
    }
    // P2: admin-only stations.
    if (!opts.asAdmin && !opts.forCoordinator && toStation?.adminOnly) return fail('P2', MSG.P2(toStation), card.id);

    // P3: overlap with the family's other cards, after all moves.
    if (toShift && !fam.canDouble) {
      for (const other of state.cards) {
        if (other.familyId !== fam.id || other.id === card.id) continue;
        const os = after.get(other.id);
        if (os == null) continue;
        const oSlot = ix.slot.get(os);
        const oShift = ix.shift.get(oSlot.shiftId);
        if (oShift.id === toShift.id || overlaps(oShift, toShift)) {
          return fail('P3', mine ? MSG.P3_self(oShift, ix.station.get(oSlot.stationId)) : MSG.P3_other, card.id);
        }
      }
    }

    // P4: keep a cleanup card (only if the family had one before).
    if (s.require_cleanup_card && fam.shiftsOwed >= s.cleanup_min_owed) {
      const isCleanup = (slotId) => slotId != null && ix.shift.get(ix.slot.get(slotId).shiftId).type === 'cleanup';
      const famCards = state.cards.filter((c) => c.familyId === fam.id);
      const before = famCards.filter((c) => isCleanup(c.slotId)).length;
      const afterCount = famCards.filter((c) => isCleanup(after.get(c.id))).length;
      if (before >= 1 && afterCount === 0) return fail('P4', mine ? MSG.P4_self : MSG.P4_other, card.id);
    }

    // P5: self-placement rounds.
    if (!opts.asAdmin && !opts.forCoordinator && s.assignment_mode === 'self_rounds' && card.slotId == null && toSlot) {
      const placed = state.cards.filter((c) => c.familyId === fam.id && after.get(c.id) != null).length;
      if (placed > s.self_round) return fail('P5', MSG.P5(s.self_round), card.id);
    }

    // P6: a card with an outgoing pending request can't move.
    const outgoing = (state.trades || []).find((t) => t.status === 'pending' && t.fromCardId === card.id && t.id !== opts.exemptTradeId);
    if (!opts.asAdmin && outgoing) return fail('P6', mine ? MSG.P6 : MSG.P6_other, card.id);
  }
  return { ok: true };

  function fail(code, message, cardId) {
    return { ok: false, code, message, cardId };
  }
}

/** Placement check for one card into one empty slot (P1–P7). */
export function placementCheck(state, cardId, slotId, opts) {
  return checkMoves(state, [{ cardId, toSlotId: slotId }], opts);
}

/** Swap check: C into D's slot and D into C's slot, at once. */
export function swapCheck(state, cCardId, dCardId, opts) {
  const ix = indexState(state);
  const c = ix.card.get(cCardId), d = ix.card.get(dCardId);
  if (c.slotId == null) return { ok: false, code: 'TRAY', message: MSG.TRAY, cardId: c.id };
  return checkMoves(state, [{ cardId: c.id, toSlotId: d.slotId }, { cardId: d.id, toSlotId: c.slotId }], opts);
}

/**
 * What would happen if card C were dropped on slot S? Mirrors POST /cards/{id}/check-drop.
 * Returns { kind: 'empty'|'locked'|'tradeable'|'blocked', message, occupantCardId }.
 */
export function checkDrop(state, cardId, slotId, opts) {
  const occupant = state.cards.find((c) => c.slotId === slotId);
  const ix = indexState(state);
  if (!occupant) {
    const r = placementCheck(state, cardId, slotId, opts);
    return r.ok ? { kind: 'empty' } : { kind: 'blocked', code: r.code, message: r.message };
  }
  if (occupant.id === cardId) return { kind: 'blocked', code: 'SAME', message: 'That’s already where this card is.' };
  const fam = ix.family.get(occupant.familyId);
  if (occupant.familyId === ix.card.get(cardId).familyId) {
    return { kind: 'blocked', code: 'OWN', message: 'That’s your own card. Pick an empty spot instead.' };
  }
  if (!occupant.openToTrade && !opts.asAdmin) {
    return {
      kind: 'locked', occupantCardId: occupant.id,
      message: `That spot belongs to the ${fam.displayName} and isn’t open to trade. Try an empty spot, or look for cards marked Open to trade.`,
    };
  }
  const r = swapCheck(state, cardId, occupant.id, opts);
  if (!r.ok) return { kind: 'blocked', code: r.code, message: r.message, occupantCardId: occupant.id };
  return { kind: 'tradeable', occupantCardId: occupant.id };
}
