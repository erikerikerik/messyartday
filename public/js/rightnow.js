// Coordinator "Right now" screen (T1.18), #/now. The coordinator is on their feet all day, so this
// shows only what needs them: stations short of people, "We're short" reports, and empty spots
// starting within the hour. When nothing is wrong it says so in one green line.
// Phone first; the event-day iPad runs it too and checks in parents who have no phone.

import { api } from './api.js';
import { h, clock, parts, dayLabel, dayKey, timeRange } from './util.js';
import { modal, toast } from './ui.js';

const clockAt = (iso) => `${clock(iso)} ${parts(iso).dayPeriod.toLowerCase()}`;
const tel = (phone) => `tel:${phone.replace(/[^\d+]/g, '')}`;
const callLinks = (fam) => fam.parents.map((p) => h('a', { class: 'btn light small call', href: tel(p.phone), 'aria-label': `Call ${p.name}, ${p.phone}` }, '📞 ', p.name.split(' ')[0]));

async function run(fn) {
  try { const r = await fn(); toast(r?.message || 'Done.'); }
  catch (e) { toast(e.message || 'Something went wrong.', { bad: true }); }
}

async function showFree(item, redraw) {
  const list = await api.whoIsFree();
  await modal({
    icon: '🙋', title: `Who's free to help at ${item.station.name}?`,
    body: [h('p', {}, 'Families with no shift right now. Anyone who checked in today is on site, so they’re listed first.'),
      list.length ? h('ul', { class: 'free-list' }, list.map((f) => h('li', {},
        h('span', { class: 'free-name' }, h('span', { 'aria-hidden': 'true' }, `${f.icon} `), f.displayName,
          f.onSiteSince ? h('small', { class: 'onsite' }, `On site since ${clockAt(f.onSiteSince)}`) : null),
        h('span', { class: 'free-calls' }, callLinks(f)))))
        : h('p', {}, 'Everyone has a shift right now.')],
    actions: [{ label: 'Close', value: false }],
  });
  redraw();
}

function fireItem(it, redraw) {
  const where = [it.area?.name, it.shift.label && !(it.area && it.shift.label.startsWith(it.area.name)) ? it.shift.label : null].filter(Boolean).join(' · ');
  const headline = it.kind === 'empty'
    ? `${it.short} empty spot${it.short > 1 ? 's' : ''} · starts in ${it.startsInMin} min`
    : `${it.here.length} of ${it.needed} here · started ${it.startedMin} min ago`;
  const missing = it.graceOver ? it.missing : [];
  return h('li', { class: `fire ${it.kind}` },
    h('div', { class: 'fire-head' },
      h('span', { class: 'big-icon', 'aria-hidden': 'true' }, it.station.icon),
      h('div', {}, h('h2', {}, it.station.name), h('p', { class: 'fire-line' }, headline), where && h('p', { class: 'fire-where' }, `📍 ${where} · ${timeRange(it.shift.start, it.shift.end)}`))),
    it.report && h('p', { class: 'fire-report' }, `📣 The ${it.report.family.displayName} said they’re short at ${clockAt(it.report.at)}.`),
    missing.length ? h('ul', { class: 'missing' }, missing.map((m) => h('li', {},
      h('span', { class: 'mwho' }, h('span', { 'aria-hidden': 'true' }, `${m.family.icon} `), m.family.displayName, h('small', {}, 'hasn’t checked in')),
      h('span', { class: 'acts' }, callLinks(m.family),
        h('button', { class: 'btn green small', type: 'button', onclick: () => run(() => api.checkIn(m.cardId).then(() => ({ message: `Checked in the ${m.family.displayName}.` }))).then(redraw) }, '✓ They’re here'),
        h('button', { class: 'btn danger small', type: 'button', onclick: async () => {
          const ok = await modal({ icon: '🚫', title: `Mark the ${m.family.displayName} as not here?`,
            body: [h('p', {}, `Their spot at ${it.station.name} opens up and their card goes back to their tray. They’re told, and the Activity log keeps who was assigned.`)],
            actions: [{ label: '🚫 Not here, open the spot', value: true, kind: 'danger' }, { label: 'Cancel', value: false }] });
          if (ok) { await run(() => api.markNoShow(m.cardId)); redraw(); }
        } }, '🚫 No-show'))))) : null,
    it.noShows?.length ? h('p', { class: 'fire-was' }, it.noShows.map((n) => `Was: the ${n.family.displayName} (not here, ${clockAt(n.at)})`).join(' · ')) : null,
    it.empty && it.kind !== 'empty' ? h('p', { class: 'fire-line' }, `${it.empty} spot${it.empty > 1 ? 's' : ''} with nobody on it`) : null,
    h('div', { class: 'fire-actions' },
      h('button', { class: 'btn small', type: 'button', onclick: () => showFree(it, redraw) }, '🙋 Who’s free'),
      it.empty ? h('a', { class: 'btn light small', href: `#/board/${it.shift.start.slice(0, 10)}` }, '🗂️ Fill on the board') : null,
      it.report && h('button', { class: 'btn light small', type: 'button', onclick: () => run(() => api.resolveShort(it.report.id)).then(redraw) }, '✓ Help sent')));
}

