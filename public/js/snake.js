// Board "snake": a long station column wraps into side-by-side legs of a
// manageable height. Each leg is tinted by time of day (sunrise yellow to dusk
// blue); a leg's bottom color is the next leg's top color. A playful arrow at
// the bottom of each leg swoops back up to the top of the next one, and
// tapping it scrolls you there.
import { h } from './util.js';

// Time-of-day palette (Pacific hour -> pale MAD tint).
const STOPS = [
  [6, '#fff4c7'], [10, '#ffe596'], [13, '#fdd2a6'], [16, '#f9c5d2'], [18.5, '#dccff7'], [21, '#c8e7f4'],
];
const hourFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
const SVG = 'http://www.w3.org/2000/svg';
const units = new WeakMap(); // rack -> [{ el, group, t }]

function pacificHours(iso) {
  const p = Object.fromEntries(hourFmt.formatToParts(new Date(iso)).map(({ type, value }) => [type, value]));
  return Number(p.hour) + Number(p.minute) / 60;
}
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export function dayColor(hours) {
  if (hours <= STOPS[0][0]) return STOPS[0][1];
  for (let i = 1; i < STOPS.length; i++) {
    const [h1, c1] = STOPS[i];
    if (hours <= h1) {
      const [h0, c0] = STOPS[i - 1];
      const f = (hours - h0) / (h1 - h0);
      const [a, b] = [rgb(c0), rgb(c1)];
      return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * f)).join(', ')})`;
    }
  }
  return STOPS[STOPS.length - 1][1];
}

/** Read a freshly rendered rack (head, then divider/.slots pairs) into units. */
function readRack(rack) {
  const list = [];
  let group = null;
  for (const el of [...rack.children]) {
    if (el.classList.contains('shift-divider')) {
      const { start, end, flexible } = el.dataset;
      group = { label: el.textContent, t0: flexible ? 9 : pacificHours(start), t1: flexible ? 17 : pacificHours(end) };
      el.remove();
    } else if (el.classList.contains('slots')) {
      const items = [...el.children];
      items.forEach((item, i) => list.push({ el: item, group, t: group.t0 + ((group.t1 - group.t0) * i) / items.length }));
      el.remove();
    }
  }
  units.set(rack, list);
  return list;
}

function swoosh() {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 60 1000');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('class', 'swoosh-line');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', 'M4 990 C 46 982, 40 930, 32 870 C 20 720, 8 560, 20 380 C 28 230, 14 120, 30 60 C 38 30, 48 22, 56 20');
  path.setAttribute('vector-effect', 'non-scaling-stroke');
  svg.append(path);
  const head = document.createElementNS(SVG, 'svg');
  head.setAttribute('viewBox', '0 0 24 24');
  head.setAttribute('class', 'swoosh-head');
  const tip = document.createElementNS(SVG, 'path');
  tip.setAttribute('d', 'M4 3 L20 11 L6 20');
  head.append(tip);
  return [svg, head];
}

function jumpTo(leg) {
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches && document.documentElement.dataset.theme !== 'calm';
  leg.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start', inline: 'nearest' });
  leg.classList.remove('arrived'); void leg.offsetWidth; leg.classList.add('arrived');
}

function snakeRack(rack, limit) {
  const list = units.get(rack) || readRack(rack);
  if (!list.length) return;
  // Pack; if that leaves a lonely last column (one card), loosen the limit a bit.
  let legs;
  for (const f of [1, 1.2, 1.4]) {
    legs = pack(rack, list, limit * f);
    const last = legs[legs.length - 1];
    if (legs.length === 1 || list.length - list.indexOf(last.first) > 1) break;
  }
  decorate(list, legs);
}

function pack(rack, list, limit) {
  rack.querySelector(':scope > .legs')?.remove();
  for (const u of list) u.el.remove();
  const legsEl = h('div', { class: 'legs' });
  rack.append(legsEl);
  const legs = [];
  let leg; let slots; let group = null;
  const newLeg = () => { leg = h('div', { class: 'leg' }); legsEl.append(leg); legs.push({ el: leg, first: null }); group = null; };
  const openGroup = (g, cont) => {
    leg.append(h('div', { class: `shift-divider${cont ? ' cont' : ''}` }, cont ? `${g.label}, continued` : g.label));
    slots = h('div', { class: 'slots' }); leg.append(slots); group = g;
  };
  newLeg();
  for (const u of list) {
    const startsGroup = u.group !== group;
    if (startsGroup) openGroup(u.group, false);
    slots.append(u.el);
    const cur = legs[legs.length - 1];
    if (leg.offsetHeight > limit && cur.first) {
      // Too tall: move this card (and its fresh divider) into a new leg.
      u.el.remove();
      if (startsGroup) { slots.remove(); leg.lastChild.remove(); }
      newLeg();
      openGroup(u.group, !startsGroup);
      slots.append(u.el);
    }
    const now = legs[legs.length - 1];
    if (!now.first) now.first = u;
  }
  return legs;
}

function decorate(list, legs) {
  const end = list[list.length - 1].group.t1;
  legs.forEach((lg, i) => {
    const next = legs[i + 1];
    const top = lg.first.t; const bottom = next ? next.first.t : end;
    lg.el.style.setProperty('--g-top', dayColor(top));
    lg.el.style.setProperty('--g-bot', dayColor(bottom));
    if (!next) return;
    const go = () => jumpTo(next.el);
    const sameShift = next.first.group === list[list.indexOf(next.first) - 1]?.group;
    const what = `${sameShift ? 'More' : 'Next'} ${next.first.group.label}`;
    lg.el.append(h('button', { type: 'button', class: 'leg-next', 'aria-label': `${what}. Jumps to the top of the next column.`, onclick: go },
      h('span', { 'aria-hidden': 'true' }, '↗'), h('span', { class: 'what' }, what)));
    const [line, head] = swoosh();
    lg.el.append(h('div', { class: 'swoosh', 'aria-hidden': 'true', onclick: go }, line, head));
  });
}

/** Wrap every rack on the board into legs no taller than the screen allows. */
export function snakeBoard(boardEl) {
  const limit = Math.max(480, window.innerHeight - 200);
  for (const rack of boardEl.querySelectorAll('.rack')) snakeRack(rack, limit);
}

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { const b = document.getElementById('board'); if (b && !document.body.classList.contains('dragging')) snakeBoard(b); }, 250);
});

