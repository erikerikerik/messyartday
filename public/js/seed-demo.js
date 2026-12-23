// Demo world: the 2027 layout, 60 pretend animal families, draft-placed cards,
// some open-to-trade cards and one waiting trade request. No real ECPC data.

import { AREAS, SHIFTS, STATIONS } from './layout-2027.js';
import { DEFAULT_SETTINGS, swapCheck } from './rules.js';
import { runDraft } from './draft.js';
import { mulberry32, shuffle } from './util.js';

export const OWNER_EMAIL = 'admin@ecpckids.com';
/** Every root action is emailed to both (T1.19, Erik 2026-12-23). The live server sends it; the demo never does. */
export const ROOT_WATCHERS = ['admin@ecpckids.com', 'president@ecpckids.com'];
export const DEMO_SEED = 20270418;

const ANIMALS = [
  ['Otter', '🦦'], ['Fox', '🦊'], ['Bear', '🐻'], ['Panda', '🐼'], ['Koala', '🐨'], ['Tiger', '🐯'],
  ['Lion', '🦁'], ['Frog', '🐸'], ['Penguin', '🐧'], ['Owl', '🦉'], ['Duck', '🦆'], ['Wolf', '🐺'],
  ['Unicorn', '🦄'], ['Bee', '🐝'], ['Butterfly', '🦋'], ['Snail', '🐌'], ['Ladybug', '🐞'], ['Turtle', '🐢'],
  ['Octopus', '🐙'], ['Crab', '🦀'], ['Dolphin', '🐬'], ['Whale', '🐳'], ['Seal', '🦭'], ['Zebra', '🦓'],
  ['Elephant', '🐘'], ['Hippo', '🦛'], ['Giraffe', '🦒'], ['Kangaroo', '🦘'], ['Llama', '🦙'], ['Deer', '🦌'],
  ['Rabbit', '🐰'], ['Hedgehog', '🦔'], ['Badger', '🦡'], ['Beaver', '🦫'], ['Sloth', '🦥'], ['Raccoon', '🦝'],
  ['Flamingo', '🦩'], ['Peacock', '🦚'], ['Parrot', '🦜'], ['Swan', '🦢'], ['Chipmunk', '🐿️'], ['Mouse', '🐭'],
  ['Hamster', '🐹'], ['Monkey', '🐵'], ['Gorilla', '🦍'], ['Camel', '🐪'], ['Bison', '🦬'], ['Goat', '🐐'],
  ['Sheep', '🐑'], ['Horse', '🐴'], ['Pig', '🐷'], ['Cow', '🐮'], ['Chick', '🐥'], ['Lizard', '🦎'],
  ['Dino', '🦖'], ['Shrimp', '🦐'], ['Pufferfish', '🐡'], ['Lobster', '🦞'], ['Skunk', '🦨'], ['Bat', '🦇'],
];
const ADULTS = ['Maya', 'Theo', 'Priya', 'Sam', 'Lena', 'Diego', 'Aisha', 'Ben', 'Rosa', 'Kai', 'Nora', 'Omar',
  'Ivy', 'Jonah', 'Mei', 'Luis', 'Hana', 'Eli', 'Zoe', 'Malik', 'Ana', 'Felix', 'June', 'Ravi', 'Tess', 'Noah',
  'Leah', 'Arjun', 'Cleo', 'Marco', 'Sofia', 'Abe', 'Yara', 'Owen', 'Gia', 'Hugo', 'Esme', 'Tomas', 'Ruth', 'Jae'];
const KIDS = ['Juniper', 'Milo', 'Luna', 'Ezra', 'Pip', 'Wren', 'Otis', 'Iris', 'Bodhi', 'Hazel', 'Remy', 'Ada',
  'Finn', 'Poppy', 'Leo', 'Nova', 'Arlo', 'Mabel', 'Kit', 'Sunny', 'Jasper', 'Olive', 'Rumi', 'Fern', 'Ozzy',
  'Bea', 'Cosmo', 'Lark', 'Indy', 'Clover', 'Tobi', 'Marisol', 'Quinn', 'Dash', 'Elio', 'Saffi', 'Rio', 'Uma',
  'Wylie', 'Zuzu', 'Bram', 'Coco', 'Dov', 'Esa', 'Gus', 'Hollis', 'Inez', 'Jojo', 'Kenji', 'Lulu', 'Moss', 'Nell',
  'Oona', 'Pax', 'Rafa', 'Sage', 'Tula', 'Vida', 'Wim', 'Yuki'];

