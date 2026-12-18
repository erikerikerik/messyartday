// Small shared helpers: seeded randomness, Pacific time formatting, safe DOM building.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(list, rng) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const TZ = 'America/Los_Angeles';
const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric',
  hour: 'numeric', minute: '2-digit', weekday: 'short', hour12: true,
});

export function parts(iso) {
  const p = {};
  for (const { type, value } of partsFmt.formatToParts(new Date(iso))) p[type] = value;
  return p; // weekday, month, day, year, hour, minute, dayPeriod
}

/** "2027-04-18" in Pacific time. */
export function dayKey(iso) {
  const p = parts(iso);
  return `${p.year}-${p.month.padStart(2, '0')}-${p.day.padStart(2, '0')}`;
}

/** "9:30" or "12" style clock, no am/pm. */
export function clock(iso) {
  const p = parts(iso);
  return p.minute === '00' ? p.hour : `${p.hour}:${p.minute}`;
}

/** "9:30–12:30" plus a trailing am/pm marker from the end time: "9:30–12:30 pm". */
export function timeRange(startIso, endIso) {
  const s = parts(startIso), e = parts(endIso);
  const sm = s.dayPeriod === e.dayPeriod ? '' : ` ${s.dayPeriod.toLowerCase()}`;
  return `${clock(startIso)}${sm}–${clock(endIso)} ${e.dayPeriod.toLowerCase()}`;
}

/** "Sun 4/18" */
export function dayLabel(iso) {
  const p = parts(iso);
  return `${p.weekday} ${p.month}/${p.day}`;
}

/** "Thu 4/15, 9 pm" */
export function whenLabel(iso) {
  const p = parts(iso);
  return `${p.weekday} ${p.month}/${p.day}, ${clock(iso)} ${p.dayPeriod.toLowerCase()}`;
}

/** Shift description used in every message: "Sun 4/18, 9:30–12:30 pm". */
export function shiftWhen(shift) {
  if (shift.flexible) return `Week of ${parts(shift.start).month}/${parts(shift.start).day}, any time`;
  return `${dayLabel(shift.start)}, ${timeRange(shift.start, shift.end)}`;
}

/**
 * Build DOM safely. Text always goes through textContent, never innerHTML,
 * because family names are user-supplied (docs/blueprint/09).
 *   h('div', { class: 'x', onclick: fn, dataset: { id: 1 } }, 'text', childNode)
 */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
