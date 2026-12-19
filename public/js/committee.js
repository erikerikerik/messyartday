// Committee board: the coordinator's task list as cards. Calmer than the shift board, built for
// catching up fast and spotting gaps: late, due soon, nobody on it, stuck, open roles.
// Coordinators manage it; invited people look; families with a MAD job update their own jobs.

import { api } from './api.js';
import { h, whenLabel } from './util.js';
import { modal, toast } from './ui.js';
import { downloadWorkbook, formDialog, field, val, iconPicker, addBox } from './admin.js';

export const JOB_STATUS = {
  todo: { label: 'Not started', icon: '⬜' },
  doing: { label: 'In progress', icon: '🔵' },
  waiting: { label: 'Waiting on someone', icon: '⏳' },
  stuck: { label: 'Stuck', icon: '🛑' },
  done: { label: 'Done', icon: '✅' },
  dropped: { label: 'Dropped', icon: '✖️' },
};
const ROLE_ICONS = ['📣', '🎨', '🗺️', '💌', '🔨', '🎟️', '🧾', '🛝', '🧺', '🧤', '🧽', '👕', '🎈', '🟣', '📸', '🍕', '🎵', '🚧', '📌'];

// The Activity page's words for committee changes.
export const COMMITTEE_ICON = { cjob_add: '📋', cjob_edit: '✏️', cjob_update: '📝', cjob_delete: '🗑️', crole_add: '🪪', crole_edit: '🪪', crole_delete: '🗑️', cview_add: '👀', cview_remove: '🙈' };
export function committeeSay(a) {
  const d = a.details || {};
  switch (a.action) {
    case 'cjob_add': return `added the committee job “${d.title}”`;
    case 'cjob_delete': return `deleted the committee job “${d.title}”`;
    case 'cjob_edit': case 'cjob_update': {
      if (d.to) return `marked “${d.title}” ${JOB_STATUS[d.to]?.label.toLowerCase() || d.to}${d.fields?.length > 1 ? ` and changed the ${d.fields.filter((f) => f !== 'status').join(', ')}` : ''}`;
      if (d.owners) return `put ${d.owners.length ? d.owners.join(' and ') : 'nobody'} on “${d.title}”`;
      return `changed the ${(d.fields || []).join(', ')} of “${d.title}”`;
    }
    case 'crole_add': return `added the committee role ${d.name}${d.holders?.length ? ` (${d.holders.join(', ')})` : ', nobody on it yet'}`;
    case 'crole_edit': return `changed the role ${d.name}: ${d.holders?.length ? d.holders.join(', ') : 'nobody holds it now'}`;
    case 'crole_delete': return `deleted the committee role ${d.name}`;
    case 'cview_add': return `let ${d.name} see the Committee board`;
    case 'cview_remove': return `took ${d.name} off the Committee board`;
    default: return null;
  }
}

const ui = { filter: 'open', roleId: '', group: 'month', q: '' };
let rerender = () => {};

const $ = (sel) => document.querySelector(sel);
// Like field(), but a <div>: these hold their own labels and inputs.
const box = (label, el, hint) => h('div', { class: 'field' }, h('span', { class: 'field-label' }, label), el, hint && h('small', {}, hint));
const shortDate = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
function dueText(j) {
  if (!j.due) return null;
  if (!j.open) return shortDate(j.due);
  const n = j.daysLeft;
  return `${shortDate(j.due)} · ${n < 0 ? `${-n} day${n === -1 ? '' : 's'} late` : n === 0 ? 'today' : n === 1 ? 'tomorrow' : `${n} days`}`;
}
const dueClass = (j) => (j.overdue ? 'late' : j.soon ? 'soon' : '');
const fam = (f) => h('span', { class: 'cfam' }, h('span', { 'aria-hidden': 'true' }, f.icon), f.name.replace(/ family$/, ''));

function whoLine(j) {
  if (j.named.length) return h('span', { class: 'cwho' }, j.named.map(fam), j.role ? h('span', { class: 'crole-tag' }, j.role.icon, ' ', j.role.name) : null);
  if (j.viaRole.length) return h('span', { class: 'cwho' }, h('span', { class: 'crole-tag' }, j.role.icon, ' ', j.role.name), j.viaRole.map(fam));
  if (j.role?.everyone) return h('span', { class: 'cwho' }, h('span', { class: 'crole-tag' }, '🤝 Whole committee'));
  return h('span', { class: 'cwho gap' }, '⚠️ No one on this yet', j.role ? h('span', { class: 'crole-tag' }, j.role.icon, ' ', j.role.name, ' (empty)') : null);
}