const TRADE_NOTES = ['Can only do mornings', 'Nap time clash, afternoons are rough', 'Happy to swap for anything Sunday',
  'Would love an Ashbury spot', 'Grandma visiting Friday', 'Prefer something near the kitchen', 'Need to leave by 1',
  'Flexible, just ask!', 'Soccer game that morning', 'Want to be with the Otter family'];

export function buildDemoState() {
  const rng = mulberry32(DEMO_SEED);
  let nextId = 1;
  const id = () => nextId++;

  const areas = AREAS.map((a) => ({ ...a }));
  const shifts = SHIFTS.map((s) => ({ id: id(), ...s, locked: false }));
  const shiftByCode = Object.fromEntries(shifts.map((s) => [s.code, s]));
  const stations = STATIONS.map((st, i) => ({
    id: id(), area: st.area, name: st.name, icon: st.icon, adminOnly: !!st.adminOnly,
    minPeople: st.minPeople || 1, description: st.description || '', sort: i, slotsByCode: st.slots, slotNote: st.slotNote,
  }));
  const slots = [];
  for (const st of stations) {
    for (const [code, n] of Object.entries(st.slotsByCode)) {
      for (let p = 1; p <= n; p++) slots.push({ id: id(), shiftId: shiftByCode[code].id, stationId: st.id, position: p, note: p === 1 && st.slotNote ? st.slotNote : '' });
    }
    delete st.slotsByCode; delete st.slotNote;
  }

  // 60 families: 9 owe 5 (floaters), 27 owe 2 (all-day), 24 owe 1 (standard).
  const owedList = shuffle([...Array(9).fill(5), ...Array(27).fill(2), ...Array(24).fill(1)], rng);
  // The default viewer (Otter, index 0) owes 2, so the demo shows a cleanup card plus a trade.
  const two = owedList.indexOf(2); [owedList[0], owedList[two]] = [owedList[two], owedList[0]];
  const families = [], users = [];
  ANIMALS.forEach(([animal, icon], i) => {
    const n = String(i + 1).padStart(2, '0');
    const twoParents = rng() < 0.7;
    const a1 = ADULTS[Math.floor(rng() * ADULTS.length)];
    let a2 = ADULTS[Math.floor(rng() * ADULTS.length)];
    if (a2 === a1) a2 = ADULTS[(ADULTS.indexOf(a1) + 7) % ADULTS.length];
    const child = KIDS[i % KIDS.length];
    const sessionRoll = rng();
    const fam = {
      id: id(), animal, icon,
      displayName: `${animal} family`,
      child, session: sessionRoll < 0.45 ? 'AM' : sessionRoll < 0.85 ? 'PM' : 'AM/PM',
      shiftsOwed: owedList[i], canDouble: owedList[i] === 5 && twoParents && rng() < 0.5,
      parents: [], notes: '', stationInterest: '', active: true,
    };
    const parents = twoParents ? [a1, a2] : [a1];
    parents.forEach((first, k) => {
      const email = `demo${n}${k ? 'b' : ''}@example.com`;
      const phone = `(510) 555-${String(100 + i * 2 + k).padStart(4, '0')}`;
      fam.parents.push({ name: `${first} ${animal}`, email, phone });
      users.push({ id: id(), familyId: fam.id, email, name: `${first} ${animal}`, phone, role: 'parent' });
    });
    families.push(fam);
  });

  // The coordinator is also a parent in a family (the Owl family in the demo).
  const coordFam = families.find((f) => f.animal === 'Owl');
  users.push({ id: id(), familyId: coordFam.id, email: 'coordinator@example.com', name: 'MAD Coordinator (demo)', phone: '', role: 'admin' });
  // The root account. Hard-baked; above every other account.
  users.push({ id: id(), familyId: null, email: OWNER_EMAIL, name: 'ECPC Admin (root)', phone: '', role: 'owner' });

  // Preferences: 54 answered, 6 didn't.
  const preferences = {};
  const draftable = shifts.filter((s) => s.type !== 'extra');
  for (const f of shuffle(families, rng).slice(0, 54)) {
    preferences[f.id] = {};
    for (const sh of draftable) {
      const r = rng();
      preferences[f.id][sh.id] = r < 0.32 ? 'prefer' : r < 0.82 ? 'ok' : 'cant';
    }
  }

  // Tie-Dye is a family job: the admin places one floater family on both Tie-Dye slots first.
  const tieDye = stations.find((s) => s.name === 'Tie-Dye');
  const tieDyeFam = families.find((f) => f.shiftsOwed === 5 && f.canDouble) || families.find((f) => f.shiftsOwed === 5);
  tieDyeFam.notes = 'Tie-Dye family job';
  const prePlaced = slots.filter((sl) => sl.stationId === tieDye.id).map((sl) => ({ familyId: tieDyeFam.id, slotId: sl.id }));

  const settings = { ...DEFAULT_SETTINGS };
  const draft = runDraft({ families, shifts, stations, slots, preferences, settings, prePlaced }, DEMO_SEED);

  // Cards: one per owed shift; placed by the draft, the rest in the tray.
  const cards = [];
  for (const f of families) {
    const mine = draft.assignments.filter((a) => a.familyId === f.id);
    for (let k = 0; k < f.shiftsOwed; k++) {
      const a = mine[k];
      cards.push({ id: id(), familyId: f.id, slotId: a ? a.slotId : null, openToTrade: false, tradeNote: '', source: a ? (a.source === 'admin' ? 'admin' : 'draft') : 'admin', version: 0 });
    }
  }

  // A co-admin helper (no family of their own in the demo).
  users.push({ id: id(), familyId: null, email: 'helper@example.com', name: 'MAD Helper (demo)', phone: '', role: 'coadmin' });

  // Sign-in history: most parents signed in after the board opened (Mar 1); about half
  // checked off "I've seen our shifts". Each parent email counts on its own.
  const signins = [], acks = {};
  const rng2 = mulberry32(DEMO_SEED + 1); // its own stream, so the board stays exactly as before
  const t0 = Date.parse('2027-03-01T19:30:00-08:00'), t1 = Date.parse('2027-03-15T09:30:00-07:00');
  for (const u of users.filter((x) => x.role === 'parent')) {
    if (u.familyId === families.find((f) => f.animal === 'Otter').id) continue; // the default viewer starts fresh
    if (rng2() < 0.28) continue;
    const visits = 1 + Math.floor(rng2() * 3);
    for (let k = 0; k < visits; k++) {
      const at = new Date(t0 + rng2() * (t1 - t0)).toISOString();
      signins.push({ id: id(), userId: u.id, email: u.email, at, kind: 'sign_in', page: '' });
      signins.push({ id: id(), userId: u.id, email: u.email, at, kind: 'view', page: 'mine' });
    }
    if (rng2() < 0.62) acks[u.id] = new Date(t0 + rng2() * (t1 - t0)).toISOString();
  }
  signins.sort((a, b) => b.at.localeCompare(a.at));

  const state = {
    v: 1, settings, areas, shifts, stations, slots, families, users, cards, preferences,
    trades: [], audit: [], notifications: [],
    signins, acks, reminders: [], templates: [], exports: [],
    season: { year: 2027, eventDay: '2027-04-18' },
    draft: { seed: DEMO_SEED, summary: draft.summary, publishedAt: '2027-03-01T19:00:00-08:00' },
    demo: { viewerUserId: null, now: '2027-03-15T10:00:00-07:00' },
    nextId,
  };

  // ~10 cards open to trade, with notes (never the Tie-Dye family's, never the default viewer's).
  const viewerFam = families.find((f) => f.animal === 'Otter');
  const placed = shuffle(cards.filter((c) => c.slotId != null && c.familyId !== tieDyeFam.id && c.familyId !== viewerFam.id), rng);
  placed.slice(0, 10).forEach((c, i) => { c.openToTrade = true; c.tradeNote = TRADE_NOTES[i]; });

  // One incoming request waiting for the default viewer (Otter family):
  // Otter opens one card to trade; another family proposes a swap that passes the swap check.
  const otterCards = cards.filter((c) => c.familyId === viewerFam.id && c.slotId != null);
  const otterTarget = otterCards.find((c) => shiftOf(state, c).type === 'event') || otterCards[0];
  otterTarget.openToTrade = true; otterTarget.tradeNote = 'Can only do mornings';
  const now = state.demo.now;
  const proposer = shuffle(cards.filter((c) => c.slotId != null && c.familyId !== viewerFam.id && c.familyId !== tieDyeFam.id && c.id !== otterTarget.id), rng)
    .find((c) => shiftOf(state, c).type !== 'cleanup' && shiftOf(state, c).id !== shiftOf(state, otterTarget).id
      && swapCheck(state, c.id, otterTarget.id, { now }).ok);
  if (proposer) {
    state.trades.push({
      id: state.nextId++, fromCardId: proposer.id, toCardId: otterTarget.id,
      fromFamilyId: proposer.familyId, toFamilyId: viewerFam.id,
      fromSlotId: proposer.slotId, toSlotId: otterTarget.slotId,
      status: 'pending', message: 'Our kiddo’s nap moved, so this time works better for us. Thank you!',
      createdAt: '2027-03-14T20:12:00-07:00', expiresAt: '2027-03-17T20:12:00-07:00', closedAt: null,
    });
    state.notifications.push({ id: state.nextId++, familyId: viewerFam.id, kind: 'trade_request', body: `The ${famName(state, proposer.familyId)} wants to trade with you.`, link: '#/mine', readAt: null, createdAt: '2027-03-14T20:12:00-07:00' });
  }

  state.demo.viewerUserId = users.find((u) => u.familyId === viewerFam.id).id;
  state.audit.push({ id: state.nextId++, at: state.draft.publishedAt, userId: null, action: 'publish', details: { seed: DEMO_SEED, ...draft.summary } });
  return state;
}

