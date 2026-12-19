// Review tabs are derived from the same role assignments as the committee board.
// Keep a single row per job, plus one row per family/job for filtering and outreach.
import { JOB_STATUS } from './mock-committee.js';

export function committeeSheets(board, families, stamp) {
  const byId = new Map(families.map(f => [f.id, f]));
  const members = new Set(board.roles.filter(r => !r.everyone).flatMap(r => r.familyIds));
  const people = ids => [...new Set(ids)].map(id => byId.get(id)).filter(Boolean);
  const join = values => values.filter(Boolean).join('; ');
  const contacts = f => [f.name, f.p1name, f.p1email, f.p1phone, f.p2name, f.p2email, f.p2phone];
  const labels = ['Family', 'Parent 1', 'Email 1', 'Phone 1', 'Parent 2', 'Email 2', 'Phone 2'];
  const widths = [23, 22, 34, 19, 22, 34, 19];
  const jobs = [], follow = [], roles = [];
  for (const j of board.jobs) {
    const holders = j.role?.everyone ? [...members] : j.viaRole.map(f => f.id);
    const owners = people([...j.ownerFamilyIds, ...holders]);
    const flag = !j.open ? '' : join([!owners.length && 'Unassigned', j.overdue && 'Overdue',
      j.soon && 'Due soon', j.status === 'stuck' && 'Stuck', j.status === 'waiting' && 'Waiting']);
    const status = JOB_STATUS[j.status]?.label || j.status;
    const role = j.role?.name || '';
    const due = j.due || '';
    jobs.push([flag, j.title, status, due, due ? (j.hard ? 'Hard' : 'Flexible') : '', role,
      join(owners.map(f => f.name)) || 'Unassigned', j.next, j.state, j.what, j.month,
      j.todos.map(t => (t.done ? '✓ ' : '□ ') + t.text).join('\n'), j.outcome, j.id]);
    for (const f of owners) {
      const via = join([j.ownerFamilyIds.includes(f.id) && 'Named', holders.includes(f.id) && 'Role']);
      follow.push([f.name, flag, j.title, status, due, j.next, role, via, ...contacts(f).slice(1), j.id]);
    }
  }
  for (const r of board.roles) {
    const holders = people(r.everyone ? members : r.familyIds);
    if (!holders.length) roles.push([r.name, r.group, 'Vacant']);
    for (const f of holders) roles.push([r.name, r.group, r.everyone ? 'All role holders' : 'Assigned', ...contacts(f)]);
  }
  follow.sort((a, b) => a[0].localeCompare(b[0]) || (a[4] || 'z').localeCompare(b[4] || 'z'));
  const tab = (name, widths, header, rows) => ({
    name, widths, headerRow: 1, noteRows: [0], filter: true, wrap: true,
    rows: [[stamp + ' · review only · update on the Committee board'], header, ...rows]
  });
  return [
    tab('Committee jobs', [24, 44, 23, 15, 15, 31, 34, 46, 40, 48, 16, 48, 36, 12],
      ['Follow up', 'Job', 'Status', 'Due date', 'Deadline', 'Role', 'Families', 'Next step', 'Current state',
        'Description', 'Month', 'Checklist', 'Outcome', 'Job ID'], jobs),
    tab('Committee families', [23, 24, 44, 23, 15, 46, 31, 18, ...widths.slice(1), 12],
      ['Family', 'Follow up', 'Job', 'Status', 'Due date', 'Next step', 'Role', 'Assigned by', ...labels.slice(1), 'Job ID'], follow),
    tab('Committee roles', [32, 19, 20, ...widths], ['Role', 'Group', 'Coverage', ...labels], roles)
  ];
}