async function run(fn) {
  try { const r = await fn(); toast(r?.message || 'Done.'); rerender(); return r; }
  catch (e) { toast(e.message || 'Something went wrong.', { bad: true, ms: 8000 }); return null; }
}

// ================================================================ page
export async function renderCommittee(ctx) {
  rerender = ctx.refresh;
  const acc = api.committee.access();
  if (!acc.canSee) {
    $('#app').replaceChildren(h('section', { class: 'panel' }, h('h2', {}, '📋 Committee board'),
      h('p', {}, 'This board is for the MAD coordinators and the families who have a MAD committee job. If you should be on it, ask the coordinator.')));
    return;
  }
  const b = await api.committee.board();
  const c = b.counts;

  const tile = (key, cls, icon, big, label, hint) => h('button', {
    type: 'button', class: `ctile ${cls}${ui.filter === key ? ' on' : ''}`, 'aria-pressed': String(ui.filter === key), title: hint,
    onclick: () => { ui.filter = ui.filter === key ? 'open' : key; rerender(); },
  }, h('span', { class: 'ctile-icon', 'aria-hidden': 'true' }, icon), h('span', { class: 'ctile-big' }, big), h('span', { class: 'ctile-label' }, label));
  const tiles = h('div', { class: 'ctiles', role: 'group', 'aria-label': 'Catch up' },
    tile('late', 'red', '⏰', c.overdue, 'past their date', 'Open jobs whose date has passed'),
    tile('soon', 'amber', '📅', c.soon, 'due in 2 weeks', 'Open jobs due in the next 14 days'),
    tile('gaps', 'gap', '⚠️', c.noOwner, 'nobody on it', 'Open jobs with no family and no filled role'),
    tile('stuck', 'pink', '🛑', c.stuck, 'stuck', 'Jobs someone marked stuck'),
    tile('roles', 'gap', '🪪', c.openRoles, c.openRoles === 1 ? 'empty role' : 'empty roles', 'Committee roles nobody holds'),
    tile('done', 'green', '✅', `${c.done}/${c.all}`, 'done', 'Finished jobs'));

  const roleSel = h('select', { 'aria-label': 'Show one role', onchange: (e) => { ui.roleId = e.target.value; rerender(); } },
    h('option', { value: '' }, 'Every role'), b.roles.map((r) => h('option', { value: String(r.id), selected: String(r.id) === ui.roleId }, `${r.icon} ${r.name}`)));
  const chip = (key, label) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(ui.filter === key), onclick: () => { ui.filter = key; rerender(); } }, label);
  const search = h('input', { type: 'search', placeholder: 'Find a job', value: ui.q, 'aria-label': 'Find a job', class: 'csearch' });
  search.addEventListener('input', () => { ui.q = search.value; drawList(); });
  const controls = h('div', { class: 'ccontrols' },
    h('div', { class: 'chips' }, chip('open', 'All open'), b.level === 'member' || b.jobs.some((j) => j.mine) ? chip('mine', '⭐ Mine') : null, chip('all', 'Everything')),
    roleSel,
    h('div', { class: 'chips' },
      h('button', { type: 'button', class: 'chip', 'aria-pressed': String(ui.group === 'month'), onclick: () => { ui.group = 'month'; rerender(); } }, '🗓️ By month'),
      h('button', { type: 'button', class: 'chip', 'aria-pressed': String(ui.group === 'role'), onclick: () => { ui.group = 'role'; rerender(); } }, '🪪 By role')),
    search);

  const tools = h('div', { class: 'ctools' },
    acc.canAdd && h('button', { type: 'button', class: 'btn green', onclick: () => jobDialog(null, b) }, '＋ New job'),
    acc.canAdd && h('button', { type: 'button', class: 'btn light', onclick: () => downloadWorkbook(rerender) }, '⬇️ Download Excel workbook'),
    h('button', { type: 'button', class: 'btn light', onclick: () => { ui.filter = 'roles'; rerender(); } }, '🪪 Roles & people'),
    acc.canInvite && h('button', { type: 'button', class: 'btn light', onclick: () => viewersDialog(b) }, `👀 Who can see this (${b.viewers.length})`));

  const list = h('div', { class: 'clist' });
  function drawList() {
    if (ui.filter === 'roles') { list.replaceChildren(rolesPanel(b, acc)); return; }
    const q = ui.q.trim().toLowerCase();
    const pick = (j) => {
      if (ui.roleId && String(j.roleId) !== ui.roleId) return false;
      if (q && !`${j.title} ${j.what} ${j.state} ${j.next} ${j.role?.name || ''} ${[...j.named, ...j.viaRole].map((f) => f.name).join(' ')}`.toLowerCase().includes(q)) return false;
      switch (ui.filter) {
        case 'late': return j.overdue;
        case 'soon': return j.soon;
        case 'gaps': return j.noOwner;
        case 'stuck': return j.open && j.status === 'stuck';
        case 'done': return !j.open;
        case 'mine': return j.mine && j.open;
        case 'all': return true;
        default: return j.open;
      }
    };
    const jobs = b.jobs.filter(pick);
    const groups = new Map();
    const presets = new Map();
    if (ui.group === 'role') {
      for (const r of b.roles) { groups.set(`${r.icon} ${r.name}`, []); presets.set(`${r.icon} ${r.name}`, [`New job for ${r.name}`, { roleId: r.id }]); }
      groups.set('No role', []); presets.set('No role', ['New job with no role', { roleId: null }]);
      for (const j of jobs) groups.get(j.role ? `${j.role.icon} ${j.role.name}` : 'No role').push(j);
    } else {
      for (const m of b.months) { groups.set(m, []); presets.set(m, [`New job in ${m}`, { month: m }]); }
      groups.set('No month', []); presets.set('No month', ['New job with no month', { month: '' }]);
      for (const j of jobs) groups.get(groups.has(j.month) && j.month ? j.month : 'No month').push(j);
    }
    const out = [];
    for (const [name, js] of groups) {
      if (!js.length) continue;
      const late = js.filter((j) => j.overdue).length;
      const gaps = js.filter((j) => j.noOwner).length;
      out.push(h('section', { class: 'cgroup' },
        h('h2', {}, name, h('small', {}, ` ${js.length} job${js.length === 1 ? '' : 's'}`,
          late ? h('span', { class: 'cflag late' }, `⏰ ${late} late`) : null, gaps ? h('span', { class: 'cflag gap' }, `⚠️ ${gaps} nobody`) : null)),
        js.map((j) => jobRow(j, b)),
        acc.canAdd && addBox(presets.get(name)[0], () => jobDialog(null, b, presets.get(name)[1]), { slim: true })));
    }
    list.replaceChildren(...(out.length ? out : [h('p', { class: 'empty-note' }, ui.filter === 'late' ? 'Nothing is late. 🎉' : ui.filter === 'gaps' ? 'Every open job has someone on it. 🎉' : 'No jobs match.')]));
  }
  drawList();

  const levelNote = { manage: 'You can change everything here.', edit: 'You can add and change jobs and roles. Deleting is for the admin.', view: 'You can look at everything. Only the people on a job can change it.', member: 'Tap one of your jobs (⭐) to update it.' }[b.level];
  $('#app').replaceChildren(
    h('div', { class: 'page-title' }, h('div', {}, h('p', { class: 'eyebrow' }, `MAD 2027 · Committee · today is ${shortDate(b.today)}`), h('h1', {}, 'Committee board'),
      h('p', { class: 'form-intro' }, levelNote))),
    tiles, tools, controls, list);
}

