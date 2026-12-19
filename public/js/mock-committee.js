// Committee board (the demo's "server" side): the jobs behind MAD, from the coordinator's
// task list. Two things live here:
//   roles  the committee's jobs from the contact sheet ("MAD Site Coordinator", "Laundry #1"...),
//          each held by zero or more families. An empty role is a gap.
//   jobs   the task list's rows: what, who (a role and/or named families), to-dos, current
//          state, next step, a date (hard or soft), status and outcome.
//
// Who sees it:
//   owner / admin   everything; add, edit, delete jobs and roles; invite viewers.
//   coadmin         add and edit jobs and roles (no deletes, no invites).
//   viewer          someone the admin invited: sees the whole board, changes nothing.
//   committee       a family that holds a role or is named on a job: sees the board, and updates
//                   its own jobs (status, current state, next step, to-dos, outcome).
//   everyone else   doesn't see the Committee section at all.
// Every change is written to the audit log with who did it.

import { dayKey } from './util.js';
import { TASK_LIST_2027 } from './committee-seed.js';

export const JOB_STATUS = {
  todo: { label: 'Not started', icon: '⬜' },
  doing: { label: 'In progress', icon: '🔵' },
  waiting: { label: 'Waiting on someone', icon: '⏳' },
  stuck: { label: 'Stuck', icon: '🛑' },
  done: { label: 'Done', icon: '✅' },
  dropped: { label: 'Dropped', icon: '✖️' },
};
const OPEN = (j) => j.status !== 'done' && j.status !== 'dropped';
const MEMBER_FIELDS = ['status', 'state', 'next', 'outcome', 'todos'];
const ALL_FIELDS = ['title', 'roleId', 'month', 'what', 'ownerFamilyIds', 'due', 'hard', ...MEMBER_FIELDS];
const FIELD_LABEL = { title: 'title', roleId: 'role', month: 'month', what: 'what it is', ownerFamilyIds: 'who', due: 'date', hard: 'hard date', status: 'status', state: 'current state', next: 'next step', outcome: 'outcome', todos: 'to-dos' };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const norm = (v) => String(v ?? '').trim();
const dayDiff = (a, b) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 864e5);

