// T1.10 Re-run the automatic placement (the "draft", `02` fair draft) with a seed.
// Preview first (nothing changes), then Publish with one confirmation and an Undo toast.
// Admin and root only. Cards on coordinator-only stations stay where they are.
import { api } from './api.js';
import { h, whenLabel } from './util.js';
import { modal, toast } from './ui.js';

let preview = null; // the last preview on this visit

const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const fams = (n) => `${n} ${n === 1 ? 'family' : 'families'}`;

export async function draftPage({ rerender }) {
  const info = await api.admin.draftInfo();
  const try_ = async (seed) => {
    try { preview = await api.admin.draftPreview(seed); rerender(); }
    catch (e) { toast(e.message, { bad: true }); }
  };
  const seedIn = h('input', { type: 'number', inputmode: 'numeric', min: 1, name: 'seed', placeholder: 'e.g. 20270301', 'aria-label': 'Seed number' });
  const d = info.draft;

  const intro = h('section', { class: 'panel' },
    h('h2', {}, '🎲 Automatic placement'),
    h('p', {}, 'Places every family’s cards fairly, from their preference forms. Everyone gets a turn in a shuffled order, preferred shifts first, and families owing 2 or more get one cleanup shift. Families who skipped the form go last.'),
    h('p', {}, 'The ', h('b', {}, 'seed'), ' is the shuffle. The same seed on the same families gives the same board, so you can always say how a board was made.'),
    d ? h('p', { class: 'draft-live' }, `📌 The board now: seed ${d.seed}, published ${whenLabel(d.publishedAt)}. ${d.summary.assigned} cards placed, ${d.summary.preferPct}% on a preferred shift.`)
      : h('p', { class: 'draft-live' }, '📌 Nothing published yet.'),
    h('p', { class: 'form-intro' }, `${fams(info.families)} owe shifts · ${info.forms} sent a preference form.`));

  const warn = [];
  if (info.locked) warn.push(h('div', { class: 'draft-warn locked' }, h('b', { 'aria-hidden': 'true' }, '🔒'),
    h('span', {}, `Shifts are already locking (${info.locked}). You can preview, but not publish: move cards by hand on the board.`)));
  else if (info.famMoves || info.pendingTrades) warn.push(h('div', { class: 'draft-warn' }, h('b', { 'aria-hidden': 'true' }, '⚠️'),
    h('span', {}, `Since the last publish, ${[
      info.famMoves ? `families made ${info.famMoves} ${info.famMoves === 1 ? 'move or swap' : 'moves and swaps'}` : '',
      info.pendingTrades ? `${info.pendingTrades} trade ${info.pendingTrades === 1 ? 'request is' : 'requests are'} waiting` : '',
    ].filter(Boolean).join(' and ')}. Publishing a new draft replaces their choices${info.pendingTrades ? ' and closes those requests' : ''}.`)));

  const controls = h('section', { class: 'panel draft-controls' },
    h('h2', {}, 'Try it'),
    h('div', { class: 'draft-buttons' },
      h('button', { class: 'btn green', type: 'button', onclick: () => try_() }, '🎲 Try a new seed'),
      h('span', { class: 'draft-or' }, 'or'),
      h('form', { class: 'draft-seed', onsubmit: (e) => { e.preventDefault(); if (!seedIn.value) { toast('Type a seed number first.', { bad: true }); return; } try_(seedIn.value); } },
        seedIn, h('button', { class: 'btn light', type: 'submit' }, 'Try this seed'))),
    h('p', { class: 'form-intro' }, 'Trying changes nothing. You see the result first.'));

  return [intro, ...warn, controls, preview ? previewCard(preview, info, rerender) : null];
}

function previewCard(p, info, rerender) {
  const s = p.summary;
  const tile = (icon, big, label, sub, color) => h('div', { class: `tile ${color}` },
    h('span', { class: 'tile-icon', 'aria-hidden': 'true' }, icon), h('span', { class: 'tile-big' }, big), h('span', { class: 'tile-label' }, label), sub && h('small', {}, sub));
  const publish = async () => {
    const ok = await modal({ icon: '🎲', title: `Publish seed ${p.seed}?`,
      body: [h('p', {}, `${fams(p.changed)} get new shifts and must check them off again. They’re told on My shifts${api.demo ? '' : ' and by email'}.`),
        (info.famMoves || info.pendingTrades) ? h('p', {}, h('b', {}, 'Families’ own moves since the last publish are replaced.')) : null,
        p.kept ? h('p', {}, `${p.kept} ${p.kept === 1 ? 'card stays' : 'cards stay'} on coordinator-only stations.`) : null],
      actions: [{ label: '✓ Publish this board', value: true }, { label: 'Not yet', value: false }] });
    if (!ok) return;
    try {
      const r = await api.admin.draftPublish(p.seed);
      preview = null;
      toast(r.message, { ms: 12000, action: r.undo ? { label: '↩ Undo', run: async () => { try { toast((await api.admin.undo(r.undo)).message); rerender(); } catch (e) { toast(e.message, { bad: true }); } } } : null });
      rerender();
    } catch (e) { toast(e.message, { bad: true, ms: 8000 }); }
  };
  return h('section', { class: 'panel draft-preview' },
    h('h2', {}, `Preview · seed ${p.seed}`),
    h('div', { class: 'tiles' },
      tile('🃏', `${s.assigned}`, 'cards placed', `${fams(s.families)}`, 'blue'),
      tile('💛', `${s.preferPct}%`, 'on a preferred shift', s.noForm ? `${s.noForm} cards for families with no form` : 'everyone sent a form', 'yellow'),
      tile('🔁', `${p.changed}`, p.changed === 1 ? 'family gets new shifts' : 'families get new shifts', `${p.same} keep the same shifts`, 'purple'),
      tile(s.short.length ? '⚠️' : '✅', `${s.short.length}`, s.short.length === 1 ? 'family is short' : 'families are short', s.short.length ? 'not enough spots they can do' : 'everyone fits', s.short.length ? 'pink' : 'green')),
    h('h3', { class: 'gap-top' }, 'Spots filled per shift'),
    h('ul', { class: 'draft-fill' }, p.fill.map((f) => h('li', {},
      h('span', { class: 'df-label' }, h('b', {}, f.label), h('small', {}, f.when)),
      h('span', { class: 'meter-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${pct(f.filled, f.total)}%` })),
      h('span', { class: 'df-num' }, `${f.filled} of ${f.total}`)))),
    s.short.length ? h('p', { class: 'draft-note' }, h('b', {}, '⚠️ Short: '), s.short.map((x) => `${x.name} (${x.missing})`).join(', '), '. Their missing cards wait in their tray.') : null,
    s.noCleanup.length ? h('p', { class: 'draft-note' }, h('b', {}, '🧽 No cleanup spot left for: '), s.noCleanup.join(', '), '.') : null,
    h('div', { class: 'dlg-actions' },
      h('button', { class: 'btn green', type: 'button', disabled: !!info.locked, onclick: publish }, '✓ Publish this board'),
      h('button', { class: 'btn light', type: 'button', onclick: async () => { try { preview = await api.admin.draftPreview(); rerender(); } catch (e) { toast(e.message, { bad: true }); } } }, '🎲 Try another')),
    info.locked ? h('p', { class: 'lock-line' }, '🔒 Publishing is off: shifts are locking.') : null);
}