function jobRow(j, b) {
  const pct = j.todos.length ? Math.round((j.todoDone / j.todos.length) * 100) : null;
  return h('button', { type: 'button', class: `cjob s-${j.status}${j.mine ? ' mine' : ''}${j.noOwner ? ' nobody' : ''}`, onclick: () => jobDialog(j, b), 'aria-label': `${j.title}, ${JOB_STATUS[j.status].label}` },
    h('span', { class: 'cjob-status', title: JOB_STATUS[j.status].label, 'aria-hidden': 'true' }, JOB_STATUS[j.status].icon),
    h('span', { class: 'cjob-main' },
      h('span', { class: 'cjob-title' }, j.mine ? '⭐ ' : '', j.title),
      whoLine(j),
      j.state ? h('span', { class: 'cjob-line' }, h('b', {}, 'Now: '), j.state) : null,
      j.next ? h('span', { class: 'cjob-line next' }, h('b', {}, 'Next: '), j.next) : null,
      j.outcome ? h('span', { class: 'cjob-line' }, h('b', {}, 'Outcome: '), j.outcome) : null),
    h('span', { class: 'cjob-side' },
      j.due ? h('span', { class: `cdue ${dueClass(j)}` }, j.hard ? h('b', { class: 'hard' }, 'HARD') : null, dueText(j)) : h('span', { class: 'cdue none' }, 'no date'),
      pct != null ? h('span', { class: 'ctodo', title: `${j.todoDone} of ${j.todos.length} to-dos done` }, h('i', { style: `width:${pct}%` }), h('em', {}, `${j.todoDone}/${j.todos.length}`)) : null));
}