export function makeCommittee(ctx) {
  const { S, commit, audit, viewer, nid, now, ApiError, clone } = ctx;
  const C = () => { const st = S(); if (!st.committee) st.committee = seedCommittee(st, nid); return st.committee; };
  const role = (id) => C().roles.find((r) => r.id === id) || null;
  const myFam = () => viewer()?.familyId ?? null;
  const holdsAnyRole = (fam) => C().roles.some((r) => !r.everyone && r.familyIds.includes(fam));
  const holds = (r, fam) => !!r && fam != null && (r.everyone ? holdsAnyRole(fam) : r.familyIds.includes(fam));
  /** Is this family on the job, by name or through the role? */
  const onJob = (j, fam) => fam != null && (j.ownerFamilyIds.includes(fam) || holds(role(j.roleId), fam));
  const isCommittee = (fam) => fam != null && (holdsAnyRole(fam) || C().jobs.some((j) => j.ownerFamilyIds.includes(fam)));

  /** What the signed-in person may do here: 'manage' | 'edit' | 'view' | 'member' | null. */
  function level() {
    const u = viewer();
    if (!u) return null;
    if (u.role === 'owner' || u.role === 'admin') return 'manage';
    if (u.role === 'coadmin') return 'edit';
    if (C().viewers.includes(u.id)) return 'view';
    if (isCommittee(u.familyId)) return 'member';
    return null;
  }
  function need(...levels) {
    const l = level();
    if (!levels.includes(l)) {
      throw new ApiError('FORBIDDEN', l == null ? 'The Committee board is only for the coordinators and families with a MAD job.'
        : levels.includes('manage') && !levels.includes('edit') ? 'Only the admin or the root account can do that.'
          : l === 'member' ? 'Only the coordinators can do that. You can update the jobs your family is on.'
            : 'You can look at the Committee board, but only the people on a job can change it.', 403);
    }
    return l;
  }
  const job = (id) => {
    const j = C().jobs.find((x) => x.id === id);
    if (!j) throw new ApiError('NOT_FOUND', 'That job is gone. Someone may have deleted it.', 404);
    return j;
  };
  const today = () => dayKey(now());
  const famMap = () => new Map(S().families.map((f) => [f.id, f]));
  const famView = (f) => ({ id: f.id, name: f.displayName, icon: f.icon });

  function roleView(r, fams = famMap()) {
    return { ...clone(r), holders: r.familyIds.map((id) => fams.get(id)).filter(Boolean).map(famView), open: !r.everyone && r.familyIds.length === 0 };
  }

  function view(j, fams = famMap()) {
    const t = today();
    const r = role(j.roleId);
    const named = j.ownerFamilyIds.map((id) => fams.get(id)).filter(Boolean).map(famView);
    const viaRole = r && !r.everyone ? r.familyIds.map((id) => fams.get(id)).filter(Boolean).map(famView) : [];
    const daysLeft = j.due ? dayDiff(j.due, t) : null;
    const open = OPEN(j);
    const l = level();
    return {
      ...clone(j), named, viaRole,
      role: r ? { id: r.id, name: r.name, icon: r.icon, everyone: !!r.everyone } : null,
      daysLeft, open, mine: onJob(j, myFam()),
      overdue: open && daysLeft != null && daysLeft < 0,
      soon: open && daysLeft != null && daysLeft >= 0 && daysLeft <= 14,
      noOwner: open && !named.length && !viaRole.length && !r?.everyone,
      todoDone: j.todos.filter((x) => x.done).length,
      canEdit: l === 'manage' || l === 'edit' || (l === 'member' && onJob(j, myFam())),
    };
  }

  function cleanTodos(list, old = []) {
    if (!Array.isArray(list)) throw new ApiError('BAD', 'The to-do list didn’t come through. Try again.', 400);
    return list.map((x) => ({ id: x.id && old.some((o) => o.id === x.id) ? x.id : nid(), text: norm(x.text).slice(0, 200), done: !!x.done })).filter((x) => x.text);
  }

  /** Check and normalise the fields this person may send. */
  function cleanSpec(spec, l, old) {
    const out = {};
    const allowed = l === 'member' ? MEMBER_FIELDS : ALL_FIELDS;
    const sent = Object.keys(spec).filter((k) => ALL_FIELDS.includes(k));
    const blocked = sent.filter((k) => !allowed.includes(k) && JSON.stringify(spec[k]) !== JSON.stringify(old?.[k]));
    if (blocked.length) throw new ApiError('FORBIDDEN', `Only the coordinators can change the ${blocked.map((k) => FIELD_LABEL[k]).join(' or ')}.`, 403);
    for (const k of sent.filter((x) => allowed.includes(x))) {
      const v = spec[k];
      if (k === 'title') { out.title = norm(v).slice(0, 160); if (!out.title) throw new ApiError('BAD', 'Give the job a short name, like “Reach out to vendors”.', 400); }
      else if (k === 'roleId') { if (v != null && v !== '' && !role(Number(v))) throw new ApiError('BAD', 'That role isn’t on the list any more.', 400); out.roleId = v == null || v === '' ? null : Number(v); }
      else if (k === 'ownerFamilyIds') {
        const ids = [...new Set((v || []).map(Number))];
        if (ids.some((id) => !S().families.some((f) => f.id === id))) throw new ApiError('BAD', 'One of those families isn’t on the list any more.', 400);
        out.ownerFamilyIds = ids;
      } else if (k === 'due') { const d = norm(v); if (d && !DATE_RE.test(d)) throw new ApiError('BAD', 'That date didn’t read right. Use the date picker.', 400); out.due = d || null; }
      else if (k === 'hard') out.hard = !!v;
      else if (k === 'status') { if (!JOB_STATUS[v]) throw new ApiError('BAD', 'Pick one of the status buttons.', 400); out.status = v; }
      else if (k === 'todos') out.todos = cleanTodos(v, old?.todos);
      else out[k] = norm(v).slice(0, 2000);
    }
    if (out.hard && !('due' in out ? out.due : old?.due)) throw new ApiError('BAD', 'A hard date needs a date. Pick one, or untick “hard”.', 400);
    return out;
  }
  const changedFields = (a, b) => Object.keys(b).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  const stamp = (j) => { j.updatedAt = new Date(now()).toISOString(); j.updatedBy = viewer()?.id ?? null; };
  const famNames = (ids) => ids.map((id) => S().families.find((f) => f.id === id)?.displayName).filter(Boolean);

  return {
    /** Seed the board if this saved demo has none yet. */
    ensure() { C(); },

    /** For the header and the router: may this person see the Committee section? */
    access() {
      const l = level();
      const fam = myFam();
      const mine = fam != null && l ? C().jobs.filter((j) => OPEN(j) && onJob(j, fam)).length : 0;
      return { level: l, canSee: l != null, canAdd: l === 'manage' || l === 'edit', canDelete: l === 'manage', canInvite: l === 'manage', mine };
    },

    async board() {
      const l = need('manage', 'edit', 'view', 'member');
      const c = C();
      const fams = famMap();
      const jobs = c.jobs.map((j) => view(j, fams));
      const open = jobs.filter((j) => j.open);
      const roles = c.roles.slice().sort((a, b) => a.sort - b.sort).map((r) => roleView(r, fams));
      const out = {
        today: today(), level: l, roles, jobs,
        months: [...new Set(c.jobs.map((j) => j.month).filter(Boolean))],
        counts: {
          open: open.length, overdue: open.filter((j) => j.overdue).length, soon: open.filter((j) => j.soon).length,
          noOwner: open.filter((j) => j.noOwner).length, stuck: open.filter((j) => j.status === 'stuck').length,
          openRoles: roles.filter((r) => r.open).length, done: jobs.filter((j) => j.status === 'done').length, all: jobs.length,
        },
      };
      if (l === 'manage' || l === 'edit') out.families = S().families.filter((f) => f.active !== false).map(famView).sort((a, b) => a.name.localeCompare(b.name));
      if (l === 'manage') {
        const users = new Map(S().users.map((u) => [u.id, u]));
        out.viewers = c.viewers.map((id) => users.get(id)).filter(Boolean).map((u) => ({ id: u.id, name: u.name, email: u.email }));
      }
      return out;
    },

    /** A family's own roles and open jobs, for their home page. Empty for families with no MAD job. */
    async myJobs() {
      const fam = myFam();
      if (fam == null || !isCommittee(fam)) return { roles: [], jobs: [] };
      const fams = famMap();
      const roles = C().roles.filter((r) => !r.everyone && r.familyIds.includes(fam)).map((r) => ({ id: r.id, name: r.name, icon: r.icon }));
      const jobs = C().jobs.filter((j) => OPEN(j) && onJob(j, fam)).map((j) => view(j, fams))
        .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
      return { roles, jobs };
    },

    /** Create (no id) or change a job. Committee families may send only the fields they own. */
    async saveJob(spec) {
      const l = need('manage', 'edit', 'member');
      if (spec.id == null) {
        if (l === 'member') throw new ApiError('FORBIDDEN', 'Only the coordinators can add jobs. Ask them to add it and put you on it.', 403);
        const clean = cleanSpec({ status: 'todo', todos: [], ...spec }, l, null);
        if (!clean.title) throw new ApiError('BAD', 'Give the job a short name, like “Reach out to vendors”.', 400);
        const j = { id: nid(), roleId: null, month: '', title: clean.title, what: '', ownerFamilyIds: [], due: null, hard: false, status: 'todo', state: '', next: '', outcome: '', todos: [], ...clean };
        stamp(j);
        C().jobs.push(j);
        audit('cjob_add', { details: { jobId: j.id, title: j.title } });
        commit();
        return { message: `Added “${j.title}”.`, id: j.id };
      }
      const j = job(Number(spec.id));
      if (l === 'member' && !onJob(j, myFam())) throw new ApiError('FORBIDDEN', 'You can update only the jobs your family is on.', 403);
      const clean = cleanSpec(spec, l, j);
      const fields = changedFields(j, clean);
      if (!fields.length) return { message: 'Nothing changed.' };
      const from = j.status;
      Object.assign(j, clean);
      stamp(j);
      audit(l === 'member' ? 'cjob_update' : 'cjob_edit', {
        familyId: l === 'member' ? myFam() : undefined,
        details: {
          jobId: j.id, title: j.title, fields: fields.map((k) => FIELD_LABEL[k]),
          ...(fields.includes('status') ? { from, to: j.status } : {}),
          ...(fields.includes('ownerFamilyIds') ? { owners: famNames(j.ownerFamilyIds) } : {}),
          ...(fields.includes('roleId') ? { role: role(j.roleId)?.name || null } : {}),
        },
      });
      commit();
      return { message: fields.includes('status') ? `“${j.title}” is now ${JOB_STATUS[j.status].label.toLowerCase()}.` : `Saved “${j.title}”.` };
    },

    async deleteJob(id) {
      need('manage');
      const j = job(Number(id));
      const c = C();
      c.jobs = c.jobs.filter((x) => x.id !== j.id);
      audit('cjob_delete', { details: { jobId: j.id, title: j.title } });
      commit();
      return { message: `Deleted “${j.title}”.` };
    },

    /** Create or change a role (a committee job from the contact sheet) and who holds it. */
    async saveRole({ id, name, icon, group, familyIds }) {
      need('manage', 'edit');
      const n = norm(name).slice(0, 80);
      if (!n) throw new ApiError('BAD', 'Give the role a name, like “Laundry #1”.', 400);
      const c = C();
      if (c.roles.some((r) => r.id !== id && r.name.toLowerCase() === n.toLowerCase())) throw new ApiError('BAD', `There’s already a role called ${n}.`, 400);
      const ids = [...new Set((familyIds || []).map(Number))];
      if (ids.some((x) => !S().families.some((f) => f.id === x))) throw new ApiError('BAD', 'One of those families isn’t on the list any more.', 400);
      const g = group === 'floater' ? 'floater' : 'committee';
      if (id == null) {
        const r = { id: nid(), name: n, icon: norm(icon) || '📌', group: g, familyIds: ids, sort: c.roles.length + 1 };
        c.roles.push(r);
        audit('crole_add', { details: { name: n, holders: famNames(ids) } });
        commit();
        return { message: ids.length ? `Added ${n}.` : `Added ${n}. Nobody holds it yet.`, id: r.id };
      }
      const r = c.roles.find((x) => x.id === id);
      if (!r) throw new ApiError('NOT_FOUND', 'That role is gone.', 404);
      const before = JSON.stringify([r.name, r.icon, r.group, r.familyIds]);
      Object.assign(r, { name: n, icon: norm(icon) || r.icon, group: r.everyone ? r.group : g, familyIds: r.everyone ? [] : ids });
      if (JSON.stringify([r.name, r.icon, r.group, r.familyIds]) === before) return { message: 'Nothing changed.' };
      audit('crole_edit', { details: { name: n, holders: famNames(r.familyIds) } });
      commit();
      return { message: r.familyIds.length || r.everyone ? `Saved ${n}.` : `Saved ${n}. Nobody holds it now.` };
    },
    async deleteRole(id) {
      need('manage');
      const c = C();
      const r = c.roles.find((x) => x.id === id);
      if (!r) throw new ApiError('NOT_FOUND', 'That role is gone.', 404);
      if (r.everyone) throw new ApiError('IN_USE', '“Whole committee” is built in, so it can’t be deleted.');
      const n = c.jobs.filter((j) => j.roleId === id).length;
      if (n) throw new ApiError('IN_USE', `${r.name} still has ${n} job${n === 1 ? '' : 's'}. Give them another role first.`);
      c.roles = c.roles.filter((x) => x.id !== id);
      audit('crole_delete', { details: { name: r.name } });
      commit();
      return { message: `Deleted ${r.name}.` };
    },

    /** Let someone look at the whole board without changing it (a board member, the director...). */
    async invite(email) {
      need('manage');
      const e = norm(email).toLowerCase();
      const u = S().users.find((x) => x.email.toLowerCase() === e);
      if (!u) throw new ApiError('NOT_FOUND', 'Nobody signs in with that email yet. Add their family first, or check the spelling.', 404);
      if (['owner', 'admin', 'coadmin'].includes(u.role)) throw new ApiError('BAD', `${u.name} is a coordinator, so they already see the board.`, 400);
      const c = C();
      if (c.viewers.includes(u.id)) return { message: `${u.name} can already see the board.` };
      c.viewers.push(u.id);
      audit('cview_add', { details: { email: u.email, name: u.name } });
      commit();
      return { message: `${u.name} can now see the Committee board.` };
    },
    async uninvite(userId) {
      need('manage');
      const c = C();
      const u = S().users.find((x) => x.id === userId);
      c.viewers = c.viewers.filter((id) => id !== userId);
      audit('cview_remove', { details: { email: u?.email, name: u?.name } });
      commit();
      return { message: `${u?.name || 'They'} can’t see the Committee board any more, unless they’re on a job.` };
    },

    /** Everything that happened to one job, newest first. */
    async history(jobId) {
      need('manage', 'edit', 'view', 'member');
      const users = new Map(S().users.map((u) => [u.id, u]));
      return clone(S().audit.filter((a) => a.details?.jobId === Number(jobId))
        .map((a) => ({ ...a, who: users.get(a.userId)?.name || (a.userId ? 'Someone (removed)' : 'System') })));
    },
  };
}

