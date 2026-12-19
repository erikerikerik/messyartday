// Synchronous, before first paint on both pages. The script URL identifies
// the install folder even on board/index.html or a deep hash link.
(function () {
  var path = new URL('../', document.currentScript.src).pathname;
  // Preserve existing root installs. Separate sibling demos on the same host.
  globalThis.madStoragePrefix = path === '/' ? '' : 'mad:' + path + ':';
  var saved;
  try { saved = localStorage.getItem(globalThis.madStoragePrefix + 'mad.theme'); }
  catch (e) { /* storage blocked */ }
  document.documentElement.setAttribute('data-theme', saved === 'calm' ? 'calm' : 'playful');
})();