// ================================================================ job dialog
function familyPicker(name, families, chosen) {
  const set = new Set(chosen);
  const box = h('div', { class: 'fampick' });
  const q = h('input', { type: 'search', placeholder: 'Find a family', class: 'csearch', 'aria-label': 'Find a family' });
  const items = families.map((f) => h('label', { class: 'fampick-item', dataset: { name: f.name.toLowerCase() } },
    h('input', { type: 'checkbox', name, value: String(f.id), checked: set.has(f.id) }), h('span', { 'aria-hidden': 'true' }, f.icon), f.name));
  q.addEventListener('input', () => { const s = q.value.trim().toLowerCase(); items.forEach((i) => { i.hidden = !!s && !i.dataset.name.includes(s); }); });
  // Chosen families first, so they're in sight.
  items.sort((a, b) => Number(b.querySelector('input').checked) - Number(a.querySelector('input').checked));
  box.append(q, h('div', { class: 'fampick-list' }, items));
  return box;
}
const checkedIds = (form, name) => [...form.querySelectorAll(`input[name="${name}"]:checked`)].map((i) => Number(i.value));

function statusPicker(current) {
  return h('div', { class: 'cstatus-pick', role: 'radiogroup', 'aria-label': 'Status' }, Object.entries(JOB_STATUS).map(([k, s]) =>
    h('label', { class: `cstatus-opt s-${k}` }, h('input', { type: 'radio', name: 'status', value: k, checked: k === current }), h('span', {}, s.icon, ' ', s.label))));
}

function todoEditor(todos, editable) {
  const list = h('ul', { class: 'ctodos' });
  const row = (t) => h('li', { dataset: { id: t.id ?? '' } },
    h('label', {}, h('input', { type: 'checkbox', class: 'todo-done', checked: t.done, disabled: !editable }), h('span', { class: 'todo-text' }, t.text)),
    editable ? h('button', { type: 'button', class: 'btn ghost small', 'aria-label': `Remove “${t.text}”`, onclick: (e) => e.target.closest('li').remove() }, '✕') : null);
  todos.forEach((t) => list.append(row(t)));
  if (!editable) return list;
  const add = h('input', { type: 'text', placeholder: 'Add a to-do and press Enter', maxlength: 200, class: 'todo-add' });
  const push = () => { if (add.value.trim()) { list.append(row({ text: add.value.trim(), done: false })); add.value = ''; } };
  add.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); push(); } });
  return h('div', {}, list, h('div', { class: 'todo-add-row' }, add, h('button', { type: 'button', class: 'btn light small', onclick: push }, '＋ Add')));
}
const readTodos = (form) => [...form.querySelectorAll('.ctodos li')].map((li) => ({ id: li.dataset.id ? Number(li.dataset.id) : null, text: li.querySelector('.todo-text').textContent, done: li.querySelector('.todo-done').checked }));

function historyBox(jobId) {
  const box = h('details', { class: 'chistory' }, h('summary', {}, '📜 Who did what'), h('p', { class: 'empty-note' }, 'Loading…'));
  if (jobId != null) {
    api.committee.history(jobId).then((list) => {
      box.replaceChildren(box.firstChild, list.length
        ? h('ul', { class: 'log' }, list.map((a) => h('li', {}, h('span', { class: 'log-when' }, whenLabel(a.at)), h('span', { 'aria-hidden': 'true' }, COMMITTEE_ICON[a.action] || '•'), h('span', {}, h('b', {}, a.who), ' ', committeeSay(a)))))
        : h('p', { class: 'empty-note' }, 'No changes yet. It’s just as it came from the task list.'));
    }).catch(() => box.replaceChildren(box.firstChild, h('p', { class: 'empty-note' }, 'Couldn’t load the history.')));
  }
  return box;
}