// ---------------------------------------------------------------- demo seed
// Roles come from the "Contact Sheet - MAD 2027" job column, jobs from "Task List - MAD 2027",
// plus the grant work from the coordinator's December email. Pretend animal families stand in
// for every real person (CLAUDE.md): no real names, emails or phones in this repo.
const ROLES = [
  // [key, name, icon, group, stand-in families, everyone?]
  ['mktdir', 'ECPC Marketing Director', '📣', 'committee', ['Fox']],
  ['creative', 'MAD Creative Coordinator', '🎨', 'committee', ['Owl']],
  ['site', 'MAD Site Coordinator', '🗺️', 'committee', ['Bear']],
  ['fundraiser', 'Fundraiser / Marketer', '💌', 'committee', ['Panda']],
  ['builder', 'Builder / Crafter', '🔨', 'committee', ['Tiger']],
  ['guest', 'Guest Services / Recorder', '🎟️', 'committee', ['Koala']],
  ['budget', 'Budgeter / Purchaser', '🧾', 'committee', ['Penguin']],
  ['alumni', 'Alumni play dates', '🛝', 'floater', ['Duck']],
  ['laundry1', 'Laundry #1 / MAD floater', '🧺', 'floater', ['Frog']],
  ['laundry2', 'Laundry #2 / MAD floater', '🧺', 'floater', ['Wolf']],
  ['laundry3', 'Laundry #3 / MAD floater', '🧺', 'floater', ['Lion']],
  ['lost', 'Lost & found / costumes / MAD floater', '🧤', 'floater', ['Unicorn']],
  ['toys', 'Toy cleaning & maintenance / trash assist', '🧽', 'floater', ['Butterfly']],
  ['tiedye', 'Tie-dye', '👕', 'floater', ['Snail']],
  ['floater1', 'MAD floater', '🎈', 'floater', ['Ladybug']],
  ['floater2', 'MAD floater (2)', '🎈', 'floater', ['Turtle']],
  ['dough', 'Play dough', '🟣', 'floater', ['Octopus']],
  ['all', 'Whole committee', '🤝', 'committee', [], true],
];

