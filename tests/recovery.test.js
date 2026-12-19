import test from 'node:test';
import assert from 'node:assert/strict';
import { committeeSheets } from '../public/js/committee-sheets.js';

const db = new Map();
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
let full = false, n = 0;
globalThis.localStorage = {
  getItem: k => db.get(k) ?? null,
  removeItem: k => db.delete(k),
  setItem(k, v) { if (full) throw Error('quota'); db.set(k, v); }
};
async function open(clear = true) {
  if (clear) db.clear();
  const { api } = await import('../public/js/api.mock.js?instance=' + ++n);
  api.demo.signInAs('coordinator@example.com');
  return api;
}
const state = () => JSON.parse([...db.values()][0]);
async function change(admin, notes) {
  const f = (await admin.families())[0];
  const plan = await admin.planImport({ file: notes + '.csv', families: [{ ...f, notes }] });
  assert.equal(plan.items.length, 1);
  return admin.applyImport(plan.planId, { [plan.items[0].key]: { apply: true } });
}

test('three consecutive uploads survive a reload, download and reverse-order undo', async () => {
  let { admin } = await open();
  for (const label of ['one','two','three','four']) await change(admin, label);
  admin = (await open(false)).admin;
  await admin.exportData();
  assert.equal(state().recoveries.length, 3);
  const history = await admin.importHistory();
  assert.equal(history[0].file, 'four.csv');
  assert.equal(history[0].updated, 1);
  assert.ok(history[0].canRestore && !history[1].canRestore);
  await assert.rejects(admin.restoreImport(history[1].id), { code: 'STALE' });
  for (const e of history.slice(0, 3)) await admin.restoreImport(e.id);
  assert.equal((await admin.families())[0].notes, 'one');
  assert.equal((await admin.importHistory()).filter(e => e.restoredAt).length, 3);
  await assert.rejects(admin.restoreImport(history[3].id), { code: 'STALE' });
});

test('quota failure keeps the saved and in-memory board intact', async () => {
  const { admin } = await open();
  const first = await change(admin, 'first');
  const prior = state();
  full = true;
  try {
    await assert.rejects(change(admin, 'bad'), { code: 'SAVE' });
    await assert.rejects(admin.restoreImport(first.undo), { code: 'SAVE' });
  } finally { full = false; }
  assert.deepEqual(state(), prior);
  assert.equal((await admin.families())[0].notes, 'first');
  await admin.undo(first.undo);
  assert.ok((await admin.importHistory())[0].restoredAt);
});

test('roles and newer edits block unsafe restores', async () => {
  const { admin, demo } = await open();
  const r = await change(admin, 'protected');
  demo.viewAs(demo.viewers().find(v => v.role === 'parent').id);
  await assert.rejects(admin.undo(r.undo), { code: 'FORBIDDEN' });
  demo.signInAs('coordinator@example.com');
  const f = (await admin.families())[0];
  await admin.updateFamily(f.id, { ...f, notes: 'later change' });
  await assert.rejects(admin.restoreImport(r.undo), { code: 'STALE' });
  assert.equal((await admin.families())[0].notes, 'later change');
});

test('station removal and displaced cards can be restored', async () => {
  const { admin } = await open();
  const d = await admin.exportData();
  const before = state();
  const plan = await admin.planImport({ serial: d.serial, stations: [], file: 'removed.xlsx' });
  const decisions = Object.fromEntries(plan.items.map(i => [i.key, { apply: true }]));
  const r = await admin.applyImport(plan.planId, decisions);
  assert.ok(r.removed > 0);
  await admin.restoreImport(r.undo);
  const after = state();
  for (const key of ['stations','slots','cards','acks','trades','notifications','families','committee'])
    assert.deepEqual(after[key], before[key], key);
});

test('committee reports include all jobs, contacts and gaps, without duplicate job/family rows', async () => {
  const { admin, committee } = await open();
  const board = await committee.board(), d = await admin.exportData();
  const [jobs, families, roles] = committeeSheets(board, d.families, 'test');
  assert.equal(jobs.rows.length, board.jobs.length + 2);
  assert.equal(roles.rows.filter(r => r[2] === 'Vacant').length, board.counts.openRoles);
  const pairs = families.rows.slice(2).map(r => r[0] + ':' + r.at(-1));
  assert.ok(pairs.length > 0);
  assert.equal(new Set(pairs).size, pairs.length);
  assert.ok(families.rows.slice(2).some(r => r[9]?.includes('@')));
  assert.ok([jobs, families, roles].every(t => t.filter && t.rows[1].length === t.widths.length));
});