async function jobDialog(j, b, preset = {}) {
  const full = b.level === 'manage' || b.level === 'edit';
  const isNew = !j;
  if (!isNew && !j.canEdit) return readOnlyJob(j);
  const job = j || { title: '', roleId: ui.roleId ? Number(ui.roleId) : null, month: '', what: '', ownerFamilyIds: [], due: '', hard: false, status: 'todo', state: '', next: '', outcome: '', todos: [], ...preset };
  const r = await formDialog({
    icon: isNew ? '📋' : JOB_STATUS[job.status].icon,
    title: isNew ? 'New committee job' : job.title,
    intro: isNew ? 'Fill in what you know. Leave “who” empty if nobody has it yet: it shows up as a gap.' : full ? null : 'You’re on this job, so you can update where it stands.',
    wide: true,
    submitLabel: isNew ? 'Add the job' : 'Save',
    build: () => [
      full ? h('div', { class: 'form-grid' },
        field('What’s the job?', h('input', { name: 'title', value: job.title, maxlength: 160, required: true, placeholder: 'Reach out to vendors' })),
        field('Role (the “who”)', h('select', { name: 'roleId' }, h('option', { value: '' }, 'No role'), b.roles.map((r) => h('option', { value: String(r.id), selected: r.id === job.roleId }, `${r.icon} ${r.name}${r.open ? ' (empty)' : ''}`)))),
        field('Month', h('select', { name: 'month' }, h('option', { value: '' }, 'No month'), b.months.map((m) => h('option', { value: m, selected: m === job.month }, m)))),
        field('Must be done by', h('input', { type: 'date', name: 'due', value: job.due || '' })),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'hard', checked: job.hard }), h('span', {}, '🔴 Hard date: it can’t slip'))) : h('div', { class: 'cjob-facts' },
        whoLine(job), job.due ? h('span', { class: `cdue ${dueClass(job)}` }, job.hard ? h('b', { class: 'hard' }, 'HARD') : null, dueText(job)) : null),
      full ? box('Named families (optional)', familyPicker('owner', b.families, job.ownerFamilyIds), 'Leave empty and the role’s families own it.') : null,
      full ? field('What it is', h('textarea', { name: 'what', rows: 3, maxlength: 2000 }, job.what)) : job.what ? h('p', { class: 'cwhat' }, job.what) : null,
      box('Status', statusPicker(job.status)),
      field('Where it stands now', h('textarea', { name: 'state', rows: 2, maxlength: 2000, placeholder: 'Emailed the City, waiting to hear back.' }, job.state)),
      field('Next step (if any)', h('textarea', { name: 'next', rows: 2, maxlength: 2000, placeholder: 'Call them Monday.' }, job.next)),
      box('To-dos', todoEditor(job.todos, true)),
      field('How it turned out', h('textarea', { name: 'outcome', rows: 2, maxlength: 2000, placeholder: 'Got $1,200 of $1,500.' }, job.outcome)),
      !isNew && b.level === 'manage' ? h('button', { type: 'button', class: 'btn ghost cdelete', onclick: (e) => deleteJob(job, e.target.closest('dialog')) }, '🗑️ Delete this job') : null,
      isNew ? null : historyBox(job.id),
    ],
    submit: (form) => {
      const spec = {
        id: job.id, status: form.querySelector('input[name="status"]:checked')?.value || job.status,
        state: val(form, 'state'), next: val(form, 'next'), outcome: val(form, 'outcome'), todos: readTodos(form),
      };
      if (full) Object.assign(spec, { title: val(form, 'title'), roleId: val(form, 'roleId') || null, month: val(form, 'month'), due: val(form, 'due'), hard: form.elements.hard.checked, what: val(form, 'what'), ownerFamilyIds: checkedIds(form, 'owner') });
      return api.committee.saveJob(spec);
    },
  });
  if (r) { toast(r.message); rerender(); }
}

