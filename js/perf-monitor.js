/* PERF: ukur ~90 frame setelah intro. Kalau rata-rata >26ms (~<38fps) -> aktifkan html.lite & ingat di localStorage.
   Reset: buka dengan ?lite=0 */
(function () {
  if (window.__LITE__ || !window.requestAnimationFrame) return;
  var n = 0, slow = 0, total = 0, last = 0, MAX = 90;
  function tick(t) {
    if (document.hidden) { last = 0; return requestAnimationFrame(tick); }
    if (last) { var dt = t - last; if (dt < 500) { n++; total += dt; if (dt > 34) slow++; } }
    last = t;
    if (n < MAX) return requestAnimationFrame(tick);
    if (slow / n > 0.35 || total / n > 26) {
      document.documentElement.classList.add('lite'); window.__LITE__ = true;
      try { localStorage.setItem('iyan_lite', '1'); } catch (e) {}
    }
  }
  setTimeout(function () { requestAnimationFrame(tick); }, 1500);
})();