function gapGroup(title, list) {
  if (!list.length) return null;
  const total = list.reduce((n, g) => n + g.empty, 0);
  return h('section', { class: 'gaps' },
    h('h2', {}, `${title} (${total})`),
    h('p', {}, list.map((g, i) => [i ? ' · ' : '', h('span', { class: 'gap' }, h('span', { 'aria-hidden': 'true' }, `${g.station.icon} `), g.station.name, g.empty > 1 ? ` ×${g.empty}` : '')])),
    h('a', { class: 'btn light small', href: `#/board/${list[0].shift.start.slice(0, 10)}` }, '🗂️ Fill on the board'));
}

export async function renderRightNow({ me }) {
  const app = document.querySelector('#app');
  const draw = async () => {
    const r = await api.rightNow();
    const redraw = () => draw();
    const lowCheckins = r.assigned >= 4 && r.here / r.assigned < 0.5;
    // Surprises get a full card: someone who hasn't shown, a "We're short" report, or a no-show's open spot.
    // Spots nobody signed up for were known before the day, so they fold into one short line each.
    const isFire = (it) => it.kind !== 'empty' && (it.graceOver && it.missing.length || it.report || it.noShows?.length);
    const fires = r.items.filter(isFire), gaps = r.items.filter((it) => !isFire(it));
    app.replaceChildren(h('div', { class: 'rightnow' },
      h('div', { class: 'page-title' }, h('div', {},
        h('p', { class: 'eyebrow' }, `${dayLabel(r.now)} · ${clockAt(r.now)}`),
        h('h1', {}, '⏱ Right now'))),
      !r.isEventDay
        ? h('section', { class: 'all-clear quiet' }, h('span', { class: 'big-icon', 'aria-hidden': 'true' }, '📅'),
          h('div', {}, h('h2', {}, 'This screen comes alive on event weekend'),
            h('p', {}, r.eventDays.length ? `${dayLabel(r.eventDays[0] + 'T12:00:00-07:00')} to ${dayLabel(r.eventDays[r.eventDays.length - 1] + 'T12:00:00-07:00')}. It will show only the stations that need you.` : 'There are no shifts yet. Add stations and their times on Admin → Stations.'),
            api.demo ? h('p', {}, 'To try it now, set the demo Clock to “Apr 18, 10:45 am”.') : null))
        : [
          r.onNowCount ? h('p', { class: 'rn-summary' }, `${r.onNowCount} shift${r.onNowCount > 1 ? 's' : ''} on now · ${r.here} of ${r.assigned} people checked in`) : null,
          lowCheckins ? h('p', { class: 'rn-warn' }, `⚠️ Only ${r.here} of ${r.assigned} people have tapped “I’m here”. This list can only see people who check in, so some “missing” people may be on site.`) : null,
          fires.length
            ? h('ol', { class: 'fires', 'aria-label': `${fires.length} thing${fires.length > 1 ? 's' : ''} need you` }, fires.map((it) => fireItem(it, redraw)))
            : h('section', { class: 'all-clear' }, h('span', { class: 'big-icon', 'aria-hidden': 'true' }, '✅'),
              h('div', {}, h('h2', {}, gaps.length ? 'Everyone who signed up is here' : 'All stations covered'),
                h('p', {}, r.onNowCount ? (gaps.length ? 'Only spots nobody signed up for are open (below).' : 'Everyone on now has checked in.') : 'No shifts are on right now.'))),
          gaps.length ? gapGroup('Open spots on now, nobody signed up', gaps.filter((g) => g.kind !== 'empty')) : null,
          gaps.length ? gapGroup('Open spots starting within the hour', gaps.filter((g) => g.kind === 'empty')) : null,
          r.nextChange ? h('p', { class: 'rn-next' }, `Next change: ${clockAt(r.nextChange)}${dayKey(r.nextChange) !== dayKey(r.now) ? `, ${dayLabel(r.nextChange)}` : ''}`) : null,
        ]));
  };
  if (!me.canAdmin) { location.hash = '#/mine'; return; }
  await draw();
}