async function deleteJob(job, dlg) {
  const ok = await modal({ icon: '🗑️', title: `Delete “${job.title}”?`, body: [h('p', {}, 'It comes off the board for everyone. The Activity log keeps a note that you deleted it.')],
    actions: [{ label: 'Delete it', value: true, kind: 'pink' }, { label: 'Keep it', value: false }] });
  if (!ok) return;
  dlg?.close();
  run(() => api.committee.deleteJob(job.id));
}

function readOnlyJob(j) {
  return modal({
    icon: JOB_STATUS[j.status].icon, title: j.title,
    body: [
      h('div', { class: 'cjob-facts' }, whoLine(j), j.due ? h('span', { class: `cdue ${dueClass(j)}` }, j.hard ? h('b', { class: 'hard' }, 'HARD') : null, dueText(j)) : null, h('span', { class: 'crole-tag' }, JOB_STATUS[j.status].label)),
      j.what ? h('p', { class: 'cwhat' }, j.what) : null,
      j.state ? h('p', {}, h('b', {}, 'Now: '), j.state) : null,
      j.next ? h('p', {}, h('b', {}, 'Next: '), j.next) : null,
      j.todos.length ? todoEditor(j.todos, false) : null,
      j.outcome ? h('p', {}, h('b', {}, 'Outcome: '), j.outcome) : null,
      historyBox(j.id),
    ],
    actions: [{ label: 'Close', value: true }],
  });
}

// ================================================================ roles
function rolesPanel(b, acc) {
  const card = (r) => h('button', { type: 'button', class: `crole${r.open ? ' open' : ''}`, disabled: !acc.canAdd, onclick: () => roleDialog(r, b) },
    h('span', { class: 'crole-icon', 'aria-hidden': 'true' }, r.icon),
    h('span', { class: 'crole-main' }, h('b', {}, r.name),
      r.everyone ? h('span', { class: 'cwho' }, 'Everyone who holds a role') : r.holders.length ? h('span', { class: 'cwho' }, r.holders.map(fam)) : h('span', { class: 'cwho gap' }, '⚠️ Nobody yet')),
    h('span', { class: 'crole-count' }, `${b.jobs.filter((j) => j.roleId === r.id && j.open).length} open`));
  const committee = b.roles.filter((r) => r.group !== 'floater');
  const floaters = b.roles.filter((r) => r.group === 'floater');
  return h('div', {},
    h('section', { class: 'cgroup' }, h('h2', {}, 'Committee', h('small', {}, ` ${committee.length} roles`)), h('div', { class: 'croles' }, committee.map(card), acc.canAdd && addBox('New committee role', () => roleDialog(null, b, { group: 'committee' }), { slim: true }))),
    h('section', { class: 'cgroup' }, h('h2', {}, 'Floaters & family jobs', h('small', {}, ' not on the committee, but they see their jobs')), h('div', { class: 'croles' }, floaters.map(card), acc.canAdd && addBox('New floater or family job', () => roleDialog(null, b, { group: 'floater' }), { slim: true }))),
    acc.canAdd ? h('button', { type: 'button', class: 'btn green', onclick: () => roleDialog(null, b) }, '＋ New role') : null);
}

async function roleDialog(r, b, preset = {}) {
  const isNew = !r;
  const role = r || { name: '', icon: '📌', group: 'committee', familyIds: [], ...preset };
  const res = await formDialog({
    icon: role.icon, title: isNew ? 'New role' : role.name, wide: true,
    intro: role.everyone ? 'This one is built in: it means everyone who holds a role.' : 'The families who hold a role see the Committee board and can update its jobs. Leave it empty if nobody has it yet.',
    submitLabel: isNew ? 'Add the role' : 'Save',
    build: () => [
      h('div', { class: 'form-grid' },
        field('Role name', h('input', { name: 'name', value: role.name, maxlength: 80, required: true, placeholder: 'Laundry #4' })),
        role.everyone ? null : field('Kind', h('select', { name: 'group' }, h('option', { value: 'committee', selected: role.group !== 'floater' }, 'Committee'), h('option', { value: 'floater', selected: role.group === 'floater' }, 'Floater / family job')))),
      box('Icon', iconPicker('icon', ROLE_ICONS, role.icon)),
      role.everyone ? null : box('Who holds it', familyPicker('holder', b.families, role.familyIds)),
      !isNew && !role.everyone && b.level === 'manage' ? h('button', { type: 'button', class: 'btn ghost cdelete', onclick: async (e) => {
        const dlg = e.target.closest('dialog');
        const ok = await modal({ icon: '🗑️', title: `Delete ${role.name}?`, body: [h('p', {}, 'Only a role with no jobs can go. The Activity log keeps a note.')], actions: [{ label: 'Delete it', value: true, kind: 'pink' }, { label: 'Keep it', value: false }] });
        if (ok) { dlg.close(); run(() => api.committee.deleteRole(role.id)); }
      } }, '🗑️ Delete this role') : null,
    ],
    submit: (form) => api.committee.saveRole({ id: role.id, name: val(form, 'name'), icon: form.querySelector('input[name="icon"]:checked')?.value, group: val(form, 'group'), familyIds: checkedIds(form, 'holder') }),
  });
  if (res) { toast(res.message); rerender(); }
}

