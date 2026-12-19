// Runs before first paint (CSP blocks inline scripts, so it is its own file).
// Sets <html data-theme> from the saved choice, or Calm if the device asks for less motion or more contrast.
(function () {
  var t;
  try { t = localStorage.getItem('mad.theme'); } catch (e) { /* storage blocked */ }
  if (t !== 'calm' && t !== 'playful') {
    var ask = window.matchMedia && (matchMedia('(prefers-reduced-motion: reduce)').matches || matchMedia('(prefers-contrast: more)').matches);
    t = ask ? 'calm' : 'playful';
  }
  document.documentElement.setAttribute('data-theme', t);
})();
