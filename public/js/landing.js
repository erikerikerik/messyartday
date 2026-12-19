// Public front page: menu, pop-ups, gallery, and the sign-in that leads to the board.
// Demo rules: any email + any 6 digits signs in. Anything else is a wrong PIN.
// The real app checks the PIN on the server (blueprint 09: rate limits, lockout).
import { getSession, setSession, signOut } from './session.js';
import { setTheme } from './theme.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
// Keep a short pointer bridge between the eyes and the two choices.
const picker = $('.look-picker');
const eyes = $('.look-trigger');
const options = $('#look-options');
let lookTimer;
function showLooks(open) {
  clearTimeout(lookTimer);
  eyes.setAttribute('aria-expanded', String(open));
  options.inert = !open;
}
picker.addEventListener('pointerenter', e => {
  if (e.pointerType !== 'mouse') return;
  clearTimeout(lookTimer);
  lookTimer = setTimeout(() => showLooks(true), 160);
});
picker.addEventListener('pointerleave', e => {
  if (e.pointerType !== 'mouse') return;
  clearTimeout(lookTimer);
  if (!options.contains(document.activeElement)) lookTimer = setTimeout(() => showLooks(false), 220);
});
eyes.addEventListener('click', () => showLooks(options.inert));
eyes.addEventListener('keydown', e => {
  if (e.key !== 'ArrowDown') return;
  e.preventDefault();
  showLooks(true);
  $('[aria-pressed="true"]', options).focus();
});
function dismissLooks() {
  eyes.focus({ preventScroll: true });
  showLooks(false);
}
$$('[data-look]', options).forEach(button => button.addEventListener('click', () => {
  setTheme(button.dataset.look);
  dismissLooks();
}));
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !options.inert) {
    if (picker.contains(document.activeElement)) dismissLooks();
    else showLooks(false);
  }
});
for (const event of ['pointerdown', 'focusin']) {
  document.addEventListener(event, e => { if (!picker.contains(e.target)) showLooks(false); });
}
picker.addEventListener('focusout', e => {
  if (e.relatedTarget && !picker.contains(e.relatedTarget)) showLooks(false);
});

const OWNER = 'admin@ecpckids.com';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_TRIES = 5;
const LOCK_SECONDS = 60;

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
let wrong = 0, lockedUntil = 0, lockTimer = null;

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
  $('#signin-sub').textContent = reason || 'Use the email the school has for you and the 6-digit PIN from your Messy Art Day invite.';
  alertBox.hidden = true; fieldError(emailIn, '');
  $$('.signin-pane', signin).forEach((p) => { p.hidden = p.dataset.pane !== 'signin'; });
  openModal(signin, emailIn.value ? pinIn : emailIn);
}
$$('[data-signin]').forEach((b) => b.addEventListener('click', () => openSignin()));

emailIn.addEventListener('input', () => { syncOwner(); if (emailIn.getAttribute('aria-invalid') === 'true' && EMAIL_RE.test(emailIn.value.trim())) fieldError(emailIn, ''); });
pinIn.addEventListener('input', () => { pinIn.value = pinIn.value.replace(/\D/g, '').slice(0, 6); });
$('#show-pin').addEventListener('click', (e) => {
  const show = pinIn.type === 'password';
  pinIn.type = show ? 'text' : 'password';
  e.currentTarget.setAttribute('aria-pressed', String(show));
  e.currentTarget.textContent = show ? '🙈 Hide PIN' : '👁️ Show PIN';
});
$('#owner-send').addEventListener('click', () => { $('#owner-sent').hidden = false; pinIn.focus(); });

function lockCountdown() {
  const left = Math.ceil((lockedUntil - Date.now()) / 1000);
  if (left <= 0) {
    clearInterval(lockTimer); lockTimer = null; wrong = 0;
    submitBtn.disabled = false; submitBtn.textContent = 'Sign in →';
    showAlert('🔓 You can try again now.', 'info');
    return;
  }
  submitBtn.disabled = true; submitBtn.textContent = `Locked · ${left}s`;
}

$('#signin-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (Date.now() < lockedUntil) return;
  const email = emailIn.value.trim();
  if (!email) { fieldError(emailIn, 'Type your email first.'); emailIn.focus(); return; }
  if (!EMAIL_RE.test(email)) { fieldError(emailIn, 'That doesn’t look like an email address. Check for a typo.'); emailIn.focus(); return; }
  fieldError(emailIn, '');
  const word = isOwner() ? 'code' : 'PIN';
  submitBtn.disabled = true; submitBtn.textContent = 'Checking…';
  setTimeout(() => {
    if (/^\d{6}$/.test(pinIn.value)) {
      setSession(email);
      pane('ok');
      setTimeout(() => { location.href = boardUrl(); }, 700);
      return;
    }
    wrong += 1;
    pinIn.value = ''; pinIn.focus();
    if (wrong >= MAX_TRIES) {
      lockedUntil = Date.now() + LOCK_SECONDS * 1000;
      showAlert(`🔒 <strong>Too many wrong ${word}s.</strong> Wait ${LOCK_SECONDS} seconds, or tap “Forgot your PIN?” to have it sent again.`);
      lockCountdown(); lockTimer = setInterval(lockCountdown, 1000);
      return;
    }
    const left = MAX_TRIES - wrong;
    showAlert(`❌ <strong>That ${word} is wrong.</strong> ${word === 'PIN' ? 'PINs are 6 digits, from your invite email.' : 'Use the 6-digit code we just emailed.'} ${left} ${left === 1 ? 'try' : 'tries'} left.`);
    submitBtn.disabled = false; submitBtn.textContent = 'Sign in →';
  }, 450);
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
$$('[data-back]', signin).forEach((b) => b.addEventListener('click', () => { alertBox.hidden = true; pane('signin'); }));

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
