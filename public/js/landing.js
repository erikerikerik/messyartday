// Public front page: menu, pop-ups, gallery, and the sign-in that leads to the board.
import { lockedUntil, accountEmail } from './pin-lock.js';
import { getSession, setSession, signOut } from './session.js';
import { themePicker } from './theme.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
$('.signin-btn').after(themePicker());

const OWNER = 'admin@ecpckids.com';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ------------------------------------------------------------------ where to go after sign-in
const params = new URLSearchParams(location.search);
let next = params.get('next') || (location.hash.startsWith('#/') ? location.hash : '');
if (!/^#\/[\w/-]*$/.test(next)) next = '';
const boardUrl = () => `board/${next || '#/mine'}`;

// Old links like mad.silicalayer.ai/#/admin go straight through when already signed in.
if (getSession() && next) location.replace(boardUrl());

// ------------------------------------------------------------------ menu
const menu = $('.menu-toggle'), nav = $('.navlinks');
menu.addEventListener('click', () => { const open = nav.classList.toggle('open'); menu.setAttribute('aria-expanded', open); menu.textContent = open ? 'Close ×' : 'Menu ☰'; });
$$('a', nav).forEach((a) => a.addEventListener('click', () => { nav.classList.remove('open'); menu.setAttribute('aria-expanded', 'false'); menu.textContent = 'Menu ☰'; }));

// ------------------------------------------------------------------ pop-ups
let active = null, lastFocus = null;
function openModal(modal, focusEl) {
  lastFocus = document.activeElement; active = modal; modal.hidden = false;
  document.body.style.overflow = 'hidden';
  (focusEl || $('button', modal)).focus();
}
function closeModal() {
  if (!active) return;
  active.hidden = true; active = null; document.body.style.overflow = '';
  if (lastFocus) lastFocus.focus();
}
$$('[data-close]').forEach((b) => b.addEventListener('click', closeModal));
$$('.overlay').forEach((o) => o.addEventListener('mousedown', (e) => { if (e.target === o) closeModal(); }));
document.addEventListener('keydown', (e) => {
  if (!active) return;
  if (e.key === 'Escape') closeModal();
  if (active === lightbox && e.key === 'ArrowLeft') showPhoto(index - 1);
  if (active === lightbox && e.key === 'ArrowRight') showPhoto(index + 1);
  if (e.key === 'Tab') {
    const xs = $$('button,input,textarea,select,a[href]', active).filter((x) => x.getClientRects().length && !x.disabled);
    if (!xs.length) return;
    const first = xs[0], last = xs[xs.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
});

// ------------------------------------------------------------------ "get involved" form
const interest = $('#interest'), form = $('#interest-form'), confirmBox = $('#confirmation');
$$('[data-interest]').forEach((b) => b.addEventListener('click', () => {
  form.reset(); form.hidden = false; confirmBox.hidden = true;
  $('#interest-type').value = b.dataset.interest;
  $('#interest-heading').textContent = b.dataset.interest === 'Event updates' ? 'Stay in the loop!' : "Let's get involved!";
  openModal(interest);
}));
form.addEventListener('submit', (e) => { e.preventDefault(); form.reset(); form.hidden = true; confirmBox.hidden = false; confirmBox.focus(); });

// ------------------------------------------------------------------ gallery
const lightbox = $('#lightbox');
const tiles = $$('[data-photo] .art');
let index = 0;
function showPhoto(n) {
  index = (n + tiles.length) % tiles.length;
  const t = tiles[index], big = $('#gallery-image');
  big.className = t.className;
  big.setAttribute('aria-label', t.getAttribute('aria-label'));
  $('.art-emoji', big).textContent = $('.art-emoji', t).textContent;
  $('#gallery-caption').textContent = t.getAttribute('aria-label');
  $('#gallery-count').textContent = `${index + 1} of ${tiles.length}`;
}
$$('[data-photo]').forEach((b) => b.addEventListener('click', () => { showPhoto(Number(b.dataset.photo)); openModal(lightbox); }));
$('#prev').addEventListener('click', () => showPhoto(index - 1));
$('#next').addEventListener('click', () => showPhoto(index + 1));

// ------------------------------------------------------------------ sign in
const signin = $('#signin');
const emailIn = $('#signin-email'), pinIn = $('#signin-pin'), alertBox = $('#signin-alert');
const submitBtn = $('#signin-submit');
let lockTimer = null, checking = false;

function pane(name) {
  $$('.signin-pane', signin).forEach((p) => { p.hidden = p.dataset.pane !== name; });
  const focus = { signin: emailIn.value ? pinIn : emailIn, forgot: $('#forgot-email'), sent: $('#sent-heading'), ok: $('#ok-heading') }[name];
  focus?.focus();
}
function fieldError(input, msg) {
  const p = $(`#${input.id}-err`);
  p.textContent = msg ? `⚠️ ${msg}` : ''; p.hidden = !msg;
  input.setAttribute('aria-invalid', msg ? 'true' : 'false');
}
function showAlert(html, kind = 'bad') {
  alertBox.className = `signin-alert ${kind}`;
  alertBox.innerHTML = html; alertBox.hidden = false;
  alertBox.classList.remove('shake'); void alertBox.offsetWidth; alertBox.classList.add('shake');
}
const isOwner = () => emailIn.value.trim().toLowerCase() === OWNER;
function syncOwner() {
  const o = isOwner();
  $('#owner-note').hidden = !o;
  $('#signin-pin-label').textContent = o ? '6-digit one-time code' : '6-digit PIN';
}

function openSignin(reason) {
  if (getSession()) { location.href = boardUrl(); return; }
  $('#signin-sub').textContent = reason || 'Use a practice account and the six-digit PIN shown below.';
  alertBox.hidden = true; fieldError(emailIn, '');
  $$('.signin-pane', signin).forEach((p) => { p.hidden = p.dataset.pane !== 'signin'; });
  syncOwner(); syncLock();
  openModal(signin, emailIn.value ? pinIn : emailIn);
}
$$('[data-signin]').forEach((b) => b.addEventListener('click', () => openSignin()));

emailIn.addEventListener('input', () => { syncOwner(); syncLock(); if (emailIn.getAttribute('aria-invalid') === 'true' && EMAIL_RE.test(emailIn.value.trim())) fieldError(emailIn, ''); });
pinIn.addEventListener('input', () => { pinIn.value = pinIn.value.replace(/\D/g, '').slice(0, 6); });
$('#show-pin').addEventListener('click', (e) => {
  const show = pinIn.type === 'password';
  pinIn.type = show ? 'text' : 'password';
  e.currentTarget.setAttribute('aria-pressed', String(show));
  e.currentTarget.textContent = show ? '🙈 Hide PIN' : '👁️ Show PIN';
});
$('#owner-send').addEventListener('click', () => { $('#owner-sent').hidden = false; pinIn.focus(); });

function syncLock() {
  clearInterval(lockTimer);
  lockTimer = null;
  if (checking) return;
  alertBox.hidden = true;
  submitBtn.disabled = false;
  submitBtn.textContent = 'Sign in →';
  let until;
  try { until = lockedUntil(emailIn.value); }
  catch {
    submitBtn.disabled = true;
    showAlert('This demo needs browser storage to sign in. Check your browser settings.');
    return;
  }
  if (!until) return;
  const end = new Date(until).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit', second: '2-digit' });
  showAlert(`🔒 Four incorrect attempts. Try again ${end}. Other accounts can still sign in.`);
  submitBtn.disabled = true;
  const tick = () => {
    const left = Math.ceil((until - Date.now()) / 1000);
    if (left <= 0) {
      syncLock();
      if (!submitBtn.disabled) showAlert('You can try again now.', 'info');
      return;
    }
    const pad = n => String(n).padStart(2, '0');
    const hours = Math.floor(left / 3600);
    submitBtn.textContent = 'Locked · ' + (hours ? hours + ':' : '') + pad(Math.floor(left / 60) % 60) + ':' + pad(left % 60);
  };
  lockTimer = setInterval(tick, 1000);
  tick();
}
window.addEventListener('storage', e => {
  if (!signin.hidden && (!e.key || e.key.includes('mad.pin-lock.'))) syncLock();
});
window.addEventListener('pageshow', () => { if (!signin.hidden) syncLock(); });

$('#signin-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (checking || submitBtn.disabled) return;
  const email = emailIn.value.trim();
  if (!EMAIL_RE.test(email)) { fieldError(emailIn, 'Enter a valid email address.'); emailIn.focus(); return; }
  fieldError(emailIn, '');
  const word = isOwner() ? 'code' : 'PIN';
  const pin = pinIn.value;
  if (!pin) { showAlert('Enter your six-digit ' + word + '.'); pinIn.focus(); return; }
  checking = true;
  submitBtn.disabled = true;
  submitBtn.textContent = 'Checking…';
  try {
    const { api } = await import('./api.mock.js');
    const check = () => emailIn.value.trim() === email && !signin.hidden
      ? api.demo.checkPin(email, pin) : null;
    const result = navigator.locks
      ? await navigator.locks.request('mad-pin-' + accountEmail(email), check) : check();
    checking = false;
    syncLock();
    if (!result || result.status === 'locked') { pinIn.value = ''; return; }
    if (result.status === 'ok') {
      setSession(result.email);
      pinIn.value = '';
      pane('ok');
      setTimeout(() => { location.href = boardUrl(); }, 700);
      return;
    }
    pinIn.value = '';
    pinIn.focus();
    const left = result.remaining;
    showAlert(left ? `Incorrect ${word}. ${left} ${left === 1 ? 'try' : 'tries'} left before a temporary lock.`
      : 'Check the email and PIN. Use a practice account listed below.');
  } catch {
    checking = false;
    syncLock();
    showAlert('Couldn’t check the sign-in. Check your connection and browser storage, then try again.');
  }
});

$('#to-forgot').addEventListener('click', () => {
  $('#forgot-email').value = emailIn.value.trim(); fieldError($('#forgot-email'), ''); pane('forgot');
});
$('#forgot-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = $('#forgot-email'), email = f.value.trim();
  if (!EMAIL_RE.test(email)) { fieldError(f, email ? 'That doesn’t look like an email address. Check for a typo.' : 'Type your email first.'); f.focus(); return; }
  fieldError(f, '');
  emailIn.value = email; syncOwner();
  $('#sent-email').textContent = email;
  pane('sent');
});
$$('[data-back]', signin).forEach((b) => b.addEventListener('click', () => { syncLock(); pane('signin'); }));

// ------------------------------------------------------------------ signed-in state on the front page
function syncHeader() {
  const s = getSession();
  $$('.signin-label').forEach((l) => { l.textContent = s ? 'Open the board' : 'Sign in'; l.dataset.short = s ? 'Board' : 'Sign in'; });
  $$('.signin-btn').forEach((b) => b.setAttribute('aria-label', s ? `Open the shift board (signed in as ${s.email})` : 'Sign in to the shift board'));
  let out = $('#front-signout');
  if (s && !out) {
    out = Object.assign(document.createElement('button'), { id: 'front-signout', type: 'button', className: 'front-signout', textContent: 'Sign out' });
    out.addEventListener('click', () => { signOut(); syncHeader(); });
    $('.nav-actions').insertBefore(out, $('.menu-toggle'));
  } else if (!s && out) out.remove();
}
syncHeader();
window.addEventListener('pageshow', syncHeader);

if (!getSession() && next) openSignin('Sign in to see the shift board.');
