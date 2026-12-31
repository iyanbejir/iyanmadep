  // ═══════════════════════════════════════════════════════════
  // SUPABASE CONFIG
  // ═══════════════════════════════════════════════════════════
  const SUPABASE_URL = "https://pmylngrbdpincyuttnmr.supabase.co";
  const SUPABASE_KEY = "sb_publishable_nFQxcOj6AlbHzCVWZZRerQ_3ANHDI8X";
  const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  // ═══════════════════════════════════════════════════════════
  // MUSIC PLAYER — AUTO PLAY + DUAL AUDIO
  // ═══════════════════════════════════════════════════════════
  const bgMusic = document.getElementById('bg-music');

  // ── DAFTAR LAGU (tambah / ubah lagu cukup di sini) ──
  const MUSIC_TRACKS = [
    { title: 'Music 1', url: 'https://mp3tourl.com/audio/1794924179295-78237c1e-d6a4-43e4-acf6-f1ec7e6ffa29.mp3' },
    { title: 'Music 2', url: 'https://mp3tourl.com/audio/1794924195273-7ae67f40-8bb8-4133-8d2e-584482fafe54.mp3' },
    { title: 'Music 3', url: 'https://mp3tourl.com/audio/1794924162770-7c92def1-21a9-487b-b787-23bc49020fb7.mp3' },
    { title: 'Music 4', url: 'https://mp3tourl.com/audio/1794924147404-23a210af-1327-49ca-80ab-360d3258452f.mp3' },
    { title: 'Music 5', url: 'https://www.image2url.com/r2/default/audio/1794665182638-d75d493b-b762-4674-9572-6ee962d6cdfc.mp3' }
  ];

  let ytQueue = [];
  function isVideoUrl(u) { return /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(u || ''); }
  function getOriginalSoundUrl() { try { return HOME_SLIDES.find(isVideoUrl) || null; } catch (e) { return null; } }
  // Playlist = Music 1..5 + "Original Sound" (suara video banner, kalau banner berupa video)
  function getPlaylist() {
    const list = MUSIC_TRACKS.map(t => ({ title: t.title, sub: 'Lagu', url: t.url, type: 'track' }));
    const o = getOriginalSoundUrl();
    if (o) list.push({ title: 'Original Sound', sub: 'Suara video banner', url: o, type: 'orig' });
    ytQueue.forEach(y => list.push(y));
    return list;
  }

  // Audio kedua khusus suara asli video banner (banner sendiri tetap muted, suaranya dari sini)
  const origAudio = new Audio();
  origAudio.preload = 'none';
  origAudio.setAttribute('playsinline', '');

  let currentIndex = 0;
  let errorStreak = 0;
  let mpSeeking = false;
  bgMusic.src = MUSIC_TRACKS[0].url;
  bgMusic.setAttribute('data-src', MUSIC_TRACKS[0].url);

  // ── NOTIFIKASI MEDIA (nama + gambar yang tampil di notif/lockscreen) ──
  const MEDIA_SESSION_INFO = {
    artist: 'Iyan Market',          // ganti nama yang tampil di bawah judul lagu
    album: 'Iyan playlist',          // ganti nama sumber/album
    artworkUrl: 'https://cdn.phototourl.com/anon/2026-11-25-590f59b4-f465-4998-8bd5-6cf6a79ff37b.jpg' // ganti dengan link gambar (persegi, min 512x512)
  };
  function updateMediaSession(it) {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: (it && it.title) || 'Iyan Console',
        artist: (it && it.type === 'yt') ? it.sub : MEDIA_SESSION_INFO.artist,
        album: MEDIA_SESSION_INFO.album,
        artwork: [
          { src: (it && it.thumb) || MEDIA_SESSION_INFO.artworkUrl, sizes: '96x96',   type: 'image/png' },
          { src: (it && it.thumb) || MEDIA_SESSION_INFO.artworkUrl, sizes: '192x192', type: 'image/png' },
          { src: (it && it.thumb) || MEDIA_SESSION_INFO.artworkUrl, sizes: '512x512', type: 'image/png' }
        ]
      });
    } catch (e) {}
  }
  if ('mediaSession' in navigator) {
    navigator.mediaSession.setActionHandler('play', () => toggleMusic());
    navigator.mediaSession.setActionHandler('pause', () => toggleMusic());
    navigator.mediaSession.setActionHandler('previoustrack', () => prevTrack());
    navigator.mediaSession.setActionHandler('nexttrack', () => nextTrack());
    try { navigator.mediaSession.setActionHandler('seekto', (d) => { const p = activePlayer(); if (d && d.seekTime != null) { try { p.currentTime = d.seekTime; } catch (e) {} } }); } catch (e) {}
    try { navigator.mediaSession.setActionHandler('seekbackward', (d) => { const p = activePlayer(); try { p.currentTime = Math.max(0, p.currentTime - ((d && d.seekOffset) || 10)); } catch (e) {} }); } catch (e) {}
    try { navigator.mediaSession.setActionHandler('seekforward', (d) => { const p = activePlayer(); try { p.currentTime = p.currentTime + ((d && d.seekOffset) || 10); } catch (e) {} }); } catch (e) {}
  }
  updateMediaSession(MUSIC_TRACKS[0]); // set dari awal, jangan nunggu next/prev dulu

  function activePlayer() {
    const it = getPlaylist()[currentIndex];
    return playerFor(it);
  }
  function playerFor(it) { return it && it.type === 'orig' ? origAudio : (it && it.type === 'yt' ? ytShim : bgMusic); }

  let isMusicPlaying = false;
  let pendingMusicPlay = false;
  let unlockArmed = false;
  let userPausedManually = false;

  const MP_ICON = {
    play: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
    prev: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h2v12H6zM9.5 12L18 18V6z"/></svg>',
    next: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z"/></svg>',
    note: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>',
    video: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="14" height="14" rx="2"></rect><path d="M22 7l-6 5 6 5z"></path></svg>'
  };

  function fmtTime(t) {
    if (!isFinite(t) || t < 0) return '0:00';
    const m = Math.floor(t / 60), sec = Math.floor(t % 60);
    return m + ':' + String(sec).padStart(2, '0');
  }

  // ── FLOATING DOCK: mengecil jadi 1 tombol saat scroll turun, melebar lagi saat scroll naik / diketuk ──
  var dockCollapsed = false;
  function setDockCollapsed(v) {
    if (dockCollapsed === v) return;
    dockCollapsed = v;
    document.body.classList.toggle('dock-collapsed', v);
  }
  function updateDockMini() {
    const slot = document.getElementById('dock-mini-icon');
    const src = document.querySelector('#dock .nav-btn.active > svg, #dock .nav-btn.active > div');
    if (!slot || !src) return;
    const c = src.cloneNode(true);
    c.removeAttribute('id');
    slot.innerHTML = '';
    slot.appendChild(c);
  }
  (function initDockScroll() {
    const main = document.getElementById('main-content');
    if (!main) return;
    let last = 0, acc = 0;
    main.addEventListener('scroll', () => {
      const y = main.scrollTop, d = y - last; last = y;
      if (y < 24) { acc = 0; setDockCollapsed(false); return; }
      if (d === 0) return;
      if ((d > 0) !== (acc > 0)) acc = 0;
      acc += d;
      if (acc > 28) setDockCollapsed(true);
      else if (acc < -28) setDockCollapsed(false);
    }, { passive: true });
  })();

  // ── MINI PLAYER: muncul saat musik berjalan, tetap ada (tombol jadi play) kalau dijeda ──
  var miniKeep = false;
  function updateMiniPlayer() {
    const el = document.getElementById('mini-player');
    if (!el) return;
    if (isMusicPlaying) miniKeep = true;
    document.body.classList.toggle('has-mini', miniKeep);
    el.classList.toggle('show', miniKeep);
    el.classList.toggle('playing', !!isMusicPlaying);
    if (!miniKeep) return;
    const list = getPlaylist();
    const it = list[currentIndex] || list[0];
    if (!it) return;
    const cover = it.thumb || MEDIA_SESSION_INFO.artworkUrl;
    const cv = document.getElementById('mini-cover');
    if (cv && cv.dataset.src !== cover) { cv.dataset.src = cover; cv.style.backgroundImage = `url("${cover}")`; el.style.setProperty('--mini-cover', `url("${cover}")`); }
    const t = document.getElementById('mini-title'); if (t) t.textContent = it.title || '';
    const sb = document.getElementById('mini-sub'); if (sb) sb.textContent = (it.type === 'yt' ? it.sub : MEDIA_SESSION_INFO.artist) || '';
    const pl = document.getElementById('mini-play'); if (pl) pl.innerHTML = isMusicPlaying ? MP_ICON.pause : MP_ICON.play;
    const h = document.getElementById('mini-heart');
    if (h) {
      if (it.type === 'yt' && YT_ID.test(it.vid || '')) {
        const on = ytIsFav(it.vid);
        h.innerHTML = `<button type="button" class="mini-btn ${on ? 'heart-on' : ''}" onclick="event.stopPropagation(); ytToggleFav('${it.vid}'); updateMiniPlayer()" aria-label="Favorit">${YT_HEART(on)}</button>`;
      } else h.innerHTML = '';
    }
  }

  // Geser ke samping untuk menutup kartu musik (hanya saat dijeda)
  (function initMiniSwipe() {
    const el = document.getElementById('mini-player');
    if (!el) return;
    let sx = 0, sy = 0, dx = 0, drag = false, moved = false, pid = null, w = 0, raf = 0;
    el.addEventListener('pointerdown', e => {
      if (isMusicPlaying || !el.classList.contains('show')) return;
      sx = e.clientX; sy = e.clientY; dx = 0; drag = true; moved = false; pid = e.pointerId;
      w = el.offsetWidth;                                          // dibaca SEKALI (dulu dibaca tiap pointermove = reflow)
    }, { passive: true });
    el.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== pid) return;
      dx = e.clientX - sx;
      if (!moved) {
        if (Math.abs(e.clientY - sy) > Math.abs(dx) && Math.abs(e.clientY - sy) > 8) { drag = false; return; }
        if (Math.abs(dx) < 8) return;
        moved = true; el.classList.add('dragging');
        try { el.setPointerCapture(pid); } catch (_) {}
      }
      if (!raf) raf = requestAnimationFrame(() => {                // tulis style maks. 1x per frame
        raf = 0;
        el.style.transform = `translateX(${dx}px)`;
        el.style.opacity = String(Math.max(0.2, 1 - Math.abs(dx) / (w * 0.8)));
      });
    }, { passive: true });
    const end = e => {
      if (!drag || e.pointerId !== pid) return;
      drag = false;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (!moved) return;
      el.classList.remove('dragging');
      if (Math.abs(dx) > el.offsetWidth * 0.3 && !isMusicPlaying) {
        el.classList.add('dismissing');
        el.style.transform = `translateX(${dx > 0 ? '110%' : '-110%'})`; el.style.opacity = '0';
        setTimeout(() => {
          miniKeep = false;
          el.classList.remove('dismissing', 'show');
          el.style.transform = ''; el.style.opacity = '';
          document.body.classList.remove('has-mini');
        }, 280);
      } else {
        el.classList.add('dismissing');
        el.style.transform = ''; el.style.opacity = '';
        setTimeout(() => el.classList.remove('dismissing'), 300);
      }
      setTimeout(() => { moved = false; }, 60);
    };
    el.addEventListener('pointerup', end, { passive: true });
    el.addEventListener('pointercancel', end, { passive: true });
    // cegah klik (buka menu) setelah geser
    el.addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); } }, true);
  })();

  function updateMusicUI() {
    const iconOn = document.getElementById('icon-music-on');
    const iconOff = document.getElementById('icon-music-off');
    const btn = document.getElementById('music-toggle-btn');
    if (iconOn && iconOff) {
      if (isMusicPlaying) {
        iconOn.classList.remove('hidden');
        iconOff.classList.add('hidden');
        if (btn) { btn.classList.add('music-playing'); btn.classList.remove('music-pending'); }
      } else {
        iconOn.classList.add('hidden');
        iconOff.classList.remove('hidden');
        if (btn) { btn.classList.remove('music-playing'); }
      }
    }
    refreshMusicMenu();
    updateMiniPlayer();
    ytRefreshCard();
  }

  function _tryPlayMusic() {
    if (isMusicPlaying) return;
    const player = activePlayer();
    const p = player.play();
    if (!p || typeof p.then !== 'function') return;
    p.then(() => {
      if (player !== activePlayer()) return;
      isMusicPlaying = true; pendingMusicPlay = false; userPausedManually = false;
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
      const btn = document.getElementById('music-toggle-btn');
      if (btn) btn.classList.remove('music-pending');
      updateMusicUI();
    }).catch(err => {
      if (player !== activePlayer()) return;
      isMusicPlaying = false;
      if (err && err.name === 'NotAllowedError') {
        pendingMusicPlay = true;
        const btn = document.getElementById('music-toggle-btn');
        if (btn) btn.classList.add('music-pending');
        armUnlockForMusic();
      }
      updateMusicUI();
    });
  }

  function armUnlockForMusic() {
    if (unlockArmed) return;
    unlockArmed = true;
    const unlock = () => {
      if (userPausedManually || !pendingMusicPlay) { cleanupUnlock(); return; }
      _tryPlayMusic();
    };
    const cleanupUnlock = () => {
      ['pointerdown','touchstart','keydown','click','scroll'].forEach(evt => document.removeEventListener(evt, unlock, true));
      unlockArmed = false;
    };
    ['pointerdown','touchstart','keydown','click','scroll'].forEach(evt => document.addEventListener(evt, unlock, true));
    window._cleanupMusicUnlock = cleanupUnlock;
  }

  function autoPlayMusic(force = false) {
    if (isMusicPlaying) return;
    if (userPausedManually && !force) return;
    _tryPlayMusic();
  }

  function toggleMusic() {
    if (isMusicPlaying) {
      activePlayer().pause(); isMusicPlaying = false; pendingMusicPlay = false; userPausedManually = true;
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
      const btn = document.getElementById('music-toggle-btn');
      if (btn) btn.classList.remove('music-pending');
      if (window._cleanupMusicUnlock) window._cleanupMusicUnlock();
      updateMusicUI();
    } else {
      userPausedManually = false; _tryPlayMusic();
    }
  }

  // Pindah ke item playlist (tanpa memutar otomatis; pemanggil yang memutuskan)
  function loadItem(i) {
    const list = getPlaylist();
    if (!list.length) return;
    currentIndex = ((i % list.length) + list.length) % list.length;
    const it = list[currentIndex];
    const player = playerFor(it);
    [bgMusic, origAudio, ytShim].forEach(pl => { if (pl !== player) pl.pause(); });
    if (player.getAttribute('data-src') !== it.url) {
      player.src = it.url;
      player.setAttribute('data-src', it.url);
    } else {
      try { player.currentTime = 0; } catch (e) {}
    }
    isMusicPlaying = false;
    updateMediaSession(it);
    if (it.type === 'orig') syncBannerVideo(true);
  }

  function playIndex(i) {
    userPausedManually = false;
    errorStreak = 0;
    loadItem(i);
    updateMusicUI();
    _tryPlayMusic();
  }
  function nextTrack() { playIndex(currentIndex + 1); }
  function prevTrack() {
    const p = activePlayer();
    if (p.currentTime > 3) { try { p.currentTime = 0; } catch (e) {} if (getPlaylist()[currentIndex].type === 'orig') syncBannerVideo(true); return; }
    playIndex(currentIndex - 1);
  }

  // Sinkronkan video banner (muted) dengan audio "Original Sound"
  function syncBannerVideo(force) {
    const v = document.querySelector('#home-slider-track video');
    if (!v) return;
    const it = getPlaylist()[currentIndex];
    if (!it || it.type !== 'orig' || !isMusicPlaying) return;
    if (origAudio.readyState > 0 && v.readyState > 0) {
      if (force || Math.abs(v.currentTime - origAudio.currentTime) > 0.4) {
        try { v.currentTime = origAudio.currentTime; } catch (e) {}
      }
    }
    if (v.paused) v.play().catch(() => {});
  }
  setInterval(() => syncBannerVideo(false), 1000);

  // ── Lagu YouTube Music diputar lewat <audio> biasa (stream via /api/ytm-audio).
  //    Elemen <audio> yang SAMA dipakai untuk semua lagu supaya lanjut otomatis tetap jalan
  //    saat layar mati / aplikasi di latar belakang (iframe YouTube tidak bisa begitu). ──
  // Lagu YouTube diputar lewat pemutar embed resmi YouTube (jalan di HP pengguna, bukan di server).
  // Dibungkus agar punya antarmuka mirip <audio> sehingga sisa kode player tidak perlu diubah.
  const ytShim = (() => {
    const L = {}, attrs = {};
    let yp = null, apiState = 0, vid = null, needLoad = false, ticker = null, meta = false, paused = true, waiters = [], playWaiters = [];
    const self = { isYT: true, error: null, playbackRate: 1 };
    const emit = (n) => (L[n] || []).slice().forEach(f => { try { f.call(self, { type: n }); } catch (e) {} });
    const startTick = () => { if (!ticker) ticker = setInterval(() => emit('timeupdate'), 250); };
    const stopTick = () => { if (ticker) { clearInterval(ticker); ticker = null; } };
    const ready = () => !!(yp && yp.__ready);
    const whenReady = (fn) => { if (ready()) fn(); else { waiters.push(fn); ensure(); } };
    const failAll = (err) => { const w = playWaiters; playWaiters = []; w.forEach(x => x.no(err)); };
    function fail() {
      self.error = { code: 4 }; paused = true; stopTick();
      failAll(Object.assign(new Error('yt'), { name: 'AbortError' }));
      emit('error');
    }
    function onState(e) {
      const st = e.data;
      if (st === 1) {
        paused = false; startTick();
        if (!meta) { meta = true; emit('loadedmetadata'); }
        emit('play'); emit('playing');
        const w = playWaiters; playWaiters = []; w.forEach(x => x.ok());
      } else if (st === 2) { paused = true; stopTick(); emit('pause'); }
      else if (st === 0) { paused = true; stopTick(); emit('ended'); }
    }
    function ensure() {
      if (yp || apiState === 1) return;
      apiState = 1;
      const mk = () => {
        yp = new YT.Player('yt-frame', {
          width: '200', height: '200',
          playerVars: { playsinline: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, iv_load_policy: 3, origin: location.origin },
          events: {
            onReady: () => { yp.__ready = true; apiState = 2; const w = waiters; waiters = []; w.forEach(f => f()); },
            onStateChange: onState,
            onError: fail
          }
        });
      };
      if (window.YT && YT.Player) mk();
      else {
        const prev = window.onYouTubeIframeAPIReady;
        window.onYouTubeIframeAPIReady = () => { try { prev && prev(); } catch (e) {} mk(); };
        const sc = document.createElement('script');
        sc.src = 'https://www.youtube.com/iframe_api'; sc.async = true;
        sc.onerror = () => { apiState = 0; fail(); };
        document.head.appendChild(sc);
      }
    }
    Object.defineProperties(self, Object.getOwnPropertyDescriptors({
      ensure,
      load() {},
      addEventListener(n, f) { (L[n] = L[n] || []).push(f); },
      removeEventListener(n, f) { L[n] = (L[n] || []).filter(x => x !== f); },
      getAttribute(k) { return k in attrs ? attrs[k] : null; },
      setAttribute(k, v) { attrs[k] = String(v); },
      removeAttribute(k) { delete attrs[k]; },
      play() {
        return new Promise((resolve, reject) => {
          if (ready() && !needLoad && yp.getPlayerState && yp.getPlayerState() === 1) return resolve();
          const w = { ok: () => { clearTimeout(w.t); resolve(); }, no: (e) => { clearTimeout(w.t); reject(e); } };
          // kalau 8 detik belum jalan (biasanya autoplay diblokir), anggap perlu tap pengguna
          w.t = setTimeout(() => { playWaiters = playWaiters.filter(x => x !== w); reject(Object.assign(new Error('autoplay'), { name: 'NotAllowedError' })); }, 8000);
          playWaiters.push(w);
          whenReady(() => {
            try {
              if (needLoad && vid) { needLoad = false; meta = false; yp.loadVideoById(vid); }
              else yp.playVideo();
            } catch (e) { w.no(e); }
          });
        });
      },
      pause() { if (ready() && !needLoad) { try { yp.pauseVideo(); } catch (e) {} } },
      get paused() { return paused; },
      get duration() { if (!ready() || needLoad) return NaN; try { return yp.getDuration() || NaN; } catch (e) { return NaN; } },
      get currentTime() { if (!ready() || needLoad) return 0; try { return yp.getCurrentTime() || 0; } catch (e) { return 0; } },
      set currentTime(v) { if (!ready() || needLoad) return; try { yp.seekTo(Math.max(0, v), true); } catch (e) {} },
      get readyState() { return ready() && !needLoad ? 4 : 0; },
      get src() { return attrs.src || ''; },
      set src(u) {
        attrs.src = String(u);
        const m = /[?&]id=([\w-]{6,20})/.exec(String(u));
        vid = m ? m[1] : null; needLoad = true; meta = false; paused = true; self.error = null;
        if (!vid) setTimeout(fail, 0);
      }
    }));
    return self;
  })();

  // ── Event kedua player: hanya player aktif yang dihitung ──
  Array.from(new Set([bgMusic, origAudio, ytShim])).forEach(pl => {
    pl.addEventListener('play', () => {
      if (pl !== activePlayer()) return;
      isMusicPlaying = true; pendingMusicPlay = false;
      if (window._cleanupMusicUnlock) window._cleanupMusicUnlock();
      updateMusicUI();
      if (pl === origAudio) syncBannerVideo(true);
    });
    pl.addEventListener('pause', () => {
      if (pl !== activePlayer()) return;
      isMusicPlaying = false; updateMusicUI();
    });
    // Lagu selesai -> otomatis lanjut ke lagu berikutnya
    pl.addEventListener('ended', () => {
      if (pl !== activePlayer()) return;
      errorStreak = 0;
      nextTrack();
    });
    pl.addEventListener('timeupdate', updateMusicProgress);
    pl.addEventListener('loadedmetadata', updateMusicProgress);
    pl.addEventListener('playing', () => { errorStreak = 0; pl._retrySrc = null; });
    pl.addEventListener('error', () => {
      if (pl !== activePlayer() || !pl.getAttribute('data-src')) return;
      const src = pl.getAttribute('data-src');
      const code = pl.error ? pl.error.code : 0;
      // Untuk <audio> biasa: coba ulang SEKALI dulu (koneksi putus sesaat)
      if (!pl.isYT && pl._retrySrc !== src) {
        pl._retrySrc = src;
        pl.src = src + (src.indexOf('?') > -1 ? '&' : '?') + 'r=' + Date.now();
        const pr = pl.play(); if (pr && pr.catch) pr.catch(() => {});
        return;
      }
      pl._retrySrc = null;
      errorStreak++;
      if (errorStreak >= getPlaylist().length) { errorStreak = 0; try { showToast('Semua lagu gagal dimuat', 'error'); } catch (e) {} return; }
      try { showToast(pl.isYT ? 'Lagu YouTube ini tidak bisa diputar, lanjut ke berikutnya' : 'Lagu gagal dimuat (kode ' + code + '), lanjut ke berikutnya', 'error'); } catch (e) {}
      // Lanjut ke lagu berikutnya (lagu manual) TANPA mereset errorStreak
      userPausedManually = false; loadItem(currentIndex + 1); updateMusicUI(); _tryPlayMusic();
    });
  });

  // ── UI MENU PLAYLIST ──
  function openMusicMenu(tab) {
    if (document.getElementById('music-menu')) { if (tab) mpSetTab(tab); return; }
    mpTab = tab || 'list';
    const wrap = document.createElement('div');
    wrap.id = 'music-menu';
    wrap.className = 'mp-overlay';
    wrap.addEventListener('click', e => { if (e.target === wrap) closeMusicMenu(); });
    wrap.innerHTML = `
      <div class="mp-sheet">
        <div class="mp-grip"></div>
        <div class="mp-head"><h3>Playlist</h3><button class="mp-close" onclick="closeMusicMenu()" aria-label="Tutup">&times;</button></div>
        <div class="mp-now">
          <div class="mp-now-top">
            <div class="mp-cover" id="mp-cover"></div>
            <div style="min-width:0;flex:1;">
              <div class="mp-title" id="mp-title"></div>
              <div class="mp-sub" id="mp-sub"></div>
            </div>
            <span id="mp-heart"></span>
            <div class="mp-eq" id="mp-eq"><i></i><i></i><i></i></div>
          </div>
          <input type="range" class="mp-seek" id="mp-seek" min="0" max="1000" value="0" step="1">
          <div class="mp-times"><span id="mp-cur">0:00</span><span id="mp-dur">0:00</span></div>
          <div class="mp-controls">
            <button class="mp-btn" onclick="prevTrack()" aria-label="Sebelumnya">${MP_ICON.prev}</button>
            <button class="mp-btn main" id="mp-play" onclick="toggleMusic()" aria-label="Putar / Jeda"></button>
            <button class="mp-btn" onclick="nextTrack()" aria-label="Berikutnya">${MP_ICON.next}</button>
          </div>
        </div>
        <div class="mp-tabs">
          <button id="mp-tab-list" onclick="mpSetTab('list')">Playlist</button>
          <button id="mp-tab-lyrics" onclick="mpSetTab('lyrics')">Lirik</button>
        </div>
        <div id="mp-pane-list">
          <div class="mp-list-label">Daftar Putar · lanjut otomatis</div>
          <div id="mp-list"></div>
        </div>
        <div id="mp-pane-lyrics" style="display:none">
          <div class="ly-search">
            <input id="ly-q" type="search" placeholder="Lirik salah? cari manual: judul - artis" onkeydown="if(event.key==='Enter')lyManual()">
            <button class="mp-btn" style="width:36px;height:36px" onclick="lyManual()" aria-label="Cari lirik"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"></circle><path d="m21 21-4.3-4.3"></path></svg></button>
          </div>
          <div id="mp-lyrics" class="ly-box"></div>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    const seek = document.getElementById('mp-seek');
    const startSeek = () => { mpSeeking = true; };
    const endSeek = () => { mpSeeking = false; };
    ['pointerdown', 'touchstart', 'mousedown'].forEach(ev => seek.addEventListener(ev, startSeek, { passive: true }));
    ['pointerup', 'touchend', 'mouseup', 'change'].forEach(ev => seek.addEventListener(ev, endSeek, { passive: true }));
    seek.addEventListener('input', () => seekMusic(seek.value));
    refreshMusicMenu();
    mpSetTab(mpTab);
  }

  function closeMusicMenu() { document.getElementById('music-menu')?.remove(); mpSeeking = false; }

  function seekMusic(v) {
    const p = activePlayer();
    if (!p.duration || !isFinite(p.duration)) return;
    try { p.currentTime = (v / 1000) * p.duration; } catch (e) {}
    const cur = document.getElementById('mp-cur'); if (cur) cur.textContent = fmtTime(p.currentTime);
    if (getPlaylist()[currentIndex].type === 'orig') syncBannerVideo(true);
  }

  let _posT = 0;
  function updatePositionState(p) {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
    const now = Date.now(); if (now - _posT < 1000) return; _posT = now;
    const d = p.duration; if (!d || !isFinite(d)) return;
    try { navigator.mediaSession.setPositionState({ duration: d, playbackRate: p.playbackRate || 1, position: Math.max(0, Math.min(p.currentTime || 0, d)) }); } catch (e) {}
  }

  function updateMusicProgress() {
    const p = activePlayer();
    updatePositionState(p);
    if (!document.getElementById('music-menu') || mpSeeking) return;
    lyTick();
    const seek = document.getElementById('mp-seek');
    const cur = document.getElementById('mp-cur');
    const dur = document.getElementById('mp-dur');
    if (!seek) return;
    const d = p.duration;
    if (d && isFinite(d)) seek.value = Math.round((p.currentTime / d) * 1000); else seek.value = 0;
    if (cur) cur.textContent = fmtTime(p.currentTime);
    if (dur) dur.textContent = fmtTime(d);
  }

  function refreshMusicMenu() {
    if (!document.getElementById('music-menu')) return;
    const list = getPlaylist();
    const it = list[currentIndex] || list[0];
    if (!it) return;
    const set = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };
    set('mp-cover', it.type === 'orig' ? MP_ICON.video : MP_ICON.note);
    set('mp-title', ytEsc(it.title));
    set('mp-sub', ytEsc(it.sub));
    set('mp-play', isMusicPlaying ? MP_ICON.pause : MP_ICON.play);
    set('mp-heart', it.type === 'yt' ? ytHeartBtn(it.vid) : '');
    document.getElementById('mp-eq')?.classList.toggle('on', isMusicPlaying);
    set('mp-list', list.map((t, i) => {
      const active = i === currentIndex;
      return `<div class="mp-item ${active ? 'active' : ''}" onclick="playIndex(${i})">
        <div class="mp-num">${t.type === 'orig' ? MP_ICON.video.replace(/width="22" height="22"/, 'width="16" height="16"') : (i + 1)}</div>
        <div style="flex:1;min-width:0;"><div class="mp-item-title">${ytEsc(t.title)}</div><div class="mp-item-sub">${ytEsc(t.sub)}</div></div>
        ${t.type === 'yt' ? ytHeartBtn(t.vid) : ''}
        ${active ? `<div class="mp-eq ${isMusicPlaying ? 'on' : ''}"><i></i><i></i><i></i></div>` : ''}
      </div>`;
    }).join(''));
    if (mpTab === 'lyrics' && LY.key !== lyKeyOf(it)) loadLyrics(it);
    updateMusicProgress();
  }

  // ═══════════════════════════════════════════════════════════
  // YT MUSIC (kartu di Home) — butuh server.js (lihat petunjuk)
  // ═══════════════════════════════════════════════════════════
  const YTM_API = ''; // kosong = pakai /api/ytm-search di domain yang sama (Vercel). Isi hanya kalau API-nya di domain lain
  let ytResults = [];

  function ytRefreshCard() {
    const c = document.getElementById('ytm-card'); if (!c) return;
    const it = getPlaylist()[currentIndex]; if (!it) return;
    const img = it.thumb ? `url("${it.thumb}")` : '';
    const cov = document.getElementById('ytm-cover');
    cov.style.backgroundImage = img;
    cov.innerHTML = it.thumb ? '' : (it.type === 'orig' ? MP_ICON.video : MP_ICON.note);
    document.getElementById('ytm-bg').style.backgroundImage = img;
    document.getElementById('ytm-title').textContent = it.title;
    document.getElementById('ytm-sub').textContent = it.sub;
    document.getElementById('ytm-play').innerHTML = isMusicPlaying ? MP_ICON.pause : MP_ICON.play;
    document.getElementById('ytm-eq').classList.toggle('on', isMusicPlaying);
    c.classList.toggle('on', isMusicPlaying);
  }
  function ytSeek(e) {
    const p = activePlayer(); if (!p.duration || !isFinite(p.duration)) return;
    const r = e.currentTarget.getBoundingClientRect();
    try { p.currentTime = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * p.duration; } catch (x) {}
    if (getPlaylist()[currentIndex].type === 'orig') syncBannerVideo(true);
  }
  setInterval(() => {
    const b = document.getElementById('ytm-prog'); if (!b) return;
    const p = activePlayer(), d = p.duration;
    b.style.width = (d && isFinite(d) ? (p.currentTime / d) * 100 : 0) + '%';
  }, 500);

  // ── Favorit & riwayat pencarian (tersimpan di localStorage, tetap ada walau tab ditutup / refresh) ──
  function ytEsc(s) { return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  const YT_ID = /^[\w-]{11}$/;
  const ytThumb = u => (/^https:\/\/[^"'()\s]+$/.test(u || '') ? u : '');
  function ytLoad(k) { try { const v = JSON.parse(localStorage.getItem(k)); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function ytStore(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function ytItem(f) { return { title: f.title, sub: f.sub || 'YouTube Music', url: `/api/ytm-audio?id=${f.id}`, type: 'yt', thumb: ytThumb(f.thumb), vid: f.id }; }
  let ytFavs = ytLoad('ytm_favs').filter(f => f && YT_ID.test(f.id)).map(f => ({ id: f.id, title: String(f.title || ''), sub: String(f.sub || ''), thumb: ytThumb(f.thumb) }));
  let ytHist = ytLoad('ytm_hist').filter(h => typeof h === 'string' && h).slice(0, 15);
  let ytView = 'hist', ytStatus = '';
  ytFavs.forEach(f => ytQueue.push(ytItem(f))); // favorit langsung masuk playlist

  function YT_HEART(on) { return `<svg width="18" height="18" viewBox="0 0 24 24" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21.2l7.8-7.7 1-1.1a5.5 5.5 0 0 0 0-7.8z"/></svg>`; }
  function ytIsFav(id) { return ytFavs.some(f => f.id === id); }
  function ytHeartBtn(id) { const on = ytIsFav(id); return `<button class="ytm-h ${on ? 'on' : ''}" onclick="event.stopPropagation();ytToggleFav('${id}')" aria-label="Favorit">${YT_HEART(on)}</button>`; }
  // buang dari playlist (kecuali sedang diputar), jaga index tetap benar
  function ytDrop(id) {
    const idx = getPlaylist().findIndex(t => t.vid === id);
    if (idx < 0 || idx === currentIndex) return;
    ytQueue.splice(ytQueue.findIndex(t => t.vid === id), 1);
    if (idx < currentIndex) currentIndex--;
  }
  function ytToggleFav(id) {
    if (!YT_ID.test(id)) return;
    const i = ytFavs.findIndex(f => f.id === id);
    if (i >= 0) { ytFavs.splice(i, 1); ytDrop(id); }
    else {
      const q = ytQueue.find(t => t.vid === id), r = ytResults.find(x => x.videoId === id);
      const f = q ? { id, title: q.title, sub: q.sub, thumb: q.thumb } : r ? { id, title: r.title, sub: r.subtitle, thumb: ytThumb(r.thumbnail) } : null;
      if (!f) return;
      ytFavs.push(f);
      if (!q) ytQueue.push(ytItem(f));
    }
    ytStore('ytm_favs', ytFavs);
    if (document.getElementById('ytm-res')?.classList.contains('open')) ytRenderRes();
    refreshMusicMenu();
  }
  function ytAddHist(q) { ytHist = [q, ...ytHist.filter(h => h.toLowerCase() !== q.toLowerCase())].slice(0, 15); ytStore('ytm_hist', ytHist); }
  function ytDelHist(i) { ytHist.splice(i, 1); ytStore('ytm_hist', ytHist); ytRenderRes(); }
  function ytClearHist() { ytHist = []; ytStore('ytm_hist', ytHist); ytRenderRes(); }
  function ytHistSearch(i) { const q = ytHist[i]; if (!q) return; document.getElementById('ytm-q').value = q; ytSearch(); }
  function ytOpen(v) { ytView = v; ytRenderRes(); }
  function ytClose() { const b = document.getElementById('ytm-res'); if (b) b.className = 'ytm-res'; }

  function ytRenderRes() {
    const box = document.getElementById('ytm-res'); if (!box) return;
    box.className = 'ytm-res open';
    const tab = (v, l) => `<button class="${ytView === v ? 'on' : ''}" onclick="ytOpen('${v}')">${l}</button>`;
    const tabs = `<div class="ytm-tabs">${tab('res', 'Hasil')}${tab('hist', 'Riwayat')}${tab('fav', 'Favorit (' + ytFavs.length + ')')}<span style="flex:1"></span><button onclick="ytClose()" aria-label="Tutup">&times;</button></div>`;
    const empty = t => `<div class="ytm-s" style="padding:8px;white-space:normal">${t}</div>`;
    const row = (img, t, sub, id, act) => `<div class="ytm-r" onclick="${act}"><img src="${ytEsc(img)}" alt=""><div style="min-width:0;flex:1"><div class="ytm-t" style="font-size:12px">${ytEsc(t)}</div><div class="ytm-s">${ytEsc(sub)}</div></div>${ytHeartBtn(id)}</div>`;
    let h;
    if (ytView === 'res') h = ytStatus ? empty(ytStatus) : ytResults.length ? ytResults.map((x, i) => row(x.thumbnail, x.title, x.subtitle, x.videoId, `ytPlay(${i})`)).join('') : empty('Belum ada hasil. Ketik judul lagu lalu cari.');
    else if (ytView === 'fav') h = ytFavs.length ? ytFavs.map(f => row(f.thumb, f.title, f.sub, f.id, `ytPlayId('${f.id}')`)).join('') : empty('Belum ada favorit. Tekan ikon hati di lagu yang kamu suka.');
    else h = ytHist.length ? ytHist.map((q, i) => `<div class="ytm-r" onclick="ytHistSearch(${i})"><div class="ytm-s" style="font-size:14px">🕘</div><div class="ytm-t" style="font-size:12px;flex:1">${ytEsc(q)}</div><button class="ytm-h" onclick="event.stopPropagation();ytDelHist(${i})" aria-label="Hapus">&times;</button></div>`).join('') + '<div style="text-align:center"><button class="ytm-clr" onclick="ytClearHist()">Hapus semua riwayat</button></div>' : empty('Belum ada riwayat pencarian.');
    box.innerHTML = tabs + h;
  }

  async function ytSearch() {
    const q = document.getElementById('ytm-q')?.value.trim(); if (!q) return;
    ytAddHist(q); ytView = 'res';
    ytStatus = 'Mencari…'; ytResults = []; ytRenderRes();
    try {
      const r = await fetch(`${YTM_API}/api/ytm-search?q=${encodeURIComponent(q)}`);
      const j = await r.json();
      if (!j.status) throw new Error(j.error || 'gagal');
      ytResults = (j.data || []).filter(x => YT_ID.test(x.videoId || '') && x.type !== 'artist' && x.type !== 'album').slice(0, 10);
      ytStatus = ytResults.length ? '' : 'Tidak ada hasil.';
    } catch (e) { ytStatus = 'Gagal: ' + ytEsc(e.message); }
    ytRenderRes();
  }
  function ytPlay(i) {
    const x = ytResults[i]; if (!x) return;
    if (!ytQueue.some(t => t.vid === x.videoId)) ytQueue.push(ytItem({ id: x.videoId, title: x.title, sub: x.subtitle, thumb: x.thumbnail }));
    ytPlayId(x.videoId);
  }
  function ytPlayId(id) { const t = ytQueue.find(q => q.vid === id); if (t) playIndex(getPlaylist().indexOf(t)); }
  if (ytFavs.length) setTimeout(() => ytShim.ensure(), 1500); // siapkan pemutar kalau sudah punya favorit
  // kartu ikut ter-update setiap Home dirender ulang
  { const _rh = renderHome; renderHome = function () { const r = _rh.apply(this, arguments); ytRefreshCard(); return r; }; }

  // ═══════════════════════════════════════════════════════════
  // LIRIK  (sinkron dari LRCLIB; cadangan: teks lirik dari YouTube Music)
  // ═══════════════════════════════════════════════════════════
  let mpTab = 'list';
  const LY = { key: '', status: 'idle', synced: [], plain: '', source: '', active: -1 };
  const lyCache = {};
  const lyEnc = encodeURIComponent;
  function lyKeyOf(it) { return it ? (it.vid || it.url || it.title) : ''; }

  function lyClean(t) {
    return String(t || '')
      .replace(/\([^)]*\)|\[[^\]]*\]|【[^】]*】/g, ' ')
      .replace(/\b(official|lyrics?|lirik|video|audio|music video|mv|hd|hq|slowed|reverb|remix|live)\b/gi, ' ')
      .replace(/[|｜].*$/, ' ')
      .replace(/\s+/g, ' ').trim();
  }
  function lyGuess(it) {
    const title = it.title || '';
    const parts = String(it.sub || '').split('•').map(x => x.trim()).filter(Boolean);
    let artist = '';
    if (parts.length && /^(song|video|lagu)$/i.test(parts[0])) artist = parts[1] || '';
    else if (parts.length) artist = parts[0];
    const m = title.match(/^(.+?)\s+[-–]\s+(.+)$/);
    return {
      track: lyClean(title), artist: lyClean(artist), raw: lyClean(title),
      alt: m ? { artist: lyClean(m[1]), track: lyClean(m[2]) } : null
    };
  }
  function lyParseLrc(str) {
    const out = [];
    String(str || '').split('\n').forEach(line => {
      const re = /\[(\d+):(\d+(?:\.\d+)?)\]/g;
      let m, last = 0; const times = [];
      while ((m = re.exec(line))) { times.push(parseInt(m[1], 10) * 60 + parseFloat(m[2])); last = re.lastIndex; }
      const text = line.slice(last).trim();
      times.forEach(t => out.push({ t, text }));
    });
    return out.sort((a, b) => a.t - b.t);
  }
  async function lyJson(url, ms) {
    const c = new AbortController(); const tm = setTimeout(() => c.abort(), ms || 9000);
    try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) return null; return await r.json(); }
    catch (e) { return null; }
    finally { clearTimeout(tm); }
  }
  function lyPick(list) {
    if (!Array.isArray(list)) return null;
    const a = list.find(x => x && x.syncedLyrics);
    if (a) return { synced: lyParseLrc(a.syncedLyrics), plain: a.plainLyrics || '', source: 'LRCLIB' };
    const b = list.find(x => x && x.plainLyrics);
    if (b) return { synced: [], plain: b.plainLyrics, source: 'LRCLIB' };
    return null;
  }
  async function lyFetchAll(g, vid) {
    const L = 'https://lrclib.net/api/search?';
    const tries = [];
    if (g.artist && g.track) tries.push(`${L}track_name=${lyEnc(g.track)}&artist_name=${lyEnc(g.artist)}`);
    if (g.alt) tries.push(`${L}track_name=${lyEnc(g.alt.track)}&artist_name=${lyEnc(g.alt.artist)}`);
    tries.push(`${L}q=${lyEnc((g.artist + ' ' + g.track).trim())}`);
    if (g.alt) tries.push(`${L}q=${lyEnc((g.alt.artist + ' ' + g.alt.track).trim())}`);
    for (const u of tries) { const r = lyPick(await lyJson(u)); if (r) return r; }
    if (vid && YT_ID.test(vid)) {
      const j = await lyJson(`/api/ytm-lyrics?id=${vid}`, 15000);
      if (j && j.status && j.data && j.data.text) return { synced: [], plain: j.data.text, source: j.data.source || 'YouTube Music' };
    }
    return { synced: [], plain: '', source: '', none: true };
  }
  function applyLy(key, res) {
    Object.assign(LY, { key, status: res.none ? 'none' : 'ready', synced: res.synced || [], plain: res.plain || '', source: res.source || '', active: -1 });
    renderLyrics();
  }
  async function loadLyrics(it) {
    if (!it) return;
    const key = lyKeyOf(it);
    if (it.type === 'orig') { Object.assign(LY, { key, status: 'none', synced: [], plain: '', source: '', active: -1 }); renderLyrics(); return; }
    if (lyCache[key]) { applyLy(key, lyCache[key]); return; }
    Object.assign(LY, { key, status: 'loading', synced: [], plain: '', source: '', active: -1 });
    renderLyrics();
    const res = await lyFetchAll(lyGuess(it), it.vid);
    lyCache[key] = res;
    if (LY.key === key) applyLy(key, res);
  }
  async function lyManual() {
    const q = (document.getElementById('ly-q')?.value || '').trim(); if (!q) return;
    const it = getPlaylist()[currentIndex]; const key = lyKeyOf(it);
    Object.assign(LY, { key, status: 'loading', synced: [], plain: '', source: '', active: -1 });
    renderLyrics();
    const r = lyPick(await lyJson(`https://lrclib.net/api/search?q=${lyEnc(q)}`));
    const res = r || { synced: [], plain: '', source: '', none: true };
    lyCache[key] = res;
    if (LY.key === key) applyLy(key, res);
  }
  function renderLyrics() {
    const box = document.getElementById('mp-lyrics'); if (!box) return;
    let h;
    if (LY.status === 'loading') h = '<div class="ly-msg">Mencari lirik…</div>';
    else if (LY.status === 'ready' && LY.synced.length) h = LY.synced.map((l, i) => `<div class="ly-line" data-i="${i}" onclick="lySeek(${i})">${ytEsc(l.text || '♪')}</div>`).join('');
    else if (LY.status === 'ready') h = `<div class="ly-plain">${ytEsc(LY.plain)}</div>`;
    else h = '<div class="ly-msg">Lirik tidak ditemukan untuk lagu ini.<br>Coba cari manual di kolom atas.</div>';
    if (LY.status === 'ready' && LY.source) h += `<div class="ly-src">Sumber: ${ytEsc(LY.source)}${LY.synced.length ? ' · sinkron' : ''}</div>`;
    box.innerHTML = h; box.scrollTop = 0; LY.active = -1;
    lyTick();
  }
  function lySeek(i) {
    const l = LY.synced[i]; if (!l) return;
    try { activePlayer().currentTime = l.t; } catch (e) {}
    if (getPlaylist()[currentIndex].type === 'orig') syncBannerVideo(true);
  }
  function lyTick() {
    if (mpTab !== 'lyrics' || LY.status !== 'ready' || !LY.synced.length) return;
    const box = document.getElementById('mp-lyrics'); if (!box) return;
    const t = activePlayer().currentTime + 0.25;
    let idx = -1;
    for (let i = 0; i < LY.synced.length; i++) { if (LY.synced[i].t <= t) idx = i; else break; }
    if (idx === LY.active) return;
    const old = box.querySelector('.ly-line.on'); if (old) old.classList.remove('on');
    LY.active = idx;
    const el = idx >= 0 ? box.querySelector(`.ly-line[data-i="${idx}"]`) : null;
    if (el) {
      el.classList.add('on');
      try { box.scrollTo({ top: el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2, behavior: 'smooth' }); } catch (e) {}
    }
  }
  function mpSetTab(t) {
    mpTab = t;
    const a = document.getElementById('mp-pane-list'), b = document.getElementById('mp-pane-lyrics');
    if (!a || !b) return;
    a.style.display = t === 'list' ? '' : 'none';
    b.style.display = t === 'lyrics' ? '' : 'none';
    ['list', 'lyrics'].forEach(k => document.getElementById('mp-tab-' + k)?.classList.toggle('on', k === t));
    if (t === 'lyrics') {
      const it = getPlaylist()[currentIndex]; if (!it) return;
      const box = document.getElementById('mp-lyrics');
      if (LY.key !== lyKeyOf(it)) loadLyrics(it);
      else if (box && !box.innerHTML) renderLyrics();
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    try { activePlayer().load(); } catch(e) {}
    setTimeout(() => { if (!isMusicPlaying) _tryPlayMusic(); }, 150);
  });

  // ═══════════════════════════════════════════════════════════
  // SLIDER HOME
  // ═══════════════════════════════════════════════════════════
  // GANTI 3 LINK DI BAWAH INI. Bisa gambar (.jpg/.png/.webp) atau video (.mp4/.webm) — link harus langsung ke file
  const HOME_SLIDES = [
    'https://www.image2url.com/r2/default/videos/1795565732996-872e9297-d037-4eb8-ad1c-5c0aa8d2a3ff.mp4'
  ];
  let sliderInterval = null;
  let currentSlideIndex = 0;
  let startX = 0;
  let isDragging = false;
  let dragPointerId = null;

  function startHomeSlider() {
    clearInterval(sliderInterval);
    updateSliderPosition();
    sliderInterval = setInterval(() => {
      if (document.hidden) return;
      currentSlideIndex = (currentSlideIndex + 1) % HOME_SLIDES.length;
      updateSliderPosition();
    }, 3500);
  }

  function updateSliderPosition() {
    const track = document.getElementById('home-slider-track');
    if (!track) return;
    track.style.transform = `translateX(-${currentSlideIndex * 100}%)`;
    updateDots();
  }

  function updateDots() {
    const dots = document.querySelectorAll('.slider-dot');
    dots.forEach((dot, index) => {
      if (index === currentSlideIndex) { dot.classList.add('bg-white', 'opacity-100', 'scale-125'); dot.classList.remove('bg-white/50', 'opacity-50'); }
      else { dot.classList.remove('bg-white', 'opacity-100', 'scale-125'); dot.classList.add('bg-white/50', 'opacity-50'); }
    });
  }

  function initSliderSwipe() {
    const sliderContainer = document.getElementById('home-slider-container');
    if (!sliderContainer) return;
    const handleStart = (x) => { startX = x; isDragging = true; clearInterval(sliderInterval); };
    const handleEnd = (x) => {
      if (!isDragging) return;
      isDragging = false;
      let diff = startX - x;
      if (diff > 50) currentSlideIndex = (currentSlideIndex + 1) % HOME_SLIDES.length;
      else if (diff < -50) currentSlideIndex = (currentSlideIndex - 1 + HOME_SLIDES.length) % HOME_SLIDES.length;
      updateSliderPosition();
      startHomeSlider();
    };
    sliderContainer.addEventListener('touchstart', (e) => handleStart(e.touches[0].clientX), { passive: true });
    sliderContainer.addEventListener('touchend', (e) => handleEnd(e.changedTouches[0].clientX), { passive: true });
    sliderContainer.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') return; dragPointerId = e.pointerId; handleStart(e.clientX); });
    sliderContainer.addEventListener('pointerup', (e) => { if (e.pointerType === 'touch') return; if (dragPointerId !== null && e.pointerId !== dragPointerId) return; dragPointerId = null; handleEnd(e.clientX); });
    sliderContainer.addEventListener('pointercancel', () => { dragPointerId = null; isDragging = false; startHomeSlider(); });
    sliderContainer.addEventListener('dragstart', (e) => e.preventDefault());
  }

  // ═══════════════════════════════════════════════════════════
  // GLOBAL RIPPLE & UTILS
  // ═══════════════════════════════════════════════════════════
  document.addEventListener('pointerdown', (e) => {
    if (window.__LITE__) return;                                   // mode hemat: cukup efek :active
    const btn = e.target.closest('button, .premium-product-card, .panel-box-item, .account-chip');
    if (!btn || btn.disabled) return;
    const rect = btn.getBoundingClientRect();                      // BACA layout dulu...
    const size = Math.max(rect.width, rect.height, 40);
    const ripple = document.createElement('span');                 // ...baru TULIS (tidak ada layout thrash)
    ripple.className = 'ripple-effect';
    ripple.style.cssText = 'width:' + size + 'px;height:' + size + 'px;left:' + (e.clientX - rect.left - size / 2) + 'px;top:' + (e.clientY - rect.top - size / 2) + 'px';
    ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
    btn.appendChild(ripple);
  }, { passive: true });

  function copyToClipboard(text, btnElement = null) {
    const originalText = btnElement ? btnElement.textContent : '';
    const handleSuccess = () => { if (btnElement) { btnElement.textContent = '✓'; setTimeout(() => { btnElement.textContent = originalText; }, 1500); } else alert('Berhasil disalin!'); };
    const handleError = () => {
        const textArea = document.createElement("textarea"); textArea.value = text; textArea.style.position = "fixed"; textArea.style.left = "-999999px"; document.body.appendChild(textArea); textArea.focus(); textArea.select();
        try { document.execCommand('copy'); handleSuccess(); } catch (err) { alert('Gagal menyalin teks. Silakan salin manual.'); }
        textArea.remove();
    };
    if (navigator.clipboard && window.isSecureContext) { navigator.clipboard.writeText(text).then(handleSuccess).catch(handleError); } else handleError();
  }

  function toggleQR(checkbox) {
    const wrap = document.getElementById('qr-donate-wrap');
    if (!wrap) return;
    wrap.classList.toggle('hidden', !checkbox.checked);
  }

  async function downloadQR(url, filename = 'qr-code.png') {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error('fetch gagal');
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
      showToast('QR berhasil diunduh.', 'success');
    } catch (e) {
      window.open(url, '_blank');
      showToast('Gagal unduh otomatis, membuka gambar di tab baru.', 'info');
    }
  }

  const WA_NUMBER = "639753537432";
  let cropperInstance = null;
  let currentCropType = 'avatar';

  const AM_CFG = {
    FIREBASE_KEY: "AIzaSyDtG1AU22ErnQD60AzBAcaknySiz9_CEq0", IDT_BASE: "https://www.googleapis.com/identitytoolkit/v3/relyingparty",
    VFY_URL: "https://us-central1-alight-creative.cloudfunctions.net/verifyPurchase",
    PRODUCT_TOKEN: "mmgaobamlahbbeccfplmbkbb.AO-J1OzqG0or_GJJIx-ms8GrTm-jaglCRfhQSRPUZKpl2YspYS-oN7_94uv8RC5vQbvd_Ios2pPDStZ2n7F0hLE3FiOU7HS3R6Fquulv5xLXFECSv4ctElw",
    FIREBASE_INSTANCE_ID: "cSDnCyp3T-uwp07z3tL86T:APA91bFkmvvsHw5nnqa1SBFci-99DRsKClLiETdRrVcJjS5yBx1v_FbCb1d8WhBuea_zmwnYBktyTIzcRhN4b6uNOUur9wPc0gKXmJDoZic0LhNq5V2s0xI",
    PRODUCT_ID: "am.full.sub.annual.19q4", CUSTOM_ORDER_PREFIX: "iyanprem", ANDROID_CERT: "ECA6BF91B8715A6F810ED0BBFC65B6CD578F52A8",
    ANDROID_PACKAGE: "com.alightcreative.motion", ANDROID_MIN_VERSION: "585", TIMEOUT: 30000
  };

  // AM Premium v2 — flow: email > magic link > selesai (tanpa VIP key)
  // Dipanggil lewat proxy /api/am-send-link & /api/am-verify-link (same-origin) biar tidak kena CORS.
  // Catatan: am.noxxyrorr.biz.id dikonfirmasi MENOLAK request langsung dari browser (CORS) DAN
  // sempat menolak request dari IP server Vercel (Cloudflare bot-challenge). Kalau proxy ini kena
  // 403 "Just a moment...", solusinya di sisi upstream: minta pemilik AM whitelist IP/region Vercel.
  const AM_V2_CFG = { SEND_URL: "/api/am2", VERIFY_URL: "/api/am2", TIMEOUT: 30000, CUSTOM_ORDER_PREFIX: "IYAN-POREPER" };
  let amPremiumV2State = { email: null, cookie: null, fp: null };
  function _genOrderIdV2() { const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'; let used = []; try { used = JSON.parse(localStorage.getItem('iyan_amv2_used_oids') || '[]'); } catch(e) {} for (let i = 0; i < 30; i++) { const arr = new Uint8Array(8); crypto.getRandomValues(arr); let sfx = ''; for (let j = 0; j < 8; j++) sfx += alphabet[arr[j] % 36]; const oid = `${AM_V2_CFG.CUSTOM_ORDER_PREFIX}-${sfx}`; if (!used.includes(oid)) { used.push(oid); try { localStorage.setItem('iyan_amv2_used_oids', JSON.stringify(used.slice(-500))); } catch(e) {} return oid; } } return `${AM_V2_CFG.CUSTOM_ORDER_PREFIX}-${Date.now().toString(36).toUpperCase()}`; }

  // ═══════════════════════════════════════════════════════════
  // API FETCH (Backend Proxy Vercel)
  // ═══════════════════════════════════════════════════════════
  let favorites = JSON.parse(localStorage.getItem('iyan_favorites')) || [];
  let devSearchQuery = '';
  let shopSearchQuery = '';
  let cartItems = JSON.parse(localStorage.getItem('iyan_cart')) || [];

  function updateCartBadge() {
    const el = document.getElementById('cart-badge');
    if (!el) return;
    if (cartItems.length > 0) { el.textContent = cartItems.length > 99 ? '99+' : String(cartItems.length); el.classList.remove('hidden'); }
    else { el.classList.add('hidden'); }
  }
  function addToCart(id) {
    const item = shopStock.find(x => x.id === id);
    if (item && item.status === 'sold') return showToast('ID ini sudah SOLD.', 'warning');
    if (cartItems.includes(id)) return showToast('ID ini sudah ada di keranjang.', 'info');
    cartItems.push(id);
    localStorage.setItem('iyan_cart', JSON.stringify(cartItems));
    updateCartBadge();
    showToast('Ditambahkan ke keranjang.', 'success');
  }
  function removeFromCart(id) {
    cartItems = cartItems.filter(x => x !== id);
    localStorage.setItem('iyan_cart', JSON.stringify(cartItems));
    updateCartBadge();
    openCart();
  }
  function chatSeller(id) { window.open(`https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(`yan, mau nanya soal id "${id}"`)}`, '_blank'); }
  function closeCart() { const ov = document.getElementById('cart-overlay'); if (ov) ov.remove(); }
  function checkoutCart() {
    if (cartItems.length === 0) return;
    const list = cartItems.map((id, i) => `${i + 1}. ${id}`).join('\n');
    window.open(`https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(`yan, mau beli beberapa id ini:\n${list}`)}`, '_blank');
  }
  function openCart() {
    closeCart();
    const rows = cartItems.length === 0
      ? `<p class="text-xs text-zinc-500 text-center py-8">Keranjang kosong.</p>`
      : cartItems.map(id => {
          const item = shopStock.find(x => x.id === id);
          const sold = item && item.status === 'sold';
          return `<div class="flex items-center justify-between gap-3 bg-white/5 border border-white/10 rounded-xl px-4 py-3 mb-2">
            <div class="flex flex-col"><span class="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">ID Account</span><span class="font-mono text-sm font-black text-white tracking-wider">${id}</span>${sold ? '<span class="text-[10px] text-red-400 font-bold mt-0.5">Mungkin sudah SOLD</span>' : ''}</div>
            <button onclick="removeFromCart('${id}')" class="text-[11px] font-bold text-red-400 bg-red-500/10 border border-red-500/20 px-3 py-1.5 rounded-lg hover:bg-red-500/20 transition-colors">Hapus</button>
          </div>`;
        }).join('');
    const html = `
      <div id="cart-overlay" class="mp-overlay" onclick="if(event.target===this) closeCart()">
        <div class="mp-sheet">
          <div class="mp-grip"></div>
          <div class="mp-head"><h3>Keranjang</h3><button class="mp-close" onclick="closeCart()">&times;</button></div>
          <div class="mb-2">${rows}</div>
          ${cartItems.length > 0 ? `<button onclick="checkoutCart()" class="w-full btn-primary font-bold rounded-xl px-4 py-3.5 text-sm mt-2">Checkout via WhatsApp</button>` : ''}
        </div>
      </div>`;
    document.body.insertAdjacentHTML('beforeend', html);
  }

  async function loadStockFromJSONBin() {
    try {
      const r = await fetch('/api/shop');
      if (!r.ok) throw new Error("HTTP " + r.status);
      const data = await r.json();
      // Terima format {shop:[...]} maupun {products:[...]}, dan samakan status jadi huruf kecil
      const list = Array.isArray(data.shop) ? data.shop : (Array.isArray(data.products) ? data.products : []);
      nokosStock = (Array.isArray(data.nokos) ? data.nokos : []).map(it => ({ ...it, id: String(it.id), status: String(it.status || 'open').toLowerCase() }));
      return list.map(it => ({ ...it, id: String(it.id), status: String(it.status || 'open').toLowerCase() }));
    } catch(e) { console.error("[API] load gagal:", e); return []; }
  }

  async function saveShopToJSONBin() {
     try {
       // 1. Ambil token sesi dari Supabase
       const { data: { session } } = await supabaseClient.auth.getSession();
       const token = session?.access_token;
    
       if (!token) {
           alert("Sesi login tidak ditemukan. Silakan login ulang.");
            return false;
       }
    
       // 2. Kirim token di header Authorization
       const r = await fetch('/api/shop', { 
           method: "POST", 
           headers: { 
               "Content-Type": "application/json",
               "Authorization": `Bearer ${token}` // <--- TAMBAHAN PENTING
           }, 
           body: JSON.stringify({ shop: shopStock, nokos: nokosStock }) 
       });
        
       if (!r.ok) throw new Error(await r.text());
       return true;
     } catch(e) { 
       console.error("[API] save gagal:", e); 
       alert("Gagal simpan: " + e.message); 
       return false; 
     }
   }

  function initTheme() {
    const savedTheme = localStorage.getItem('iyan_theme');
    if (savedTheme === 'light') { document.body.classList.add('light-mode'); document.getElementById('icon-sun').classList.add('hidden'); document.getElementById('icon-moon').classList.remove('hidden'); }
    else { document.body.classList.remove('light-mode'); document.getElementById('icon-moon').classList.add('hidden'); document.getElementById('icon-sun').classList.remove('hidden'); }
  }
  function toggleTheme() {
    document.body.classList.toggle('light-mode');
    const isLight = document.body.classList.contains('light-mode');
    localStorage.setItem('iyan_theme', isLight ? 'light' : 'dark');
    if (isLight) { document.getElementById('icon-sun').classList.add('hidden'); document.getElementById('icon-moon').classList.remove('hidden'); }
    else { document.getElementById('icon-moon').classList.add('hidden'); document.getElementById('icon-sun').classList.remove('hidden'); }
  }
  document.addEventListener('DOMContentLoaded', initTheme);
  document.addEventListener('DOMContentLoaded', () => updateCartBadge());

  const DEFAULTS = { tiktok: 'xyzyanxxc', wa: `wa.me/${WA_NUMBER}`, telegram: 'iyancihuy', developer: 'Iyan', waChannel: 'https://whatsapp.com/channel/0029Vb85UYwFSAt95TGZYy1U' };
  let isBgMuted = sessionStorage.getItem('iyan_bg_muted') === 'true';
  let isCleanMode = false;
  let isPromoActive = false;

  let currentUser = null;
  // Cache profil di localStorage: ketika browser dibuka lagi UI langsung punya data user (tanpa nunggu jaringan)
  try {
    const _raw = localStorage.getItem('iyan_current');
    const _hasToken = Object.keys(localStorage).some(k => /^sb-.+-auth-token$/.test(k));
    if (_raw && _hasToken) currentUser = normalizeUser(JSON.parse(_raw));
  } catch (e) { currentUser = null; }
  function cacheUser() { try { localStorage.setItem('iyan_current', JSON.stringify(currentUser)); } catch (e) {} }

  let vercelAccounts = JSON.parse(localStorage.getItem('iyan_vercel')) || [];
  let iyanDeployFiles = [];
  let iyanDeployInProgress = false;
  let shopStock = []; 
  let nokosStock = [];

  function normalizeUser(u) {
    let bg = u.background;
    if (typeof bg === 'string') bg = { type: 'image', url: bg, fit: 'cover', position: 'center' };
    if (bg) { if (!bg.fit) bg.fit = 'cover'; if (!bg.position) bg.position = 'center'; }
    return {
      id: u.id, customId: u.customId || 0, username: u.username, role: u.role, name: u.name || u.username,
      tiktok: u.tiktok || DEFAULTS.tiktok, wa: u.wa || DEFAULTS.wa,
      avatar: u.avatar || null, background: bg || null, vercelLimit: u.vercelLimit || 0
    };
  }

  function saveVercel() { localStorage.setItem('iyan_vercel', JSON.stringify(vercelAccounts)); }
  function saveShop() { return saveShopToJSONBin(); }

  // FUNGSI TOAST (NOTIFIKASI MELAYANG)
  function showToast(message, type = 'success') {
      const toast = document.createElement('div');
      toast.className = 'toast-notif';
      const icon = type === 'success' ? '✅' : (type === 'info' ? 'ℹ️' : '⚠️');
      toast.innerHTML = `<span>${icon}</span> ${message}`;
      document.body.appendChild(toast);
      
      // Trigger animation
      setTimeout(() => toast.classList.add('show'), 10);
      
      // Remove after 2s
      setTimeout(() => {
          toast.classList.remove('show');
          setTimeout(() => toast.remove(), 300);
      }, 2000);
  }

  // ── AUTH HELPER ──
  const _userInflight = {};
  function fetchAndSetUser(user, opts = {}) {
    if (!user) return Promise.resolve();
    if (_userInflight[user.id]) return _userInflight[user.id];   // cegah fetch dobel
    const p = _fetchAndSetUser(user, opts).finally(() => { delete _userInflight[user.id]; });
    _userInflight[user.id] = p;
    return p;
  }
  async function _fetchAndSetUser(user, opts) {
    try {
      // Jeda 0.5 dtk HANYA saat baru login (token perlu nempel). Saat restore sesi: langsung.
      if (!opts.fast) await new Promise(resolve => setTimeout(resolve, 500));

      const { data: profile, error } = await supabaseClient
        .from('profiles')
        .select('role, custom_id, vercel_limit, full_name, avatar, background')
        .eq('id', user.id)
        .single();

      if (error) {
        console.error('[Profile] Gagal ambil dari database:', error);
        if (!opts.fast) alert("Gagal mengambil data profil. Error: " + error.message);
        return; // saat restore: tetap pakai cache
      }

      currentUser = normalizeUser({
        id: user.id,
        customId: profile.custom_id || 0,
        username: user.email,
        name: profile.full_name || user.user_metadata?.full_name || "User",
        role: profile.role || "user",
        vercelLimit: profile.vercel_limit || 0,
        avatar: profile.avatar || null,
        background: profile.background || null
      });
      cacheUser();
    } catch (err) {
      console.error("Error fatal di fetchAndSetUser:", err);
    }
  }

  // ── LOGIN & REGISTER ──
  function openLogin() { document.getElementById('dropdown-menu').classList.add('hidden'); document.getElementById('login-screen').classList.remove('hidden'); }
  function closeLogin() { document.getElementById('login-screen').classList.add('hidden'); }

  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('login-submit-btn');
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    
    btn.textContent = '⏳ Memeriksa...'; btn.disabled = true;

    try {
      const { data, error } = await supabaseClient.auth.signInWithPassword({ email: email, password: password });
      
      if (error) {
        if (error.message.includes('Email not confirmed')) {
            throw new Error("Email belum diverifikasi. Silakan daftar ulang dan masukkan kode OTP.");
        }
        throw new Error("Email atau password salah!");
      }

      await fetchAndSetUser(data.user);
      
      closeLogin(); showDashboard(); autoPlayMusic(true);
      
    } catch (err) { 
      alert(err.message); 
    } finally { 
      btn.textContent = 'Masuk'; btn.disabled = false; 
    }
  });

  let regStep = 1;
  let tempRegEmail = "";
  let tempRegPass = "";
  let tempRegName = "";

  function showRegister() { document.getElementById('login-screen').classList.add('hidden'); document.getElementById('register-screen').classList.remove('hidden'); }
  function hideRegister() { 
      document.getElementById('register-screen').classList.add('hidden'); 
      document.getElementById('login-screen').classList.remove('hidden'); 
      regStep = 1;
      document.getElementById('reg-step-1').classList.remove('hidden');
      document.getElementById('reg-step-2').classList.add('hidden');
      document.getElementById('reg-submit-btn').textContent = 'Kirim Kode Verifikasi';
  }

  document.getElementById('register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('reg-submit-btn');

    if (regStep === 1) {
      tempRegName = document.getElementById('reg-name').value.trim();
      tempRegEmail = document.getElementById('reg-email').value.trim(); 
      tempRegPass = document.getElementById('reg-password').value;
      
      btn.textContent = '⏳ Mendaftarkan...'; btn.disabled = true;

      try {
        const { error: signUpError } = await supabaseClient.auth.signUp({
          email: tempRegEmail, 
          password: tempRegPass,
          options: { data: { full_name: tempRegName } }
        });
        if (signUpError) throw new Error(signUpError.message);

        document.getElementById('reg-step-1').classList.add('hidden');
        document.getElementById('reg-step-2').classList.remove('hidden');
        btn.textContent = 'Verifikasi & Masuk';
        regStep = 2;
        alert("Akun dibuat! Cek email lo untuk kode verifikasi angka.");

      } catch (err) {
        alert('Registrasi gagal: ' + err.message);
      } finally { btn.disabled = false; }
    }
    else if (regStep === 2) {
      const otpCode = document.getElementById('reg-otp').value.trim();
      if (otpCode.length < 6) return alert("Masukkan 6 digit kode dengan benar!");
      
      btn.textContent = '⏳ Memverifikasi...'; btn.disabled = true;
    
      try {
        const { data, error } = await supabaseClient.auth.verifyOtp({ 
            email: tempRegEmail, 
            token: otpCode, 
            type: 'signup' 
        });
        if (error) throw new Error("Kode OTP salah atau kadaluarsa!");
        
        // TAMBAHAN: Pastikan user beneran dapet
        if (!data.user) throw new Error("Verifikasi berhasil, tapi gagal mengambil data user. Coba login manual.");
    
        await fetchAndSetUser(data.user);
        
        // ... sisa kode di bawahnya tetap sama ...
        
        regStep = 1;
        document.getElementById('reg-step-1').classList.remove('hidden');
        document.getElementById('reg-step-2').classList.add('hidden');
        btn.textContent = 'Kirim Kode Verifikasi';
        document.getElementById('reg-otp').value = '';

        hideRegister();
        showDashboard(); 
        autoPlayMusic(true);
        alert("Pendaftaran berhasil! Selamat datang.");

      } catch (err) {
        alert(err.message);
      } finally { btn.disabled = false; }
    }
  });

  async function logout() {
    if (!confirm('Yakin ingin logout?')) return;
    await supabaseClient.auth.signOut();
    localStorage.removeItem('iyan_current');
    currentUser = null;
    location.reload();
  }

  function continueAsUser() {
    currentUser = normalizeUser({ id: 0, username: 'guest', role: 'user', name: 'Guest User', vercelLimit: 0 });
    cacheUser();
    closeLogin(); showDashboard(); autoPlayMusic(true);
  }

  // ── Intro / pengenalan website (4 lembar catatan, masing-masing 1 catatan) ──
  const W2_NOTES = [
    { n: 1, label: 'Tentang website', head: 'Website ini masih tahap pengembangan.', text: 'Sekilas tentang fitur dan tools yang tersedia akan dijelaskan di sini.' },
    { n: 2, label: 'Tools', head: 'Ada beberapa tools yang bisa kamu pakai.', text: 'Semua yang ada di bagian Tools adalah fitur gratis yang sudah disiapkan.' },
    { n: 3, label: 'Login & profil', head: 'Login untuk edit profil kamu.', text: 'Setelah login, kalian bisa menambahkan foto, banner, dan pengaturan profil lainnya.' },
    { n: 4, label: 'Shop & Deploy', head: 'Sebelum mulai, baca ini dulu ya.', cards: [
      { t: 'Shop', d: 'Berisi produk ID game Free Fire, jadi jangan salah paham dulu.' },
      { t: 'Deploy (Vercel)', d: 'Mungkin belum bisa diakses untuk sekarang, masih tahap penyesuaian.' }
    ] }
  ];
  const W2_NOTE5 = { n: 5, label: 'Versi aplikasi', small: 'Website ini juga', big: 'ada versi <span class="opacity-50">aplikasinya.</span>',
    text: 'Sebagian dari kalian yang membuka lewat browser TikTok mungkin tidak melihat pop up download aplikasi. Jadi bisa cek lewat Chrome dengan mengetik alamat ini:',
    domain: 'xyzyanxxc.my.id',
    link: { href: 'https://www.mediafire.com/file/kvyi05afvtb0d18/iyan-project-v1.0.0-4.apk/file', label: 'Atau langsung download aplikasi (APK)' } };
  // 2 lembar: [catatan 1-4 jadi satu lembar] [catatan 5]
  const W2_PAGES = 2;
  let _w2Step = 0;
  // tepi kertas sobek: poligon acak (dipakai untuk clip-path kaca + garis tepi SVG)
  function w2Torn() {
    const pts = []; let v = 0;
    const edge = () => { v = v * .45 + Math.random() * 1.5; return v + (Math.random() < .1 ? Math.random() * 1.8 : 0); };
    for (let x = 0; x < 100; x += 2.2) pts.push([x, edge()]);
    for (let y = 0; y < 100; y += 1.7) pts.push([100 - edge(), y]);
    for (let x = 100; x > 0; x -= 2.2) pts.push([x, 100 - edge()]);
    for (let y = 100; y > 0; y -= 1.7) pts.push([edge(), y]);
    return pts;
  }
  function w2Page1() {
    const items = W2_NOTES.map(n => `<div class="w2-info"><span class="w2-num w2-mono">${n.n}</span><div>
        <div class="w2-lbl w2-mono">${n.label}</div><span class="w2-h">${n.head}</span>
        ${n.cards ? n.cards.map((c, i) => `<p class="${i ? 'w2-sub2' : ''}"><b style="display:inline">${c.t}:</b> ${c.d}</p>`).join('') : `<p>${n.text}</p>`}
      </div></div>`).join('');
    return `<div class="flex items-start justify-between gap-3">
        <span class="w2-chip w2-mono">Catatan 1–4</span><span class="w2-sub w2-mono pt-2">Info penting</span>
      </div>
      <div class="mt-5 animate-welcome-text">
        <h1 class="text-lg font-semibold opacity-80 mb-1">Baca dulu ya,</h1>
        <h1 class="text-3xl font-extrabold tracking-tight leading-tight">sebelum <span class="opacity-50">mulai.</span></h1>
      </div>
      <div class="w2-rule"></div>
      <div class="w2-scroll animate-welcome-text-delay" style="flex:1;min-height:0">${items}</div>`;
  }
  function w2Page2() {
    const n = W2_NOTE5;
    return `<div class="flex items-start justify-between gap-3">
        <span class="w2-chip w2-mono">Catatan ${n.n}</span><span class="w2-sub w2-mono pt-2">${n.label}</span>
      </div>
      <div class="mt-5 animate-welcome-text">
        <h1 class="text-lg font-semibold opacity-80 mb-1">${n.small}</h1>
        <h1 class="text-3xl font-extrabold tracking-tight leading-tight">${n.big}</h1>
      </div>
      <div class="w2-rule"></div>
      <div class="w2-scroll animate-welcome-text-delay" style="flex:1;min-height:0">
        <div class="w2-info"><p>${n.text}</p></div>
        <div class="w2-info mt-3 justify-center"><p class="w2-mono select-all" style="font-size:.95rem;font-weight:800;color:inherit">${n.domain}</p></div>
        <a href="${n.link.href}" target="_blank" rel="noopener noreferrer" class="w2-info mt-3 items-center justify-center gap-2" style="color:inherit;text-decoration:none"><p style="font-weight:700;font-size:.75rem;color:inherit">${n.link.label}</p>
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 11 5 5 5-5"/><path d="M5 21h14"/></svg></a>
      </div>`;
  }
  function w2NoteHTML(last) {
    const dots = Array.from({ length: W2_PAGES }, (_, k) => `<button type="button" onclick="welcome2Go(${k})" aria-label="Lembar ${k + 1}" class="h-2 rounded-full transition-all ${k === _w2Step ? 'w-6 bg-current' : 'w-2 bg-current opacity-30'}"></button>`).join('');
    return (last ? w2Page2() : w2Page1()) + `
      <div class="flex justify-center gap-2 mt-5 mb-4">${dots}</div>
      <button type="button" class="w2-go" onclick="welcome2Next()">${last ? 'Mulai' : 'Oke, lanjut'}</button>`;
  }
  function renderWelcome2() {
    const body = document.getElementById('w2-body'); if (!body) return;
    const last = _w2Step === W2_PAGES - 1;
    const pts = w2Torn();
    const clip = 'polygon(' + pts.map(p => p[0].toFixed(2) + '% ' + p[1].toFixed(2) + '%').join(',') + ')';
    const svgPts = pts.map(p => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join(' ');
    body.innerHTML = `<div class="w2-sheet" id="w2-sheet">
      <div class="w2-paper" style="clip-path:${clip};-webkit-clip-path:${clip}"></div>
      <svg class="w2-edge" viewBox="0 0 100 100" preserveAspectRatio="none"><polygon points="${svgPts}"/></svg>
      <div class="w2-inner">${w2NoteHTML(last)}</div></div>`;
  }
  function welcome2Go(k) { _w2Step = Math.max(0, Math.min(W2_PAGES - 1, k)); renderWelcome2(); }
  function welcome2Next() { if (_w2Step >= W2_PAGES - 1) return proceedToDashboard(); welcome2Go(_w2Step + 1); }
  function showWelcome2() { document.getElementById('welcome-screen-2').classList.remove('hidden'); _w2Step = 0; renderWelcome2(); }
  async function proceedToDashboard() {
    // Tunggu pemulihan sesi (biasanya sudah selesai selama intro), maksimal 2.5 dtk
    await Promise.race([authReady, new Promise(r => setTimeout(r, 2500))]);
    document.getElementById('welcome-screen-2').classList.add('hidden');
    showDashboard(); autoPlayMusic(true);
  }

  function applyUserChrome() {
    const menuLoginBtn = document.getElementById('menu-login-btn');
    const menuLogoutBtn = document.getElementById('menu-logout-btn');
    const menuAddPremiumBtn = document.getElementById('menu-add-premium-btn');
    const isRealUser = currentUser && currentUser.username !== 'guest';
    if (isRealUser) { menuLoginBtn.classList.add('hidden'); menuLogoutBtn.classList.remove('hidden'); }
    else { menuLoginBtn.classList.remove('hidden'); menuLogoutBtn.classList.add('hidden'); }
    if (currentUser && currentUser.role === 'developer') menuAddPremiumBtn.classList.remove('hidden'); else menuAddPremiumBtn.classList.add('hidden');
    const navAvatar = document.getElementById('nav-profile-avatar');
    if (currentUser && currentUser.avatar) navAvatar.innerHTML = `<img src="${currentUser.avatar}" class="w-full h-full object-cover">`;
    else navAvatar.innerHTML = `<span class="text-[10px] font-bold text-white">${currentUser ? currentUser.username.charAt(0).toUpperCase() : '?'}</span>`;
    const n = document.getElementById('home-user-name');
    if (n) n.textContent = currentUser ? (currentUser.name || 'User') : 'Guest';
  }

  function showDashboard() {
    ['login-screen', 'register-screen', 'welcome-screen-2'].forEach(id => { const el = document.getElementById(id); if (el) el.classList.add('hidden'); });
    document.getElementById('dashboard').classList.remove('hidden');
    applyUserChrome();
    switchTab('home');
    if (typeof maybeShowAppPop === 'function') maybeShowAppPop();
  }

  function toggleMenu() { document.getElementById('dropdown-menu').classList.toggle('hidden'); }
  document.addEventListener('click', (e) => {
    const menu = document.getElementById('dropdown-menu');
    if (!menu || menu.classList.contains('hidden')) return;
    if (menu.contains(e.target) || e.target.closest('button[onclick*="toggleMenu"]')) return;
    menu.classList.add('hidden');
  });

  function buyPremium(title, price) { window.open(`https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(`yan, mau beli premium "${title}" harga ${price} id akun gw ${currentUser ? currentUser.username : 'guest'}`)}`, '_blank'); }
  
  function openPremiumAccountsModal() { alert("Fitur manajemen premium sudah dipindah ke Profil Developer."); }

  let currentTab = 'home';
  function switchTab(tab) {
    currentTab = tab;
    document.getElementById('dropdown-menu').classList.add('hidden');
    const main = document.getElementById('main-content');
    if (window.ScrollTrigger) ScrollTrigger.getAll().forEach(t => t.kill());
    entryUntil = performance.now() + 2500;      // jendela animasi masuk untuk render tab ini
    main.innerHTML = '';
    // NB: class "fade-in" dihapus — opacity animasi di parent bikin backdrop-blur card hilang lalu "pop" (kelihatan lag)
    if (tab === 'profil') main.className = 'flex-1 overflow-y-auto hide-scroll pb-24 relative z-10';
    else main.className = 'flex-1 overflow-y-auto hide-scroll px-4 pb-24 relative z-10';
    if (lenis) main.classList.add('lenis', 'lenis-smooth');
    main.scrollTop = 0;
    if (lenis) { try { lenis.scrollTo(0, { immediate: true, force: true }); } catch (e) {} }
    
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    if (tab === 'premium') { const homeBtn = Array.from(document.querySelectorAll('.nav-btn')).find(b => b.getAttribute('onclick')?.includes('home')); if (homeBtn) homeBtn.classList.add('active'); }
    else { const activeBtn = Array.from(document.querySelectorAll('.nav-btn')).find(b => b.getAttribute('onclick')?.includes(tab)); if (activeBtn) activeBtn.classList.add('active'); }
    clearInterval(sliderInterval);
    updateDockMini(); setDockCollapsed(false);

    if (tab === 'home') { renderHome(main); currentSlideIndex = 0; initSliderSwipe(); startHomeSlider(); setTimeout(() => autoPlayMusic(false), 30); }
    else if (tab === 'info') { renderInfo(main); setTimeout(() => rchApplyCooldownIfActive(), 0); if (!stockLoaded) stockPromise.then(() => { if (currentTab === 'info') refreshNokos(); }); }
    else if (tab === 'shop') {
      renderShop(main);
      if (!stockLoaded) stockPromise.then(() => { if (currentTab === 'shop') { entryUntil = 0; renderShop(document.getElementById('main-content')); } });
    }
    else if (tab === 'vercel') renderIyanDeploy(main);
    else if (tab === 'profil') renderProfil(main);
    else if (tab === 'premium') renderPremiumPage(main);
  }

  function toggleFeature(id) { const el = document.getElementById(id); if (!el) return; const isActive = el.classList.contains('active'); document.querySelectorAll('.feature-item.active').forEach(item => { if (item !== el) item.classList.remove('active'); }); if (isActive) el.classList.remove('active'); else { void el.offsetHeight; el.classList.add('active'); } }
  function openFeature(id) { const el = document.getElementById(id); if (!el) return; document.querySelectorAll('.feature-item.active').forEach(item => item.classList.remove('active')); requestAnimationFrame(() => { el.classList.add('active'); setTimeout(() => { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 220); }); }

  // ── STYLE SWITCH (grup tools) ────────────────────────────
  let toolSel = { am: 'v1', dl: 'mdown', wa: 'rch', canvas: 'txtimg', nt: 'tourl', rmbg: 'v1' };
  function swBar(g, items, cols) {
    const grid = cols ? ` style="display:grid;grid-template-columns:repeat(${cols},1fr);overflow:visible"` : '';
    const bst = cols ? ' style="padding:10px 4px;white-space:normal;text-align:center;line-height:1.2"' : '';
    return `<div class="seg-switch sw mb-4"${grid}>${items.map(([k, l]) => `<button type="button" data-k="${k}" onclick="swTool('${g}','${k}')"${bst} class="seg-btn ${toolSel[g] === k ? 'active' : ''}">${l}</button>`).join('')}</div>`;
  }
  function swHid(g, k) { return toolSel[g] === k ? '' : ' hidden'; }
  function swTool(g, k) {
    toolSel[g] = k;
    const root = document.getElementById('grp-' + g); if (!root) return;
    root.querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.k === k));
    root.querySelectorAll('.sw-panel').forEach(p => p.classList.toggle('hidden', p.dataset.k !== k));
  }
  function openTool(g, k) { if (k) swTool(g, k); openFeature('grp-' + g); }

  // ── NOKOS (stock mirip Shop: developer tambah / hapus / set status) ──
  function nokosHTML() {
    const isDev = currentUser && currentUser.role === 'developer';
    const ready = nokosStock.filter(s => s.status === 'open').length;
    const devPanel = isDev ? `
      <div class="bg-black/30 rounded-xl p-4 border border-white/10 flex flex-col gap-2">
        <h4 class="text-xs font-bold text-white">Tambah Stock Nokos (Developer)</h4>
        <div class="flex gap-2">
          <input type="text" id="new-nokos" placeholder="Masukkan Nomor / Info Nokos" class="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs text-white placeholder-zinc-500 focus:border-white">
          <button onclick="addNokosStock()" class="bg-white text-black font-bold rounded-lg px-4 py-2 text-xs">Tambah</button>
        </div>
      </div>` : '';
    let list;
    if (!nokosStock.length) {
      list = `<div class="text-center py-8 text-zinc-500 border border-dashed border-white/10 rounded-xl"><p class="text-xs font-bold">Belum Ada Stock</p></div>`;
    } else {
      list = nokosStock.map((it, i) => ({ it, i }))
        .sort((a, b) => (a.it.status === 'open' ? 0 : 1) - (b.it.status === 'open' ? 0 : 1))
        .map(({ it, i }) => {
          const sold = it.status === 'sold';
          const dev = isDev ? `<div class="flex gap-2 mt-3 w-full border-t border-white/10 pt-3">
              <button onclick="toggleNokosStatus(${i})" class="text-[10px] font-bold px-2 py-1.5 rounded bg-white/5 border border-white/10 text-white flex-1 hover:bg-white/10 transition-colors">${sold ? 'SET OPEN' : 'SET SOLD'}</button>
              <button onclick="removeNokosStock(${i})" class="text-[10px] font-bold px-2 py-1.5 rounded bg-red-500/10 border border-red-500/20 text-red-400 flex-1 hover:bg-red-500/20 transition-colors">Hapus</button>
            </div>` : '';
          return `
          <div class="stock-card bg-[#121212] border border-[#2a2a2a] rounded-xl overflow-hidden mb-3">
            <div class="flex flex-col p-4">
              <div class="flex items-center justify-between">
                <div class="flex flex-col gap-1 min-w-0">
                  <span class="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">Nokos</span>
                  <span class="font-mono text-lg font-black text-white tracking-wider break-all">${ytEsc(it.id)}</span>
                </div>
                <div class="flex flex-col items-end">
                  <span class="text-[10px] text-zinc-500 font-bold uppercase tracking-widest mb-1">Status</span>
                  <span class="text-[10px] font-bold px-2.5 py-1 rounded-md border ${sold ? 'stock-sold bg-red-500/5 text-red-500 border-red-500/20' : 'stock-ready bg-green-500/5 text-green-500 border-green-500/20'}">${sold ? 'SOLD' : 'READY'}</span>
                </div>
              </div>
              <div class="mt-4">
                ${sold ? `<button disabled class="stock-off w-full bg-[#1a1a1a] text-zinc-600 font-bold rounded-lg py-2.5 text-xs cursor-not-allowed">Tidak Tersedia</button>` : `<button onclick="buyNokos(${i})" class="stock-buy w-full bg-white text-black hover:bg-zinc-200 font-bold rounded-lg py-2.5 text-xs transition-colors">Beli Sekarang</button>`}
              </div>
              ${dev}
            </div>
          </div>`;
        }).join('');
    }
    return `
      <div class="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 flex items-center justify-between">
        <h4 class="text-xs font-extrabold text-white tracking-widest uppercase">Stock Nokos</h4>
        <span class="text-[10px] font-bold px-3 py-1 rounded-full bg-white/10 border border-white/20">${ready} READY</span>
      </div>
      ${devPanel}
      <div>${list}</div>`;
  }
  function refreshNokos() { const b = document.getElementById('nokos-box'); if (b) b.innerHTML = nokosHTML(); }
  function buyNokos(i) {
    const it = nokosStock[i]; if (!it) return alert('Nokos tidak ditemukan!');
    if (it.status === 'sold') return alert('Nokos ini sudah terjual (SOLD).');
    window.open(`https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(`yan, mau beli nokos yang ini "${it.id}"`)}`, '_blank');
  }
  async function addNokosStock() {
    const el = document.getElementById('new-nokos'); const id = el ? el.value.trim() : '';
    if (!id) return alert('Masukkan nomor / info nokos');
    if (nokosStock.find(x => x.id === id)) return alert('Nokos sudah ada di list!');
    nokosStock.unshift({ id, status: 'open' });
    const ok = await saveShop();
    if (!ok) nokosStock.shift();
    refreshNokos();
  }
  async function toggleNokosStatus(i) {
    const it = nokosStock[i]; if (!it) return;
    const prev = it.status;
    it.status = prev === 'open' ? 'sold' : 'open';
    const ok = await saveShop();
    if (!ok) it.status = prev;
    refreshNokos();
  }
  async function removeNokosStock(i) {
    const it = nokosStock[i]; if (!it) return;
    if (!confirm('Hapus nokos ' + it.id + '?')) return;
    nokosStock.splice(i, 1);
    const ok = await saveShop();
    if (!ok) nokosStock.splice(i, 0, it);
    refreshNokos();
  }

  // ── RENDER FUNCTIONS ─────────────────────────────────────
  function renderPremiumPage(container) {
    container.innerHTML = `
      <div class="flex items-center justify-between mb-6 mt-2">
        <div class="flex items-center gap-4">
          <div class="hdr-logo" role="img" aria-label="Logo"></div>
          <div><h2 class="text-xl font-extrabold text-white">Premium List</h2><p class="text-xs text-zinc-400">Upgrade limit akun kamu</p></div>
        </div>
        <button onclick="switchTab('home')" class="w-8 h-8 rounded-full bg-card border border-white/10 flex items-center justify-center text-zinc-400 hover:text-white">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
        </button>
      </div>
      <div class="bg-white/5 border border-white/10 rounded-xl p-4 mb-6 text-center backdrop-blur-md">
        <h3 class="text-sm font-bold text-white mb-1">Keuntungan Premium</h3>
        <p class="text-[11px] text-zinc-300 leading-relaxed">premium khusus membuka acces deploy project ke vercel, di antaranya membuat api guest gen.</p>
      </div>
      <div class="space-y-4">
        ${[['1x','BASIC','MAX 1 AKUN VERCEL','Cocok untuk pemula yang ingin mencoba deploy project.','Rp 2.000','2K'],
           ['2x','PRO','MAX 2 AKUN VERCEL','Untuk pengguna aktif yang butuh lebih banyak ruang.','Rp 4.000','4K'],
           ['3x','POPULER','MAX 3 AKUN VERCEL','Pilihan paling populer untuk para developer.','Rp 6.000','6K'],
           ['4x','','MAX 4 AKUN VERCEL','Kapasitas ekstra untuk project yang lebih besar.','Rp 8.000','8K'],
           ['5x','BEST VALUE','MAX 5 AKUN VERCEL','Paket maksimal dengan harga terbaik.','Rp 10.000','10K']
        ].map(([n,badge,title,desc,price,p]) => `
          <div class="premium-product-card">
            <div class="premium-card-img bg-gradient-to-br from-zinc-700 to-black">
              <span class="text-5xl font-black text-white/10">${n}</span>
              ${badge ? `<div class="absolute top-3 right-3 bg-white text-black text-[10px] font-bold px-2 py-0.5 rounded">${badge}</div>` : ''}
            </div>
            <div class="premium-card-body">
              <div><div class="premium-card-title">${title}</div><div class="premium-card-desc">${desc}</div></div>
              <div class="premium-card-price">${price}</div>
              <button onclick="buyPremium('${title}','${p}')" class="premium-btn">Beli Sekarang</button>
            </div>
          </div>
        `).join('')}
        <div class="premium-product-card border-2 border-white shadow-[0_0_30px_rgba(255,255,255,0.2)]">
          <div class="premium-card-img bg-gradient-to-br from-white to-zinc-400">
            <span class="text-5xl font-black text-black/20">∞</span>
            <div class="absolute top-3 right-3 bg-black text-white text-[10px] font-bold px-2 py-0.5 rounded">KING</div>
          </div>
          <div class="premium-card-body">
            <div><div class="premium-card-title">NO MAX / UNLI AKUN</div><div class="premium-card-desc">Tanpa batas! Deploy project sepuasnya tanpa khawatir limit.</div></div>
            <div class="premium-card-price">Rp 15.000</div>
            <button onclick="buyPremium('NO MAX/UNLI AKUN VERCEL','15K')" class="premium-btn bg-white text-black">Beli Sekarang</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderHome(container) {
    let slidesHTML = '';
    HOME_SLIDES.forEach((img, idx) => {
        slidesHTML += `
        <div class="w-full h-full flex-shrink-0 relative flex items-center justify-center bg-zinc-900">
            ${/\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(img)
              ? `<video src="${img}" class="w-full h-full object-cover pointer-events-none select-none" autoplay muted loop playsinline preload="auto" onloadedmetadata="syncBannerVideo(true)" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';"></video>`
              : `<img src="${img}" class="w-full h-full object-contain pointer-events-none select-none" alt="Slide ${idx+1}" draggable="false" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">`}
            <div class="absolute inset-0 hidden items-center justify-center text-zinc-500 text-sm font-bold bg-zinc-900">Media Gagal Dimuat</div>
        </div>`;
    });
    let dotsHTML = '';
    HOME_SLIDES.forEach((_, idx) => {
        dotsHTML += `<div class="slider-dot w-2 h-2 rounded-full ${idx === 0 ? 'bg-white opacity-100 scale-125' : 'bg-white/50 opacity-50'} shadow-md"></div>`;
    });
    container.innerHTML = `
      <div class="flex items-center gap-4 mb-6 mt-2">
        <div class="hdr-logo" role="img" aria-label="Logo"></div>
        <div>
          <h2 class="text-xl font-extrabold text-white">IYAN CONSOLE</h2>
          <p class="text-xs text-zinc-400">Selamat datang, <span id="home-user-name">${currentUser ? (currentUser.name || 'User') : 'Guest'}</span></p>
        </div>
      </div>
      <div id="home-slider-container" class="wanz-card mb-6 overflow-hidden relative shadow-lg w-full aspect-[16/9] bg-zinc-900">
        <div id="home-slider-track" class="flex h-full w-full">${slidesHTML}</div>
        ${HOME_SLIDES.length > 1 ? `<div class="absolute bottom-2 left-0 right-0 flex justify-center gap-1.5 z-10 pointer-events-none">${dotsHTML}</div>` : ''}
      </div>
      <div class="grid grid-cols-2 gap-3 mb-6">
        <a href="https://wa.me/639753537432" target="_blank" rel="noopener noreferrer" class="wanz-card p-4 flex items-center gap-3 text-left">
          <div class="wanz-icon-box" style="width:44px;height:44px;min-width:44px;padding:0;overflow:hidden;background:transparent;"><img src="data:image/jpeg;base64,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" alt="" class="w-full h-full object-cover" style="border-radius:0.85rem;" draggable="false"></div>
          <div><div class="font-bold text-sm text-white leading-tight">WhatsApp Etmin</div><div class="text-[10px] text-zinc-400">Chat langsung</div></div>
        </a>
        <a href="https://whatsapp.com/channel/0029Vb85UYwFSAt95TGZYy1U" target="_blank" rel="noopener noreferrer" class="wanz-card p-4 flex items-center gap-3 text-left">
          <div class="wanz-icon-box" style="width:44px;height:44px;min-width:44px;padding:0;overflow:hidden;background:transparent;"><img src="data:image/jpeg;base64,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" alt="" class="w-full h-full object-cover" style="border-radius:0.85rem;" draggable="false"></div>
          <div><div class="font-bold text-sm text-white leading-tight">Saluran Etmin</div><div class="text-[10px] text-zinc-400">Info &amp; update</div></div>
        </a>
      </div>
      <div id="ytm-card" class="wanz-card ytm">
        <div class="ytm-bg" id="ytm-bg"></div>
        <div class="ytm-in">
          <div class="ytm-row">
            <div class="ytm-cover" id="ytm-cover"></div>
            <div class="ytm-info">
              <div class="ytm-t" id="ytm-title">Music</div>
              <div class="ytm-s" id="ytm-sub">Playlist</div>
            </div>
            <div class="mp-eq" id="ytm-eq"><i></i><i></i><i></i></div>
            <button class="ytm-b" onclick="prevTrack()" aria-label="Sebelumnya">${MP_ICON.prev}</button>
            <button class="ytm-b main" id="ytm-play" onclick="toggleMusic()" aria-label="Putar / Jeda"></button>
            <button class="ytm-b" onclick="nextTrack()" aria-label="Berikutnya">${MP_ICON.next}</button>
          </div>
          <div class="ytm-barw" onclick="ytSeek(event)"><div class="ytm-bar"><i id="ytm-prog"></i></div></div>
          <div class="ytm-search">
            <input id="ytm-q" type="search" placeholder="Cari lagu di YouTube Music…" onkeydown="if(event.key==='Enter')ytSearch()" onfocus="ytShim.ensure();if(!this.value.trim())ytOpen('hist')" oninput="if(!this.value.trim())ytOpen('hist')">
            <button class="ytm-b" onclick="ytSearch()" aria-label="Cari"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"></circle><path d="m21 21-4.3-4.3"></path></svg></button>
            <button class="ytm-b" onclick="openMusicMenu('lyrics')" aria-label="Lirik"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h9M3 11h6M3 16h5"></path><path d="M19 5v10"></path><circle cx="16.5" cy="15.5" r="2.5"></circle><path d="M19 5c0 2 2 2 2 4"></path></svg></button>
            <button class="ytm-b" onclick="openMusicMenu()" aria-label="Playlist"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"></path></svg></button>
          </div>
          <div class="ytm-res" id="ytm-res"></div>
        </div>
      </div>
      ${renderRecentActivityHTML()}
      <h4 class="text-sm font-bold text-white mb-3 px-1">Menu Cepat</h4>
      <div class="grid grid-cols-2 gap-3 mb-6">
        <button onclick="switchTab('info'); setTimeout(() => openTool('am','v1'), 200)" class="wanz-card p-5 text-left flex flex-col justify-between min-h-[120px]">
          <div class="wanz-icon-box mb-3 ti ti-am"></div>
          <div><div class="font-bold text-sm text-white mb-0.5">AM Premium</div><div class="text-[10px] text-zinc-400">Am V1 Exp 3 juli 2027</div></div>
        </button>
        <button onclick="switchTab('info'); setTimeout(() => openTool('am','v2'), 200)" class="wanz-card p-5 text-left flex flex-col justify-between min-h-[120px]">
          <div class="wanz-icon-box mb-3 ti ti-am"></div>
          <div><div class="font-bold text-sm text-white mb-0.5">AM Premium v2</div><div class="text-[10px] text-zinc-400">Magic Link</div></div>
        </button>
        <button onclick="switchTab('info'); setTimeout(() => openTool('dl','tt'), 200)" class="wanz-card p-5 text-left col-span-2 flex items-center justify-between">
          <div class="flex items-center gap-4">
            <div class="wanz-icon-box ti ti-tt"></div>
            <div><div class="font-bold text-sm text-white mb-0.5">TikTok Downloader</div><div class="text-[10px] text-zinc-400">Tanpa Watermark</div></div>
          </div>
          <div class="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path></svg>
          </div>
        </button>
      </div>
      
      <!-- KOTAK NOTED (dipindah ke paling atas) -->
      <div class="wanz-card p-5 border-l-4 border-l-white/40 bg-gradient-to-r from-white/5 to-transparent relative overflow-hidden mb-3">
        <h4 class="text-xs font-extrabold text-white mb-2 tracking-widest uppercase flex items-center gap-2">
           <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
           NOTED:
        </h4>
        <p class="text-xs text-zinc-300 leading-relaxed font-medium">
          cuma dikit yang bisa gw tambahin di fitur, tujuan gw buat web ini? keknya murni cuma gabut doang😴, tapi gapapa lah ya, karena udah di buat, lihat lihat dulu aja apa yang ada disini, jangan lupa juga lihat <strong class="text-white">STOCK ID</strong> punya gw, siapa tau tertarik😗.
        </p>
      </div>

      <!-- KATA KATA 1 -->
      <div class="wanz-card p-5 border-l-4 border-l-white/40 bg-gradient-to-r from-white/5 to-transparent relative overflow-hidden mb-3">
        <p class="text-xs text-zinc-300 leading-relaxed font-medium italic">
          "satu zaman berlalu, zaman lain terbentang. selamat natal dan tahun baru, semoga dao kedamaian menyertai setiap jiwa."
        </p>
      </div>

      <!-- KATA KATA 2 -->
      <div class="wanz-card p-5 border-l-4 border-l-white/40 bg-gradient-to-r from-white/5 to-transparent relative overflow-hidden mb-3">
        <p class="text-xs text-zinc-300 leading-relaxed font-medium italic">
          "kalo impianmu pernah di bunuh karena keadaan ekonomi, semoga impian anak anakmu tidak di bunuh oleh hal yang sama."
        </p>
      </div>

      <!-- KOTAK TAMBAHAN 1: QURAN -->
      <div class="wanz-card p-5 border-l-4 border-l-white/40 bg-gradient-to-r from-white/5 to-transparent relative overflow-hidden mb-3">
        <p class="text-right text-lg text-white font-serif mb-3" dir="rtl">وَمَا رَبُّكَ بِغَافِلٍ عَمَّا تَعْمَلُونَ</p>
        <p class="text-xs text-zinc-300 leading-relaxed font-medium">
          “tak ada satu pun kebalikan yang sia sia meski tak dilihat manusia allah selalu melihat nya” <span class="text-white font-bold">(QS. Hud:123)</span>
        </p>
      </div>

      <!-- KOTAK TAMBAHAN 2: MAHFUDZOT -->
      <div class="wanz-card p-5 border-l-4 border-l-white/40 bg-gradient-to-r from-white/5 to-transparent relative overflow-hidden mb-3">
        <p class="text-right text-lg text-white font-serif mb-3" dir="rtl">مَنْ جَدَّ وَجَدَ</p>
        <p class="text-xs text-zinc-300 leading-relaxed font-medium">
          "barang siapa bersungguh-sungguh, maka ia akan berhasil"
        </p>
      </div>

      <!-- KOTAK TAMBAHAN 3: HABIBIE -->
      <div class="wanz-card p-5 border-l-4 border-l-white/40 bg-gradient-to-r from-white/5 to-transparent relative overflow-hidden mb-3">
        <p class="text-xs text-zinc-300 leading-relaxed font-medium italic">
          "jangan takut gagal, karena kegagalan adalah bagian dari proses belajar"
        </p>
        <p class="text-xs text-zinc-400 text-right mt-2 font-bold">-BJ.Habibie-</p>
      </div>
    `;
  }

  function renderInfo(container) {
    container.innerHTML = `
      <div class="flex items-center gap-4 mb-6 mt-2">
        <div class="hdr-logo" role="img" aria-label="Logo"></div>
        <div><h2 class="text-xl font-extrabold text-white">ALL TOOLS</h2><p class="text-xs text-zinc-400">Sedikit tools yang dapat digunakan</p></div>
      </div>
      <div class="space-y-4 mb-8">
        <div id="grp-am" class="wanz-card overflow-hidden feature-item">
          <button onclick="toggleFeature('grp-am')" class="w-full flex items-center justify-between p-5 text-left">
            <div class="flex items-center gap-4">
              <div class="wanz-icon-box ti ti-am"></div>
              <div><h4 class="font-bold text-base text-white">Am Prem</h4><p class="text-[11px] text-zinc-400 font-semibold mt-0.5">Am Prem v1 &amp; v2</p></div>
            </div>
            <svg class="feature-chevron text-zinc-400" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
          </button>
          <div class="feature-content">
            <div class="border-t border-white/10 pt-5">
            ${swBar('am', [['v1', 'Am Prem v1'], ['v2', 'Am Prem v2']])}
            <div class="sw-panel space-y-3${swHid('am','v1')}" data-k="v1">
              <p class="text-[11px] text-zinc-400 font-semibold">Am V1 Exp 3 Juli 2027</p>
              <div class="grid grid-cols-2 gap-2" aria-label="Statistik aktivitas"><div class="rounded-xl border border-white/10 bg-white/5 p-3"><div class="text-[10px] text-zinc-400">Total aktivitas</div><div id="am-stats-v1-total" class="mt-1 text-lg font-bold text-white">0</div></div><div class="rounded-xl border border-white/10 bg-white/5 p-3"><div class="text-[10px] text-zinc-400">Aktivitas hari ini</div><div id="am-stats-v1-today" class="mt-1 text-lg font-bold text-white">0</div></div></div>
              <input type="email" id="am-email" placeholder="Masukkan email target" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white">
              <button onclick="sendAMLink()" class="w-full btn-primary font-bold rounded-xl px-4 py-3.5 text-sm">Kirim Link Verifikasi</button>
              <div id="am-step2" class="hidden space-y-3 pt-4 border-t border-white/10 mt-4">
                <p class="text-xs text-zinc-400 font-medium">Tempel magic link dari email:</p>
                <input type="url" id="am-magic-link" placeholder="https://..." class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white">
                <button onclick="verifyAMLink()" class="w-full bg-white/10 border border-white/20 text-white font-bold rounded-xl px-4 py-3.5 text-sm hover:bg-white/20 transition-colors">Verifikasi Premium</button>
              </div>
              <div id="am-result" class="hidden"></div>
            </div>
            <div class="sw-panel space-y-3${swHid('am','v2')}" data-k="v2">
              <p class="text-[11px] text-zinc-400 font-semibold">Am V2 Exp 1 Sept 2027</p>
              <div class="grid grid-cols-2 gap-2" aria-label="Statistik aktivitas"><div class="rounded-xl border border-white/10 bg-white/5 p-3"><div class="text-[10px] text-zinc-400">Total aktivitas</div><div id="am-stats-v2-total" class="mt-1 text-lg font-bold text-white">0</div></div><div class="rounded-xl border border-white/10 bg-white/5 p-3"><div class="text-[10px] text-zinc-400">Aktivitas hari ini</div><div id="am-stats-v2-today" class="mt-1 text-lg font-bold text-white">0</div></div></div>
              <input type="email" id="amv2-email" placeholder="Masukkan email target" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white">
              <button onclick="sendAMLinkV2()" class="w-full btn-primary font-bold rounded-xl px-4 py-3.5 text-sm">Kirim Magic Link</button>
              <div id="amv2-step2" class="hidden space-y-3 pt-4 border-t border-white/10 mt-4">
                <p class="text-xs text-zinc-400 font-medium">Tempel magic link dari email:</p>
                <input type="url" id="amv2-magic-link" placeholder="https://..." class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white">
                <button onclick="verifyAMLinkV2()" class="w-full bg-white/10 border border-white/20 text-white font-bold rounded-xl px-4 py-3.5 text-sm hover:bg-white/20 transition-colors">Verifikasi Premium</button>
              </div>
              <div id="amv2-result" class="hidden"></div>
            </div>
            <div class="noted-box mt-4">
              <div class="noted-head">
                <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="13"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                NOTED:
              </div>
              <ul>
                <li>Bebas digunakan untuk premium-in Alight Motion (AM) tanpa harus bayar, 100% free.</li>
                <li>Am Prem v2 ada batasan verifikasi/limit — di awal cuma dikasih 100 limit, jadi siapa cepat dia dapat 😈.</li>
                <li>Am Prem bebas diperjualbelikan, mau buka jasa premium-in AM atau apapun terserah. Mau jualan AM pakai website ini juga boleh, yang penting jangan jual website/apk-nya — soalnya ini 100% gratis. Nggak percaya? cek bio TikTok <a href="https://www.tiktok.com/@xyzyanxxc" target="_blank">@xyzyanxxc</a> (sekalian follow ya 😋).</li>
              </ul>
            </div>
            </div>
          </div>
        </div>
        <div id="grp-dl" class="wanz-card overflow-hidden feature-item">
          <button onclick="toggleFeature('grp-dl')" class="w-full flex items-center justify-between p-5 text-left">
            <div class="flex items-center gap-4">
              <div class="wanz-icon-box ti ti-tt"></div>
              <div><h4 class="font-bold text-base text-white">Downloader</h4><p class="text-[11px] text-zinc-400 font-semibold mt-0.5">MediaDown, TikTok, Instagram, Stiker</p></div>
            </div>
            <svg class="feature-chevron text-zinc-400" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
          </button>
          <div class="feature-content">
            <div class="border-t border-white/10 pt-5">
            ${swBar('dl', [['mdown', 'MediaDown'], ['tt', 'Tiktok Dl'], ['ig', 'Instagram Dl'], ['tstk', 'Tiktok Stc']])}
            <div class="sw-panel space-y-3${swHid('dl','mdown')}" data-k="mdown">
              <p class="text-[11px] text-zinc-400 font-semibold">TikTok, IG, YouTube, FB, X</p>
              <input type="url" id="md-url" placeholder="Tempel link video / postingan" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white">
              <button onclick="mediaDownRun()" class="w-full btn-primary font-bold rounded-xl px-4 py-3.5 text-sm">Ambil Media</button>
              <div id="md-result" class="hidden mt-3"></div>
            </div>
            <div class="sw-panel space-y-3${swHid('dl','tt')}" data-k="tt">
              <p class="text-[11px] text-zinc-400 font-semibold">Tanpa Watermark</p>
              <input type="url" id="tt-url" placeholder="https://vt.tiktok.com/xxxxx" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white">
              <button onclick="downloadTiktok()" class="w-full btn-primary font-bold rounded-xl px-4 py-3.5 text-sm">Ambil Video</button>
              <div id="tt-result" class="hidden mt-3"></div>
            </div>
            <div class="sw-panel space-y-3${swHid('dl','ig')}" data-k="ig">
              <p class="text-[11px] text-zinc-400 font-semibold">Reel, Video &amp; Foto Carousel</p>
              <input type="url" id="igdl-url" placeholder="https://www.instagram.com/p/xxxxx" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white">
              <button onclick="igDownloadRun()" class="w-full btn-primary font-bold rounded-xl px-4 py-3.5 text-sm">Ambil Media</button>
              <div id="igdl-result" class="hidden mt-3"></div>
            </div>
            <div class="sw-panel space-y-3${swHid('dl','tstk')}" data-k="tstk">
              <p class="text-[11px] text-zinc-400 font-semibold">Ambil stiker dari komentar video TikTok</p>
              <input type="url" id="tstk-url" placeholder="https://vt.tiktok.com/xxxxx" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white">
              <label class="flex items-center gap-2 text-[11px] text-zinc-400"><input type="checkbox" id="tstk-replies"> Pindai balasan komentar juga (lebih lama)</label>
              <button onclick="tiktokStickerRun()" class="w-full btn-primary font-bold rounded-xl px-4 py-3.5 text-sm">Ambil Stiker</button>
              <div id="tstk-result" class="hidden mt-3"></div>
            </div>
            </div>
          </div>
        </div>
        <div id="grp-wa" class="wanz-card overflow-hidden feature-item">
          <button onclick="toggleFeature('grp-wa')" class="w-full flex items-center justify-between p-5 text-left">
            <div class="flex items-center gap-4">
              <div class="wanz-icon-box ti ti-wa"></div>
              <div><h4 class="font-bold text-base text-white">WhatsApp</h4><p class="text-[11px] text-zinc-400 font-semibold mt-0.5">Channel Reaction &amp; Nokos</p></div>
            </div>
            <svg class="feature-chevron text-zinc-400" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
          </button>
          <div class="feature-content">
            <div class="border-t border-white/10 pt-5">
            ${swBar('wa', [['rch', 'Channel Reaction'], ['nokos', 'Nokos']])}
            <div class="sw-panel space-y-3${swHid('wa','rch')}" data-k="rch">
              <p class="text-[11px] text-zinc-400 font-semibold">Kirim Reaksi ke Postingan</p>
              <input type="url" id="rch-link" placeholder="Link postingan channel WhatsApp" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white">
              <input type="text" id="rch-emoji" placeholder="Emoji reaksi (cth: 😹)" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white">
              <button onclick="sendChannelReaction()" class="w-full btn-primary font-bold rounded-xl px-4 py-3.5 text-sm">Kirim Reaksi</button>
              <div id="rch-result" class="hidden mt-3"></div>
            </div>
            <div class="sw-panel space-y-3${swHid('wa','nokos')}" data-k="nokos">
              <p class="text-[11px] text-zinc-400 font-semibold">Nomor kosong / virtual number</p>
              <div id="nokos-box">${nokosHTML()}</div>
            </div>
            </div>
          </div>
        </div>
        <div id="grp-canvas" class="wanz-card overflow-hidden feature-item">
          <button onclick="toggleFeature('grp-canvas')" class="w-full flex items-center justify-between p-5 text-left">
            <div class="flex items-center gap-4">
              <div class="wanz-icon-box ti ti-img"></div>
              <div><h4 class="font-bold text-base text-white">Canvas</h4><p class="text-[11px] text-zinc-400 font-semibold mt-0.5">Text to Image, Meme, Quotes Anime, Peak, Quoted Char, Timothy</p></div>
            </div>
            <svg class="feature-chevron text-zinc-400" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
          </button>
          <div class="feature-content">
            <div class="border-t border-white/10 pt-5">
            ${swBar('canvas', [['txtimg', 'Text to image'], ['meme', 'Meme thumbnail'], ['qanime', 'Quotes anime'], ['peak', 'Peak thumbnail'], ['qchar', 'Quoted char'], ['timothy', 'Timothy Ronald']], 3)}
            <div class="sw-panel space-y-3 bg-white/5 border border-white/10 rounded-2xl p-4${swHid('canvas','txtimg')}" data-k="txtimg">
              <p class="text-[11px] text-zinc-400 font-semibold">Buat Gambar dari Teks</p>
              <textarea id="txtimg-text" rows="3" placeholder="Tulis teks di sini... (pisah baris dengan | untuk baris manual)" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white resize-none"></textarea>
              <button onclick="generateTextImage()" class="w-full btn-primary font-bold rounded-xl px-4 py-3.5 text-sm">Buat Gambar</button>
              <div id="txtimg-result" class="hidden mt-3"></div>
            </div>
            <div class="sw-panel space-y-3 bg-white/5 border border-white/10 rounded-2xl p-4${swHid('canvas','meme')}" data-k="meme">
              <p class="text-[11px] text-zinc-400 font-semibold">Thumbnail YT &quot;Ketagihan&quot;</p>
              <input type="text" id="meme-title" maxlength="60" placeholder="Judul (cth: Vibe Coder?)" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white">
              <input type="text" id="meme-desc" maxlength="120" placeholder="Deskripsi (cth: Vibe Coder...)" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white">
              <button onclick="generateMeme()" class="w-full btn-primary font-bold rounded-xl px-4 py-3.5 text-sm">Buat Thumbnail</button>
              <div id="meme-result" class="hidden mt-3"></div>
            </div>
            <div class="sw-panel space-y-3 bg-white/5 border border-white/10 rounded-2xl p-4${swHid('canvas','qanime')}" data-k="qanime">
              <p class="text-[11px] text-zinc-400 font-semibold">Buat gambar quote bergaya anime</p>
              <textarea id="qanime-text" rows="3" maxlength="300" placeholder="Tulis quote... (cth: debu di dalam belenggu, senja di tutupi kelabu)" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white resize-none"></textarea>
              <input type="text" id="qanime-user" maxlength="40" placeholder="Nama (opsional)" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white">
              <button onclick="generateQuotesAnime()" class="w-full btn-primary font-bold rounded-xl px-4 py-3.5 text-sm">Buat Quote</button>
              <div id="qanime-result" class="hidden mt-3"></div>
            </div>
            <div class="sw-panel space-y-3 bg-white/5 border border-white/10 rounded-2xl p-4${swHid('canvas','peak')}" data-k="peak">
              <p class="text-[11px] text-zinc-400 font-semibold">Thumbnail YouTube &quot;Seberapa Peak...&quot; (Kok Bisa?)</p>
              <input type="text" id="pk-text" maxlength="90" placeholder="Teks (cth: Seberapa Peak Minecraft Jaman Dulu?)" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white">
              <input type="text" id="pk-ch" maxlength="40" placeholder="Nama channel (default: Kok Bisa?)" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white">
              <div class="grid grid-cols-2 gap-2">
                <input type="text" id="pk-views" maxlength="20" placeholder="Views (343 rb)" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white">
                <input type="text" id="pk-time" maxlength="20" placeholder="Waktu (4 bln lalu)" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white">
              </div>
              <button onclick="peakRun()" class="w-full btn-primary font-bold rounded-xl px-4 py-3.5 text-sm">Buat Peak Thumbnail</button>
              <div id="pk-result" class="hidden mt-3"></div>
            </div>
            <div class="sw-panel space-y-3 bg-white/5 border border-white/10 rounded-2xl p-4${swHid('canvas','qchar')}" data-k="qchar">
              <p class="text-[11px] text-zinc-400 font-semibold">Quote bergaya karakter anime + nama</p>
              <textarea id="qc-text" rows="3" maxlength="300" placeholder="Tulis quote... (cth: Aku lelah tapi harus tetap jalan.)" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white resize-none"></textarea>
              <input type="text" id="qc-name" maxlength="40" placeholder="Nama (default: Irfan)" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white">
              <select id="qc-char" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm text-white">
                <option value="auto" style="color:#000">Karakter otomatis</option>
                <option value="random" style="color:#000">Karakter acak</option>
                <option value="1" style="color:#000">Karakter 1</option>
                <option value="2" style="color:#000">Karakter 2</option>
                <option value="3" style="color:#000">Karakter 3</option>
                <option value="4" style="color:#000">Karakter 4</option>
                <option value="5" style="color:#000">Karakter 5</option>
              </select>
              <input type="file" id="qc-file" accept="image/png,image/jpeg,image/webp" class="w-full text-xs text-zinc-400 file:mr-3 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:bg-white/10 file:text-white file:text-xs file:font-bold cursor-pointer">
              <p class="text-[10px] text-zinc-400">Opsional: upload foto karakter sendiri (menggantikan pilihan di atas).</p>
              <button onclick="quotedCharRun()" class="w-full btn-primary font-bold rounded-xl px-4 py-3.5 text-sm">Buat Quoted Char</button>
              <div id="qc-result" class="hidden mt-3"></div>
            </div>
            <div class="sw-panel space-y-3 bg-white/5 border border-white/10 rounded-2xl p-4${swHid('canvas','timothy')}" data-k="timothy">
              <p class="text-[11px] text-zinc-400 font-semibold">Timothy Ronald &quot;Lu Gak Capek...&quot;</p>
              <input type="text" id="tm-text" maxlength="85" placeholder="Lanjutan teks (cth: Nonton series isi ceritanya salah paham?)" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white">
              <input type="text" id="tm-title" maxlength="90" placeholder="Judul video YouTube (opsional)" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white">
              <button onclick="timothyRun()" class="w-full btn-primary font-bold rounded-xl px-4 py-3.5 text-sm">Buat Gambar</button>
              <div id="tm-result" class="hidden mt-3"></div>
            </div>
            </div>
          </div>
        </div>
        <div id="grp-nt" class="wanz-card overflow-hidden feature-item">
          <button onclick="toggleFeature('grp-nt')" class="w-full flex items-center justify-between p-5 text-left">
            <div class="flex items-center gap-4">
              <div class="wanz-icon-box ti ti-clock"></div>
              <div><h4 class="font-bold text-base text-white">New Tools</h4><p class="text-[11px] text-zinc-400 font-semibold mt-0.5">To URL &amp; Bypass Link</p></div>
            </div>
            <svg class="feature-chevron text-zinc-400" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
          </button>
          <div class="feature-content">
            <div class="border-t border-white/10 pt-5">
            ${swBar('nt', [['tourl', 'To URL'], ['bypass', 'Bypass Link']])}
            <div class="sw-panel space-y-3${swHid('nt','tourl')}" data-k="tourl">
              <p class="text-[11px] text-zinc-400 font-semibold">Upload file jadi link (Catbox)</p>
              <input type="file" id="tourl-file" class="w-full text-xs text-zinc-400 file:mr-3 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:bg-white/10 file:text-white file:text-xs file:font-bold cursor-pointer">
              <p class="text-[10px] text-zinc-400">Maks. 4 MB per file. Gambar, video, audio, dokumen (kecuali .exe .scr .cpl .jar .doc*).</p>
              <button onclick="uploadToUrl()" class="w-full btn-primary font-bold rounded-xl px-4 py-3.5 text-sm">Upload</button>
              <div id="tourl-result" class="hidden mt-3"></div>
            </div>
            <div class="sw-panel space-y-3${swHid('nt','bypass')}" data-k="bypass">
              <p class="text-[11px] text-zinc-400 font-semibold">Skip shortlink / safelink (Linkvertise, Ouo, dll)</p>
              <input type="url" id="bp-url" placeholder="https://linkvertise.com/xxxxx" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm placeholder-zinc-500 text-white">
              <button onclick="bypassLinkRun()" class="w-full btn-primary font-bold rounded-xl px-4 py-3.5 text-sm">Bypass Link</button>
              <div id="bp-result" class="hidden mt-3"></div>
            </div>
            </div>
          </div>
        </div>
        <div id="grp-rmbg" class="wanz-card overflow-hidden feature-item">
          <button onclick="toggleFeature('grp-rmbg')" class="w-full flex items-center justify-between p-5 text-left">
            <div class="flex items-center gap-4">
              <div class="wanz-icon-box ti ti-anime"></div>
              <div><h4 class="font-bold text-base text-white">RM Background</h4><p class="text-[11px] text-zinc-400 font-semibold mt-0.5">Remove BG &amp; Remove BG v2</p></div>
            </div>
            <svg class="feature-chevron text-zinc-400" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
          </button>
          <div class="feature-content">
            <div class="border-t border-white/10 pt-5">
            ${swBar('rmbg', [['v1', 'Remove BG'], ['v2', 'Remove BG v2']])}
            <div class="sw-panel space-y-3${swHid('rmbg','v1')}" data-k="v1">
              <p class="text-[11px] text-zinc-400 font-semibold">Hapus background foto (PNG transparan)</p>
              <input type="file" id="rmbg-file" accept="image/png,image/jpeg,image/webp" class="w-full text-xs text-zinc-400 file:mr-3 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:bg-white/10 file:text-white file:text-xs file:font-bold cursor-pointer">
              <p class="text-[10px] text-zinc-400">Foto otomatis diperkecil max 1280px sebelum diproses. Proses pertama bisa agak lama.</p>
              <button onclick="removeBgRun()" class="w-full btn-primary font-bold rounded-xl px-4 py-3.5 text-sm">Hapus Background</button>
              <div id="rmbg-result" class="hidden mt-3"></div>
            </div>
            <div class="sw-panel space-y-3${swHid('rmbg','v2')}" data-k="v2">
              <p class="text-[11px] text-zinc-400 font-semibold">Hapus background (EZRemove AI)</p>
              <input type="file" id="rmbg2-file" accept="image/png,image/jpeg,image/webp" class="w-full text-xs text-zinc-400 file:mr-3 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:bg-white/10 file:text-white file:text-xs file:font-bold cursor-pointer">
              <p class="text-[10px] text-zinc-400">Foto otomatis diperkecil max 1280px. Proses bisa 10-60 detik.</p>
              <button onclick="removeBg2Run()" class="w-full btn-primary font-bold rounded-xl px-4 py-3.5 text-sm">Hapus Background</button>
              <div id="rmbg2-result" class="hidden mt-3"></div>
            </div>
            </div>
          </div>
        </div>
        <div id="grp-iloveimg" class="wanz-card overflow-hidden feature-item">
          <button onclick="toggleFeature('grp-iloveimg')" class="w-full flex items-center justify-between p-5 text-left">
            <div class="flex items-center gap-4">
              <div class="wanz-icon-box">🔍</div>
              <div><h4 class="font-bold text-base text-white">iLoveIMG</h4><p class="text-[11px] text-zinc-400 font-semibold mt-0.5">AI Upscale gambar 2x &amp; 4x</p></div>
            </div>
            <svg class="feature-chevron text-zinc-400" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
          </button>
          <div class="feature-content">
            <div class="border-t border-white/10 pt-5 space-y-3">
              <p class="text-[11px] text-zinc-400 font-semibold">Perbesar resolusi gambar dengan AI Upscaler iLoveIMG</p>
              <input type="file" id="ilimg-file" accept="image/png,image/jpeg,image/webp" class="w-full text-xs text-zinc-400 file:mr-3 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:bg-white/10 file:text-white file:text-xs file:font-bold cursor-pointer">
              <select id="ilimg-scale" class="w-full modern-input bg-input rounded-xl px-5 py-3.5 text-sm text-white">
                <option value="2" style="color:#000">Upscale 2x</option>
                <option value="4" style="color:#000">Upscale 4x</option>
              </select>
              <p class="text-[10px] text-zinc-400">Gambar lebih dari 4 MB otomatis dikompres dulu. Proses bisa 10-60 detik.</p>
              <button onclick="iloveimgRun()" class="w-full btn-primary font-bold rounded-xl px-4 py-3.5 text-sm">Upscale Gambar</button>
              <div id="ilimg-result" class="hidden mt-3"></div>
            </div>
          </div>
        </div>
      </div>
      <h4 class="text-sm font-bold text-white mb-3 px-1">Layanan Saya</h4>
      <div class="space-y-3 pb-8">
          <div id="grp-dukung" class="wanz-card overflow-hidden feature-item relative cursor-pointer" onclick="toggleFeature('grp-dukung')">
            <span class="badge-voluntary">Sukarela</span>
            <div class="p-5 pb-4">
              <div class="flex gap-4">
                <div class="wanz-icon-box ti ti-dukung flex-shrink-0"></div>
                <div class="pr-16"><h5 class="font-bold text-sm text-white mb-1">Dukung Admin</h5><p class="text-[11px] text-zinc-400 leading-relaxed">Jangan lupa dukung kreator kecil ini, mungkin nanti limit di am prem v2 bakalan di naikin, serta bill exp nya di ubah.</p></div>
              </div>
            </div>
            <div class="feature-content">
              <div class="border-t border-white/10 pt-5 px-5 pb-5 flex flex-col items-center gap-3" onclick="event.stopPropagation()">
                <img src="assets/qr-dukung-admin.png" alt="QR Dukung Admin" class="w-full aspect-square rounded-2xl border border-white/15 object-cover shadow-[0_6px_20px_rgba(0,0,0,0.3)]">
                <button onclick="downloadQR('assets/qr-dukung-admin.png','qr-dukung-admin.png')" class="w-full bg-white/10 border border-white/20 text-white font-bold rounded-xl px-4 py-3 text-xs hover:bg-white/20 transition-colors flex items-center justify-center gap-2">
                  <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                  Download QR
                </button>
              </div>
            </div>
          </div>
          <div class="wanz-card p-4 flex gap-4"><div class="wanz-icon-box flex-shrink-0">🛡️</div><div><h5 class="font-bold text-sm text-white mb-1">Layanan Aman</h5><p class="text-[11px] text-zinc-400 leading-relaxed">Saya selalu mengutamakan pembeli, salah satunya yaitu dengan keamanan transaksi, saya melayani langsung transaksi itu di WhatsApp jadi memperkecil hal buruk dalam layanan transaksi.</p></div></div>
          <div class="wanz-card p-4 flex gap-4"><div class="wanz-icon-box flex-shrink-0">🕒</div><div><h5 class="font-bold text-sm text-white mb-1">Layanan 24/7</h5><p class="text-[11px] text-zinc-400 leading-relaxed">dikarenakan saya selalu menganggap buyer adalah yang utama, jadi dalam melayani saya siap untuk membalas dengan cepat, sopan, dan menghindari slow ress.</p></div></div>
          <div class="wanz-card p-4 flex gap-4"><div class="wanz-icon-box flex-shrink-0">💳</div><div><h5 class="font-bold text-sm text-white mb-1">Metode Pembayaran</h5><p class="text-[11px] text-zinc-400 leading-relaxed">jangan panik jika dana belum premium, karena saya sudah menyiapkan QRIS all payment, jadi jangan khawatir.</p></div></div>
          <div class="wanz-card p-4 flex gap-4"><div class="wanz-icon-box flex-shrink-0">🎧</div><div><h5 class="font-bold text-sm text-white mb-1">Butuh Bantuan?</h5><p class="text-[11px] text-zinc-400 leading-relaxed">Gunakan fitur Live Support untuk menghubungi admin jika mengalami kendala.</p></div></div>
      </div>
    `;
  }

  function buildStockListHTML() {
    const isDeveloper = currentUser && currentUser.role === 'developer';
    if (shopStock.length === 0) return `<div class="text-center py-8 text-zinc-500 border border-dashed border-white/10 rounded-xl"><p class="text-xs">Belum ada stock ID.</p></div>`;
    const sortedStock = [...shopStock].sort((a, b) => {
      const aFav = favorites.includes(a.id);
      const bFav = favorites.includes(b.id);
      if (aFav && !bFav) return -1;
      if (!aFav && bFav) return 1;
      if (a.status === 'open' && b.status === 'sold') return -1;
      if (a.status === 'sold' && b.status === 'open') return 1;
      return 0;
    });
    let filteredStock = sortedStock;
    if (shopSearchQuery) filteredStock = filteredStock.filter(item => item.id.toLowerCase().includes(shopSearchQuery));
    if (isDeveloper && devSearchQuery) {
      filteredStock = filteredStock.filter(item =>
        item.id.toLowerCase().includes(devSearchQuery) ||
        item.status.toLowerCase().includes(devSearchQuery)
      );
    }
    if (filteredStock.length === 0) return `<div class="text-center py-8 text-zinc-500 border border-dashed border-white/10 rounded-xl"><p class="text-xs">Tidak ada ID yang cocok dengan pencarian.</p></div>`;
    return filteredStock.map((item) => {
      const isSold = item.status === 'sold';
      const isFav = favorites.includes(item.id);
      let devActions = '';
      if (isDeveloper) {
        devActions = `<div class="flex gap-2 mx-5 mb-5 mt-1 w-auto border-t border-white/10 pt-4">
            <button onclick="toggleShopStatus('${item.id}')" class="stock-act text-[10px] font-bold px-2 py-1.5 rounded bg-white/5 border border-white/10 text-white flex-1 hover:bg-white/10 transition-colors">${isSold ? 'SET OPEN' : 'SET SOLD'}</button>
            <button onclick="removeShopStock('${item.id}')" class="stock-del text-[10px] font-bold px-2 py-1.5 rounded bg-red-500/10 border border-red-500/20 text-red-400 flex-1 hover:bg-red-500/20 transition-colors">Hapus</button>
          </div>`;
      }
      const actionsRow = isSold
        ? `<button disabled class="stock-off w-full bg-[#1a1a1a] text-zinc-600 font-bold rounded-lg py-2.5 text-xs cursor-not-allowed">Tidak Tersedia</button>`
        : `<div class="flex gap-2">
            <button onclick="chatSeller('${item.id}')" aria-label="Chat Penjual" title="Chat Penjual" class="stock-chat w-11 h-11 flex-shrink-0 flex items-center justify-center rounded-lg bg-white/5 border border-white/10 text-white hover:bg-white/10 transition-colors"><svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg></button>
            <button onclick="addToCart('${item.id}')" aria-label="Masukkan Keranjang" title="Masukkan Keranjang" class="stock-cart w-11 h-11 flex-shrink-0 flex items-center justify-center rounded-lg bg-white/5 border border-white/10 text-white hover:bg-white/10 transition-colors"><svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"></circle><circle cx="20" cy="21" r="1"></circle><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path></svg></button>
            <button onclick="buyID('${item.id}')" class="stock-buy flex-1 bg-white text-black hover:bg-zinc-200 font-bold rounded-lg py-2.5 text-xs transition-colors shadow-[0_0_15px_rgba(255,255,255,0.1)]">Beli Sekarang</button>
          </div>`;
      return `
        <div class="stock-card stock-card-glass ${isFav ? 'stock-fav' : ''} group relative rounded-2xl overflow-hidden transition-all duration-300 mb-4"${isFav ? ' style="border-color:rgba(234,179,8,.55)"' : ''}>
          <div class="flex flex-col p-5">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-3">
                  <button onclick="toggleFavorite('${item.id}')" class="p-1 -ml-1 text-lg transition-transform active:scale-75">
                      ${isFav ? '⭐' : '☆'}
                  </button>
                  <div class="flex flex-col gap-1.5">
                      <span class="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">ID Account</span>
                      <span class="font-mono text-lg font-black ${isFav ? 'text-yellow-400' : 'text-white'} tracking-wider selection:bg-white/20">${item.id}</span>
                  </div>
              </div>
              <div class="flex items-center gap-3"><div class="flex flex-col items-end"><span class="text-[10px] text-zinc-500 font-bold uppercase tracking-widest mb-1">Status</span><span class="text-[10px] font-bold px-2.5 py-1 rounded-md border ${isSold ? 'stock-sold bg-red-500/5 text-red-500 border-red-500/20' : 'stock-ready bg-green-500/5 text-green-500 border-green-500/20'}">${isSold ? 'SOLD' : 'READY'}</span></div></div>
            </div>
            <div class="mt-5">
              ${actionsRow}
            </div>
          </div>
          ${devActions}
        </div>`;
    }).join('');
  }
  function refreshStockList() {
    const el = document.getElementById('shop-stock-list');
    if (el) el.innerHTML = buildStockListHTML();
  }

  function renderShop(container) {
    const isDeveloper = currentUser && currentUser.role === 'developer';
    const panels = [
      { size: '1GB', price: 1000, promo: null }, { size: '2GB', price: 2000, promo: null }, { size: '3GB', price: 3000, promo: null }, { size: '4GB', price: 4000, promo: null }, { size: '5GB', price: 5000, promo: 2000 }, { size: '6GB', price: 6000, promo: 2500 }, { size: '7GB', price: 7000, promo: 3000 }, { size: '8GB', price: 8000, promo: 3500 }, { size: '9GB', price: 9000, promo: 4000 }, { size: '10GB', price: 10000, promo: 4500 }, { size: 'UNLI', price: 15000, promo: 5000 }
    ];
    let devPanel = '';
    if (isDeveloper) {
      devPanel = `
        <div class="stock-dev bg-black/30 rounded-xl p-4 mb-4 border border-white/10 flex flex-col gap-2">
          <h4 class="text-xs font-bold text-white">Tambah Stock ID (Developer)</h4>
          <div class="flex gap-2">
            <input type="text" id="new-uid" placeholder="Masukkan ID Baru" class="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs text-white placeholder-zinc-500 focus:border-white">
            <button onclick="addShopStock()" class="stock-add bg-white text-black font-bold rounded-lg px-4 py-2 text-xs">Tambah</button>
          </div>
          <div class="mt-2 relative">
             <input type="text" oninput="devSearchQuery = this.value.toLowerCase(); refreshStockList();" value="${devSearchQuery}" id="dev-search" placeholder="🔍 Cari ID atau Status (open/sold)..." class="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs text-white placeholder-zinc-500 focus:border-blue-400">
          </div>
        </div>
      `;
    }
    const stockHTML = buildStockListHTML();
    const panelGridHTML = panels.map(p => {
      const isDiscounted = isPromoActive && p.promo !== null;
      const activePrice = isDiscounted ? p.promo : p.price;
      const displayPrice = activePrice >= 1000 ? (activePrice/1000) + 'K' : activePrice;
      const oldPrice = p.price >= 1000 ? (p.price/1000) + 'K' : p.price;
      return `<div onclick="buyPanel('${p.size}', ${activePrice}, ${isDiscounted})" class="panel-box-item">
          <span class="text-sm text-zinc-300 font-extrabold uppercase tracking-widest mb-1">${p.size}</span>
          ${isDiscounted ? `<div class="flex items-center gap-2"><span class="text-xs text-zinc-500 line-through">${oldPrice}</span><span class="text-lg text-white font-black">${displayPrice}</span></div>` : `<span class="text-lg text-white font-black">${displayPrice}</span>`}
        </div>`;
    }).join('');
    const scripts = [
      { title: '100 API + ENC', price: '20K' }, { title: '100 API + NO ENC', price: '30K' }, { title: 'NO API + NO ENC', price: '25K' },
      { title: 'SOURCE API VERCEL', price: '15K' }, { title: 'SOURCE API VERCEL + TUTOR DEPLOY + WEB KHUSUS DEPLOY', price: '20K' },
      { title: 'SCRIPT NO ENC + API VERCEL + TUTOR DEPLOY + WEB DEPLOY', price: '35K' },
    ];
    const scriptHTML = scripts.map(s => `
      <div class="premium-product-card" onclick="buyScript('${s.title}', '${s.price}')">
        <div class="p-4 flex items-center justify-between">
          <div class="pr-3"><div class="font-extrabold text-sm text-white">${s.title}</div><div class="text-[10px] text-zinc-400 mt-1 uppercase tracking-wider">Premium Script</div></div>
          <div class="flex flex-col items-end"><div class="text-xs font-bold text-black bg-white px-3 py-1.5 rounded-lg shadow-[0_0_10px_rgba(255,255,255,0.2)]">${s.price}</div></div>
        </div>
      </div>`).join('');
    const sectionOpenClass = !isDeveloper ? 'active' : '';
    const cursorClass = isDeveloper ? 'cursor-pointer' : '';
    const panelToggleAttr = isDeveloper ? `onclick="toggleFeature('shop-panel')"` : '';
    const scriptToggleAttr = isDeveloper ? `onclick="toggleFeature('shop-script')"` : '';
    const chevronIcon = `<div class="p-1"><svg class="feature-chevron text-zinc-400" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></div>`;
    const panelChevron = isDeveloper ? chevronIcon : '';
    const scriptChevron = isDeveloper ? chevronIcon : '';
    container.innerHTML = `
      <div class="flex items-center gap-4 mb-6 mt-2">
        <div class="hdr-logo" role="img" aria-label="Logo"></div>
        <div><h2 class="text-xl font-extrabold text-white tracking-widest uppercase">SHOP IYANN</h2><p class="text-xs text-zinc-400">Produk yang tersedia untuk kamu</p></div>
      </div>
      <div class="space-y-5">
        <div>
          <div class="w-full bg-white/5 border border-white/10 rounded-xl px-5 py-4 mb-4 flex items-center justify-between backdrop-blur-md">
              <h4 class="text-sm font-extrabold text-white tracking-widest uppercase">STOCK ID TERSEDIA</h4>
              <span class="stock-count text-[10px] font-bold px-3 py-1 rounded-full bg-white/10 border border-white/20">${shopStock.filter(s => s.status === 'open').length} READY</span>
          </div>
          ${devPanel}
          <div class="relative mb-4">
            <input type="text" inputmode="search" oninput="shopSearchQuery = this.value.toLowerCase(); refreshStockList();" value="${shopSearchQuery}" id="shop-search" placeholder="🔍 Cari ID (misal: 888 atau pola angka rapi)..." class="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-xs text-white placeholder-zinc-500 focus:border-white/40">
          </div>
          <div class="space-y-2" id="shop-stock-list">${stockHTML}</div>
        </div>
      </div>
    `;
  }

  function toggleFavorite(id) {
      if (favorites.includes(id)) {
          favorites = favorites.filter(f => f !== id);
      } else {
          favorites.push(id);
      }
      localStorage.setItem('iyan_favorites', JSON.stringify(favorites));
      renderShop(document.getElementById('main-content'));
  }

  function applyPromo() { const code = document.getElementById('promo-input').value.trim().toUpperCase().replace(/\s+/g, ''); if (code === 'IYANATOMIC') { isPromoActive = true; renderShop(document.getElementById('main-content')); } else alert('Kode promo tidak valid!'); }
  function clearPromo() { isPromoActive = false; renderShop(document.getElementById('main-content')); }
  function buyPanel(size, price, isDiscounted) { window.open(`https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(`yan, mau beli panel yang ini "${size}" ${isDiscounted ? '(Promo)' : ''}`)}`, '_blank'); }
  function buyScript(title, price) { window.open(`https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(`yan, mau beli script "${title}" harga ${price}`)}`, '_blank'); }
  function buyID(id) {
    const item = shopStock.find(x => x.id === id); if (!item) return alert('ID tidak ditemukan!');
    if (item.status === 'sold') return alert('ID ini sudah terjual (SOLD) dan tidak tersedia.');
    window.open(`https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(`yan, mau beli id yang ini "${id}"`)}`, '_blank');
  }
  
  async function addShopStock() {
    const id = document.getElementById('new-uid').value.trim();
    if (!id) return alert('Masukkan UID/ID target');
    if (shopStock.find(x => x.id === id)) return alert('ID sudah ada di list!');
    shopStock.unshift({ id, status: 'open' });
    const ok = await saveShop(); if (ok) switchTab('shop');
  }
  async function toggleShopStatus(id) {
    const item = shopStock.find(x => x.id === id); if (!item) return;
    item.status = item.status === 'open' ? 'sold' : 'open';
    const ok = await saveShop(); if (ok) switchTab('shop');
  }
  async function removeShopStock(id) {
    if (!confirm('Hapus ID ' + id + '?')) return;
    shopStock = shopStock.filter(x => x.id !== id);
    const ok = await saveShop(); if (ok) switchTab('shop');
  }

  // ═══════════════════════════════════════════════════════════
  // IYAN DEPLOY
  // ═══════════════════════════════════════════════════════════
  const VERCEL_API = 'https://api.vercel.com';
  async function uploadVercelFile(file, token, filePath) {
    const buf = await file.arrayBuffer(); const sha = CryptoJS.SHA1(CryptoJS.lib.WordArray.create(buf)).toString();
    const res = await fetch(`${VERCEL_API}/v2/files`, { method: 'POST', headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/octet-stream', 'x-vercel-digest': sha }, body: buf });
    const txt = await res.text(); let data; try { data = JSON.parse(txt); } catch(e) { throw new Error('Upload response invalid'); }
    if (!res.ok) throw new Error((data.error && data.error.message) || txt || 'Upload file gagal');
    return { name: filePath, sha: sha, size: file.size };
  }
  async function createVercelDeployment(files, projectName, token) {
    const body = { name: projectName.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 50), files: files.map(f => ({ file: f.name, sha: f.sha, size: f.size })), target: 'production', projectSettings: { framework: null, buildCommand: null, devCommand: null, installCommand: null, outputDirectory: null } };
    const res = await fetch(`${VERCEL_API}/v13/deployments?skipAutoDetectionConfirmation=1`, { method: 'POST', headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const txt = await res.text(); let data; try { data = JSON.parse(txt); } catch(e) { throw new Error('Deploy response invalid'); }
    if (!res.ok) throw new Error((data.error && data.error.message) || txt || 'Create deployment gagal');
    return data;
  }
  async function pollVercelDeployment(id, token, onProgress, savedState = null) {
    const maxAttempts = 90; let attempt = savedState ? savedState.attempt || 0 : 0;
    for (let i = attempt; i < maxAttempts; i++) {
      if (savedState) { savedState.attempt = i; localStorage.setItem('iyan_resume_deploy', JSON.stringify(savedState)); }
      await new Promise(r => setTimeout(r, 2000));
      try {
        const res = await fetch(`${VERCEL_API}/v13/deployments/${id}`, { headers: { 'Authorization': `Bearer ${token}` } });
        const data = await res.json();
        if (onProgress) onProgress(data.readyState || 'BUILDING');
        if (data.readyState === 'READY') { if (savedState) localStorage.removeItem('iyan_resume_deploy'); return data; }
        if (data.readyState === 'ERROR' || data.readyState === 'CANCELED') { if (savedState) localStorage.removeItem('iyan_resume_deploy'); throw new Error('Deploy ' + data.readyState); }
      } catch(e) { if (e.message && e.message.startsWith('Deploy ')) throw e; }
    }
    if (savedState) localStorage.removeItem('iyan_resume_deploy');
    throw new Error('Deploy timeout');
  }
  function normalizeFilePath(file) { let path = file.webkitRelativePath || file.name; const parts = path.split('/'); if (parts.length > 1) path = parts.slice(1).join('/'); return path || file.name; }
  async function expandFilesFromInput(rawFiles) {
    const result = [];
    for (const file of rawFiles) {
      if (file.name.toLowerCase().endsWith('.zip')) {
        try {
          const zip = await JSZip.loadAsync(file); const entries = Object.entries(zip.files).filter(([_, e]) => !e.dir);
          for (const [path, entry] of entries) { const blob = await entry.async('blob'); const f = new File([blob], path, { type: 'application/octet-stream' }); f._relativePath = path; result.push(f); }
        } catch(e) { throw new Error(`Gagal ekstrak zip "${file.name}": ${e.message}`); }
      } else { file._relativePath = normalizeFilePath(file); result.push(file); }
    }
    return result;
  }
  // state UI deploy
  let iyanTab = 'deploy';        // 'deploy' | 'cek'
  let iyanMode = 'single';       // 'single' | 'auto'
  let iyanAutoSel = null;        // Set index akun terpilih (mode auto)
  let iyanStopFlag = false;
  let cekProjectsList = [];
  let cekAccSel = 'all';
  let cekLoading = false;
  let cekError = '';
  let cekBusyAll = false;
  const iyEsc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const iySleep = (ms) => new Promise(r => setTimeout(r, ms));
  const isFatalDeployError = (msg) => /not authorized|invalid token|forbidden|unauthorized|credentials|24 hours|per-day|payment|blocked|suspended/i.test(msg || '');

  async function deployToVercelAccount(account, files, targetCount, onLog, opts = {}) {
    const token = account.token; const results = []; const auto = !!opts.auto;
    if (!token) return [{ status: 'err', error: 'Token kosong', account: account.name, date: new Date().toLocaleString('id-ID') }];
    const projectNameBase = (account.name || 'iyan').toLowerCase().replace(/[^a-z0-9]/g, '') || 'iyan';
    const failResult = (msg) => ({ status: 'err', error: msg, account: account.name, date: new Date().toLocaleString('id-ID') });

    // Upload file (auto: ulangi sampai 3x kalau gagal non-fatal)
    let uploaded = [];
    const maxUploadTry = auto ? 3 : 1;
    for (let t = 1; t <= maxUploadTry; t++) {
      try {
        uploaded = [];
        if (onLog) onLog(`Upload ${files.length} file ke ${account.name}...`);
        for (let i = 0; i < files.length; i++) { const f = files[i]; const name = f._relativePath || f.name; if (onLog) onLog(`[${account.name}] Upload ${i+1}/${files.length}: ${name}`); uploaded.push(await uploadVercelFile(f, token, name)); }
        break;
      } catch (e) {
        if (t >= maxUploadTry || isFatalDeployError(e.message) || iyanStopFlag) return [failResult(e.message)];
        if (onLog) onLog(`[${account.name}] Upload gagal (${e.message}), coba lagi...`); await iySleep(3000);
      }
    }

    const deployOne = async (label) => {
      const projectName = `${projectNameBase}-${Math.random().toString(36).slice(2, 6)}`;
      if (onLog) onLog(`${label} Memulai deploy ${projectName}...`);
      const dep = await createVercelDeployment(uploaded, projectName, token);
      const savedState = { depId: dep.id, accountName: account.name, token: token };
      localStorage.setItem('iyan_resume_deploy', JSON.stringify(savedState));
      const final = await pollVercelDeployment(dep.id, token, (st) => { if (onLog) onLog(`${label} ${st}...`); }, savedState);
      return { url: `https://${final.name}.vercel.app`, name: final.name };
    };

    if (!auto) {
      for (let i = 0; i < targetCount; i++) {
        const label = `[${account.name}] [${i+1}/${targetCount}]`;
        try { const r = await deployOne(label); results.push({ url: r.url, status: 'ok', account: account.name, projectName: r.name, date: new Date().toLocaleString('id-ID') }); if (onLog) onLog(`${label} ✓ ${r.url}`); }
        catch (e) { localStorage.removeItem('iyan_resume_deploy'); results.push(failResult(e.message)); if (onLog) onLog(`${label} ✗ ${e.message}`); }
      }
      return results;
    }

    // MODE AUTO: ulangi sampai jumlah project sukses = target
    const MAX_FAIL_STREAK = 5; let okCount = 0, failStreak = 0;
    while (okCount < targetCount) {
      if (iyanStopFlag) { if (onLog) onLog(`[${account.name}] ⏹ Dihentikan (${okCount}/${targetCount})`); results.push(failResult(`Dihentikan manual (${okCount}/${targetCount} sukses)`)); break; }
      const label = `[${account.name}] [${okCount+1}/${targetCount}]`;
      try {
        const r = await deployOne(label); okCount++; failStreak = 0;
        results.push({ url: r.url, status: 'ok', account: account.name, projectName: r.name, date: new Date().toLocaleString('id-ID') });
        if (onLog) onLog(`${label} ✓ ${r.url}`);
      } catch (e) {
        localStorage.removeItem('iyan_resume_deploy'); failStreak++;
        if (onLog) onLog(`${label} ✗ ${e.message} (gagal ${failStreak}/${MAX_FAIL_STREAK})`);
        if (isFatalDeployError(e.message) || failStreak >= MAX_FAIL_STREAK) {
          results.push(failResult(`Berhenti di ${okCount}/${targetCount}: ${e.message}`)); if (onLog) onLog(`[${account.name}] ⛔ Tidak bisa lanjut: ${e.message}`); break;
        }
        await iySleep(3000);
      }
    }
    return results;
  }
  function renderIyanDeploy(container) {
    const isDev = currentUser && currentUser.role === 'developer';
    if (!isDev && (!currentUser || !currentUser.vercelLimit || currentUser.vercelLimit === 0)) {
      container.innerHTML = `
        <div class="flex items-center gap-4 mb-6 mt-2">
          <div class="hdr-logo" role="img" aria-label="Logo"></div>
          <div><h2 class="text-xl font-extrabold text-white">Iyan Deploy</h2><p class="text-xs text-zinc-400">Fitur Deploy Project</p></div>
        </div>
        <div class="wanz-card p-8 text-center flex flex-col items-center">
          <div class="w-16 h-16 rounded-full bg-white/10 flex items-center justify-center text-white mb-4"><svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg></div>
          <h3 class="text-lg font-bold text-white mb-2">Akun Belum Premium</h3>
          <p class="text-sm text-zinc-400 mb-6">Fitur deploy project langsung ke Vercel hanya tersedia untuk akun Premium.</p>
          <button onclick="switchTab('premium')" class="btn-primary font-bold rounded-xl px-6 py-3 text-sm w-full">Lihat List Premium</button>
        </div>`;
      return;
    }
    const limit = isDev ? '∞' : (currentUser.vercelLimit === 9999 ? 'UNLI' : currentUser.vercelLimit);
    const count = vercelAccounts.length;
    const isFull = !isDev && currentUser.vercelLimit !== 9999 && count >= currentUser.vercelLimit;
    let deployResults = []; try { deployResults = JSON.parse(localStorage.getItem('iyan_deploy_results') || '[]'); } catch(e) {}
    const resumeRaw = localStorage.getItem('iyan_resume_deploy'); let resumeBanner = '';
    if (resumeRaw) { const res = JSON.parse(resumeRaw); resumeBanner = `<div class="bg-yellow-500/10 border border-yellow-500/30 rounded-xl p-3 mb-4 text-xs text-yellow-400">⚠️ Terdeteksi proses deploy terputus untuk akun <b>${res.accountName}</b>. Jika kamu baru saja me-refresh halaman, kamu bisa klik tombol deploy lagi.</div>`; }
    let fileBoxHTML = '';
    if (iyanDeployFiles.length > 0) {
      const zipCount = iyanDeployFiles.filter(f => f.name.endsWith('.zip')).length;
      fileBoxHTML = `
        <div id="iyan-drop-zone" class="drop-zone has-files" ondragover="event.preventDefault(); this.classList.add('dragover');" ondragleave="this.classList.remove('dragover');" ondrop="handleIyanDrop(event); this.classList.remove('dragover');">
          <div id="iyan-drop-text"><p class="text-sm font-bold text-green-400 mb-1">✓ ${iyanDeployFiles.length} file siap deploy</p><p class="text-[11px] text-zinc-400">${iyanDeployFiles.length} sumber (${zipCount} zip)</p></div>
          <div class="flex gap-2 justify-center mt-3 flex-wrap">
            <button type="button" onclick="event.stopPropagation(); document.getElementById('iyan-file-input').click()" class="text-xs bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg font-semibold">📄 Ganti File</button>
            <button type="button" onclick="event.stopPropagation(); document.getElementById('iyan-folder-input').click()" class="text-xs bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg font-semibold">📁 Ganti Folder</button>
            <button type="button" onclick="event.stopPropagation(); resetIyanFiles()" class="text-xs bg-red-500/20 text-red-400 hover:bg-red-500/30 px-3 py-1.5 rounded-lg font-semibold">🗑️ Reset File</button>
          </div>
          <input type="file" id="iyan-file-input" class="hidden" multiple accept="*/*" onchange="handleIyanFiles(this.files)">
          <input type="file" id="iyan-folder-input" class="hidden" webkitdirectory multiple onchange="handleIyanFiles(this.files)">
        </div>`;
    } else {
      fileBoxHTML = `
        <div id="iyan-drop-zone" class="drop-zone" ondragover="event.preventDefault(); this.classList.add('dragover');" ondragleave="this.classList.remove('dragover');" ondrop="handleIyanDrop(event); this.classList.remove('dragover');">
          <div id="iyan-drop-text"><p class="text-sm font-bold text-white mb-1">Tap atau seret file/folder/.zip</p><p class="text-[11px] text-zinc-400">Bisa multi-file, folder, atau .zip project</p></div>
          <div class="flex gap-2 justify-center mt-3">
            <button type="button" onclick="event.stopPropagation(); document.getElementById('iyan-file-input').click()" class="text-xs bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg font-semibold">📄 Pilih File</button>
            <button type="button" onclick="event.stopPropagation(); document.getElementById('iyan-folder-input').click()" class="text-xs bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg font-semibold">📁 Pilih Folder</button>
          </div>
          <input type="file" id="iyan-file-input" class="hidden" multiple accept="*/*" onchange="handleIyanFiles(this.files)">
          <input type="file" id="iyan-folder-input" class="hidden" webkitdirectory multiple onchange="handleIyanFiles(this.files)">
        </div>`;
    }
    if (!iyanAutoSel) iyanAutoSel = new Set(vercelAccounts.map((_, i) => i));
    iyanAutoSel = new Set(Array.from(iyanAutoSel).filter(i => i < vercelAccounts.length));
    const tabsHTML = `
      <div class="seg-switch full mb-4">
        <button onclick="setIyanTab('deploy')" class="seg-btn ${iyanTab === 'deploy' ? 'active' : ''}">🚀 Deploy</button>
        <button onclick="setIyanTab('cek')" class="seg-btn ${iyanTab === 'cek' ? 'active' : ''}">🔍 Cek Project</button>
      </div>`;
    const accOptions = vercelAccounts.map((acc, i) => `<option value="${i}">${iyEsc(acc.name)}</option>`).join('');
    const modeBody = iyanMode === 'single' ? `
        <p class="text-[11px] text-zinc-400 mb-3">Deploy <b>1 project</b> ke 1 akun.</p>
        <select id="iyan-account-select" class="w-full bg-input rounded-lg px-3 py-2 text-sm text-white border border-white/10 mb-3">${accOptions}</select>
        <button id="iyan-deploy-btn" onclick="startIyanDeploy()" class="w-full btn-primary font-bold rounded-xl py-3 text-sm">🚀 Deploy</button>
      ` : `
        <p class="text-[11px] text-zinc-400 mb-3">Deploy <b>2 project atau lebih</b>. Otomatis mengulang sampai target tercapai. Pilih akun (bisa lebih dari 1, jalan paralel):</p>
        <div class="flex flex-wrap gap-2 mb-3" id="multi-account-list">
          ${vercelAccounts.length === 0 ? '<span class="text-xs text-zinc-400">Belum ada akun.</span>' : vercelAccounts.map((acc, i) => `<span class="account-chip ${iyanAutoSel.has(i) ? 'active' : ''}" data-index="${i}" onclick="toggleAutoAcc(${i}, this)">${iyEsc(acc.name)}</span>`).join('')}
        </div>
        <div class="flex items-center gap-2 mb-3">
          <label class="text-xs text-zinc-400 whitespace-nowrap">Target per akun:</label>
          <input type="number" id="multi-target" value="2" min="2" max="10" class="w-20 bg-input rounded-lg px-3 py-2 text-sm text-white border border-white/10 text-center">
          <span class="text-xs text-zinc-400">project</span>
        </div>
        <div class="flex gap-2">
          <button id="multi-deploy-btn" onclick="startAutoDeploy()" class="flex-1 btn-primary font-bold rounded-xl py-3 text-sm">⚡ Auto Deploy</button>
          <button id="iyan-stop-btn" onclick="stopIyanDeploy()" class="hidden bg-red-500/10 text-red-400 border border-red-500/20 font-bold rounded-xl px-4 text-sm">⏹ Stop</button>
        </div>
      `;
    const deployHTML = `
      <div class="wanz-card p-4 mb-4"><h4 class="text-sm font-bold text-white mb-3">📦 Source Project</h4>${fileBoxHTML}</div>
      <div class="wanz-card p-4 mb-4">
        <div class="flex items-center justify-between gap-2 mb-3">
          <h4 class="text-sm font-bold text-white">🚀 Deploy</h4>
          <div class="seg-switch">
            <button onclick="setIyanMode('single')" class="seg-btn ${iyanMode === 'single' ? 'active' : ''}">Deploy</button>
            <button onclick="setIyanMode('auto')" class="seg-btn ${iyanMode === 'auto' ? 'active' : ''}">Auto Deploy</button>
          </div>
        </div>
        ${modeBody}
        <div id="iyan-status" class="hidden mt-3"></div>
      </div>
      <div class="wanz-card p-4 mb-4">
        <div class="flex items-center justify-between mb-3">
          <h4 class="text-sm font-bold text-white">📋 Riwayat Deploy (${deployResults.length})</h4>
          <div class="flex gap-1">
            <button onclick="copyAllDeployLinks()" class="text-[10px] bg-white/10 hover:bg-white/20 px-2 py-1 rounded font-semibold">Copy Semua</button>
            <button onclick="clearAllDeployResults()" class="text-[10px] bg-red-500/10 text-red-400 border border-red-500/20 px-2 py-1 rounded font-semibold">Hapus</button>
          </div>
        </div>
        <div id="iyan-results" class="space-y-2 max-h-80 overflow-y-auto hide-scroll">
          ${deployResults.length === 0 ? `<p class="text-xs text-zinc-400 text-center py-4">Belum ada hasil deploy.</p>` : ''}
          ${deployResults.slice().reverse().map((r) => `
            <div class="deploy-result-item ${r.status === 'ok' ? 'ok' : 'err'}">
              <div class="flex-1 min-w-0"><p class="meta">${r.date || '-'} · ${r.account || '-'}</p>
                ${r.status === 'ok' ? `<a href="${r.url}" target="_blank" class="url text-blue-300 font-mono">${r.url}</a>` : `<p class="url text-red-400">${r.error || 'Gagal'}</p>`}
              </div>
              ${r.status === 'ok' ? `<button onclick="copyToClipboard('${r.url}', this)" class="text-[10px] bg-white/10 px-2 py-1 rounded shrink-0">Copy</button>` : ''}
            </div>`).join('')}
        </div>
      </div>
    `;
    const cekAccOptions = vercelAccounts.length === 0 ? '' : `<option value="all" ${cekAccSel === 'all' ? 'selected' : ''}>Semua Akun (${vercelAccounts.length})</option>` + vercelAccounts.map((acc, i) => `<option value="${i}" ${String(cekAccSel) === String(i) ? 'selected' : ''}>${iyEsc(acc.name)}</option>`).join('');
    const cekHTML = `
      <div class="wanz-card p-4 mb-4">
        <h4 class="text-sm font-bold text-white mb-1">🔍 Cek Project</h4>
        <p class="text-[11px] text-zinc-400 mb-3">Pilih akun yang sudah ditambahkan di atas, lalu cek semua project yang ada di Vercel.</p>
        ${vercelAccounts.length === 0 ? '<p class="text-xs text-yellow-400">Tambah akun Vercel dulu di atas.</p>' : `
        <select id="cek-account-select" onchange="cekAccSel = this.value" class="w-full bg-input rounded-lg px-3 py-2 text-sm text-white border border-white/10 mb-3">${cekAccOptions}</select>
        <button id="cek-btn" onclick="cekProjects()" class="w-full btn-primary font-bold rounded-xl py-3 text-sm">🔍 Cek Project</button>`}
      </div>
      <div class="wanz-card p-4 mb-4">
        <div class="flex items-center justify-between gap-2 mb-3">
          <h4 class="text-sm font-bold text-white" id="cek-title">📂 Project (${cekProjectsList.length})</h4>
          <div class="flex gap-1">
            <button onclick="bulkProjects('pause')" class="text-[10px] bg-yellow-500/10 text-yellow-400 border border-yellow-500/20 px-2 py-1 rounded font-semibold">⏸ Jeda Semua</button>
            <button onclick="bulkProjects('unpause')" class="text-[10px] bg-green-500/10 text-green-400 border border-green-500/20 px-2 py-1 rounded font-semibold">▶ Play Semua</button>
          </div>
        </div>
        <div id="cek-results" class="max-h-[28rem] overflow-y-auto hide-scroll"></div>
      </div>
    `;
    const _afterRender = () => renderCekResults();
    container.innerHTML = `
      <div class="flex items-center justify-between mb-6 mt-2">
        <div class="flex items-center gap-3">
          <div class="hdr-logo" role="img" aria-label="Logo"></div>
          <div><h2 class="text-xl font-extrabold text-white">Iyan Deploy</h2><p class="text-xs text-zinc-400">Auto deploy ke Vercel</p></div>
        </div>
        <span class="text-[10px] font-bold bg-white/10 text-white px-3 py-1 rounded-md border border-white/20">AKUN: ${count} / ${limit}</span>
      </div>
      ${resumeBanner}
      ${tabsHTML}
      <div class="wanz-card p-4 mb-4">
        <h4 class="text-sm font-bold text-white mb-3">🔑 Akun Vercel</h4>
        <div class="space-y-2 mb-3">
          ${vercelAccounts.length === 0 ? `<p class="text-xs text-zinc-400">Belum ada akun. Tambah di bawah.</p>` : ''}
          ${vercelAccounts.map((acc, i) => `
            <div class="flex items-center justify-between bg-white/5 rounded-lg px-3 py-2 border border-white/10">
              <div class="min-w-0 flex-1"><p class="font-bold text-sm text-white truncate">${acc.name}</p><p class="text-[10px] text-zinc-400 font-mono truncate">Token: ••••••••${acc.token ? acc.token.slice(-4) : ''}</p></div>
              <button onclick="removeVercelAccount(${i})" class="text-red-400 text-[10px] font-bold px-2 py-1 bg-red-500/10 rounded border border-red-500/20 ml-2">Hapus</button>
            </div>`).join('')}
        </div>
        ${!isFull ? `
          <div class="flex flex-col gap-2">
            <input type="text" id="vc-name" placeholder="Nama Akun (contoh: iyan-1)" class="w-full bg-input rounded-lg px-3 py-2 text-xs text-white placeholder-zinc-500 border border-white/10">
            <input type="password" id="vc-token" placeholder="Vercel Token (https://vercel.com/account/tokens)" class="w-full bg-input rounded-lg px-3 py-2 text-xs text-white placeholder-zinc-500 border border-white/10">
            <button onclick="addVercelAccount()" class="btn-primary font-bold rounded-lg px-4 py-2 text-xs">+ Tambah Akun</button>
          </div>` : `<p class="text-xs text-zinc-400 text-center">Limit akun tercapai.</p>`}
      </div>
      ${iyanTab === 'cek' ? cekHTML : deployHTML}
    `;
    _afterRender();
  }
  function resetIyanFiles() { iyanDeployFiles = []; renderIyanDeploy(document.getElementById('main-content')); }
  function removeVercelAccount(index) { if (!confirm('Hapus akun ini?')) return; vercelAccounts.splice(index, 1); saveVercel(); switchTab('vercel'); }
  async function handleIyanFiles(rawFiles) {
    const files = Array.from(rawFiles || []); if (files.length === 0) return;
    const dropText = document.getElementById('iyan-drop-text'); const dropZone = document.getElementById('iyan-drop-zone');
    if (dropZone) dropZone.classList.add('has-files'); if (dropText) dropText.innerHTML = `<div class="skeleton skeleton-line w-70 mb-2"></div><div class="skeleton skeleton-line w-50"></div>`;
    try { const expanded = await expandFilesFromInput(files); iyanDeployFiles = expanded; renderIyanDeploy(document.getElementById('main-content')); }
    catch(e) { if (dropText) dropText.innerHTML = `<p class="text-sm font-bold text-red-400 mb-1">✗ ${e.message}</p><p class="text-[11px] text-zinc-400">Coba lagi</p>`; iyanDeployFiles = []; }
  }
  function handleIyanDrop(event) { event.preventDefault(); const dt = event.dataTransfer; if (!dt || !dt.files) return; handleIyanFiles(dt.files); }
  // ── Navigasi tab / mode ──
  function rerenderDeploy() { renderIyanDeploy(document.getElementById('main-content')); }
  function setIyanTab(t) { if (iyanDeployInProgress) return alert('Deploy sedang berjalan...'); iyanTab = t; rerenderDeploy(); }
  function setIyanMode(m) { if (iyanDeployInProgress) return alert('Deploy sedang berjalan...'); iyanMode = m; rerenderDeploy(); }
  function toggleAutoAcc(i, el) { if (iyanAutoSel.has(i)) iyanAutoSel.delete(i); else iyanAutoSel.add(i); el.classList.toggle('active'); }
  function stopIyanDeploy() { iyanStopFlag = true; const b = document.getElementById('iyan-stop-btn'); if (b) { b.disabled = true; b.textContent = 'Menghentikan...'; } }

  // ── UI status progress (dipakai single, auto, resume) ──
  function createIyanStatusUI(title, logStep) {
    const statusEl = document.getElementById('iyan-status'); const logs = [];
    if (!statusEl) return { onLog: () => {}, finish: () => {}, fail: () => {} };
    statusEl.classList.remove('hidden');
    statusEl.innerHTML = `<div class="bg-white/5 border border-white/10 rounded-xl p-3"><p class="text-xs font-semibold text-yellow-400 mb-2">⏳ ${title}</p><div class="deploy-progress-bar"><div id="iyan-progress" style="width: 5%"></div></div><div id="iyan-log" class="text-[10px] text-zinc-400 mt-2 font-mono max-h-32 overflow-y-auto hide-scroll space-y-0.5"></div></div>`;
    const logEl = document.getElementById('iyan-log'); const progEl = document.getElementById('iyan-progress');
    return {
      onLog: (msg) => { logs.push(`[${new Date().toLocaleTimeString('id-ID')}] ${msg}`); if (logEl) { logEl.innerHTML = logs.map(m => `<div>${m}</div>`).join(''); logEl.scrollTop = logEl.scrollHeight; } if (progEl) progEl.style.width = Math.min(95, 5 + logs.length * logStep) + '%'; },
      finish: (results) => {
        if (progEl) progEl.style.width = '100%'; const ok = results.filter(r => r.status === 'ok').length; const total = results.length;
        statusEl.innerHTML = `<div class="bg-white/5 border ${ok > 0 ? 'border-green-500/30' : 'border-red-500/30'} rounded-xl p-3"><p class="text-xs font-semibold ${ok > 0 ? 'text-green-400' : 'text-red-400'} mb-2">${ok > 0 ? '✅' : '❌'} ${ok}/${total} deploy berhasil</p><div class="space-y-1">${results.map(r => r.status === 'ok' ? `<div class="text-[10px] font-mono"><a href="${r.url}" target="_blank" class="text-blue-300">${r.url}</a></div>` : `<div class="text-[10px] text-red-400">✗ [${iyEsc(r.account)}] ${iyEsc(r.error)}</div>`).join('')}</div></div>`;
      },
      fail: (e) => { statusEl.innerHTML = `<div class="bg-red-500/10 border border-red-500/30 rounded-xl p-3 text-xs text-red-400">❌ ${iyEsc(e.message)}</div>`; }
    };
  }
  function saveDeployResults(results) { const saved = JSON.parse(localStorage.getItem('iyan_deploy_results') || '[]'); saved.push(...results); localStorage.setItem('iyan_deploy_results', JSON.stringify(saved.slice(-100))); }

  // ── Mode DEPLOY: 1 project, 1 akun ──
  async function startIyanDeploy() {
    if (iyanDeployInProgress) return alert('Deploy sedang berjalan...');
    if (!vercelAccounts.length) return alert('Tambah akun Vercel dulu!');
    if (iyanDeployFiles.length === 0) return alert('Pilih file/folder/.zip dulu!');
    const account = vercelAccounts[parseInt(document.getElementById('iyan-account-select').value)];
    if (!account) return alert('Akun tidak valid.');
    const btn = document.getElementById('iyan-deploy-btn');
    iyanDeployInProgress = true; iyanStopFlag = false; if (btn) { btn.disabled = true; btn.textContent = '⏳ Deploying...'; }
    const ui = createIyanStatusUI('Memproses deploy...', 5);
    try {
      const results = await deployToVercelAccount(account, iyanDeployFiles, 1, ui.onLog, { auto: false });
      saveDeployResults(results); ui.finish(results);
      setTimeout(() => { if (iyanTab === 'deploy') rerenderDeploy(); }, 2500);
    } catch (e) { ui.fail(e); }
    finally { iyanDeployInProgress = false; if (btn) { btn.disabled = false; btn.textContent = '🚀 Deploy'; } }
  }

  // ── Mode AUTO DEPLOY: 2+ project, ulang sampai target tercapai ──
  async function startAutoDeploy() {
    if (iyanDeployInProgress) return alert('Deploy sedang berjalan...');
    if (!vercelAccounts.length) return alert('Tambah akun Vercel dulu!');
    if (iyanDeployFiles.length === 0) return alert('Pilih file/folder/.zip dulu!');
    const selected = Array.from(iyanAutoSel).map(i => vercelAccounts[i]).filter(Boolean);
    if (selected.length === 0) return alert('Pilih minimal 1 akun!');
    const target = Math.max(2, parseInt(document.getElementById('multi-target').value) || 2);
    const btn = document.getElementById('multi-deploy-btn'); const stopBtn = document.getElementById('iyan-stop-btn');
    iyanDeployInProgress = true; iyanStopFlag = false;
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Auto Deploying...'; } if (stopBtn) stopBtn.classList.remove('hidden');
    const ui = createIyanStatusUI(`Auto deploy: target ${target} project × ${selected.length} akun...`, 2);
    try {
      const allResults = (await Promise.all(selected.map(acc => deployToVercelAccount(acc, iyanDeployFiles, target, ui.onLog, { auto: true })))).flat();
      saveDeployResults(allResults); ui.finish(allResults);
      setTimeout(() => { if (iyanTab === 'deploy') rerenderDeploy(); }, 3000);
    } catch (e) { ui.fail(e); }
    finally { iyanDeployInProgress = false; iyanStopFlag = false; if (btn) { btn.disabled = false; btn.textContent = '⚡ Auto Deploy'; } if (stopBtn) stopBtn.classList.add('hidden'); }
  }

  // ── Lanjutkan pemantauan deploy yang terputus (refresh halaman) ──
  async function resumeIyanDeploy() {
    const raw = localStorage.getItem('iyan_resume_deploy'); if (!raw) return;
    let st; try { st = JSON.parse(raw); } catch (e) { localStorage.removeItem('iyan_resume_deploy'); return; }
    iyanTab = 'deploy'; switchTab('vercel');
    await iySleep(300);
    iyanDeployInProgress = true;
    const ui = createIyanStatusUI('Melanjutkan pemantauan deploy...', 5);
    try {
      const final = await pollVercelDeployment(st.depId, st.token, (s) => ui.onLog(`${s}...`), st);
      const res = [{ url: `https://${final.name}.vercel.app`, status: 'ok', account: st.accountName, projectName: final.name, date: new Date().toLocaleString('id-ID') }];
      saveDeployResults(res); ui.finish(res);
    } catch (e) { ui.fail(e); }
    finally { iyanDeployInProgress = false; }
  }

  // ═══════ CEK PROJECT ═══════
  async function vercelReq(method, path, token) {
    const res = await fetch(`${VERCEL_API}${path}`, { method, headers: { 'Authorization': `Bearer ${token}` } });
    const txt = await res.text(); let data = {}; try { data = txt ? JSON.parse(txt) : {}; } catch (e) {}
    if (!res.ok) throw new Error((data.error && data.error.message) || `HTTP ${res.status}`);
    return data;
  }
  async function fetchAccountProjects(account) {
    const token = account.token; const out = []; let okScopes = 0; let lastErr = null;
    const scopes = [{ teamId: null, label: '' }];
    try { const t = await vercelReq('GET', '/v2/teams?limit=100', token); (t.teams || []).forEach(tm => scopes.push({ teamId: tm.id, label: tm.name || tm.slug || '' })); } catch (e) {}
    for (const sc of scopes) {
      try {
        let until = null;
        for (let page = 0; page < 20; page++) {
          const q = `/v9/projects?limit=100${sc.teamId ? '&teamId=' + encodeURIComponent(sc.teamId) : ''}${until ? '&until=' + until : ''}`;
          const data = await vercelReq('GET', q, token);
          (data.projects || []).forEach(p => {
            const alias = p.targets && p.targets.production && Array.isArray(p.targets.production.alias) ? p.targets.production.alias.find(a => /\.vercel\.app$/.test(a)) : null;
            out.push({ id: p.id, name: p.name, paused: !!p.paused, url: `https://${alias || p.name + '.vercel.app'}`, createdAt: p.createdAt, teamId: sc.teamId, scope: sc.label, accountName: account.name, token: token, busy: false });
          });
          if (data.pagination && data.pagination.next) until = data.pagination.next; else break;
        }
        okScopes++;
      } catch (e) { lastErr = e; }
    }
    if (okScopes === 0) throw lastErr || new Error('Gagal mengambil project');
    return out;
  }
  async function cekProjects() {
    if (cekLoading) return; if (!vercelAccounts.length) return alert('Tambah akun Vercel dulu!');
    const sel = document.getElementById('cek-account-select'); cekAccSel = sel ? sel.value : 'all';
    const accs = cekAccSel === 'all' ? vercelAccounts : [vercelAccounts[parseInt(cekAccSel)]].filter(Boolean);
    if (!accs.length) return alert('Akun tidak valid.');
    cekLoading = true; cekError = ''; cekProjectsList = []; renderCekResults();
    const btn = document.getElementById('cek-btn'); if (btn) { btn.disabled = true; btn.textContent = '⏳ Mengecek...'; }
    const errs = [];
    for (const acc of accs) {
      try { cekProjectsList.push(...await fetchAccountProjects(acc)); }
      catch (e) { errs.push(`[${acc.name}] ${e.message}`); }
      renderCekResults();
    }
    cekError = errs.join('\n'); cekLoading = false; renderCekResults();
    if (btn) { btn.disabled = false; btn.textContent = '🔍 Cek Project'; }
  }
  function renderCekResults() {
    const box = document.getElementById('cek-results'); if (!box) return;
    const title = document.getElementById('cek-title'); if (title) title.textContent = `📂 Project (${cekProjectsList.length})`;
    let html = '';
    if (cekLoading) html += `<p class="text-xs text-yellow-400 text-center py-3">⏳ Mengambil data project...</p>`;
    if (cekError) html += `<div class="bg-red-500/10 border border-red-500/30 rounded-xl p-3 mb-2 text-[11px] text-red-400 whitespace-pre-line">❌ ${iyEsc(cekError)}</div>`;
    if (!cekLoading && !cekError && cekProjectsList.length === 0) html += `<p class="text-xs text-zinc-400 text-center py-4">Belum ada data. Pilih akun lalu tekan "Cek Project".</p>`;
    html += cekProjectsList.map((p, i) => `
      <div class="proj-item ${p.paused ? 'paused' : 'active-proj'}">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0 flex-1">
            <p class="text-sm font-bold text-white truncate">${iyEsc(p.name)}</p>
            <a href="${iyEsc(p.url)}" target="_blank" class="text-[10px] font-mono text-blue-300 break-all">${iyEsc(p.url)}</a>
            <p class="text-[10px] text-zinc-400 mt-0.5">${iyEsc(p.accountName)}${p.scope ? ' · team: ' + iyEsc(p.scope) : ''}${p.createdAt ? ' · ' + new Date(p.createdAt).toLocaleDateString('id-ID') : ''}</p>
          </div>
          <span class="proj-badge ${p.paused ? 'off' : 'on'}">${p.paused ? '⏸ JEDA' : '▶ AKTIF'}</span>
        </div>
        <div class="flex gap-2">
          <button ${p.busy ? 'disabled' : ''} onclick="projectAction(${i}, '${p.paused ? 'unpause' : 'pause'}')" class="flex-1 text-[11px] font-bold py-1.5 rounded-lg ${p.paused ? 'bg-green-500/10 text-green-400 border border-green-500/20' : 'bg-yellow-500/10 text-yellow-400 border border-yellow-500/20'}">${p.busy ? '⏳ ...' : (p.paused ? '▶ Play' : '⏸ Jeda')}</button>
          <button ${p.busy ? 'disabled' : ''} onclick="projectAction(${i}, 'delete')" class="flex-1 text-[11px] font-bold py-1.5 rounded-lg bg-red-500/10 text-red-400 border border-red-500/20">🗑️ Hapus</button>
        </div>
      </div>`).join('');
    box.innerHTML = html;
  }
  async function runProjectAction(p, action) {
    const team = p.teamId ? `?teamId=${encodeURIComponent(p.teamId)}` : '';
    if (action === 'pause') { await vercelReq('POST', `/v1/projects/${encodeURIComponent(p.id)}/pause${team}`, p.token); p.paused = true; }
    else if (action === 'unpause') { await vercelReq('POST', `/v1/projects/${encodeURIComponent(p.id)}/unpause${team}`, p.token); p.paused = false; }
    else if (action === 'delete') { await vercelReq('DELETE', `/v9/projects/${encodeURIComponent(p.id)}${team}`, p.token); }
  }
  async function projectAction(idx, action) {
    const p = cekProjectsList[idx]; if (!p || p.busy || cekBusyAll) return;
    if (action === 'delete' && !confirm(`Hapus project "${p.name}" permanen? Tidak bisa dibatalkan.`)) return;
    p.busy = true; renderCekResults();
    try { await runProjectAction(p, action); if (action === 'delete') cekProjectsList.splice(cekProjectsList.indexOf(p), 1); }
    catch (e) { alert(`Gagal (${p.name}): ${e.message}`); }
    p.busy = false; renderCekResults();
  }
  async function bulkProjects(action) {
    if (cekBusyAll) return;
    const targets = cekProjectsList.filter(p => action === 'pause' ? !p.paused : p.paused);
    if (targets.length === 0) return alert(action === 'pause' ? 'Tidak ada project aktif untuk dijeda.' : 'Tidak ada project yang sedang dijeda.');
    if (!confirm(`${action === 'pause' ? 'Jeda' : 'Play'} ${targets.length} project?`)) return;
    cekBusyAll = true; targets.forEach(p => p.busy = true); renderCekResults();
    let fail = 0; const queue = targets.slice();
    const worker = async () => { while (queue.length) { const p = queue.shift(); try { await runProjectAction(p, action); } catch (e) { fail++; } p.busy = false; renderCekResults(); } };
    await Promise.all([worker(), worker(), worker()]);
    cekBusyAll = false; renderCekResults();
    if (fail) alert(`${fail} project gagal diproses (mungkin fitur jeda tidak tersedia di plan akun tersebut).`);
  }
  function copyAllDeployLinks() { const results = JSON.parse(localStorage.getItem('iyan_deploy_results') || '[]'); const links = results.filter(r => r.status === 'ok').map(r => r.url); if (links.length === 0) return alert('Belum ada link deploy yang sukses.'); copyToClipboard(links.join('\n'), null); }
  function clearAllDeployResults() { if (!confirm('Hapus semua riwayat deploy?')) return; localStorage.removeItem('iyan_deploy_results'); switchTab('vercel'); }
  function addVercelAccount() {
    const name = document.getElementById('vc-name')?.value.trim(); const token = document.getElementById('vc-token')?.value.trim();
    if (!name || !token) return alert('Semua kolom harus diisi');
    const isDev = currentUser && currentUser.role === 'developer';
    if (!isDev && currentUser && currentUser.vercelLimit !== 9999 && vercelAccounts.length >= currentUser.vercelLimit) return alert('Limit akun Vercel tercapai!');
    vercelAccounts.push({ name, token }); saveVercel(); switchTab('vercel');
  }

  // ═══════════════════════════════════════════════════════════
  // RENDER: PROFIL
  // ═══════════════════════════════════════════════════════════
  function renderProfilSkeleton(container) {
    container.innerHTML = `
      <div class="fade-in">
        <div class="relative w-full aspect-[16/9] mb-4 p-1">
          <div class="absolute inset-1 rounded-2xl skeleton"></div>
          <div class="absolute bottom-1 left-4 w-20 h-20 rounded-full skeleton border-4 border-[var(--bg-body)]"></div>
        </div>
        <div class="px-5 mb-6 mt-2">
          <div class="skeleton skeleton-line w-50" style="height:22px;"></div>
          <div class="skeleton skeleton-line w-30 mt-2" style="height:14px;"></div>
        </div>
        <div class="flex items-center gap-3 px-5 mb-6">
          <div class="skeleton" style="width:40px;height:40px;border-radius:9999px;"></div>
          <div class="skeleton" style="width:40px;height:40px;border-radius:9999px;"></div>
          <div class="skeleton" style="width:40px;height:40px;border-radius:9999px;"></div>
        </div>
        <div class="px-4 space-y-3">
          ${skeletonCard(1)}
          ${skeletonCard(1)}
          ${skeletonCard(1)}
        </div>
      </div>`;
  }

  async function renderProfil(container) {
    if (!currentUser) { container.innerHTML = '<div class="p-8 text-center text-zinc-400">Silakan login dulu.</div>'; return; }
    renderProfilSkeleton(container);
    const u = currentUser;
    let mediaHTML = '';
    if (u.background && u.background.url) {
      const fit = u.background.fit || 'cover'; const pos = u.background.position || 'center'; const styleStr = `object-fit: ${fit}; object-position: ${pos};`;
      if (u.background.type === 'video') mediaHTML = `<video src="${u.background.url}" autoplay loop muted playsinline class="absolute inset-0 w-full h-full" style="${styleStr}"></video>`;
      else mediaHTML = `<img src="${u.background.url}" class="absolute inset-0 w-full h-full" style="${styleStr}">`;
    } else mediaHTML = `<div class="absolute inset-0 w-full h-full bg-zinc-800"></div>`;
    const avatarContent = u.avatar ? `<img src="${u.avatar}" class="w-full h-full object-cover">` : `<span class="text-5xl font-extrabold text-zinc-400">${u.username.charAt(0).toUpperCase()}</span>`;
    let adminPanel = '';
    if (u.role === 'developer') {
      const { data: allUsers } = await supabaseClient.from('profiles').select('*').order('custom_id', { ascending: true });
      
      adminPanel = `
        <div class="flex items-center justify-between mb-3 mt-8 px-5"><h4 class="text-sm font-bold text-white">Atur Limit Deploy User</h4></div>
        <div class="space-y-2 px-5 pb-8" id="user-list">
          ${(allUsers || []).map((usr) => `
            <div class="wanz-card p-3 flex flex-col gap-2">
              <div class="flex justify-between items-center">
                <div>
                  <p class="font-bold text-sm text-white">${usr.full_name || 'User'}</p>
                  <p class="text-[10px] text-zinc-400 font-mono">ID: <span class="text-blue-400 font-bold">${usr.custom_id}</span> | Role: ${usr.role}</p>
                </div>
              </div>
              <div class="flex gap-2 items-center mt-1">
                <label class="text-[10px] text-zinc-400">Max Deploy:</label>
                <input type="number" id="limit-${usr.id}" value="${usr.vercel_limit}" class="w-16 bg-black/50 border border-white/20 text-white text-xs p-1 rounded text-center">
                <div class="flex gap-2">
                  <button onclick="updateLimitUser('${usr.id}')" class="bg-white text-black font-bold text-[10px] px-3 py-1 rounded">Simpan</button>
                  <button onclick="deleteUserProfile('${usr.id}')" class="bg-red-500/20 text-red-400 border border-red-500/30 font-bold text-[10px] px-3 py-1 rounded hover:bg-red-500/30">Hapus</button>
                </div>
              </div>
            </div>`).join('')}
        </div>`;
    }
    let badgeText = 'GUEST'; let badgeClass = 'bg-white/10 text-white border border-white/20';
    if (u.role === 'developer') { badgeText = 'DEV'; badgeClass = 'bg-white text-black border border-white'; }
    else if (u.username && u.username !== 'guest') {
      if (u.vercelLimit > 0) { badgeText = 'PREM'; badgeClass = 'bg-white text-black border border-white'; }
      else { badgeText = 'USER'; badgeClass = 'bg-transparent text-white border border-white/20'; }
    }
    const premiumBadgeHTML = `<span class="${badgeClass} px-2 py-0.5 rounded text-[10px] font-bold ml-2 uppercase">${badgeText}</span>`;
    container.innerHTML = `
      <div class="fade-in">
      <div class="relative w-full aspect-[16/9] mb-4 p-1">
        <div id="profile-banner" class="absolute inset-1 overflow-hidden bg-zinc-800 border-2 border-white/20 rounded-2xl shadow-2xl ${isCleanMode ? 'clean-mode' : ''}">
          ${mediaHTML}
          <div class="profile-ui absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent pointer-events-none transition-opacity duration-300"></div>
          <div class="absolute top-3 right-3 flex gap-2 z-20">
            ${u.background?.type === 'video' ? `
            <button onclick="toggleVideoSound(event)" class="w-8 h-8 rounded-lg bg-black/50 backdrop-blur border border-white/20 text-white flex items-center justify-center hover:bg-black/70">
              <svg id="icon-muted" class="${isBgMuted ? '' : 'hidden'}" xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"></path><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>
              <svg id="icon-unmuted" class="${isBgMuted ? 'hidden' : ''}" xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>
            </button>` : ''}
            <button onclick="toggleCleanMode(event)" class="w-8 h-8 rounded-lg bg-black/50 backdrop-blur border border-white/20 text-white flex items-center justify-center hover:bg-black/70">
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
            </button>
          </div>
          <div onclick="openEditProfile()" class="avatar-glow absolute bottom-3 left-4 w-20 h-20 rounded-full overflow-hidden border-4 border-[var(--bg-body)] bg-zinc-800 shadow-xl z-30 cursor-pointer">
              ${avatarContent}
              <div class="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity">
                 <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-white"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
              </div>
          </div>
        </div>
      </div>
      <div class="px-5 mb-6 mt-2">
        <h2 class="text-2xl font-extrabold text-white flex items-center gap-2 flex-wrap">
          ${u.name || u.username} 
          ${premiumBadgeHTML}
        </h2>
        <p class="text-sm font-mono text-blue-400 font-bold mt-1 tracking-wider">ID: ${u.customId || '00000'}</p>
        <p class="text-xs text-zinc-400 mt-2">Semua link resmi Iyan ada di sini</p>
      </div>
      <div class="flex items-center gap-3 px-5 mb-6">
        <a href="https://tiktok.com/@${u.tiktok}" target="_blank" class="w-10 h-10 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-white hover:bg-white/10"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z"/></svg></a>
        <a href="https://t.me/${DEFAULTS.telegram}" target="_blank" class="w-10 h-10 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-white hover:bg-white/10"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg></a>
        <a href="https://${u.wa}" target="_blank" class="w-10 h-10 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-white hover:bg-white/10"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg></a>
      </div>
      <div class="space-y-3 mb-8 px-4">
        <a href="https://tiktok.com/@${u.tiktok}" target="_blank" class="wanz-link-item"><div class="flex items-center gap-3"><div class="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-white"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z"/></svg></div><span class="font-bold text-sm text-white">TikTok</span></div><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-zinc-400"><line x1="7" y1="17" x2="17" y2="7"></line><polyline points="7 7 17 7 17 17"></polyline></svg></a>
        <a href="https://t.me/${DEFAULTS.telegram}" target="_blank" class="wanz-link-item"><div class="flex items-center gap-3"><div class="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-white"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg></div><span class="font-bold text-sm text-white">Telegram</span></div><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-zinc-400"><line x1="7" y1="17" x2="17" y2="7"></line><polyline points="7 7 17 7 17 17"></polyline></svg></a>
        <a href="https://${u.wa}" target="_blank" class="wanz-link-item"><div class="flex items-center gap-3"><div class="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-white"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg></div><span class="font-bold text-sm text-white">WhatsApp Admin</span></div><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-zinc-400"><line x1="7" y1="17" x2="17" y2="7"></line><polyline points="7 7 17 7 17 17"></polyline></svg></a>
        <a href="${DEFAULTS.waChannel}" target="_blank" class="wanz-link-item"><div class="flex items-center gap-3"><div class="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-white"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg></div><span class="font-bold text-sm text-white">Saluran WA</span></div><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-zinc-400"><line x1="7" y1="17" x2="17" y2="7"></line><polyline points="7 7 17 7 17 17"></polyline></svg></a>
      </div>
      <div class="px-4 pb-4 space-y-3">
        <button onclick="openEditProfile()" class="w-full btn-primary font-bold rounded-xl py-3 text-sm">Edit Profil & Banner</button>
        <button onclick="logout()" class="w-full bg-red-500/10 text-red-500 border border-red-500/20 font-bold rounded-xl py-3 text-sm hover:bg-red-500/20 transition-colors">Log Out</button>
      </div>
      ${adminPanel}
      </div>
    `;
  }

  async function updateLimitUser(userId) {
    const newLimit = parseInt(document.getElementById(`limit-${userId}`).value);
    if (isNaN(newLimit)) return alert('Masukkan angka yang valid!');
    const { error } = await supabaseClient.from('profiles').update({ vercel_limit: newLimit }).eq('id', userId);
    if (error) alert('Gagal update limit: ' + error.message);
    else alert('Limit deploy berhasil diupdate!');
  }

  async function deleteUserProfile(userId) {
    if (!confirm('Yakin mau hapus user ini? (Catatan: ini cuma hapus profil di web, email di Supabase Auth harus dihapus manual dari dashboard)')) return;
    const { error } = await supabaseClient.from('profiles').delete().eq('id', userId);
    if (error) alert('Gagal hapus profil: ' + error.message);
    else { alert('Profil user berhasil dihapus dari web!'); renderProfil(document.getElementById('main-content')); }
  }

  function toggleVideoSound(e) { if (e) e.stopPropagation(); isBgMuted = !isBgMuted; sessionStorage.setItem('iyan_bg_muted', isBgMuted); const vid = document.querySelector('#profile-banner video'); if (vid) vid.muted = isBgMuted; const iM = document.getElementById('icon-muted'); const iU = document.getElementById('icon-unmuted'); if (iM && iU) { if (isBgMuted) { iM.classList.remove('hidden'); iU.classList.add('hidden'); } else { iM.classList.add('hidden'); iU.classList.remove('hidden'); } } }
  function toggleCleanMode(e) { if (e) e.stopPropagation(); isCleanMode = !isCleanMode; const banner = document.getElementById('profile-banner'); if (banner) { if (isCleanMode) banner.classList.add('clean-mode'); else banner.classList.remove('clean-mode'); } }

  function openEditProfile() {
    document.getElementById('edit-modal')?.remove(); const modal = document.createElement('div'); modal.id = 'edit-modal'; modal.className = 'fixed inset-0 z-[300] bg-black/80 flex items-center justify-center p-4 fade-in';
    modal.innerHTML = `
      <div class="bg-card border border-white/10 rounded-3xl p-6 w-full max-w-md">
        <div class="flex items-center justify-between mb-6"><h3 class="text-lg font-bold text-white">Edit Profil & Banner</h3><button onclick="document.getElementById('edit-modal').remove()" class="text-zinc-400 hover:text-white text-2xl leading-none">&times;</button></div>
        <div class="space-y-4">
          <div><label class="text-[10px] font-bold text-zinc-400 uppercase mb-2 block">Ganti Avatar / Profil</label><input type="file" accept="image/*" onchange="handleFileSelect(event, 'avatar')" class="w-full text-xs text-zinc-400 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:bg-white/10 file:text-white file:text-xs file:font-bold transition-all cursor-pointer"></div>
          <div><label class="text-[10px] font-bold text-zinc-400 uppercase mb-2 block">Ganti Background / Banner</label><input type="file" accept="image/*,video/*" onchange="handleFileSelect(event, 'banner')" class="w-full text-xs text-zinc-400 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:bg-white/10 file:text-white file:text-xs file:font-bold transition-all cursor-pointer"></div>
        </div>
      </div>`;
    document.body.appendChild(modal);
  }
  function handleFileSelect(event, type) {
    const file = event.target.files[0]; if (!file) return;
    if (file.type.startsWith('video/')) {
      if (file.size > 2 * 1024 * 1024) { alert('Video maksimal 2 MB agar bisa tersimpan permanen. Kompres dulu atau pakai gambar.'); event.target.value = ''; return; }
      readFileAsDataURL(file).then(dataUrl => { if (type === 'avatar') currentUser.avatar = dataUrl; else currentUser.background = { type: 'video', url: dataUrl, fit: 'cover', position: 'center' }; saveUserData(); document.getElementById('edit-modal')?.remove(); renderProfil(document.getElementById('main-content')); showDashboard(); });
      return;
    }
    currentCropType = type; const aspect = type === 'avatar' ? 1 : 16/9; const reader = new FileReader();
    reader.onload = (e) => {
      document.getElementById('edit-modal')?.classList.add('hidden'); const cropModal = document.getElementById('crop-modal'); cropModal.classList.remove('hidden'); const image = document.getElementById('crop-image'); image.src = e.target.result;
      if (cropperInstance) cropperInstance.destroy();
      cropperInstance = new Cropper(image, { aspectRatio: aspect, viewMode: 1, dragMode: 'move', autoCropArea: 1, restore: false, guides: false, center: false, highlight: false, cropBoxMovable: false, cropBoxResizable: false, toggleDragModeOnDblclick: false });
    };
    reader.readAsDataURL(file);
  }
  function closeCropModal() { document.getElementById('crop-modal').classList.add('hidden'); if (cropperInstance) { cropperInstance.destroy(); cropperInstance = null; } document.getElementById('edit-modal')?.classList.remove('hidden'); }
  function saveCrop() {
    if (!cropperInstance) return;
    const canvas = cropperInstance.getCroppedCanvas({ maxWidth: currentCropType === 'avatar' ? 400 : 1200, maxHeight: currentCropType === 'avatar' ? 400 : 675 });
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    if (currentCropType === 'avatar') currentUser.avatar = dataUrl; else currentUser.background = { type: 'image', url: dataUrl, fit: 'cover', position: 'center' };
    saveUserData(); closeCropModal(); document.getElementById('edit-modal')?.remove(); switchTab('profil'); showDashboard();
  }
  
  async function saveUserData() { 
    cacheUser();
    const { error } = await supabaseClient.from('profiles').update({
        avatar: currentUser.avatar,
        background: currentUser.background
    }).eq('id', currentUser.id);
    
    if (error) alert('Gagal simpan foto ke database: ' + error.message);
    else showToast('Profil berhasil diupdate permanen!', 'success');
}

  // ── AM PREMIUM & OTHERS ─────────────────────────────────
  function _amHeaders(extra = {}) { return { "Content-Type": "application/json", "X-Android-Package": AM_CFG.ANDROID_PACKAGE, "X-Android-Cert": AM_CFG.ANDROID_CERT, "User-Agent": "Dalvik/2.1.0 (Linux; U; Android 15; 23127PN0CC Build/BP1A.250505.005)", ...extra }; }
  function _extractOobCode(raw) { if (!raw) return null; let s = String(raw).trim(); try { s = decodeURIComponent(s); } catch(e) {} try { const u = new URL(s); const c = u.searchParams.get('oobCode'); if (c) return c.replace(/[^a-zA-Z0-9_-]/g, ''); } catch(e) {} const m = s.match(/oobCode=([a-zA-Z0-9_-]+)/i); if (m) return m[1]; if (/^[a-zA-Z0-9_-]{10,}$/.test(s) && !s.includes('://')) return s; return null; }
  function _genOrderId() { const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789'; let used = []; try { used = JSON.parse(localStorage.getItem('iyan_am_used_oids') || '[]'); } catch(e) {} for (let i = 0; i < 30; i++) { const arr = new Uint8Array(8); crypto.getRandomValues(arr); let sfx = ''; for (let j = 0; j < 8; j++) sfx += alphabet[arr[j] % 36]; const oid = `${AM_CFG.CUSTOM_ORDER_PREFIX}-${sfx}`; if (!used.includes(oid)) { used.push(oid); try { localStorage.setItem('iyan_am_used_oids', JSON.stringify(used.slice(-500))); } catch(e) {} return oid; } } return `${AM_CFG.CUSTOM_ORDER_PREFIX}-${Date.now().toString(36)}${Math.random().toString(36).slice(2,6)}`; }
  function _amErrMsg(data) { if (!data) return 'unknown error'; if (typeof data === 'string') return data; if (data.error) { if (typeof data.error === 'string') return data.error; return data.error.message || JSON.stringify(data.error); } return JSON.stringify(data); }
  function _amFetchError(e) { const m = e && e.message ? e.message : String(e); if (/QUOTA_EXCEEDED/i.test(m)) return 'Saat ini, web AM masih mengalami kendala akibat batas kuota global harian server Alight Motion (QUOTA_EXCEEDED) yang telah tercapai.<br><br>Mohon bersabar dan mencoba kembali secara berkala hingga layanan kembali normal. Biasanya sekitar jam 6 sore server AM udah reset harian.<br><br>Saran saya pas nanti servernya udah reset harian, kalian stock aja 1-5 akun, buat jaga-jaga biar kalo server AM nya limit kalian ada stock.<br><br>Terima kasih atas pengertian dan kesabarannya.'; if (m === 'Failed to fetch' || m.includes('NetworkError') || m.includes('CORS') || m.includes('Load failed')) return 'Gagal koneksi ke API (kemungkinan CORS / jaringan). Cloud Function kemungkinan butuh backend proxy.'; if (e.name === 'TimeoutError' || m.includes('timeout')) return 'Request timeout. Coba lagi.'; return m; }
  function skeletonCard(lines = 3) { let linesHtml = ''; for (let i = 0; i < lines; i++) { const w = i === 0 ? 'w-50' : (i === lines - 1 ? 'w-70' : 'w-100'); linesHtml += `<div class="skeleton skeleton-line ${w}"></div>`; } return `<div class="skeleton-card">${linesHtml}</div>`; }

  // ── TERBARU (riwayat aktivitas tools, lokal per-device) ──────────────
  const RECENT_ACTIVITY_KEY = 'iyan_recent_activity';
  function logRecentActivity(label, icon, detail) {
    let list = [];
    try { list = JSON.parse(localStorage.getItem(RECENT_ACTIVITY_KEY) || '[]'); } catch (e) {}
    list.unshift({ label, icon: icon || '🛠️', detail: detail || '', t: Date.now() });
    list = list.slice(0, 3);
    try { localStorage.setItem(RECENT_ACTIVITY_KEY, JSON.stringify(list)); } catch (e) {}
    const sec = document.getElementById('recent-activity-section');
    if (sec) sec.outerHTML = renderRecentActivityHTML();
  }
  function recentActivityTimeLabel(t) {
    const diffMin = Math.round((Date.now() - t) / 60000);
    if (diffMin < 1) return 'Baru saja';
    if (diffMin < 60) return diffMin + ' menit lalu';
    const diffH = Math.round(diffMin / 60);
    if (diffH < 24) return diffH + ' jam lalu';
    return Math.round(diffH / 24) + ' hari lalu';
  }
  // Ikon "Terbaru" mengikuti gambar layanan asalnya (dicari dari nama fitur).
  function recentActivityIcon(a) {
    const l = String(a.label || '');
    const cls = /^AM |preset/i.test(l) ? 'ti-am'
      : /instagram/i.test(l) ? 'ti-ig'
      : /downloader|sticker/i.test(l) ? 'ti-tt'
      : /reaction/i.test(l) ? 'ti-wa'
      : /text to image|meme thumbnail|quote anime|peak|quoted|timothy/i.test(l) ? 'ti-img'
      : /to url|bypass/i.test(l) ? 'ti-clock'
      : /background/i.test(l) ? 'ti-anime' : '';
    return `<div class="wanz-icon-box ${cls ? 'ti ' + cls : ''}" style="width:38px;height:38px;min-width:38px;font-size:1rem">${cls ? '' : a.icon}</div>`;
  }
  function renderRecentActivityHTML() {
    let list = [];
    try { list = JSON.parse(localStorage.getItem(RECENT_ACTIVITY_KEY) || '[]'); } catch (e) {}
    const body = list.length
      ? `<div class="space-y-2">${list.slice(0, 3).map(a => `
      <div class="wanz-card p-3 flex items-center gap-3">
        ${recentActivityIcon(a)}
        <div class="min-w-0 flex-1"><div class="font-bold text-xs text-white truncate">${iyEsc(a.label)}</div><div class="text-[10px] text-zinc-400">${a.detail ? iyEsc(a.detail) + ' · ' : ''}${recentActivityTimeLabel(a.t)}</div></div>
      </div>`).join('')}</div>`
      : `<div class="wanz-card p-4 text-center"><p class="text-[11px] text-zinc-400">Belum ada aktivitas. Pakai salah satu tools di bawah dan muncul di sini.</p></div>`;
    return `<div id="recent-activity-section" class="mb-6">
      <h4 class="text-sm font-bold text-white mb-3 px-1">Terbaru</h4>
      ${body}
    </div>`;
  }
  // Unduh langsung lewat /api/dl (Content-Disposition: attachment) -> tidak buka tab baru.
  function dlLink(url, name) {
    let u = String(url || '');
    if (u.startsWith('//')) u = 'https:' + u;
    else if (u.startsWith('/')) u = 'https://www.tikwm.com' + u;
    return '/api/dl?url=' + encodeURIComponent(u) + '&name=' + encodeURIComponent(name || 'media');
  }
  function skeletonMedia() { return `<div class="skeleton-card"><div class="skeleton skeleton-img mb-3"></div><div class="skeleton skeleton-line w-70"></div><div class="skeleton skeleton-line w-100"></div><div class="skeleton skeleton-line w-50"></div></div>`; }

  const AM_STATS_KEY = 'iyan_am_activity_stats_v1';
  const AM_STATS_SYNC_KEY = 'iyan_am_activity_pending_v1';
  function amStatsRead() {
    try { return JSON.parse(localStorage.getItem(AM_STATS_KEY)) || {events:[]}; }
    catch (_) { return {events:[]}; }
  }
  function amStatsDay() {
    return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  }
  async function amStatsFingerprint(link) {
    const bytes = new TextEncoder().encode(link);
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), b=>b.toString(16).padStart(2,'0')).join('');
  }
  async function amStatsSuccess(version, link) {
    let id;
    try { id = await amStatsFingerprint(link); }
    catch (_) { return; }
    const state = amStatsRead();
    if (!state.events.some(e=>e.id===id)) {
      const event={id,version,day:amStatsDay()};
      state.events.push(event);
      localStorage.setItem(AM_STATS_KEY,JSON.stringify(state));
      const pending=JSON.parse(localStorage.getItem(AM_STATS_SYNC_KEY)||'[]');
      pending.push(event);
      localStorage.setItem(AM_STATS_SYNC_KEY,JSON.stringify(pending));
    }
    amStatsRender();
    amStatsRefresh();
  }
  function amStatsRender(shared) {
    const events=amStatsRead().events;
    for (const version of ['v1','v2']) {
      const own=events.filter(e=>e.version===version);
      const today=own.filter(e=>e.day===amStatsDay()).length;
      for (const [field,value] of Object.entries({
        total:shared?.[version]?.total ?? own.length,
        today:shared?.[version]?.today ?? today,

      })) {
        const el=document.getElementById('am-stats-'+version+'-'+field);
        if(el && el.textContent!==String(value)) el.textContent=String(value);
      }
    }
  }
  let amStatsBusy=false;
  async function amStatsRefresh() {
    amStatsRender();
    if(amStatsBusy) return;
    amStatsBusy=true;
    try {
      let pending=JSON.parse(localStorage.getItem(AM_STATS_SYNC_KEY)||'[]');
      while(pending.length){
        const e=pending[0];
        const {error}=await supabaseClient.rpc('am_activity_record',{p_version:e.version,p_event_id:e.id});
        if(error) throw error;
        pending.shift();
        localStorage.setItem(AM_STATS_SYNC_KEY,JSON.stringify(pending));
      }
      const {data,error}=await supabaseClient.rpc('am_activity_stats');
      if(error) throw error;
      if(data) amStatsRender(data);
    } catch (_) {
      // Keep pending events for retry; never block a completed verification.
    } finally {amStatsBusy=false;}
  }
  const amStatsObserver=new MutationObserver(()=>amStatsRender());
  amStatsObserver.observe(document.body,{childList:true,subtree:true});
  window.addEventListener('online',amStatsRefresh);
  amStatsRefresh();

  let amPremiumState = { email: null, idToken: null };
  async function sendAMLink() { const email = document.getElementById('am-email')?.value.trim(); if (!email) return alert('Masukkan email target!'); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return alert('Format email tidak valid!'); const btn = document.querySelector('button[onclick="sendAMLink()"]'); const oldText = btn ? btn.textContent : ''; if (btn) { btn.textContent = '⏳ Mengirim...'; btn.disabled = true; } const r = document.getElementById('am-result'); r.classList.remove('hidden'); r.innerHTML = skeletonCard(3); try { try { await fetch(`${AM_CFG.IDT_BASE}/createAuthUri?key=${AM_CFG.FIREBASE_KEY}`, { method: 'POST', headers: _amHeaders(), body: JSON.stringify({ identifier: email, continueUri: 'http://localhost' }), signal: AbortSignal.timeout(10000) }); } catch(e) {} const body = { requestType: 6, email, androidInstallApp: true, canHandleCodeInApp: true, continueUrl: "https://alightcreative.com?ui_sid=0366624874&ui_sd=0", iosBundleId: "com.alightcreative.motion", androidPackageName: "com.alightcreative.motion", androidMinimumVersion: AM_CFG.ANDROID_MIN_VERSION, clientType: "CLIENT_TYPE_ANDROID" }; const res = await fetch(`${AM_CFG.IDT_BASE}/getOobConfirmationCode?key=${AM_CFG.FIREBASE_KEY}`, { method: 'POST', headers: _amHeaders(), body: JSON.stringify(body), signal: AbortSignal.timeout(AM_CFG.TIMEOUT) }); const data = await res.json(); if (!res.ok || data.error) throw new Error(_amErrMsg(data)); amPremiumState.email = email; document.getElementById('am-step2').classList.remove('hidden'); r.innerHTML = `<div class="bg-white/5 rounded-xl p-4 border border-white/10"><p class="text-[10px] text-zinc-400 font-bold uppercase tracking-wider mb-1">Status</p><p class="font-semibold text-sm status-success">✓ Magic link berhasil dikirim, cek di Gmail di menu utama, atau di menu spam. Masih bingung cara cek nya? Cek disini saja <a href="https://vt.tiktok.com/ZSsgC5W9J/" target="_blank" rel="noopener" class="underline text-white">https://vt.tiktok.com/ZSsgC5W9J/</a></p></div>`; logRecentActivity('AM Premium', '🔑', 'Magic link dikirim'); } catch(e) { r.innerHTML = `<div class="bg-white/5 rounded-xl p-4 border border-white/10"><p class="text-[10px] text-zinc-400 font-bold uppercase tracking-wider mb-1">Status</p><p class="font-semibold text-sm status-error">❌ ${_amFetchError(e)}</p></div>`; } finally { if (btn) { btn.textContent = oldText; btn.disabled = false; } } }
  async function verifyAMLink() { const link = document.getElementById('am-magic-link')?.value.trim(); if (!link) return alert('Masukkan magic link dulu!'); if (!amPremiumState.email) return alert('Kirim link verifikasi dulu!'); const email = amPremiumState.email; const btn = document.querySelector('button[onclick="verifyAMLink()"]'); const oldText = btn ? btn.textContent : ''; if (btn) { btn.textContent = '⏳ Memproses...'; btn.disabled = true; } const r = document.getElementById('am-result'); r.classList.remove('hidden'); r.innerHTML = skeletonCard(3); try { const code = _extractOobCode(link); if (!code) throw new Error('oobCode tidak ditemukan di link. Pastikan link valid.'); const res1 = await fetch(`${AM_CFG.IDT_BASE}/emailLinkSignin?key=${AM_CFG.FIREBASE_KEY}`, { method: 'POST', headers: _amHeaders(), body: JSON.stringify({ email, oobCode: code, clientType: 'CLIENT_TYPE_ANDROID' }), signal: AbortSignal.timeout(AM_CFG.TIMEOUT) }); const data1 = await res1.json(); if (!res1.ok || data1.error || !data1.idToken) throw new Error('Signin gagal: ' + _amErrMsg(data1)); const idToken = data1.idToken; amPremiumState.idToken = idToken; const orderId = _genOrderId(); const res2 = await fetch(AM_CFG.VFY_URL, { method: 'POST', headers: _amHeaders({ 'Authorization': 'Bearer ' + idToken, 'Firebase-Instance-Id-Token': AM_CFG.FIREBASE_INSTANCE_ID }), body: JSON.stringify({ data: { productId: AM_CFG.PRODUCT_ID, token: AM_CFG.PRODUCT_TOKEN, skuType: 'subs', orderId } }), signal: AbortSignal.timeout(AM_CFG.TIMEOUT) }); const data2 = await res2.json(); if (!res2.ok || data2.error) throw new Error('Promote gagal: ' + _amErrMsg(data2)); const _amNowStr = new Date().toLocaleString('id-ID', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }); r.innerHTML = `<div class="bg-white/5 rounded-xl p-4 border border-white/10"><p class="text-[10px] text-zinc-400 font-bold uppercase tracking-wider mb-2">Status</p><table class="w-full text-sm text-white"><tbody><tr><td class="py-1 pr-3 text-zinc-400 align-top">Fitur</td><td class="py-1 font-semibold">AM Premium</td></tr><tr><td class="py-1 pr-3 text-zinc-400 align-top">Status</td><td class="py-1 font-semibold status-success">Berhasil</td></tr><tr><td class="py-1 pr-3 text-zinc-400 align-top">Date</td><td class="py-1 font-semibold">${_amNowStr}</td></tr><tr><td class="py-1 pr-3 text-zinc-400 align-top">Order Id</td><td class="py-1 font-mono font-bold select-all">${orderId}</td></tr><tr><td class="py-1 pr-3 text-zinc-400 align-top">Tiktok</td><td class="py-1"><a href="https://www.tiktok.com/@xyzyanxxc" target="_blank" rel="noopener" class="underline text-white font-semibold">@xyzyanxxc</a></td></tr></tbody></table></div>`; try { const list = JSON.parse(localStorage.getItem('iyan_am_premium') || '[]'); list.push({ email, order_id: orderId, created_at: new Date().toISOString(), by: currentUser ? currentUser.username : 'guest' }); localStorage.setItem('iyan_am_premium', JSON.stringify(list)); } catch(e) {} logRecentActivity('AM Premium', '🔑', 'Verifikasi berhasil'); void amStatsSuccess('v1', link); } catch(e) { r.innerHTML = `<div class="bg-white/5 rounded-xl p-4 border border-white/10"><p class="text-[10px] text-zinc-400 font-bold uppercase tracking-wider mb-1">Status</p><p class="font-semibold text-sm status-error">❌ ${_amFetchError(e)}</p></div>`; } finally { if (btn) { btn.textContent = oldText; btn.disabled = false; } } }

  // Parser respons untuk endpoint AM Premium V2.
  // Membaca body satu kali, menangani JSON tidak valid, HTTP error, dan ok:false.
  async function _amv2Parse(response) {
    if (!response || typeof response.text !== 'function') {
      throw new Error('Respons API tidak valid.');
    }

    const raw = await response.text();
    let data;

    try {
      data = raw ? JSON.parse(raw) : {};
    } catch (_) {
      const preview = String(raw || '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 180);

      throw new Error(
        preview
          ? `Respons API bukan JSON (HTTP ${response.status}): ${preview}`
          : `Respons API kosong (HTTP ${response.status}).`
      );
    }

    if (!response.ok || data?.ok === false || data?.success === false) {
      const message =
        (typeof data?.message === 'string' && data.message.trim()) ||
        (typeof data?.error === 'string' && data.error.trim()) ||
        `Request gagal (HTTP ${response.status}).`;

      throw new Error(message);
    }

    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('Format respons API tidak sesuai.');
    }

    return data;
  }

  // ── AM PREMIUM V2 (lewat proxy backend, hindari CORS) ────────────────────
  async function sendAMLinkV2() { const email = document.getElementById('amv2-email')?.value.trim(); if (!email) return alert('Masukkan email target!'); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return alert('Format email tidak valid!'); const btn = document.querySelector('button[onclick="sendAMLinkV2()"]'); const oldText = btn ? btn.textContent : ''; if (btn) { btn.textContent = '⏳ Mengirim...'; btn.disabled = true; } const r = document.getElementById('amv2-result'); r.classList.remove('hidden'); r.innerHTML = skeletonCard(3); try { const res = await fetch(AM_V2_CFG.SEND_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'send', email }), signal: AbortSignal.timeout(AM_V2_CFG.TIMEOUT) }); const data = await _amv2Parse(res); amPremiumV2State = { email, cookie: data.cookie || null, fp: data.fp || null }; document.getElementById('amv2-step2').classList.remove('hidden'); r.innerHTML = `<div class="bg-white/5 rounded-xl p-4 border border-white/10"><p class="text-[10px] text-zinc-400 font-bold uppercase tracking-wider mb-1">Status</p><p class="font-semibold text-sm status-success">✓ Magic link terkirim ke ${email}. Cek inbox/spam Gmail, lalu tempel link di kolom bawah.</p></div>`; logRecentActivity('AM Premium v2', '🔑', 'Magic link dikirim'); } catch(e) { r.innerHTML = `<div class="bg-white/5 rounded-xl p-4 border border-white/10"><p class="text-[10px] text-zinc-400 font-bold uppercase tracking-wider mb-1">Status</p><p class="font-semibold text-sm status-error">❌ ${_amFetchError(e)}</p></div>`; } finally { if (btn) { btn.textContent = oldText; btn.disabled = false; } } }
  async function verifyAMLinkV2() { const link = document.getElementById('amv2-magic-link')?.value.trim(); if (!link) return alert('Masukkan magic link dulu!'); if (!amPremiumV2State.email) return alert('Kirim magic link dulu!'); if (!/^https?:\/\//i.test(link)) return alert('Link tidak valid (harus http/https).'); const { email, cookie, fp } = amPremiumV2State; const btn = document.querySelector('button[onclick="verifyAMLinkV2()"]'); const oldText = btn ? btn.textContent : ''; if (btn) { btn.textContent = '⏳ Memproses...'; btn.disabled = true; } const r = document.getElementById('amv2-result'); r.classList.remove('hidden'); r.innerHTML = skeletonCard(3); try { const res = await fetch(AM_V2_CFG.VERIFY_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'verify', email, magicLink: link, cookie, fp }), signal: AbortSignal.timeout(AM_V2_CFG.TIMEOUT) }); const data = await _amv2Parse(res); const u = data.userData || {}; r.innerHTML = `<div class="bg-white/5 rounded-xl p-4 border border-white/10"><p class="text-[10px] text-zinc-400 font-bold uppercase tracking-wider mb-1">Status</p><p class="font-semibold text-sm status-success">✓ Premium Berhasil Diaktifkan!</p><p class="text-xs text-zinc-400 mt-2">📧 ${u.email || email}</p><p class="text-xs text-zinc-400">👤 ${u.displayName || '-'}</p><p class="text-xs text-zinc-400">💎 ${u.tier || 'Alight Motion Pro VIP'}</p><p class="text-xs text-zinc-400">⏳ Aktif s/d: ${u.validUntil || '-'}</p><p class="font-mono font-bold text-sm select-all mt-1 text-white">Order ID: ${u.orderId || '-'}</p></div>`; try { const list = JSON.parse(localStorage.getItem('iyan_am_premium_v2') || '[]'); list.push({ email, order_id: u.orderId || null, created_at: new Date().toISOString(), by: currentUser ? currentUser.username : 'guest' }); localStorage.setItem('iyan_am_premium_v2', JSON.stringify(list)); } catch(e) {} amPremiumV2State = { email: null, cookie: null, fp: null }; document.getElementById('amv2-step2').classList.add('hidden'); document.getElementById('amv2-magic-link').value = ''; logRecentActivity('AM Premium v2', '🔑', 'Verifikasi berhasil'); void amStatsSuccess('v2', link); } catch(e) { r.innerHTML = `<div class="bg-white/5 rounded-xl p-4 border border-white/10"><p class="text-[10px] text-zinc-400 font-bold uppercase tracking-wider mb-1">Status</p><p class="font-semibold text-sm status-error">❌ ${_amFetchError(e)}</p></div>`; } finally { if (btn) { btn.textContent = oldText; btn.disabled = false; } } }
  async function findAMPreset() { const url = document.getElementById('amf-url')?.value.trim(); const result = document.getElementById('amf-result'); if (!url) return alert('Masukkan URL TikTok!'); result.classList.remove('hidden'); result.innerHTML = skeletonMedia(); try { const res = await fetch(`https://tikwm.com/api/?url=${encodeURIComponent(url)}`); const data = await res.json(); if (data.code !== 0 || !data.data) throw new Error(data.msg || 'Gagal ambil info video'); const desc = data.data.title || ''; const alightLinks = extractAlightLinks(desc); if (alightLinks.length > 0) { logRecentActivity('Cari Preset AM', '🔎', alightLinks.length + ' link'); result.innerHTML = `<div class="bg-white/5 rounded-xl p-3 border border-white/10"><p class="text-[10px] text-zinc-400 mb-2">Ditemukan ${alightLinks.length} link Alight Motion:</p>${alightLinks.map(l => `<a href="${l}" target="_blank" class="block bg-white/10 hover:bg-white/20 text-white text-xs p-2 rounded mb-1 break-all">${l}</a>`).join('')}</div>`; } else result.innerHTML = `<div class="bg-white/5 rounded-xl p-3 border border-white/10 text-xs text-zinc-300 text-center">Preset tidak ditemukan di deskripsi video.</div>`; } catch (e) { result.innerHTML = `<div class="bg-white/10 border border-white/20 rounded-xl p-3 text-xs text-white text-center">❌ ${e.message}</div>`; } }
  function extractAlightLinks(text, results = []) { if (!text) return results; const regex = /https?:\/\/(?:alight(?:motion)?\.(?:link|com|app)\/[^\s]+)/gi; const matches = text.match(regex) || []; for (const m of matches) if (!results.includes(m)) results.push(m); return results; }
  async function downloadTiktok() { const url = document.getElementById('tt-url')?.value.trim(); const result = document.getElementById('tt-result'); if (!url) return alert('Masukkan URL TikTok!'); result.classList.remove('hidden'); result.innerHTML = skeletonMedia(); try { const res = await fetch(`https://tikwm.com/api/?url=${encodeURIComponent(url)}`); const data = await res.json(); if (data.code !== 0 || !data.data) throw new Error(data.msg || 'Gagal ambil video'); const v = data.data; logRecentActivity('TikTok Downloader', '📥'); result.innerHTML = `<div class="bg-white/5 rounded-xl p-3 border border-white/10"><img src="${v.cover}" class="w-full rounded-lg mb-3" /><p class="text-xs font-bold text-white mb-1">${(v.title || 'Video TikTok').slice(0, 100)}</p><p class="text-[10px] text-zinc-400 mb-3">👤 ${v.author?.nickname || 'Unknown'}</p><div class="grid grid-cols-2 gap-2"><a href="${dlLink(v.play, 'tiktok-video.mp4')}" download class="bg-white text-black text-center font-bold rounded-lg py-2 text-[11px]">Video (No WM)</a><a href="${dlLink(v.music_info?.play || v.music, 'tiktok-audio.mp3')}" download class="bg-white/10 text-white text-center font-bold rounded-lg py-2 text-[11px] border border-white/20">Audio</a></div></div>`; } catch (e) { result.innerHTML = `<div class="bg-white/10 border border-white/20 rounded-xl p-3 text-xs text-white text-center">❌ Gagal: ${e.message}</div>`; } }


  // ── CHANNEL REACTION ─────────────────────────────────────
  const RCH_COOLDOWN_SEC = 60;
  const RCH_COOLDOWN_KEY = 'rch_cooldown_until';
  const RCH_DEFAULT_LABEL = 'Kirim Reaksi';
  let _rchCooldownTimer = null;
  function _rchTick(btn) {
    if (!btn) return;
    const until = parseInt(localStorage.getItem(RCH_COOLDOWN_KEY) || '0', 10);
    const remaining = Math.ceil((until - Date.now()) / 1000);
    if (remaining <= 0) {
      clearInterval(_rchCooldownTimer);
      localStorage.removeItem(RCH_COOLDOWN_KEY);
      btn.disabled = false;
      btn.textContent = RCH_DEFAULT_LABEL;
      return;
    }
    btn.disabled = true;
    btn.textContent = `⏳ Tunggu ${remaining}s`;
  }
  function _rchStartCooldown(btn) {
    if (!btn) return;
    localStorage.setItem(RCH_COOLDOWN_KEY, String(Date.now() + RCH_COOLDOWN_SEC * 1000));
    clearInterval(_rchCooldownTimer);
    _rchTick(btn);
    _rchCooldownTimer = setInterval(() => _rchTick(btn), 1000);
  }
  // Dipanggil tiap kali kartu "Channel Reaction" dirender ulang (ganti tab / refresh halaman)
  // supaya jeda tetap jalan walau localStorage-nya masih nyimpen waktu cooldown lama.
  function rchApplyCooldownIfActive() {
    const btn = document.querySelector('button[onclick="sendChannelReaction()"]');
    if (!btn) return;
    const until = parseInt(localStorage.getItem(RCH_COOLDOWN_KEY) || '0', 10);
    if (until > Date.now()) {
      clearInterval(_rchCooldownTimer);
      _rchTick(btn);
      _rchCooldownTimer = setInterval(() => _rchTick(btn), 1000);
    }
  }
  async function sendChannelReaction() {
    const link = document.getElementById('rch-link')?.value.trim();
    const emoji = document.getElementById('rch-emoji')?.value.trim();
    const result = document.getElementById('rch-result');
    if (!link || !emoji) return alert('Isi link postingan dan emoji dulu!');
    const linkRegex = /whatsapp\.com\/channel\/[0-9A-Za-z]+\/\d+/i;
    if (!linkRegex.test(link)) return alert('Link channel tidak valid. Formatnya: https://whatsapp.com/channel/<id>/<postId>');
    const btn = document.querySelector('button[onclick="sendChannelReaction()"]');
    if (btn) { btn.textContent = '⏳ Mengirim...'; btn.disabled = true; }
    result.classList.remove('hidden');
    result.innerHTML = skeletonCard(2);
    try {
      const apiUrl = `https://api-cloud.my.id/tools/rchv2?link=${encodeURIComponent(link)}&emoji=${encodeURIComponent(emoji)}`;
      const res = await fetch(apiUrl, { signal: AbortSignal.timeout(30000) });
      const raw = await res.text();
      let json = null;
      try { json = JSON.parse(raw); } catch (e) {}
      if (!res.ok) throw new Error(`HTTP ${res.status} - ${raw.slice(0, 200)}`);
      const status = json ? (json.status ?? json.success ?? json.ok ?? 'OK') : 'OK';
      logRecentActivity('Channel Reaction', '👍');
      result.innerHTML = `<div class="bg-white/5 rounded-xl p-4 border border-white/10"><p class="text-[10px] text-zinc-400 font-bold uppercase tracking-wider mb-1">Status</p><p class="font-semibold text-sm status-success">✓ Reaksi terkirim ke postingan.</p><p class="text-[11px] text-zinc-400 mt-2">Emoji: ${emoji} &middot; Status API: ${status}</p></div>`;
      // sukses -> kasih jeda 10 detik sebelum bisa kirim lagi (tersimpan, tahan refresh)
      _rchStartCooldown(btn);
      return;
    } catch (e) {
      result.innerHTML = `<div class="bg-white/5 rounded-xl p-4 border border-white/10"><p class="text-[10px] text-zinc-400 font-bold uppercase tracking-wider mb-1">Status</p><p class="font-semibold text-sm status-error">❌ Gagal mengirim reaksi: ${e.message}</p></div>`;
    }
    // gagal -> tombol langsung aktif lagi, tanpa jeda
    if (btn) { btn.textContent = RCH_DEFAULT_LABEL; btn.disabled = false; }
  }

  // ═══════════════════════════════════════════════════════════
  // TOOLS BARU: Meme Thumbnail / To URL / Remove BG  (lewat API Vercel)
  // ═══════════════════════════════════════════════════════════
  function toolBox(id, html) { const r = document.getElementById(id); if (!r) return; r.classList.remove('hidden'); r.innerHTML = html; }
  function toolErr(id, msg) {
    toolBox(id, `<div class="bg-white/5 rounded-xl p-4 border border-white/10"><p class="text-[10px] text-zinc-400 font-bold uppercase tracking-wider mb-1">Status</p><p class="font-semibold text-sm status-error">❌ ${iyEsc(msg)}</p></div>`);
  }
  function toolBtn(sel, busy, text) { const b = document.querySelector(sel); if (b) { b.disabled = busy; b.textContent = text; } }
  async function toolApi(url, init, ms) {
    const c = new AbortController(); const tm = setTimeout(() => c.abort(), ms || 60000);
    try { return await fetch(url, { ...init, signal: c.signal }); }
    catch (e) { throw new Error(e.name === 'AbortError' ? 'Server terlalu lama merespons. Coba lagi.' : 'Gagal terhubung ke server.'); }
    finally { clearTimeout(tm); }
  }
  async function toolReadError(res) {
    let m = 'HTTP ' + res.status;
    try { const j = await res.json(); m = j.message || j.error || m; } catch (e) {}
    return m;
  }

  // ── Meme Thumbnail ──
  async function generateMeme() {
    const title = document.getElementById('meme-title')?.value.trim();
    const desc = document.getElementById('meme-desc')?.value.trim();
    if (!title && !desc) return alert('Isi judul atau deskripsi dulu!');
    const sel = 'button[onclick="generateMeme()"]';
    toolBtn(sel, true, '⏳ Membuat...');
    toolBox('meme-result', skeletonMedia());
    try {
      const res = await toolApi('/api/meme-ketagihan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, description: desc }) }, 45000);
      if (!res.ok) throw new Error(await toolReadError(res));
      const blob = await res.blob();
      if (window._memeUrl) URL.revokeObjectURL(window._memeUrl);
      const url = window._memeUrl = URL.createObjectURL(blob);
      toolBox('meme-result', `<div class="bg-white/5 rounded-xl p-4 border border-white/10 text-center"><img src="${url}" class="w-full rounded-lg mb-3" alt="Meme Thumbnail"><a href="${url}" download="meme-ketagihan.png" class="inline-block bg-white text-black font-bold rounded-lg px-6 py-2 text-xs">Download Gambar</a></div>`);
    logRecentActivity('Meme Thumbnail', '🖼️'); } catch (e) { toolErr('meme-result', e.message); }
    finally { toolBtn(sel, false, 'Buat Thumbnail'); }
  }

  // ── To URL (Catbox) ──
  const TOURL_MAX = 4 * 1024 * 1024;
  async function uploadToUrl() {
    const f = document.getElementById('tourl-file')?.files?.[0];
    if (!f) return alert('Pilih file dulu!');
    if (f.size > TOURL_MAX) return alert('Ukuran file maksimal 4 MB (batas upload server).');
    const sel = 'button[onclick="uploadToUrl()"]';
    toolBtn(sel, true, '⏳ Mengupload...');
    toolBox('tourl-result', skeletonCard(3));
    try {
      const res = await toolApi('/api/to-url', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'x-filename': encodeURIComponent(f.name), 'x-mime': f.type || '' }, body: f }, 90000);
      if (!res.ok) throw new Error(await toolReadError(res));
      const j = await res.json();
      if (!j.status || !j.url) throw new Error(j.message || 'Upload gagal');
      const u = iyEsc(j.url);
      const isImg = /\.(png|jpe?g|gif|webp)$/i.test(j.url);
      toolBox('tourl-result', `<div class="bg-white/5 rounded-xl p-4 border border-white/10">
        <p class="text-[10px] text-zinc-400 font-bold uppercase tracking-wider mb-1">Status</p>
        <p class="font-semibold text-sm status-success">✓ Upload berhasil</p>
        ${isImg ? `<img src="${u}" class="w-full rounded-lg mt-3" alt="">` : ''}
        <p class="font-mono text-xs break-all select-all mt-3 text-white">${u}</p>
        <p class="text-[10px] text-zinc-400 mt-1">${iyEsc(j.name || '')} · ${iyEsc(j.size || '')}</p>
        <div class="grid grid-cols-2 gap-2 mt-3">
          <button onclick="copyToClipboard('${u}', this)" class="bg-white text-black font-bold rounded-lg py-2 text-[11px]">Copy Link</button>
          <a href="${u}" target="_blank" rel="noopener" class="bg-white/10 text-white text-center font-bold rounded-lg py-2 text-[11px] border border-white/20">Buka</a>
        </div></div>`);
    logRecentActivity('To URL', '🔗'); } catch (e) { toolErr('tourl-result', e.message); }
    finally { toolBtn(sel, false, 'Upload'); }
  }

  // ── Remove BG ──
  // Baca file dengan beberapa cara (Android kadang menolak File.arrayBuffer() untuk file dari galeri/cloud).
  function rmbgReadBytes(file) {
    const tries = [
      () => file.arrayBuffer(),
      () => new Response(file).arrayBuffer(),
      () => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error || new Error('FileReader')); r.readAsArrayBuffer(file); }),
      () => file.slice(0, file.size, file.type).arrayBuffer(),
    ];
    return (async () => {
      let last = null;
      for (const t of tries) {
        try { const b = await t(); if (b && b.byteLength) return b; } catch (e) { last = e; }
      }
      const err = new Error('read'); err.cause = last; throw err;
    })();
  }
  // Baca langsung saat foto dipilih, supaya isinya sudah aman di memori sebelum tombol ditekan.
  const _rmbgCache = new WeakMap();
  document.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t && (t.id === 'rmbg-file' || t.id === 'rmbg2-file' || t.id === 'ilimg-file' || t.id === 'qc-file') && t.files && t.files[0]) {
      const f = t.files[0];
      const pr = rmbgReadBytes(f); pr.catch(() => {});
      _rmbgCache.set(f, pr);
    }
  });
  async function rmbgPrepare(file) {
    const MAX = 1280;
    let bytes = null, readErr = null;
    try { bytes = await (_rmbgCache.get(file) || rmbgReadBytes(file)); }
    catch (e) {
      readErr = e;
      try { bytes = await rmbgReadBytes(file); } catch (e2) { readErr = e2; }
    }
    // Semua cara baca gagal: coba decode langsung dari File (tanpa baca byte manual)
    if (!bytes) {
      let direct = null, dw, dh;
      try { direct = await createImageBitmap(file); dw = direct.width; dh = direct.height; } catch (e) {}
      if (!direct) {
        const why = (readErr && readErr.cause && readErr.cause.name) || (readErr && readErr.name) || 'unknown';
        throw new Error('File tidak bisa dibaca (' + why + '). Coba pilih foto dari galeri/file manager lagi, atau salin fotonya ke penyimpanan internal dulu.');
      }
      const k0 = Math.min(1, MAX / Math.max(dw, dh));
      const c0 = document.createElement('canvas'); c0.width = Math.max(1, Math.round(dw * k0)); c0.height = Math.max(1, Math.round(dh * k0));
      const x0 = c0.getContext('2d'); x0.fillStyle = '#ffffff'; x0.fillRect(0, 0, c0.width, c0.height); x0.drawImage(direct, 0, 0, c0.width, c0.height);
      const b0 = await new Promise(r => c0.toBlob(r, 'image/jpeg', 0.92));
      if (!b0) throw new Error('Gagal memproses gambar.');
      return b0;
    }
    if (!bytes.byteLength) throw new Error('File kosong. Pilih ulang fotonya.');
    const fresh = new Blob([bytes], { type: file.type || 'image/jpeg' });
    let src = null, w, h, revoke = null;
    try { src = await createImageBitmap(fresh); w = src.width; h = src.height; }
    catch (e) {
      try {
        src = await new Promise((ok, no) => {
          const u = URL.createObjectURL(fresh); const im = new Image();
          im.onload = () => { revoke = u; ok(im); };
          im.onerror = () => { URL.revokeObjectURL(u); no(new Error('decode')); };
          im.src = u;
        });
        w = src.naturalWidth; h = src.naturalHeight;
      } catch (e2) { src = null; }
    }
    // Browser gagal decode: kirim file asli apa adanya, biar server yang mencoba.
    if (!src) {
      if (bytes.byteLength > 4 * 1024 * 1024) throw new Error('Format gambar tidak didukung browser ini dan file lebih dari 4 MB.');
      return fresh;
    }
    const k = Math.min(1, MAX / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
    const c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cw, ch); ctx.drawImage(src, 0, 0, cw, ch);
    if (revoke) URL.revokeObjectURL(revoke);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92));
    if (!blob) throw new Error('Gagal memproses gambar.');
    return blob;
  }
  async function removeBgRun() {
    const f = document.getElementById('rmbg-file')?.files?.[0];
    if (!f) return alert('Pilih foto dulu!');
    if (!/^image\//.test(f.type)) return alert('File harus berupa gambar.');
    const sel = 'button[onclick="removeBgRun()"]';
    toolBtn(sel, true, '⏳ Memproses...');
    toolBox('rmbg-result', skeletonMedia());
    try {
      const blob = await rmbgPrepare(f);
      const res = await toolApi('/api/removebg', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: blob }, 90000);
      if (!res.ok) throw new Error(await toolReadError(res));
      const j = await res.json();
      if (!j.status || !j.image) throw new Error(j.message || 'Gagal menghapus background');
      const png = 'data:image/png;base64,' + j.image;
      logRecentActivity('Remove Background', '🧼');
      toolBox('rmbg-result', `<div class="bg-white/5 rounded-xl p-4 border border-white/10 text-center">
        <div style="background:repeating-conic-gradient(#8886 0% 25%, transparent 0% 50%) 50% / 20px 20px;border-radius:10px;overflow:hidden" class="mb-3"><img src="${png}" class="w-full" alt="Hasil"></div>
        <a href="${png}" download="removed-background.png" class="inline-block bg-white text-black font-bold rounded-lg px-6 py-2 text-xs">Download PNG</a>
        <p class="text-[10px] text-zinc-400 mt-2">${j.width}x${j.height} · ${j.ms ? (j.ms / 1000).toFixed(1) + ' dtk' : ''}</p></div>`);
    } catch (e) { toolErr('rmbg-result', e.message); }
    finally { toolBtn(sel, false, 'Hapus Background'); }
  }


  // ── Instagram DL ──
  async function igDownloadRun() {
    const link = document.getElementById('igdl-url')?.value.trim();
    if (!/^https?:\/\/([a-z0-9-]+\.)?instagram\.com\//i.test(link || '')) return alert('Masukkan link Instagram yang valid (https://www.instagram.com/...)');
    const sel = 'button[onclick="igDownloadRun()"]';
    toolBtn(sel, true, '⏳ Mengambil...');
    toolBox('igdl-result', skeletonMedia());
    try {
      let d = null;
      try {
        const res = await toolApi('/api/igdl?url=' + encodeURIComponent(link), {}, 40000);
        if (res.ok) { const j = await res.json(); if (j.status && j.data && (j.data.media || []).length) d = j.data; }
      } catch (e) {}
      if (!d) {
        // Fallback: Instagram sering memblokir IP server -> pakai MediaDown yang sudah ada
        const res2 = await toolApi('/api/mediadown?url=' + encodeURIComponent(link), {}, 40000);
        if (!res2.ok) throw new Error(await toolReadError(res2));
        const j2 = await res2.json();
        if (!j2.status || !j2.data || !(j2.data.media || []).length) throw new Error(j2.message || 'Media tidak ditemukan');
        d = { title: j2.data.title, creator: j2.data.author, thumbnail: j2.data.thumbnail,
          media: j2.data.media.map(m => ({ url: m.url, type: (/video|mp4/i.test((m.type || '') + (m.extension || ''))) ? 'video' : 'image' })) };
      }
      const safe = u => /^https?:\/\//i.test(u) ? iyEsc(u) : '';
      const media = d.media || [];
      const items = media.map((m, i) => {
        const isVid = m.type === 'video';
        const label = (isVid ? '🎬 Video' : '🖼️ Foto') + (media.length > 1 ? ' ' + (i + 1) : '');
        return `<a href="${safe(m.url) ? iyEsc(dlLink(m.url, 'instagram-' + (d.shortcode || 'media') + '-' + (i + 1) + (isVid ? '.mp4' : '.jpg'))) : '#'}" download class="${i === 0 ? 'bg-white text-black' : 'bg-white/10 text-white border border-white/20'} text-center font-bold rounded-lg py-2 px-2 text-[11px]">${label}</a>`;
      }).join('');
      const previews = media.slice(0, 10).map(m => m.type === 'video'
        ? `<video src="${safe(m.url)}" controls playsinline preload="metadata" referrerpolicy="no-referrer" class="w-full rounded-lg"></video>`
        : `<img src="${safe(m.url)}" referrerpolicy="no-referrer" loading="lazy" class="w-full rounded-lg" alt="">`).join('');
      logRecentActivity('Instagram Downloader', '📥', d.title ? String(d.title).slice(0, 40) : '');
      toolBox('igdl-result', `<div class="bg-white/5 rounded-xl p-3 border border-white/10">
        <div class="space-y-2 mb-3">${previews || (d.thumbnail && safe(d.thumbnail) ? `<img src="${safe(d.thumbnail)}" referrerpolicy="no-referrer" class="w-full rounded-lg" alt="">` : '')}</div>
        <p class="text-xs font-bold text-white mb-1">${iyEsc(String(d.title || 'Instagram').slice(0, 150))}</p>
        <p class="text-[10px] text-zinc-400 mb-3">${d.creator ? '👤 @' + iyEsc(d.creator) : ''}${media.length > 1 ? ' · ' + media.length + ' media' : ''}</p>
        ${items ? `<div class="grid grid-cols-2 gap-2">${items}</div>` : '<p class="text-[11px] text-zinc-400">Link unduhan tidak tersedia.</p>'}</div>`);
    } catch (e) { toolErr('igdl-result', e.message); }
    finally { toolBtn(sel, false, 'Ambil Media'); }
  }

  // ── MediaDown ──
  async function mediaDownRun() {
    const link = document.getElementById('md-url')?.value.trim();
    if (!/^https?:\/\//i.test(link || '')) return alert('Masukkan link yang valid (https://...)');
    const sel = 'button[onclick="mediaDownRun()"]';
    toolBtn(sel, true, '⏳ Mengambil...');
    toolBox('md-result', skeletonMedia());
    try {
      const res = await toolApi('/api/mediadown?url=' + encodeURIComponent(link), {}, 40000);
      if (!res.ok) throw new Error(await toolReadError(res));
      const j = await res.json();
      if (!j.status || !j.data) throw new Error(j.message || 'Media tidak ditemukan');
      const d = j.data;
      const safe = u => /^https?:\/\//i.test(u) ? iyEsc(u) : '';
      const items = (d.media || []).map((m, i) => {
        const label = [m.type, m.quality, m.extension].filter(Boolean).map(iyEsc).join(' · ') || ('Media ' + (i + 1));
        return `<a href="${safe(m.url) ? iyEsc(dlLink(m.url, (d.platform || 'media') + '-' + (i + 1) + (m.extension && /^[a-z0-9]{2,4}$/i.test(m.extension) ? '.' + m.extension.toLowerCase() : ''))) : '#'}" download class="${i === 0 ? 'bg-white text-black' : 'bg-white/10 text-white border border-white/20'} text-center font-bold rounded-lg py-2 px-2 text-[11px] uppercase">${label}</a>`;
      }).join('');
      logRecentActivity('Downloader', '📥', d.platform ? iyEsc(d.platform) : '');
      toolBox('md-result', `<div class="bg-white/5 rounded-xl p-3 border border-white/10">
        ${d.thumbnail && safe(d.thumbnail) ? `<img src="${safe(d.thumbnail)}" referrerpolicy="no-referrer" class="w-full rounded-lg mb-3" alt="">` : ''}
        <p class="text-xs font-bold text-white mb-1">${iyEsc(String(d.title || 'Media').slice(0, 120))}</p>
        <p class="text-[10px] text-zinc-400 mb-3">${d.platform ? '📱 ' + iyEsc(d.platform) : ''}${d.author ? ' · 👤 ' + iyEsc(d.author) : ''}</p>
        ${items ? `<div class="grid grid-cols-2 gap-2">${items}</div>` : '<p class="text-[11px] text-zinc-400">Link unduhan tidak tersedia.</p>'}</div>`);
    } catch (e) { toolErr('md-result', e.message); }
    finally { toolBtn(sel, false, 'Ambil Media'); }
  }

  // ── Remove BG v2 (EZRemove, polling) ──
  async function removeBg2Run() {
    const f = document.getElementById('rmbg2-file')?.files?.[0];
    if (!f) return alert('Pilih foto dulu!');
    if (!/^image\//.test(f.type)) return alert('File harus berupa gambar.');
    const sel = 'button[onclick="removeBg2Run()"]';
    toolBtn(sel, true, '⏳ Mengupload...');
    toolBox('rmbg2-result', skeletonMedia());
    try {
      const blob = await rmbgPrepare(f);
      const cr = await toolApi('/api/removebg?v=2', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: blob }, 60000);
      if (!cr.ok) throw new Error(await toolReadError(cr));
      const cj = await cr.json();
      if (!cj.status || !cj.job_id) throw new Error(cj.message || 'Gagal membuat job');
      toolBtn(sel, true, '⏳ Memproses...');
      let url = null;
      for (let i = 0; i < 60; i++) {
        await new Promise(r => setTimeout(r, 3000));
        const sr = await toolApi('/api/removebg?v=2&job=' + encodeURIComponent(cj.job_id), {}, 30000);
        if (!sr.ok) throw new Error(await toolReadError(sr));
        const sj = await sr.json();
        if (!sj.status) throw new Error(sj.message || 'Proses gagal');
        if (sj.state === 'done') { url = sj.url; break; }
      }
      if (!url) throw new Error('Proses terlalu lama. Coba lagi.');
      let shown = url, dl = false;
      try {
        const ir = await fetch(url);
        if (ir.ok) { const ib = await ir.blob(); if (window._rmbg2Url) URL.revokeObjectURL(window._rmbg2Url); shown = window._rmbg2Url = URL.createObjectURL(ib); dl = true; }
      } catch (e) {}
      const su = iyEsc(shown), ou = iyEsc(url);
      logRecentActivity('Remove Background v2', '🧼');
      toolBox('rmbg2-result', `<div class="bg-white/5 rounded-xl p-4 border border-white/10 text-center">
        <div style="background:repeating-conic-gradient(#8886 0% 25%, transparent 0% 50%) 50% / 20px 20px;border-radius:10px;overflow:hidden" class="mb-3"><img src="${su}" referrerpolicy="no-referrer" class="w-full" alt="Hasil"></div>
        <a href="${su}" ${dl ? 'download="removed-background-v2.png"' : 'target="_blank" rel="noopener noreferrer"'} class="inline-block bg-white text-black font-bold rounded-lg px-6 py-2 text-xs">${dl ? 'Download PNG' : 'Buka Gambar'}</a>
        ${dl ? `<a href="${ou}" target="_blank" rel="noopener noreferrer" class="inline-block ml-2 bg-white/10 text-white border border-white/20 font-bold rounded-lg px-4 py-2 text-xs">Link Asli</a>` : ''}</div>`);
    } catch (e) { toolErr('rmbg2-result', e.message); }
    finally { toolBtn(sel, false, 'Hapus Background'); }
  }

  // ── TEXT TO IMAGE (canvas, 100% client-side) ─────────────
  function _txtimgWrapText(text, maxChars) {
    const words = text.split(/\s+/);
    const lines = []; let cur = '';
    for (const w of words) {
      if (!cur) cur = w;
      else if ((cur + ' ' + w).length <= maxChars) cur += ' ' + w;
      else { lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    return lines;
  }
  function _txtimgFormatLines(input) {
    if (input.includes('|') || input.includes('\n')) {
      const raw = input.split(/\||\n/).map(v => v.trim()).filter(Boolean);
      return raw.flatMap(l => _txtimgWrapText(l, 15));
    }
    const words = input.split(/\s+/).map(v => v.trim()).filter(Boolean);
    if (words.length <= 8) return words;
    return _txtimgWrapText(words.join(' '), 12);
  }
  function _txtimgRender(lines) {
    const width = 720, height = 1280;
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d');
    const bg = ctx.createRadialGradient(width/2, height*0.48, width*0.1, width/2, height*0.48, height*0.68);
    bg.addColorStop(0, '#e3eaf0'); bg.addColorStop(0.55, '#c7d1dc'); bg.addColorStop(1, '#99a6b3');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, width, height);
    const fontFamily = '"Arial Black","Impact",sans-serif';
    const maxWidth = width * 0.86, maxHeight = height * 0.72;
    let fontSize = 115; const lineSpacing = 1.02;
    while (fontSize > 24) {
      ctx.font = `900 ${fontSize}px ${fontFamily}`;
      const widest = Math.max(...lines.map(l => ctx.measureText(l).width));
      const totalH = lines.length * (fontSize * lineSpacing);
      if (widest <= maxWidth && totalH <= maxHeight) break;
      fontSize -= 2;
    }
    ctx.font = `900 ${fontSize}px ${fontFamily}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    const lineHeight = fontSize * lineSpacing;
    const totalHeight = lines.length * lineHeight;
    const startY = (height - totalHeight) / 2 + lineHeight / 2;
    const shadowOffset = Math.max(6, Math.round(fontSize * 0.11));
    const strokeWidth = Math.max(2, Math.round(fontSize * 0.035));
    lines.forEach((line, i) => {
      const x = width / 2, y = startY + i * lineHeight;
      ctx.fillStyle = '#000000';
      for (let s = 1; s <= shadowOffset; s++) ctx.fillText(line, x + s, y + s);
      ctx.lineWidth = strokeWidth; ctx.strokeStyle = '#000000'; ctx.strokeText(line, x, y);
      ctx.fillStyle = '#cc0000'; ctx.fillText(line, x, y);
    });
    return canvas.toDataURL('image/png');
  }
  function generateTextImage() {
    const raw = document.getElementById('txtimg-text')?.value.trim();
    const result = document.getElementById('txtimg-result');
    if (!raw) return alert('Masukkan teks dulu!');
    const lines = _txtimgFormatLines(raw.toUpperCase());
    if (!lines.length) return alert('Teks tidak valid.');
    result.classList.remove('hidden');
    result.innerHTML = skeletonCard(1);
    try {
      const dataUrl = _txtimgRender(lines);
      result.innerHTML = `<div class="bg-white/5 rounded-xl p-4 border border-white/10 text-center"><img src="${dataUrl}" class="w-full rounded-lg mb-3" alt="Text to Image"><a href="${dataUrl}" download="text-image.png" class="inline-block bg-white text-black font-bold rounded-lg px-6 py-2 text-xs">Download Gambar</a></div>`;
    logRecentActivity('Text to Image', '🖼️'); } catch (e) {
      result.innerHTML = `<div class="bg-white/5 rounded-xl p-4 border border-white/10"><p class="font-semibold text-sm status-error">❌ Gagal membuat gambar: ${e.message}</p></div>`;
    }
  }


  // ── Quotes Anime (API xrina: /canvas/qoutes-anime) ──
  async function generateQuotesAnime() {
    const text = document.getElementById('qanime-text')?.value.trim();
    const username = document.getElementById('qanime-user')?.value.trim() || 'PutraTzyy - Sang';
    if (!text) return alert('Masukkan teks quote dulu!');
    const sel = 'button[onclick="generateQuotesAnime()"]';
    toolBtn(sel, true, '⏳ Membuat...');
    toolBox('qanime-result', skeletonMedia());
    const api = 'https://apiii-xrina.my.id/canvas/qoutes-anime?' + new URLSearchParams({ text, username, background: 'elina' }).toString();
    const show = (src, canDownload) => toolBox('qanime-result', `<div class="bg-white/5 rounded-xl p-4 border border-white/10 text-center"><img src="${src}" class="w-full rounded-lg mb-3" alt="Quotes Anime"><a href="${src}" ${canDownload ? 'download="quotes-anime.png"' : 'target="_blank" rel="noopener"'} class="inline-block bg-white text-black font-bold rounded-lg px-6 py-2 text-xs">${canDownload ? 'Download Gambar' : 'Buka Gambar'}</a></div>`);
    try {
      let blobUrl = null;
      try {
        const res = await toolApi(api, {}, 45000);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const ct = res.headers.get('content-type') || '';
        if (!ct.startsWith('image/')) throw new Error('API tidak mengembalikan gambar.');
        const blob = await res.blob();
        if (!blob.size) throw new Error('Gambar dari API kosong.');
        if (window._qanimeUrl) URL.revokeObjectURL(window._qanimeUrl);
        blobUrl = window._qanimeUrl = URL.createObjectURL(blob);
      } catch (e) {
        // fallback: kalau diblokir CORS, muat langsung lewat <img>
        await new Promise((ok, no) => { const im = new Image(); im.onload = ok; im.onerror = () => no(new Error('Gagal membuat quote anime. Coba lagi nanti.')); im.src = api; });
      }
      if (blobUrl) show(blobUrl, true); else show(iyEsc(api), false);
    logRecentActivity('Quote Anime', '🖼️'); } catch (e) { toolErr('qanime-result', e.message); }
    finally { toolBtn(sel, false, 'Buat Quote'); }
  }


  // ═══════════════════════════════════════════════════════════
  // CANVAS BARU: Peak Thumbnail / Quoted Char / Timothy Ronald
  // (dirender 100% di browser, port dari plugin bot WhatsApp)
  // ═══════════════════════════════════════════════════════════
  const _cvCache = { img: {}, font: {} };
  function _cvLoadImg(src, cors) {
    return new Promise((ok, no) => {
      const im = new Image();
      if (cors) im.crossOrigin = 'anonymous';
      im.onload = () => ok(im);
      im.onerror = () => no(new Error('Gagal memuat gambar.'));
      im.src = src;
    });
  }
  async function _cvBg(url) {
    if (_cvCache.img[url]) return _cvCache.img[url];
    try { return (_cvCache.img[url] = await _cvLoadImg(url, true)); }
    catch (e) { throw new Error('Gagal memuat template gambar. Cek koneksi lalu coba lagi.'); }
  }
  async function _cvFont(name, url, desc, ms) {
    if (_cvCache.font[name]) return true;
    try {
      const ff = new FontFace(name, 'url(' + url + ')', desc || {});
      const loaded = await Promise.race([ff.load(), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms || 5000))]);
      document.fonts.add(loaded);
      _cvCache.font[name] = true;
      return true;
    } catch (e) { return false; }
  }
  async function _cvBytes(file) {
    return await (_rmbgCache.get(file) || rmbgReadBytes(file));
  }
  async function _cvFileImg(file) {
    let bytes = null;
    try { bytes = await _cvBytes(file); } catch (e) {}
    if (!bytes) {
      try { return await createImageBitmap(file); }
      catch (e) { throw new Error('File tidak bisa dibaca. Pilih ulang fotonya, atau salin dulu ke penyimpanan internal.'); }
    }
    const blob = new Blob([bytes], { type: file.type || 'image/jpeg' });
    try { return await createImageBitmap(blob); } catch (e) {}
    const url = URL.createObjectURL(blob);
    try { return await _cvLoadImg(url, false); } finally { URL.revokeObjectURL(url); }
  }
  function _cvShow(id, canvas, fname, mime, q) {
    return new Promise((ok, no) => {
      canvas.toBlob(b => {
        if (!b) return no(new Error('Gagal membuat gambar.'));
        const key = '_cvUrl_' + id;
        if (window[key]) URL.revokeObjectURL(window[key]);
        const url = window[key] = URL.createObjectURL(b);
        toolBox(id, `<div class="bg-white/5 rounded-xl p-4 border border-white/10 text-center"><img src="${url}" class="w-full rounded-lg mb-3" alt="Hasil"><a href="${url}" download="${fname}" class="inline-block bg-white text-black font-bold rounded-lg px-6 py-2 text-xs">Download Gambar</a></div>`);
        ok();
      }, mime, q);
    });
  }
  function _cvWrap(ctx, text, maxWidth, scaleX, maxLines, ellipsis) {
    scaleX = scaleX || 1;
    const measure = (s) => ctx.measureText(s).width * scaleX;
    const lines = [];
    for (const para of String(text).split('\n')) {
      let cur = '';
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const test = cur ? cur + ' ' + word : word;
        if (measure(test) <= maxWidth) cur = test;
        else { if (cur) lines.push(cur); cur = word; }
      }
      if (cur) lines.push(cur);
    }
    if (maxLines && lines.length > maxLines) {
      const cut = lines.slice(0, maxLines);
      if (ellipsis) cut[maxLines - 1] = _cvTrunc(ctx, cut[maxLines - 1], maxWidth, scaleX);
      return cut;
    }
    return lines;
  }
  function _cvTrunc(ctx, text, maxWidth, scaleX) {
    scaleX = scaleX || 1;
    const measure = (s) => ctx.measureText(s).width * scaleX;
    if (measure(text) <= maxWidth) return text;
    let str = text;
    while (str.length > 0 && measure(str + '...') > maxWidth) str = str.slice(0, -1);
    return str.trim() + '...';
  }
  function _cvRoundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function _cvSparkle(ctx, cx, cy, r, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.quadraticCurveTo(cx, cy, cx + r, cy);
    ctx.quadraticCurveTo(cx, cy, cx, cy + r);
    ctx.quadraticCurveTo(cx, cy, cx - r, cy);
    ctx.quadraticCurveTo(cx, cy, cx, cy - r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // blur: pakai ctx.filter kalau ada, kalau tidak (Safari lama) pakai trik perkecil lalu perbesar
  function _cvBlurDraw(ctx, src, x, y, w, h, px) {
    if ('filter' in ctx) {
      ctx.filter = 'blur(' + px + 'px)';
      ctx.drawImage(src, x, y, w, h);
      ctx.filter = 'none';
      return;
    }
    const sm = document.createElement('canvas');
    sm.width = Math.max(1, Math.round(src.width / 12));
    sm.height = Math.max(1, Math.round(src.height / 12));
    sm.getContext('2d').drawImage(src, 0, 0, sm.width, sm.height);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(sm, x, y, w, h);
  }

  // ── Peak Thumbnail ("Kok Bisa?") ──
  const _PK_BG = 'https://raw.githubusercontent.com/hamm-r/uploader/main/1796738725984-515.jpg';
  const _PK_FONT = '"Arial Black", "Liberation Sans", "DejaVu Sans", sans-serif';
  const _PK_UI = '"Roboto", "Liberation Sans", "DejaVu Sans", Arial, sans-serif';
  function _pkTitleCase(t) {
    return t.trim().replace(/\s+/g, ' ').split(' ').map(w => w ? w.charAt(0).toUpperCase() + w.slice(1) : w).join(' ');
  }
  function _pkFit(ctx, text, maxWidth) {
    const words = text.split(' ');
    for (let size = 82; size >= 54; size -= 2) {
      ctx.font = `900 ${size}px ${_PK_FONT}`;
      if (words.length >= 2) {
        let best = -1, minDiff = Infinity;
        for (let i = 1; i < words.length; i++) {
          const w1 = ctx.measureText(words.slice(0, i).join(' ')).width;
          const w2 = ctx.measureText(words.slice(i).join(' ')).width;
          if (w1 <= maxWidth && w2 <= maxWidth) {
            const d = Math.abs(w1 - w2);
            if (d < minDiff) { minDiff = d; best = i; }
          }
        }
        if (best !== -1) return { lines: [words.slice(0, best).join(' '), words.slice(best).join(' ')], fontSize: size };
      } else if (ctx.measureText(text).width <= maxWidth) {
        return { lines: [text], fontSize: size };
      }
    }
    ctx.font = `900 54px ${_PK_FONT}`;
    return { lines: _cvWrap(ctx, text, maxWidth, 1, 3, false), fontSize: 54 };
  }
  async function _pkRender({ mainText, channelName, viewsCount, uploadTime }) {
    const W = 1080, H = 1920;
    const bgImg = await _cvBg(_PK_BG);
    const thumbY = 452, thumbH = 585;

    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = W; thumbCanvas.height = thumbH;
    const tCtx = thumbCanvas.getContext('2d');
    const srcY = Math.round(bgImg.height * (thumbY / H));
    const srcH = Math.round(bgImg.height * (thumbH / H));
    tCtx.drawImage(bgImg, 0, srcY, bgImg.width, srcH, 0, 0, W, thumbH);

    const { lines, fontSize } = _pkFit(tCtx, mainText, 920);
    tCtx.save();
    tCtx.font = `900 ${fontSize}px ${_PK_FONT}`;
    tCtx.textAlign = 'center'; tCtx.textBaseline = 'middle';
    tCtx.lineJoin = 'round'; tCtx.miterLimit = 2;
    const lineHeight = Math.round(fontSize * 1.04);
    const totalTextH = lines.length * lineHeight;
    const centerY = lines.length === 1 ? 105 : 114;
    const startY = centerY - totalTextH / 2 + lineHeight / 2;
    const strokeW = Math.max(10, Math.round(fontSize * 0.175));
    lines.forEach((line, i) => {
      const y = startY + i * lineHeight;
      tCtx.save();
      tCtx.shadowColor = 'rgba(0,0,0,0.9)'; tCtx.shadowBlur = 14; tCtx.shadowOffsetX = 0; tCtx.shadowOffsetY = 5;
      tCtx.lineWidth = strokeW; tCtx.strokeStyle = '#000000';
      tCtx.strokeText(line, W / 2, y);
      tCtx.restore();
      tCtx.lineWidth = strokeW; tCtx.strokeStyle = '#000000';
      tCtx.strokeText(line, W / 2, y);
      tCtx.fillStyle = '#FFFFFF';
      tCtx.fillText(line, W / 2, y);
    });
    tCtx.restore();

    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bgImg, 0, 0, W, H);

    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, thumbY); ctx.clip();
    _cvBlurDraw(ctx, thumbCanvas, -340, -15, W * 1.62, thumbH * 1.62, 24);
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, 0, W, thumbY);
    ctx.restore();

    ctx.drawImage(thumbCanvas, 0, thumbY);

    const cardY = thumbY + thumbH, cardH = 428;
    ctx.fillStyle = '#0c0c0c';
    ctx.fillRect(0, cardY, W, cardH);

    const avX = 82, avY = cardY + 76, avR = 44;
    ctx.save();
    ctx.beginPath(); ctx.arc(avX, avY, avR, 0, Math.PI * 2);
    ctx.fillStyle = '#d6221c'; ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 21px ${_PK_UI}`;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('kok-', avX - 24, avY - 10);
    ctx.fillText('bisa?', avX - 24, avY + 12);
    ctx.restore();

    const titleX = 154, titleMaxW = 815;
    ctx.font = `500 38px ${_PK_UI}`;
    ctx.fillStyle = '#F1F1F1';
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    const ytLines = _cvWrap(ctx, mainText, titleMaxW, 1, 2, true);
    const titleLineH = 47;
    ytLines.forEach((line, i) => ctx.fillText(line, titleX, cardY + 32 + i * titleLineH));

    ctx.fillStyle = '#E0E0E0';
    for (let d = 0; d < 3; d++) { ctx.beginPath(); ctx.arc(1018, cardY + 46 + d * 12, 3.2, 0, Math.PI * 2); ctx.fill(); }

    const metaY = cardY + 32 + ytLines.length * titleLineH + 14;
    ctx.font = `400 27px ${_PK_UI}`;
    ctx.fillStyle = '#AAAAAA';
    const chText = channelName + '  ';
    ctx.fillText(chText, titleX, metaY);
    const chW = ctx.measureText(chText).width;
    const playX = titleX + chW + 2, playY = metaY + 6;
    ctx.save();
    ctx.strokeStyle = '#AAAAAA'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(playX, playY); ctx.lineTo(playX + 16, playY + 9); ctx.lineTo(playX, playY + 18); ctx.closePath(); ctx.stroke();
    ctx.restore();
    ctx.fillText(viewsCount + '  ' + uploadTime, playX + 24, metaY);

    const pillX = 38, pillY = metaY + 52, pillW = W - 76, pillH = 92;
    _cvRoundRect(ctx, pillX, pillY, pillW, pillH, 22);
    ctx.fillStyle = '#1e1e1e'; ctx.fill();
    _cvSparkle(ctx, pillX + 42, pillY + pillH / 2, 14, '#E8EAED');

    const labelX = pillX + 74, textY = pillY + pillH / 2 - 14;
    ctx.font = `700 27px ${_PK_UI}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('Ringkasan', labelX, textY);
    const labelW = ctx.measureText('Ringkasan  ').width;
    ctx.font = `400 27px ${_PK_UI}`;
    ctx.fillStyle = '#CCCCCC';
    const summary = _cvTrunc(ctx, channelName + ' mengeksplorasi ' + mainText.toLowerCase(), pillW - labelW - 145, 1);
    ctx.fillText(summary, labelX + labelW, textY);

    ctx.save();
    ctx.strokeStyle = '#E0E0E0'; ctx.lineWidth = 3.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const cx = pillX + pillW - 46, cy = pillY + pillH / 2 - 5;
    ctx.beginPath(); ctx.moveTo(cx - 11, cy); ctx.lineTo(cx, cy + 11); ctx.lineTo(cx + 11, cy); ctx.stroke();
    ctx.restore();
    return canvas;
  }
  async function peakRun() {
    const raw = document.getElementById('pk-text')?.value.trim();
    if (!raw) return alert('Masukkan teks dulu!');
    if (raw.length > 90) return alert('Teks terlalu panjang! Maksimal 90 karakter.');
    const channelName = document.getElementById('pk-ch')?.value.trim() || 'Kok Bisa?';
    const viewsCount = document.getElementById('pk-views')?.value.trim() || '343 rb';
    const uploadTime = document.getElementById('pk-time')?.value.trim() || '4 bln lalu';
    const sel = 'button[onclick="peakRun()"]';
    toolBtn(sel, true, '⏳ Membuat...');
    toolBox('pk-result', skeletonMedia());
    try {
      const canvas = await _pkRender({ mainText: _pkTitleCase(raw), channelName, viewsCount, uploadTime });
      logRecentActivity('Peak Thumbnail', '🖼️');
      await _cvShow('pk-result', canvas, 'peak-thumbnail.png', 'image/png');
    } catch (e) { toolErr('pk-result', e.message); }
    finally { toolBtn(sel, false, 'Buat Peak Thumbnail'); }
  }

  // ── Quoted Char ──
  const _QC_CHARS = [
    'https://www.upload.ee/image/20017745/gcvqstbl.jpg',
    'https://www.upload.ee/image/20017755/pwccvlgo.jpg',
    'https://www.upload.ee/image/20017758/vjdylphq.jpg',
    'https://www.upload.ee/image/20017760/xddhtawm.jpg',
    'https://www.upload.ee/image/20017762/txvcnhqi.jpg'
  ];
  let _qcAuto = 0;
  async function _qcRender({ quote, author, img, family }) {
    const W = 1000, H = 1000;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);

    const scale = H / img.height;
    const iw = img.width * scale;
    let x = 735 - iw / 2;
    if (x + iw < W) x = W - iw;
    if (x < 420) x = 420;
    ctx.drawImage(img, x, 0, iw, H);

    const g1 = ctx.createLinearGradient(x, 0, x + 115, 0);
    g1.addColorStop(0, 'rgba(255,255,255,1)'); g1.addColorStop(0.45, 'rgba(255,255,255,0.35)'); g1.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g1; ctx.fillRect(x - 2, 0, 120, H);
    const g2 = ctx.createLinearGradient(435, 0, 515, 0);
    g2.addColorStop(0, 'rgba(255,255,255,1)'); g2.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g2; ctx.fillRect(0, 0, 515, H);

    const left = 92, boxW = 415;
    const clean = quote.replace(/^["“”']+/, '').replace(/["“”']+$/, '').trim();
    const full = '“' + clean + '”';
    let size = 52, lh = 68, lines = [];
    while (size >= 28) {
      ctx.font = `italic 500 ${size}px "${family}", sans-serif`;
      lines = _cvWrap(ctx, full, boxW, 1, 0, false);
      lh = Math.round(1.32 * size);
      if (lines.length * lh <= 560) break;
      size -= 3;
    }
    const gap = 62, authorSize = Math.max(24, Math.round(0.54 * size));
    const total = lines.length * lh + gap + authorSize;
    const top = Math.round((H - total) / 2) + 0.8 * size;
    ctx.fillStyle = '#0f0f0f'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.font = `italic 500 ${size}px "${family}", sans-serif`;
    lines.forEach((l, i) => ctx.fillText(l, left, top + i * lh));
    const name = author.replace(/^[-—–\s]+/, '').trim();
    const ay = top + (lines.length - 1) * lh + gap + 25;
    ctx.font = `italic 500 ${authorSize}px "${family}", sans-serif`;
    ctx.fillStyle = '#141414';
    ctx.fillText('— ' + name, left, ay);
    return canvas;
  }
  async function quotedCharRun() {
    const quote = document.getElementById('qc-text')?.value.trim();
    const author = document.getElementById('qc-name')?.value.trim() || 'Irfan';
    if (!quote) return alert('Masukkan teks quote dulu!');
    const file = document.getElementById('qc-file')?.files?.[0];
    const pick = document.getElementById('qc-char')?.value || 'auto';
    const sel = 'button[onclick="quotedCharRun()"]';
    toolBtn(sel, true, '⏳ Membuat...');
    toolBox('qc-result', skeletonMedia());
    let objUrl = null;
    try {
      const fontOk = await _cvFont('QuoteSans', 'https://raw.githubusercontent.com/google/fonts/main/ofl/plusjakartasans/PlusJakartaSans-Italic%5Bwght%5D.ttf', { style: 'italic', weight: '200 800' }, 8000);
      const family = fontOk ? 'QuoteSans' : 'sans-serif';
      let img;
      if (file) {
        if (!/^image\//.test(file.type)) throw new Error('File harus berupa gambar.');
        img = await _cvFileImg(file);
      } else {
        let idx;
        if (/^\d$/.test(pick)) idx = Math.max(0, Math.min(_QC_CHARS.length - 1, parseInt(pick, 10) - 1));
        else if (pick === 'random') idx = Math.floor(Math.random() * _QC_CHARS.length);
        else { idx = _qcAuto % _QC_CHARS.length; _qcAuto++; }
        try { img = await _cvLoadImg(_QC_CHARS[idx], true); }
        catch (e) { throw new Error('Karakter bawaan gagal dimuat (server gambar memblokir). Upload foto karakter sendiri.'); }
      }
      const canvas = await _qcRender({ quote, author, img, family });
      logRecentActivity('Quoted Char', '🖼️');
      await _cvShow('qc-result', canvas, 'quoted-char.jpg', 'image/jpeg', 0.95);
    } catch (e) { toolErr('qc-result', e.message); }
    finally { if (objUrl) URL.revokeObjectURL(objUrl); toolBtn(sel, false, 'Buat Quoted Char'); }
  }

  // ── Timothy Ronald "Lu Gak Capek" ──
  const _TM_BG = 'https://raw.githubusercontent.com/hamm-r/uploader/main/1796793109987-538.jpg';
  const _TM_FONT_URL = 'https://raw.githubusercontent.com/google/fonts/main/ofl/barlowsemicondensed/BarlowSemiCondensed-Bold.ttf';
  function _tmBalanced(ctx, text, maxWidth, scaleX, maxLines) {
    const words = text.split(/\s+/).filter(Boolean);
    if (words.length <= 1) return words;
    const measure = (s) => ctx.measureText(s).width * scaleX;
    if (words.length >= 2 && words.length <= 4) {
      let best = null, minDiff = Infinity;
      for (let i = 1; i < words.length; i++) {
        const l1 = words.slice(0, i).join(' '), l2 = words.slice(i).join(' ');
        const w1 = measure(l1), w2 = measure(l2);
        if (w1 <= maxWidth && w2 <= maxWidth) {
          const d = Math.abs(w1 - w2);
          if (d < minDiff) { minDiff = d; best = [l1, l2]; }
        }
      }
      if (best) return best;
    }
    if (words.length >= 3 && maxLines >= 3) {
      let best = null, minSpread = Infinity;
      for (let i = 1; i < words.length - 1; i++) {
        for (let j = i + 1; j < words.length; j++) {
          const l1 = words.slice(0, i).join(' '), l2 = words.slice(i, j).join(' '), l3 = words.slice(j).join(' ');
          const w1 = measure(l1), w2 = measure(l2), w3 = measure(l3);
          if (w1 <= maxWidth && w2 <= maxWidth && w3 <= maxWidth) {
            const sp = Math.max(w1, w2, w3) - Math.min(w1, w2, w3);
            if (sp < minSpread) { minSpread = sp; best = [l1, l2, l3]; }
          }
        }
      }
      if (best) return best;
    }
    return _cvWrap(ctx, text, maxWidth, scaleX, maxLines, false);
  }
  function _tmFit(ctx, text, maxWidth, maxHeight, scaleX, family) {
    for (let size = 76; size >= 48; size -= 2) {
      ctx.font = `700 ${size}px ${family}`;
      const lines = _tmBalanced(ctx, text, maxWidth, scaleX, 3);
      const lh = Math.round(size * 0.98);
      const fits = lines.every(l => ctx.measureText(l).width * scaleX <= maxWidth);
      if (fits && lines.length <= 3 && lines.length * lh <= maxHeight) return { lines, fontSize: size };
    }
    ctx.font = `700 48px ${family}`;
    return { lines: _cvWrap(ctx, text, maxWidth, scaleX, 3, true), fontSize: 48 };
  }
  async function _tmRender({ subText, customTitle }) {
    const hasFont = await _cvFont('TimothyCondensed', _TM_FONT_URL, { weight: '700' }, 4000);
    const bgImg = await _cvBg(_TM_BG);
    const W = 1080, H = Math.round(W * (bgImg.height / bgImg.width));
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bgImg, 0, 0, W, H);

    const textX = Math.round(W * 0.101), startY = Math.round(H * 0.324);
    const maxTextW = Math.round(W * 0.462), maxAreaH = Math.round(H * 0.138);
    const scaleX = hasFont ? 0.96 : 0.85;
    const family = hasFont ? '"TimothyCondensed", "Liberation Sans", sans-serif' : '"Liberation Sans", "DejaVu Sans", Arial, sans-serif';

    const { lines, fontSize } = _tmFit(ctx, subText, maxTextW, maxAreaH, scaleX, family);
    const lineHeight = Math.round(fontSize * 0.98);
    ctx.save();
    ctx.font = `700 ${fontSize}px ${family}`;
    ctx.fillStyle = '#F7F7F7'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(0,0,0,0.75)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
    lines.forEach((line, i) => {
      ctx.save();
      ctx.translate(textX, startY + i * lineHeight);
      ctx.scale(scaleX, 1);
      ctx.fillText(line, 0, 0);
      ctx.restore();
    });
    ctx.restore();

    if (customTitle) {
      ctx.fillStyle = '#070707';
      ctx.fillRect(Math.round(W * 0.145), Math.round(H * 0.506), Math.round(W * 0.760), Math.round(H * 0.145));
      const titleX = Math.round(W * 0.152), titleY = Math.round(H * 0.514), titleMaxW = Math.round(W * 0.745);
      const ytSize = Math.round(W * 0.039);
      ctx.save();
      ctx.font = `600 ${ytSize}px "Roboto", "Liberation Sans", "DejaVu Sans", Arial, sans-serif`;
      ctx.fillStyle = '#F1F1F1'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      const tl = _cvWrap(ctx, customTitle, titleMaxW, 1, 2, true);
      const ytLH = Math.round(ytSize * 1.24);
      tl.forEach((l, i) => ctx.fillText(l, titleX, titleY + i * ytLH));
      const metaSize = Math.round(W * 0.030);
      const metaY = titleY + tl.length * ytLH + Math.round(H * 0.008);
      ctx.font = `400 ${metaSize}px "Roboto", "Liberation Sans", "DejaVu Sans", Arial, sans-serif`;
      ctx.fillStyle = '#AAAAAA';
      ctx.fillText('Timothy Ronald · 718 rb x ditonton · 2 tahun yang', titleX, metaY);
      ctx.fillText('lalu', titleX, metaY + Math.round(metaSize * 1.25));
      ctx.restore();
    }
    return canvas;
  }
  async function timothyRun() {
    const raw = document.getElementById('tm-text')?.value.trim() || '';
    const customTitle = document.getElementById('tm-title')?.value.trim() || '';
    const subText = raw.replace(/^lu\s+ga?k\s+cape?k\s*/i, '').trim().toUpperCase();
    if (!subText) return alert('Masukkan teks lanjutan setelah "Lu Gak Capek"!');
    if (subText.length > 85) return alert('Teks terlalu panjang! Maksimal 85 karakter.');
    const sel = 'button[onclick="timothyRun()"]';
    toolBtn(sel, true, '⏳ Membuat...');
    toolBox('tm-result', skeletonMedia());
    try {
      const canvas = await _tmRender({ subText, customTitle });
      logRecentActivity('Timothy Ronald Meme', '🖼️');
      await _cvShow('tm-result', canvas, 'timothy-ronald.png', 'image/png');
    } catch (e) { toolErr('tm-result', e.message); }
    finally { toolBtn(sel, false, 'Buat Gambar'); }
  }

  // ── iLoveIMG Upscale (/api/iloveimg) ──
  async function _ilimgPrepare(file) {
    const LIM = 4 * 1024 * 1024;
    let bytes = null;
    try { bytes = await _cvBytes(file); } catch (e) {}
    if (bytes && bytes.byteLength && bytes.byteLength <= LIM) {
      return { blob: new Blob([bytes], { type: file.type || 'image/jpeg' }), name: file.name };
    }
    // file besar, atau tidak bisa dibaca byte-nya: decode lalu kompres ulang jadi JPEG
    const im = await _cvFileImg(file);
    const w0 = im.naturalWidth || im.width, h0 = im.naturalHeight || im.height;
    let k = bytes ? Math.sqrt(LIM / bytes.byteLength) * 0.9 : Math.min(1, 2400 / Math.max(w0, h0));
    for (let i = 0; i < 6; i++) {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w0 * k));
      c.height = Math.max(1, Math.round(h0 * k));
      const x = c.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(im, 0, 0, c.width, c.height);
      const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
      if (b && b.size <= LIM) return { blob: b, name: file.name.replace(/\.[^.]+$/, '') + '.jpg' };
      k *= 0.8;
    }
    throw new Error('Gambar terlalu besar untuk diproses.');
  }
  async function iloveimgRun() {
    const f = document.getElementById('ilimg-file')?.files?.[0];
    if (!f) return alert('Pilih gambar dulu!');
    if (!/^image\//.test(f.type)) return alert('File harus berupa gambar.');
    const scale = document.getElementById('ilimg-scale')?.value === '4' ? 4 : 2;
    const sel = 'button[onclick="iloveimgRun()"]';
    toolBtn(sel, true, '⏳ Mengupload...');
    toolBox('ilimg-result', skeletonMedia());
    try {
      const { blob, name } = await _ilimgPrepare(f);
      toolBtn(sel, true, '⏳ Memproses upscale...');
      const res = await toolApi('/api/iloveimg?scale=' + scale, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'x-filename': encodeURIComponent(name), 'x-mime': blob.type || '' }, body: blob }, 120000);
      if (!res.ok) throw new Error(await toolReadError(res));
      const j = await res.json();
      if (!j.status || !j.url) throw new Error(j.message || 'Upscale gagal');
      const u = iyEsc(j.url);
      logRecentActivity('iLoveIMG Upscale', '🔍', scale + 'x');
      toolBox('ilimg-result', `<div class="bg-white/5 rounded-xl p-4 border border-white/10 text-center">
        <p class="font-semibold text-sm status-success mb-3">✓ Upscale ${scale}x berhasil</p>
        <img src="${u}" referrerpolicy="no-referrer" class="w-full rounded-lg mb-3" alt="Hasil upscale">
        <div class="grid grid-cols-2 gap-2">
          <a href="${iyEsc(dlLink(j.url, 'upscale-' + scale + 'x.jpg'))}" class="bg-white text-black font-bold rounded-lg py-2 text-[11px]">Download</a>
          <button onclick="copyToClipboard('${u}', this)" class="bg-white/10 text-white font-bold rounded-lg py-2 text-[11px] border border-white/20">Copy Link</button>
        </div></div>`);
    } catch (e) { toolErr('ilimg-result', e.message); }
    finally { toolBtn(sel, false, 'Upscale Gambar'); }
  }

  // ── Bypass Link (/api/skiplink) ──
  async function bypassLinkRun() {
    const url = document.getElementById('bp-url')?.value.trim();
    if (!url) return alert('Tempel link dulu!');
    const sel = 'button[onclick="bypassLinkRun()"]';
    toolBtn(sel, true, '⏳ Memproses...');
    toolBox('bp-result', skeletonCard(3));
    try {
      const res = await toolApi('/api/skiplink', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) }, 60000);
      if (!res.ok) throw new Error(await toolReadError(res));
      const j = await res.json();
      if (!j.status || !j.url) throw new Error(j.message || 'Link tujuan tidak ditemukan');
      const u = iyEsc(j.url);
      logRecentActivity('Bypass Link', '🔗');
      toolBox('bp-result', `<div class="bg-white/5 rounded-xl p-4 border border-white/10">
        <p class="text-[10px] text-zinc-400 font-bold uppercase tracking-wider mb-1">Status</p>
        <p class="font-semibold text-sm status-success">✓ Bypass berhasil</p>
        <p class="font-mono text-xs break-all select-all mt-3 text-white">${u}</p>
        ${j.message ? `<p class="text-[10px] text-zinc-400 mt-1">${iyEsc(j.message)}</p>` : ''}
        <div class="grid grid-cols-2 gap-2 mt-3">
          <button onclick="copyToClipboard('${u}', this)" class="bg-white text-black font-bold rounded-lg py-2 text-[11px]">Copy Link</button>
          <a href="${u}" target="_blank" rel="noopener noreferrer" class="bg-white/10 text-white text-center font-bold rounded-lg py-2 text-[11px] border border-white/20">Buka</a>
        </div></div>`);
    } catch (e) { toolErr('bp-result', e.message); }
    finally { toolBtn(sel, false, 'Bypass Link'); }
  }

  // ── TikTok Stiker (/api/tiktok-sticker) ──
  async function tiktokStickerRun() {
    const url = document.getElementById('tstk-url')?.value.trim();
    if (!url) return alert('Tempel link video TikTok dulu!');
    const replies = document.getElementById('tstk-replies')?.checked ? '1' : '0';
    const sel = 'button[onclick="tiktokStickerRun()"]';
    toolBtn(sel, true, '⏳ Memindai komentar...');
    toolBox('tstk-result', skeletonMedia());
    try {
      const res = await toolApi('/api/tiktok-sticker', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, replies, limit: 30 }) }, 60000);
      if (!res.ok) throw new Error(await toolReadError(res));
      const j = await res.json();
      if (!j.status) throw new Error(j.message || 'Gagal mengambil stiker');
      if (!j.stickers || !j.stickers.length) return toolBox('tstk-result', `<div class="bg-white/5 rounded-xl p-4 border border-white/10"><p class="text-sm text-zinc-300">Tidak ada stiker ditemukan di ${j.scanned || 0} komentar yang dipindai.</p></div>`);
      const items = j.stickers.map(s => {
        const u = iyEsc(s.url);
        return `<div class="bg-black/30 rounded-lg p-2 text-center border border-white/10">
          <img src="${u}" referrerpolicy="no-referrer" loading="lazy" class="w-full aspect-square object-contain rounded-md mb-2" alt="Stiker">
          <p class="text-[10px] text-zinc-400 truncate mb-1">${s.user ? '@' + iyEsc(s.user) : ''}${s.animated ? ' · GIF' : ''}</p>
          <a href="/api/tiktok-sticker?dl=${encodeURIComponent(s.url)}" class="block bg-white text-black font-bold rounded-md py-1.5 text-[10px]">Download</a></div>`;
      }).join('');
      logRecentActivity('TikTok Sticker', '🏷️', j.count + ' stiker');
      toolBox('tstk-result', `<div class="bg-white/5 rounded-xl p-4 border border-white/10">
        <p class="font-semibold text-sm status-success mb-1">✓ ${j.count} stiker ditemukan</p>
        <p class="text-[10px] text-zinc-400 mb-3">${j.scanned} komentar dipindai${j.video && j.video.author ? ' · @' + iyEsc(j.video.author) : ''}</p>
        <div class="grid grid-cols-2 gap-2">${items}</div></div>`);
    } catch (e) { toolErr('tstk-result', e.message); }
    finally { toolBtn(sel, false, 'Ambil Stiker'); }
  }

  // ═══════════════════════════════════════════════════════════
  // SESSION RESTORE (background, tidak memblok tampilan)
  // ═══════════════════════════════════════════════════════════
  let _authReadyResolve;
  const authReady = new Promise(r => { _authReadyResolve = r; });
  let stockLoaded = false;
  let stockPromise = Promise.resolve([]);

  async function restoreSession() {
    try {
      const { data: { session } } = await supabaseClient.auth.getSession();   // baca dari localStorage, cepat
      if (session && session.user) {
        await fetchAndSetUser(session.user, { fast: true });                    // tanpa delay 500ms, tanpa alert
      } else {
        currentUser = null;
        localStorage.removeItem('iyan_current');
      }
    } catch (e) {
      console.error('Auth error:', e);
    } finally {
      _authReadyResolve();
      // kalau datangnya telat (user sudah di dashboard) -> update UI di tempat
      const dash = document.getElementById('dashboard');
      if (dash && !dash.classList.contains('hidden')) {
        applyUserChrome();
        if (['profil', 'vercel', 'shop'].includes(currentTab)) switchTab(currentTab);
      }
    }
  }

  // Sinkronisasi kalau session Supabase berubah (login dari tab lain / expired)
  supabaseClient.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      currentUser = null;
      localStorage.removeItem('iyan_current');
      return;
    }
    if (event === 'SIGNED_IN' && session && session.user) {
      if (currentUser && currentUser.id === session.user.id) return;            // sudah dimuat, abaikan (Supabase sering kirim SIGNED_IN lagi saat tab fokus)
      setTimeout(() => fetchAndSetUser(session.user), 0);                       // jangan await di dalam callback (bisa deadlock)
    }
  });

  // ═══════════════════════════════════════════════════════════
  // ANIMASI: Lenis + GSAP/ScrollTrigger + Motion
  // ═══════════════════════════════════════════════════════════
  const LENIS_SYNC_TOUCH = false;   // true = smooth scroll juga di sentuhan layar (default false: momentum bawaan HP lebih halus & hemat baterai)
  const CARD_SEL = '.wanz-card, .premium-product-card, .panel-box-item, .wanz-link-item';
  let lenis = null;
  let entryUntil = 0;
  let _enhancing = false;

  function initSmoothScroll() {
    const main = document.getElementById('main-content');
    if (!main) return;
    const hasGsap = !!(window.gsap && window.ScrollTrigger);
    if (hasGsap) {
      gsap.registerPlugin(ScrollTrigger);
      ScrollTrigger.defaults({ scroller: main });
      ScrollTrigger.config({ ignoreMobileResize: true });
    }
    if (!window.Lenis) return;   // Lenis tetap aktif di semua device (syncTouch=false: sentuhan memakai momentum native)
    try {
      lenis = new Lenis({
        wrapper: main,
        content: main,
        duration: 1.15,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smoothWheel: true,
        syncTouch: LENIS_SYNC_TOUCH,
        touchMultiplier: 1.2,
        autoResize: true
      });
      main.classList.add('lenis', 'lenis-smooth');
      if (hasGsap) {
        lenis.on('scroll', ScrollTrigger.update);
        gsap.ticker.add((time) => lenis.raf(time * 1000));
        gsap.ticker.lagSmoothing(0);
      } else {
        const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); };
        requestAnimationFrame(raf);
      }
    } catch (e) { console.warn('Lenis gagal:', e); lenis = null; }
  }

  // Pecah teks judul jadi per kata (struktur elemen anak tetap dipertahankan)
  function splitWords(el) {
    const words = [];
    const walk = (node) => {
      Array.from(node.childNodes).forEach(n => {
        if (n.nodeType === 3) {
          if (!n.textContent.trim()) return;
          const holder = document.createElement('span');
          holder.className = 'sw-line';
          n.textContent.split(/(\s+)/).forEach(part => {
            if (!part) return;
            if (/^\s+$/.test(part)) { holder.appendChild(document.createTextNode(' ')); return; }
            const o = document.createElement('span'); o.className = 'sw';
            const i = document.createElement('span'); i.className = 'sw-i'; i.textContent = part;
            o.appendChild(i); holder.appendChild(o); words.push(i);
          });
          n.replaceWith(holder);
        } else if (n.nodeType === 1 && n.tagName.toLowerCase() !== 'svg') walk(n);
      });
    };
    el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
    walk(el);
    return words;
  }

  function bindMotionInteractions(el, M) {
    let token = 0;
    const toRest = (dur, ease) => {
      const my = ++token;
      try {
        const a = M.animate(el, { transform: 'translateY(0px) scale(1)' }, { duration: dur, ease: ease || 'easeOut' });
        Promise.resolve(a.finished || a).then(() => { if (my === token) el.style.transform = ''; }).catch(() => {});
      } catch (e) { el.style.transform = ''; }
    };
    const to = (tf, dur) => { token++; try { M.animate(el, { transform: tf }, { duration: dur, ease: 'easeOut' }); } catch (e) {} };
    if (typeof M.hover === 'function') {
      M.hover(el, () => { to('translateY(-4px) scale(1.015)', 0.25); return () => toRest(0.3); });
    }
    const noPress = el.classList.contains('feature-item') || el.id === 'home-slider-container' || el.querySelector('input, textarea, select, #home-slider-track');
    if (!noPress && typeof M.press === 'function') {
      M.press(el, () => { to('scale(0.965)', 0.12); return () => toRest(0.22, [0.34, 1.56, 0.64, 1]); });
    }
  }

  function enhance(main) {
    if (!main || _enhancing) return;
    _enhancing = true;
    try {
      const animateIn = performance.now() < entryUntil;

      // 1) GSAP + ScrollTrigger: judul muncul per kata saat di-scroll
      if (window.gsap && window.ScrollTrigger) {
        const heads = Array.from(main.querySelectorAll('h2, h3, h4, [data-split]'))
          .filter(h => !h.dataset.split && !h.closest('.feature-content, .skeleton-card, button, .hidden, [data-nosplit]') && h.offsetParent !== null)
          .slice(0, 30);
        heads.forEach(h => {
          h.dataset.split = '1';
          const words = splitWords(h);
          if (!words.length || !animateIn) return;
          gsap.set(words, { yPercent: 115, opacity: 0 });
          gsap.to(words, {
            yPercent: 0, opacity: 1, duration: 0.8, ease: 'power3.out', stagger: 0.07,
            scrollTrigger: { trigger: h, scroller: main, start: 'top 92%', once: true }
          });
        });
      }

      // 2) Motion: card masuk + hover/press
      const M = window.Motion;
      if (M && typeof M.animate === 'function') {
        let batch = 0;
        requestAnimationFrame(() => { batch = 0; });
        const cards = Array.from(main.querySelectorAll(CARD_SEL))
          .filter(el => !el.dataset.m && !(el.parentElement && el.parentElement.closest(CARD_SEL)) && !el.closest('.hidden, .skeleton-card') && el.offsetParent !== null);
        cards.forEach(el => {
          el.dataset.m = '1';
          el.classList.add('m-anim');
          bindMotionInteractions(el, M);
          if (!animateIn || typeof M.inView !== 'function') return;
          el.style.opacity = '0';
          el.style.transform = 'translateY(28px) scale(0.97)';
          let stop = null;
          const reveal = () => {
            const delay = Math.min(batch++, 6) * 0.07;
            const done = () => { el.style.opacity = ''; el.style.transform = ''; };
            try {
              const a = M.animate(el,
                { opacity: [0, 1], transform: ['translateY(28px) scale(0.97)', 'translateY(0px) scale(1)'] },
                { duration: 0.7, delay, ease: [0.16, 1, 0.3, 1] });
              Promise.resolve(a.finished || a).then(done).catch(done);
            } catch (e) { done(); }
            setTimeout(done, (delay + 0.7) * 1000 + 250);
            if (typeof stop === 'function') stop();
          };
          stop = M.inView(el, () => { reveal(); }, { root: main, margin: '0px 0px -6% 0px', amount: 0.1 });
        });
      }

      scheduleRefresh();
    } catch (e) {
      console.warn('enhance error:', e);
    } finally {
      // lepas flag setelah mutasi DOM milik kita sendiri selesai diproses observer
      setTimeout(() => { _enhancing = false; }, 0);
    }
  }

  let _refreshTimer = null;
  function scheduleRefresh() {
    clearTimeout(_refreshTimer);
    _refreshTimer = setTimeout(() => {
      if (lenis) { try { lenis.resize(); } catch (e) {} }
      if (window.ScrollTrigger) ScrollTrigger.refresh();
    }, 120);
  }

  function initEnhancer() {
    const main = document.getElementById('main-content');
    if (!main) return;
    let raf = 0;
    const mo = new MutationObserver(() => {
      if (_enhancing) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => enhance(main));
    });
    mo.observe(main, { childList: true, subtree: true });
    // tinggi konten berubah (accordion dll) -> update Lenis & ScrollTrigger
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => scheduleRefresh());
      const watch = () => { ro.disconnect(); Array.from(main.children).forEach(c => ro.observe(c)); };
      new MutationObserver(watch).observe(main, { childList: true });
      watch();
    }
  }

  // ── BOOTSTRAP ─────────────────────────────────────────────
  (function boot() {
    // Intro (welcome-screen-2 / catatan) langsung dirender saat boot, tampilan sambutan pertama sudah dihapus.
    renderWelcome2();
    initSmoothScroll();
    initEnhancer();

    // Pulihkan sesi + load stock PARALEL di background selama user melihat intro
    restoreSession();
    stockPromise = loadStockFromJSONBin().then(s => { shopStock = s; stockLoaded = true; return s; });

    // Handle Resume Deploy
    const resumeRaw = localStorage.getItem('iyan_resume_deploy');
    if (resumeRaw) {
      setTimeout(() => {
        if (confirm('Terdeteksi ada proses deploy yang terputus karena halaman di-refresh. Lanjutkan pemantauan (polling) sampai selesai?')) {
          iyanDeployFiles = []; resumeIyanDeploy();
        } else localStorage.removeItem('iyan_resume_deploy');
      }, 1000);
    }
  })();
  


  // ── POPUP DOWNLOAD APLIKASI ──
  const APP_DOWNLOAD_URL = 'https://www.mediafire.com/file/kvyi05afvtb0d18/iyan-project-v1.0.0-4.apk/file';
  let _installEvt = null;
  let _appPopShown = false;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); _installEvt = e; });
  window.addEventListener('appinstalled', () => { _installEvt = null; closeAppPop(false); try { localStorage.setItem('iyan_app_installed', '1'); } catch (_) {} });
  function closeAppPopManual() { try { sessionStorage.setItem('iyan_app_pop_closed', '1'); } catch (_) {} closeAppPop(); }
  function closeAppPop() { const el = document.getElementById('app-pop'); if (el) el.classList.remove('show'); }
  function appPopAction() {
    if (APP_DOWNLOAD_URL) { window.open(APP_DOWNLOAD_URL, '_blank'); closeAppPop(); }
  }
  // Apakah web dibuka di dalam aplikasi (APK WebView / PWA terpasang)? Deteksi dibuat ketat supaya browser biasa tidak ikut terblokir.
  function isInsideApp() {
    try {
      const ua = navigator.userAgent || '';
      const q = new URLSearchParams(location.search);
      if (q.get('app') === '1') { try { sessionStorage.setItem('iyan_in_app', '1'); } catch (_) {} return true; }
      try { if (sessionStorage.getItem('iyan_in_app') === '1') return true; } catch (_) {}
      if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone) return true;
      if (/; wv\)/.test(ua)) return true;                       // Android WebView (APK)
      if (/iPhone|iPad|iPod/i.test(ua) && !/Safari|CriOS|FxiOS|EdgiOS/i.test(ua)) return true; // iOS WebView
      if (window.ReactNativeWebView || window.flutter_inappwebview) return true;
    } catch (_) {}
    return false;
  }
  // Dipanggil setelah intro selesai dan user sudah berada di menu Home
  function maybeShowAppPop() {
    if (_appPopShown || isInsideApp()) return;
    try { if (sessionStorage.getItem('iyan_app_pop_closed') === '1') return; } catch (_) {}
    _appPopShown = true;
    setTimeout(() => {
      if (isInsideApp()) return;
      const el = document.getElementById('app-pop'); if (el) el.classList.add('show');
    }, 1200);
  }