// ================================================================ viewers
async function viewersDialog(b) {
  const res = await formDialog({
    icon: '👀', title: 'Who can see this board', wide: true,
    intro: 'Coordinators and families with a MAD job see it already. Add anyone else who should look, like the director or a board member. They can look but not change anything.',
    submitLabel: 'Let them see it',
    build: () => [
      b.viewers.length ? h('ul', { class: 'cviewers' }, b.viewers.map((v) => h('li', {}, h('span', {}, h('b', {}, v.name), ' ', h('small', {}, v.email)),
        h('button', { type: 'button', class: 'btn ghost small', onclick: (e) => { e.target.closest('dialog').close(); run(() => api.committee.uninvite(v.id)); } }, 'Remove'))))
        : h('p', { class: 'empty-note' }, 'Nobody extra yet.'),
      field('Their sign-in email', h('input', { type: 'email', name: 'email', required: true, autocomplete: 'off', placeholder: 'name@example.com' }), 'They need to be on the families list or the team already.'),
    ],
    submit: (form) => api.committee.invite(val(form, 'email')),
  });
  if (res) { toast(res.message); rerender(); }
}

// ================================================================ home page section
/** "Your MAD jobs" on a family's home page. Nothing at all for families with no MAD job. */
export async function myJobsSection(refresh) {
  rerender = refresh;
  if (!api.committee.access().canSee) return null;
  const mine = await api.committee.myJobs();
  if (!mine.roles.length && !mine.jobs.length) return null;
  const b = await api.committee.board();
  const quick = (j, k) => h('button', { type: 'button', class: `chip s-${k}`, 'aria-pressed': String(j.status === k), title: JOB_STATUS[k].label,
    onclick: () => run(() => api.committee.saveJob({ id: j.id, status: k })) }, JOB_STATUS[k].icon, ' ', JOB_STATUS[k].label);
  return h('section', { class: 'panel cmine' },
    h('h2', {}, '📋 Your MAD jobs'),
    mine.roles.length ? h('p', { class: 'cmine-roles' }, mine.roles.map((r) => h('span', { class: 'crole-tag' }, r.icon, ' ', r.name))) : null,
    mine.jobs.length ? mine.jobs.slice(0, 6).map((j) => h('div', { class: `cmine-job s-${j.status}` },
      h('div', { class: 'cmine-head' }, h('b', {}, j.title), j.due ? h('span', { class: `cdue ${dueClass(j)}` }, j.hard ? h('b', { class: 'hard' }, 'HARD') : null, dueText(j)) : null),
      j.state ? h('p', { class: 'cjob-line' }, h('b', {}, 'Now: '), j.state) : null,
      h('div', { class: 'chips' }, ['doing', 'waiting', 'stuck', 'done'].map((k) => quick(j, k)),
        h('button', { type: 'button', class: 'btn small', onclick: () => jobDialog(b.jobs.find((x) => x.id === j.id), b) }, '✏️ Update')))) : h('p', { class: 'empty-note' }, 'No open jobs right now. 🎉'),
    mine.jobs.length > 6 ? h('p', { class: 'eyebrow' }, `+ ${mine.jobs.length - 6} more on the board`) : null,
    h('a', { class: 'btn light', href: '#/committee' }, '📋 Open the Committee board'));
}
