/* PERF: deteksi device lambat SEBELUM render pertama -> html.lite mematikan blur & efek mahal.
   Paksa manual: ?lite=1 (hemat) / ?lite=0 (efek penuh, juga menghapus status 'lambat' yang tersimpan). */
(function () {
  var d = document.documentElement, n = navigator, lite = false;
  try {
    var c = n.connection || {};
    var m = /[?&]lite=([01])/.exec(location.search);
    if (m) localStorage.setItem('iyan_lite', m[1]);
    var saved = localStorage.getItem('iyan_lite');
    var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var lowSpec = (n.hardwareConcurrency || 8) <= 4 || (n.deviceMemory || 8) <= 4 || c.saveData === true;
    lite = reduced || saved === '1' || (saved === null && lowSpec);
  } catch (e) {}
  if (lite) d.classList.add('lite');
  window.__LITE__ = lite;
})();