// The grant jobs from the December email. Only the City application names people (the two
// marketing families); the rest name the job but nobody yet, so they sit with the role.
const GRANTS = [
  { month: 'December', role: 'fundraiser', owners: ['Fox', 'Panda'], title: 'City of El Cerrito Arts & Culture mini-grant', due: '2027-01-11', hard: true, status: 'doing',
    what: 'The only grant that can pay for MAD 2027 itself. 2026: asked $1,500, got $1,200. Ask for clearly arts-and-culture costs: live music performer fees and art supplies such as powdered tempera ($872 in the provisional budget). It won’t fund equipment (no iPads or PA). Amount depends on the board’s 2027 MAD allocation: about $500 if it’s the rumored $4,000, closer to last year’s if less. The program is $10,000 a year, shared with the Folk Festival and others, and the Commission may be pickier this year. Reimbursement-based requests are preferred.',
    state: 'The City’s arts contact emailed Dec 9 asking whether we’re applying again. No reply sent yet.',
    next: 'Reply to the City before the holidays: confirm we’re applying and ask for the January 25 slot.',
    todos: ['Reply to the City and ask for the Jan 25 agenda slot', 'Find out the board’s 2027 allocation for MAD', 'Itemized, reimbursement-based budget (performers, tempera)', 'Send the application (week of Jan 11)', 'Present at the Commission meeting, Jan 25, 6 pm', 'Short report back after MAD'] },
  { month: 'December', role: 'fundraiser', title: 'Grant packet: gather the shared documents once', due: '2027-01-08',
    what: 'Almost every application asks for the same things. Gather them once, in one folder.', next: 'The City application needs it first.',
    todos: ['EIN', 'IRS determination letter', 'Latest Form 990', 'Itemized 2027 MAD budget', '2026 attendance from Zeffy (actual check-ins)', 'Event photos we have permission to use'] },
  { month: 'December', role: 'fundraiser', title: 'Find what ECPC submitted to funders in 2025', status: 'waiting',
    what: 'ECPC has 2025 accounts with Lesher, Dreyfus, Walmart and others. Knowing what was sent, and what came of it, saves starting from scratch.',
    state: 'Asked the committee by email in December. No answer yet.' },
  { month: 'December', role: 'fundraiser', title: 'Modular mural: sell sections (Zeffy / Venmo)', due: '2027-01-23',
    what: 'A modular mural template whose sections are sold at the alumni playdate and parents’ night in January. It has an up-front cost; at the right price it can become a template for future donations and art.',
    next: 'Find helpers for marketing and running the sale.', todos: ['Finish the template', 'Price per section', 'Zeffy / Venmo set up', 'Flyer for the playdate and parents’ night'] },
  { month: 'February', role: 'fundraiser', title: 'Walmart Spark Good local grant', due: '2027-04-15', hard: true,
    what: '$250 to $5,000 from a local store, through ECPC’s 2025 account. For the smaller asks: wash station supplies, ear muffs for the Confetti Closet, LED bulbs for Colored Shadows, table rentals for the food area. The round runs Feb 1 to Apr 15 and money may arrive after Apr 18, so apply on day one.',
    next: 'Apply on February 1, the day the round opens.', todos: ['Price the list', 'Submit on Feb 1'] },
  { month: 'May', role: 'fundraiser', title: 'MAD 2028 equipment: Dreyfus Foundation', due: '2027-05-10', hard: true,
    what: '$1,000 to $20,000, two rounds a year (recent deadlines May 10 and Nov 10), ECPC portal account from 2025. Best fit for three iPads (Zeffy check-in, merch) and a PA system.' },
  { month: 'May', role: 'fundraiser', title: 'MAD 2028 equipment: Lesher Foundation letter of inquiry',
    what: 'Contra Costa funder: children and families, education, arts and culture. Starts with a letter of inquiry; decisions take about 60 days.' },
  { month: 'March', role: 'fundraiser', title: 'Chamberlin Education Foundation: check eligibility',
    what: 'Up to $15,000, next round expected in April. It excludes schools and school fundraising groups, and ECPC files as a school.', next: 'Email them to ask whether ECPC qualifies.' },
  { month: 'May', role: 'fundraiser', title: 'California Arts Council, Arts and Youth (long shot)', due: '2027-05-01',
    what: 'Up to $25,000, deadline around May. Wants two years of ongoing arts programming.' },
  { month: 'March', role: 'fundraiser', title: 'Home Depot Foundation gift cards',
    what: 'For shed shelving and the Quest for Mess walls, if the program is still open.', next: 'Check whether it’s open.' },
];