function shiftOf(state, card) {
  const sl = state.slots.find((s) => s.id === card.slotId);
  return state.shifts.find((s) => s.id === sl.shiftId);
}
function famName(state, familyId) {
  return state.families.find((f) => f.id === familyId).displayName;
}

/**
 * Event-day practice data for the coordinator's "Right now" screen (T1.18): most people on the
 * event weekend tap "I'm here" a few minutes before their shift; about 1 in 14 never do, and one
 * station reports it's short. A check-in only counts once the demo clock passes it, so the same
 * data works at every clock preset. The default viewer (Otter family) is left out, so their own
 * card starts unchecked.
 */
export function seedEventDay(state) {
  const rng = mulberry32(DEMO_SEED + 2);
  const otter = state.families.find((f) => f.animal === 'Otter');
  const shifts = new Map(state.shifts.filter((s) => s.type !== 'extra').map((s) => [s.id, s]));
  const slots = new Map(state.slots.map((s) => [s.id, s]));
  const users = new Map();
  for (const u of state.users) if (u.familyId != null && !users.has(u.familyId)) users.set(u.familyId, u.id);
  state.checkins = {};
  for (const c of state.cards) {
    const sl = c.slotId != null ? slots.get(c.slotId) : null;
    const sh = sl && shifts.get(sl.shiftId);
    if (!sh || c.familyId === otter?.id) continue;
    if (rng() < 0.07) continue; // a no-show, or someone who forgot to tap
    const early = Math.floor(rng() * 20) - 3; // 20 minutes early to 3 minutes late
    state.checkins[c.id] = { at: new Date(new Date(sh.start).getTime() - early * 60e3).toISOString(), userId: users.get(c.familyId), slotId: c.slotId, shiftId: sh.id, stationId: sl.stationId };
  }
  // One "We're short" report at a station where everyone did check in, so it shows on its own.
  const quest = state.stations.find((s) => s.name === 'Quest for Mess');
  const ashburyAm = state.shifts.find((s) => s.code === 'F');
  const card = quest && ashburyAm && state.cards.find((c) => {
    const sl = c.slotId != null && slots.get(c.slotId);
    return sl && sl.stationId === quest.id && sl.shiftId === ashburyAm.id && state.checkins[c.id];
  });
  state.shortReports = card ? [{ id: state.nextId++, stationId: quest.id, slotShiftId: ashburyAm.id, at: '2027-04-18T10:20:00-07:00', userId: users.get(card.familyId), familyId: card.familyId, resolvedAt: null }] : [];
  state.noShows = [];
  state.eventDaySeeded = true;
}