export function seedCommittee(st, nid) {
  const fam = (animal) => st.families.find((f) => f.animal === animal)?.id;
  const fams = (list = []) => list.map(fam).filter((x) => x != null);
  const roles = ROLES.map(([key, name, icon, group, holders, everyone], i) => ({ id: nid(), key, name, icon, group, familyIds: everyone ? [] : fams(holders), sort: i + 1, ...(everyone ? { everyone: true } : {}) }));
  const roleId = (key) => roles.find((r) => r.key === key)?.id ?? null;
  const at = '2026-12-19T09:00:00-08:00';
  const J = (o) => ({
    id: nid(), roleId: roleId(o.role), month: o.month || '', title: o.title, what: o.what || '', ownerFamilyIds: fams(o.owners || (o.owner ? [o.owner] : [])),
    due: o.due || null, hard: !!o.hard, status: o.status || 'todo', state: o.state || '', next: o.next || '', outcome: '',
    todos: (o.todos || []).map((text) => ({ id: nid(), text, done: false })), updatedAt: at, updatedBy: null,
  });
  // The email's grant jobs slot in right after the task list's own "keep working on grants" row.
  const jobs = [];
  for (const row of TASK_LIST_2027) {
    jobs.push(J(row));
    if (row.title === 'Continuing working for grants') GRANTS.forEach((g) => jobs.push(J(g)));
  }
  return { roles, jobs, viewers: [] };
}
