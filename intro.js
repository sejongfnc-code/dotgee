(function () {
  var apps = (window.DOTGEE_APPS || []).filter(function (a) { return a.show !== false; }).slice(0, 20);
  var phone = document.getElementById('phone'), intro = document.getElementById('intro'),
      world = document.getElementById('world');
  var rises = [].slice.call(document.querySelectorAll('[data-rise]'));

  /* Base timeline (original 5.15 s cut). Everything is stretched by K so the whole intro is 7.0 s,
     and the sound schedule uses the same K, so sound and picture stay in sync. */
  var T = {
    popStart: .10, popGap: .050, popDur: .36,
    zoomStart: 1.65, zoomEnd: 3.10,
    veilStart: 2.97, veilEnd: 3.27,
    riseStart: 3.25, riseGap: .18, riseDur: .48,
    stingAt: 3.25,
    total: 5.15
  };
  var K = 7.0 / 5.15;

  var HOLE = { x: 120.5 / 256, y: 82.5 / 256, r: 9.5 / 256 };
  var CENTER_INDEX = 10;

  var qs;
  try { qs = new URLSearchParams(location.search); }
  catch (e) { qs = { has: function (k) { return (location.search || '').indexOf(k) !== -1; }, get: function () { return null; } }; }
  var reduced = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  var forceIntro = qs.has('intro') && qs.get('intro') !== '0';
  var debugOn = qs.has('debug') && qs.get('debug') !== '0';
  var raf;
  var SEEN_KEY = 'dotgee-intro-seen';
  var introRan = false, introEnded = false;
  function alreadySeen() { try { return sessionStorage.getItem(SEEN_KEY) === '1'; } catch (e) { return false; } }
  function markSeen() { try { sessionStorage.setItem(SEEN_KEY, '1'); } catch (e) {} }
  function finish() {
    introEnded = true;
    document.documentElement.classList.add('ended');
    document.documentElement.classList.add('intro-reveal');
    document.documentElement.classList.remove('intro-playing');
    if (intro) { intro.style.pointerEvents = 'none'; intro.style.display = 'none'; }
    if (raf) cancelAnimationFrame(raf);
    if (!qs.has('t')) markSeen();
    unlockScroll();
  }
  function navType() {
    try {
      var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
      if (nav && nav.type) return nav.type;
    } catch (e) {}
    if (performance.navigation) {
      if (performance.navigation.type === 2) return 'back_forward';
      if (performance.navigation.type === 1) return 'reload';
    }
    return 'navigate';
  }
  function hashIsApp() {
    var id = (location.hash || '').replace(/^#/, '');
    if (!id) return false;
    var el = document.getElementById(id);
    return !!(el && el.classList && el.classList.contains('app-detail'));
  }
  if (!forceIntro && !qs.has('t') && (navType() === 'back_forward' || hashIsApp() || alreadySeen())) {
    finish();
    return;
  }
  if (reduced) {
    T.popStart = .08; T.popGap = .036; T.popDur = .22;
    T.zoomStart = 1.01; T.zoomEnd = 1.86;
    T.veilStart = 1.73; T.veilEnd = 1.96;
    T.riseStart = 1.93; T.riseGap = .12; T.riseDur = .36;
    T.stingAt = 1.93; T.total = 3.01;
  }

  function clamp(x) { return Math.max(0, Math.min(1, x)); }
  function easeOutBack(x) { var c1 = 1.32, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); }
  function easeInOutCubic(x) { return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
  function rng(seed) { return function () { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }

  var ti = 0;
  for (var i = 0; i < apps.length; i++) if (apps[i].id === window.DOTGEE_INTRO_TARGET) ti = i;
  if (apps.length > CENTER_INDEX && ti !== CENTER_INDEX) {
    var swap = apps[CENTER_INDEX]; apps[CENTER_INDEX] = apps[ti]; apps[ti] = swap;
  }
  var target = Math.min(CENTER_INDEX, apps.length - 1);

  var r = rng(11), order = apps.map(function (_, i) { return i; });
  for (i = order.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var tmp = order[i]; order[i] = order[j]; order[j] = tmp; }
  var popTime = [];
  order.forEach(function (n, k) { popTime[n] = T.popStart + k * T.popGap + (r() - 0.5) * 0.03; });

  /* ---------------- SOUND ----------------
     Primary path: plain <audio> elements (wav, then m4a/mp3/ogg on error). They work in every mobile
     browser once the page has a user activation, and they are started straight from the gesture handler.
     Fallbacks: <video> element with an audio track, then Web Audio. No button or text is shown. */
  var SOUND_RATES = [0.94,1.00,1.06,0.97,1.03,0.91,1.08,0.99,1.04,0.96,1.02,0.93,1.07,0.98,1.05,0.95,1.01,1.09,0.92,1.00];
  var ASSET_V = '12';
  var EXTS = ['wav', 'm4a', 'mp3', 'ogg'];
  var MIME = { wav: 'audio/wav', m4a: 'audio/mp4', mp3: 'audio/mpeg', ogg: 'audio/ogg' };
  var DUR = { pop: 0.19, whoosh: 1.04, tadum: 1.49, zap: 0.75, zip: 0.14 };
  var POOL_N = { pop: 10, whoosh: 2, tadum: 2, zap: 1, zip: 6 };
  var htmlPool = { pop: [], whoosh: [], tadum: [], zap: [], zip: [] }, poolIdx = { pop: 0, whoosh: 0, tadum: 0, zap: 0, zip: 0 };
  var ZAP = 0.72;
  var BOLT = 0.12; /* each icon is struck by a bolt this long before it pops */ /* electric border before the icons start */
  var videoProto = {};
  var audioCtx = null, masterGain = null, analyser = null, buffers = {}, webVoices = [];
  var timers = [];
  var gen = 0, sessionActive = false, soundStarted = false, lateTadumDone = false;
  var htmlStarted = 0, videoStarted = 0, sourcesStarted = 0, analyserPeak = 0, analyserMax = 0;
  var unlockedOnce = false, probe = 'pending', t0 = null, usedExt = '';
  var standalone = false;
  try { standalone = !!((window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone); } catch (e) {}
  var dbg = { ctx: 'none', policy: '-', decode: {}, lastError: '', gesture: false, gestureType: '', autoplay: false, pwa: standalone ? 'standalone' : 'browser', probe: 'pending', rollback: 0 };

  function note(err) {
    var msg = (err && err.message) ? err.message : String(err || '');
    dbg.lastError = msg;
    try { console.warn('intro-sfx', msg); } catch (e) {}
  }
  function currentT() {
    if (introEnded) return T.total * K;
    if (t0 == null) return 0;
    return (performance.now() - t0) / 1000;
  }
  function setAudioSession() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
  }
  function clearTimers() {
    timers.forEach(function (id) { clearTimeout(id); });
    timers = [];
  }
  function stopAllHtml() {
    ['pop', 'whoosh', 'tadum'].forEach(function (n) {
      htmlPool[n].forEach(function (a) { try { a.pause(); } catch (e) {} });
    });
  }

  /* ----- <audio> pool ----- */
  function srcFor(name, idx) { return 'sfx/' + name + '.' + EXTS[idx] + '?v=' + ASSET_V; }
  function makePoolEl(name) {
    var a = document.createElement('audio');
    a.preload = 'auto';
    a.setAttribute('playsinline', '');
    a.setAttribute('webkit-playsinline', 'true');
    a.controls = false;
    a._ext = 0;
    a.addEventListener('error', function () {
      if (a._ext < EXTS.length - 1) {
        a._ext += 1;
        a.src = srcFor(name, a._ext);
        try { a.load(); } catch (e) {}
      } else { note('audio load failed: ' + name); }
    });
    a.src = srcFor(name, 0);
    a.volume = 1;
    a.muted = false;
    try { a.load(); } catch (e) {}
    return a;
  }
  function buildPools() {
    ['pop', 'whoosh', 'tadum', 'zap', 'zip'].forEach(function (name) {
      for (var i = 0; i < POOL_N[name]; i++) htmlPool[name].push(makePoolEl(name));
      var v = document.createElement('video');
      v.preload = 'auto';
      v.playsInline = true;
      v.setAttribute('playsinline', '');
      v.src = 'sfx/' + name + '.mp4?v=' + ASSET_V;
      v.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:-2px;top:-2px';
      try { v.load(); } catch (e) {}
      videoProto[name] = v;
    });
  }
  function nextPool(name) {
    var arr = htmlPool[name];
    var el = arr[poolIdx[name] % arr.length];
    poolIdx[name] += 1;
    return el;
  }

  /* Starts one sound after `delay` seconds. Safe to call synchronously inside a gesture handler. */
  var VOL = { zip: 0.45 };
  function playHtml(name, delay, offset, rate, myGen) {
    function go() {
      if (myGen !== gen) return;
      var a = nextPool(name);
      try {
        a.muted = false;
        a.volume = VOL[name] || 1;
        try { a.preservesPitch = false; a.webkitPreservesPitch = false; a.mozPreservesPitch = false; } catch (e0) {}
        a.playbackRate = rate || 1;
        try { a.currentTime = offset || 0; } catch (e1) {}
        var p = a.play();
        if (p && p.then) {
          p.then(function () {
            htmlStarted += 1;
            if (!soundStarted) { soundStarted = true; dbg.autoplay = !dbg.gesture; }
          }).catch(function (err) { onPlayFail(name, err, myGen, offset); });
        }
      } catch (e) { onPlayFail(name, e, myGen, offset); }
    }
    if (delay <= 0.01) go();
    else timers.push(setTimeout(go, delay * 1000));
  }
  function onPlayFail(name, err, myGen, offset) {
    note('html ' + name + ': ' + (err && err.message || err));
    var blocked = !!(err && (err.name === 'NotAllowedError' || /user gesture|interact/i.test(err.message || '')));
    if (blocked && !soundStarted && myGen === gen) {
      /* Autoplay is blocked: undo this attempt so the next real gesture can start everything again. */
      gen += 1; sessionActive = false; clearTimers(); dbg.rollback += 1;
      if (audioCtx && audioCtx.state === 'running') scheduleWebFrom(currentT());
      return;
    }
    if (!blocked && myGen === gen) playVideo(name, 0, offset || 0, myGen);
  }
  function playVideo(name, delay, offset, myGen) {
    var proto = videoProto[name];
    if (!proto) return;
    function go() {
      if (myGen !== gen) return;
      var v = proto.cloneNode(true);
      v.muted = false; v.volume = 1; v.playsInline = true;
      v.style.cssText = proto.style.cssText;
      (document.body || document.documentElement).appendChild(v);
      try { if (offset) v.currentTime = offset; } catch (e0) {}
      try {
        var p = v.play();
        if (p && p.then) p.then(function () { videoStarted += 1; soundStarted = true; }).catch(function (err) { note('video ' + name + ': ' + (err && err.message || err)); });
        v.addEventListener('ended', function () { try { v.remove(); } catch (e) {} });
      } catch (e) { note(e); }
    }
    if (delay <= 0.01) go(); else timers.push(setTimeout(go, delay * 1000));
  }

  /* Plays everything that is still ahead of time `t`, with the same stretch K as the picture. */
  function scheduleHtmlFrom(t) {
    gen += 1;
    var g = gen;
    sessionActive = true;
    var zs = T.zoomStart * K, st = T.stingAt * K;
    order.forEach(function (idx, k) {
      var pt = popTime[idx] * K;
      if (pt >= t - 0.03) playHtml('pop', Math.max(0, pt - t), 0, SOUND_RATES[k], g);
      if (pt - BOLT >= t - 0.03) playHtml('zip', Math.max(0, pt - BOLT - t), 0, SOUND_RATES[k], g);   /* short crackle as the bolt lands */
    });
    if (t < zs + DUR.whoosh) playHtml('whoosh', Math.max(0, zs - t), Math.max(0, t - zs), 1, g);
    if (t <= st + 0.05) playHtml('tadum', Math.max(0, st - t), 0, 1, g);
    else if (t < st + 0.45) playHtml('tadum', 0, t - st, 1, g);
    else if (t < T.total * K) playHtml('tadum', 0, 0, 1, g);   /* tadum already passed: still play it once, right now */
    /* Last resort: if nothing was audible after a moment, try Web Audio as well. */
    timers.push(setTimeout(function () {
      if (g !== gen) return;
      if (htmlStarted === 0 && videoStarted === 0 && audioCtx && audioCtx.state === 'running') scheduleWebFrom(currentT());
    }, 1100));
  }

  /* ----- Web Audio (fallback only) ----- */
  function audioSupported() { return typeof AudioContext !== 'undefined' || typeof webkitAudioContext !== 'undefined'; }
  function ensureCtx() {
    if (audioCtx && audioCtx.state !== 'closed') return audioCtx;
    if (!audioSupported()) return null;
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { note(e); return null; }
    masterGain = audioCtx.createGain(); masterGain.gain.value = 1;
    analyser = audioCtx.createAnalyser(); analyser.fftSize = 256;
    masterGain.connect(analyser); analyser.connect(audioCtx.destination);
    audioCtx.addEventListener('statechange', function () { dbg.ctx = audioCtx ? audioCtx.state : 'none'; });
    dbg.ctx = audioCtx.state;
    return audioCtx;
  }
  function decodeAb(ctx, ab) {
    return new Promise(function (resolve, reject) {
      var done = false;
      function ok(b) { if (!done) { done = true; resolve(b); } }
      function bad(e) { if (!done) { done = true; reject(e || new Error('decode')); } }
      try { var p = ctx.decodeAudioData(ab.slice(0), ok, bad); if (p && p.then) p.then(ok, bad); } catch (e) { bad(e); }
    });
  }
  function loadWebBuffers() {
    var ctx = ensureCtx();
    if (!ctx) return;
    ['pop', 'whoosh', 'tadum'].forEach(function (name) {
      dbg.decode[name] = 'loading';
      (function tryExt(i) {
        if (i >= EXTS.length) { dbg.decode[name] = 'fail'; return; }
        fetch(srcFor(name, i)).then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.arrayBuffer();
        }).then(function (ab) { return decodeAb(ctx, ab); }).then(function (buf) {
          buffers[name] = buf; dbg.decode[name] = EXTS[i] + ' ok'; usedExt = usedExt || EXTS[i];
        }).catch(function () { tryExt(i + 1); });
      })(0);
    });
  }
  function playBuf(name, when, rate, offset) {
    if (!audioCtx || !buffers[name]) return false;
    var buf = buffers[name]; offset = offset || 0;
    if (when < audioCtx.currentTime) { offset += audioCtx.currentTime - when; when = audioCtx.currentTime; }
    if (offset >= buf.duration - 0.02) return false;
    var src = audioCtx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate || 1;
    src.connect(masterGain);
    try { src.start(when, offset); } catch (e) { note(e); return false; }
    webVoices.push(src); sourcesStarted += 1;
    return true;
  }
  function scheduleWebFrom(t) {
    if (!audioCtx || !buffers.pop || !buffers.whoosh || !buffers.tadum) return;
    var now = audioCtx.currentTime, zs = T.zoomStart * K, st = T.stingAt * K;
    order.forEach(function (idx, k) {
      var pt = popTime[idx] * K;
      if (pt >= t - 0.03) playBuf('pop', now + Math.max(0, pt - t), SOUND_RATES[k], 0);
    });
    if (t < zs + DUR.whoosh) playBuf('whoosh', now + Math.max(0, zs - t), 1, Math.max(0, t - zs));
    if (t <= st + 0.05) playBuf('tadum', now + Math.max(0, st - t), 1, 0);
    else playBuf('tadum', now, 1, 0);
  }
  function readAnalyser() {
    if (!analyser) return 0;
    try {
      var arr = new Uint8Array(analyser.fftSize); analyser.getByteTimeDomainData(arr);
      var peak = 0; for (var i = 0; i < arr.length; i++) { var d = Math.abs(arr[i] - 128); if (d > peak) peak = d; }
      analyserPeak = peak / 128; if (analyserPeak > analyserMax) analyserMax = analyserPeak;
      return analyserPeak;
    } catch (e) { return 0; }
  }

  /* ----- gestures ----- */
  var lastAttempt = 0;
  var TRUSTED = { pointerup: 1, touchend: 1, click: 1, mouseup: 1, keydown: 1 };
  function onGesture(e) {
    var type = (e && e.type) || 'yes';
    var nowMs = performance.now();
    if (!TRUSTED[type] && nowMs - lastAttempt < 250) return;
    lastAttempt = nowMs;
    dbg.gesture = true; dbg.gestureType = type;
    setAudioSession();
    /* Wake Web Audio inside the gesture too (only used as a fallback). */
    var ctx = ensureCtx();
    if (ctx && ctx.state !== 'running') { try { ctx.resume(); } catch (er) { note(er); } }
    if (ctx) {
      try {
        var b = ctx.createBuffer(1, 1, ctx.sampleRate), s = ctx.createBufferSource();
        s.buffer = b; s.connect(ctx.destination); s.start(0);
      } catch (e2) {}
    }
    unlockedOnce = true;
    if (soundStarted || sessionActive) return;
    if (!introRan) return;
    if (introEnded) {
      /* Intro already over (autoplay was blocked, first touch came late): play the tadum right now, once. */
      gen += 1; sessionActive = true; playHtml('tadum', 0, 0, 1, gen);
      return;
    }
    scheduleHtmlFrom(currentT());
  }
  function bindGestures() {
    ['pointerup', 'touchend', 'click', 'mouseup', 'keydown', 'pointerdown', 'touchstart', 'mousedown', 'scroll', 'wheel', 'touchmove'].forEach(function (ev) {
      document.addEventListener(ev, onGesture, { capture: true, passive: true });
      window.addEventListener(ev, onGesture, { capture: true, passive: true });
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && audioCtx && audioCtx.state !== 'running') { try { audioCtx.resume(); } catch (e) {} }
    });
  }

  /* Muted autoplay is always allowed; the unmuted attempt only tells us whether this browser lets us autoplay with sound. */
  function probeAutoplay() {
    try {
      var v = document.createElement('video');
      v.src = 'sfx/silent.mp4?v=' + ASSET_V;
      v.playsInline = true; v.setAttribute('playsinline', ''); v.volume = 0.01; v.muted = false;
      v.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:-2px;top:-2px';
      (document.body || document.documentElement).appendChild(v);
      var p = v.play();
      function done(res) { probe = res; dbg.probe = res; try { v.pause(); v.remove(); } catch (e) {} }
      if (p && p.then) p.then(function () { done('allowed'); }).catch(function () { done('blocked'); });
    } catch (e) { probe = 'error'; dbg.probe = 'error'; }
  }
  function autoplayPolicy() {
    try { if (typeof navigator.getAutoplayPolicy === 'function') dbg.policy = String(navigator.getAutoplayPolicy('mediaelement')); } catch (e) {}
  }

  /* ---------------- PICTURE ---------------- */
  function lockScroll() { try { document.documentElement.style.overflow = 'hidden'; document.body.style.overflow = 'hidden'; } catch (e) {} }
  function unlockScroll() { try { document.documentElement.style.overflow = ''; document.body.style.overflow = ''; } catch (e) {} }
  function fitOverlay() {
    if (!intro || phone) return;
    var vv = window.visualViewport;
    var w = (vv && vv.width) || window.innerWidth, h = (vv && vv.height) || window.innerHeight;
    intro.style.width = w + 'px'; intro.style.height = h + 'px';
    intro.style.left = ((vv && vv.offsetLeft) || 0) + 'px'; intro.style.top = ((vv && vv.offsetTop) || 0) + 'px';
  }
  var pageRevealed = false;
  function revealPage() {
    if (pageRevealed) return;
    pageRevealed = true;
    document.documentElement.classList.add('intro-reveal');
  }

  function mountDebug() {
    if (!debugOn) return;
    var el = document.createElement('div');
    el.id = 'intro-debug';
    document.body.appendChild(el);
    function tick() {
      autoplayPolicy(); readAnalyser();
      dbg.ctx = audioCtx ? audioCtx.state : 'none';
      el.textContent = [
        'v9 mode ' + dbg.pwa + ' probe ' + dbg.probe,
        'policy ' + dbg.policy + ' ctx ' + dbg.ctx,
        'gesture ' + (dbg.gesture ? dbg.gestureType : 'no') + ' sess ' + (sessionActive ? 'on' : 'off'),
        'started ' + (soundStarted ? 'yes' : 'no') + ' rollback ' + dbg.rollback,
        'html ' + htmlStarted + ' video ' + videoStarted + ' web ' + sourcesStarted,
        'analyser ' + analyserPeak.toFixed(3) + ' max ' + analyserMax.toFixed(3),
        'decode ' + ['pop', 'whoosh', 'tadum'].map(function (n) { return (dbg.decode[n] || '-'); }).join('/'),
        't ' + currentT().toFixed(2) + '/' + (T.total * K).toFixed(2),
        'err ' + (dbg.lastError || '-')
      ].join('\n');
      if (document.getElementById('intro-debug')) requestAnimationFrame(tick);
    }
    tick();
  }

  window.__introSound = function () {
    readAnalyser();
    return { soundStarted: soundStarted, sessionActive: sessionActive, htmlStarted: htmlStarted, videoStarted: videoStarted,
      sourcesStarted: sourcesStarted, analyser: analyserPeak, analyserMax: analyserMax, ctx: audioCtx ? audioCtx.state : 'none',
      gesture: dbg.gesture, rollback: dbg.rollback, probe: probe, pwa: dbg.pwa, lastError: dbg.lastError, ended: introEnded,
      total: T.total * K, K: K, poolErrors: ['pop', 'whoosh', 'tadum'].map(function (n) { return htmlPool[n].map(function (a) { return a.error ? a.error.code : 0; }).join(''); }) };
  };

  var els = [], labels = [];
  apps.forEach(function (a) {
    var d = document.createElement('div'); d.className = 'ico';
    var im = new Image();
    im.src = 'img/' + a.id + '.webp?v=' + ASSET_V;
    im.alt = a.name || '';
    im.decoding = 'async';
    d.appendChild(im);
    world.appendChild(d);
    els.push(d);
    /* App name under the icon (appears together with the icon when the lightning lands). */
    var lb = document.createElement('div'); lb.className = 'ico-name';
    lb.setAttribute('aria-hidden', 'true');
    lb.textContent = a.label || a.name || '';
    world.appendChild(lb);
    labels.push(lb);
  });

  /* Vector copy of the camera hole (CSS circles). The bitmap is only used for the small, early part of the zoom;
     later the crisp circles take over, so nothing looks pixelated when it grows to fill the phone screen. */
  var vec = document.createElement('div');
  vec.id = 'holevec';
  vec.setAttribute('aria-hidden', 'true');
  var RINGS = [[4.4, '#E7EDFF'], [2.5, '#FFC53E'], [1.81, '#E7EDFF'], [1.0, '#000']];
  var ringEls = RINGS.map(function (rg) {
    var c = document.createElement('div');
    c.style.cssText = 'position:absolute;border-radius:50%;background:' + rg[1] + ';pointer-events:none';
    vec.appendChild(c);
    return c;
  });
  vec.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden;pointer-events:none;opacity:0';
  intro.appendChild(vec);

  var stage = phone || intro;
  var sw, sh, size, pos = [], holeX = 0, holeY = 0, holeR = 1, cover = 1;

  function layout() {
    if (!phone) fitOverlay();
    sw = (stage && stage.clientWidth) || innerWidth; sh = (stage && stage.clientHeight) || innerHeight;
    var cols = 4, rows = 5;
    var padX = Math.max(10, Math.round(sw * 0.028));
    var gapX = Math.max(8, Math.round(sw * 0.022));
    size = Math.floor((sw - 2 * padX - (cols - 1) * gapX) / cols);
    /* Rows hold the icon plus a two-line name label underneath (labelH). */
    var labelGap = Math.max(4, Math.round(size * 0.06));
    var labelFs = Math.max(10, Math.min(15, Math.round(size * 0.145)));
    var labelH = Math.ceil(labelFs * 1.22 * 2);
    var cellH = size + labelGap + labelH;
    var gapY = Math.round(Math.min(size * 0.42, Math.max(gapX, (sh * 0.78 - rows * cellH) / (rows - 1))));
    if (rows * cellH + (rows - 1) * gapY > sh - 24) {
      /* Short screens: shrink the icons a little so every name still fits on screen. */
      var shrink = (sh - 24 - (rows - 1) * gapX) / (rows * cellH);
      if (shrink < 1) {
        size = Math.floor(size * shrink);
        labelGap = Math.max(3, Math.round(size * 0.06));
        labelFs = Math.max(9, Math.min(15, Math.round(size * 0.145)));
        labelH = Math.ceil(labelFs * 1.22 * 2);
        cellH = size + labelGap + labelH;
      }
      gapY = gapX;
    }
    var gh = rows * cellH + (rows - 1) * gapY;
    var oy = Math.floor((sh - gh) / 2);
    var gw = cols * size + (cols - 1) * gapX;
    var ox = Math.floor((sw - gw) / 2);
    els.forEach(function (d, i) {
      var c = i % cols, rr = Math.floor(i / cols);
      var x = ox + c * (size + gapX), y = oy + rr * (cellH + gapY);
      d.style.width = d.style.height = size + 'px';
      d.style.left = x + 'px'; d.style.top = y + 'px';
      pos[i] = [x, y];
      var lb = labels[i], ls = lb.style;
      ls.left = (x - gapX / 2) + 'px';
      ls.top = (y + size + labelGap) + 'px';
      ls.width = (size + gapX) + 'px';
      ls.height = labelH + 'px';
      ls.fontSize = labelFs + 'px';
    });
    var tx = pos[target][0], ty = pos[target][1];
    holeX = tx + HOLE.x * size;
    holeY = ty + HOLE.y * size;
    holeR = HOLE.r * size;
    cover = (Math.hypot(sw, sh) * 0.5 * 1.14) / holeR;
  }

  function render(realT) {
    var t = realT / K;
    var z = easeInOutCubic(clamp((t - T.zoomStart) / (T.zoomEnd - T.zoomStart)));
    var s = Math.exp(Math.log(cover) * z);
    var zf = 1 - Math.pow(1 - z, 2.4);
    var hx = holeX * (1 - zf) + (sw / 2) * zf;
    var hy = holeY * (1 - zf) + (sh / 2) * zf;
    world.style.transform = 'translate(' + (hx - holeX * s) + 'px,' + (hy - holeY * s) + 'px) scale(' + s + ')';
    world.style.filter = 'none';

    /* Crisp vector hole: same geometry as the bitmap, drawn at real pixel size (no scaling of pixels). */
    var R = holeR * s;
    var vo = clamp((z - 0.03) / 0.07);
    vec.style.opacity = vo;
    if (vo > 0) {
      for (var q = 0; q < RINGS.length; q++) {
        var rr2 = Math.min(R * RINGS[q][0], 6000), cs = ringEls[q].style;
        cs.width = cs.height = (rr2 * 2) + 'px';
        cs.left = (hx - rr2) + 'px'; cs.top = (hy - rr2) + 'px';
      }
    }

    els.forEach(function (d, i) {
      var p = clamp((t - popTime[i]) / T.popDur);
      var sc = p > 0 ? (reduced ? (1 - (1 - p) * (1 - p)) : easeOutBack(p)) : 0;
      var o = p > 0 ? Math.min(1, p * 5) : 0;
      if (i !== target) o *= 1 - clamp((t - T.zoomStart) / (reduced ? 0.22 : 0.32));
      else if (R * 4.4 > Math.hypot(sw, sh) * 0.62) o = 0;      /* the vector circles already cover the whole screen */
      d.style.opacity = o;
      d.style.transform = 'scale(' + sc + ')';
      if (z > 0.02 || reduced) d.style.boxShadow = 'none';
      /* Name label: pops in with its icon, fades out for every icon once the zoom starts. */
      var lo = p > 0 ? Math.min(1, p * 5) : 0;
      lo *= 1 - clamp((t - T.zoomStart) / (reduced ? 0.22 : 0.32));
      if (labels[i]) {
        labels[i].style.opacity = lo;
        labels[i].style.transform = 'scale(' + sc + ')';
      }
    });

    intro.style.opacity = 1 - easeInOutCubic(clamp((t - T.veilStart) / (T.veilEnd - T.veilStart)));
    if (t >= T.veilStart - 0.04) revealPage();

    var glow = document.querySelector('.hero-glow');
    var sweep = document.querySelector('.hero-sweep');
    var kicker = rises[0], heading = rises[1], lead = rises[2];
    var g = 1 - Math.pow(1 - clamp((t - T.riseStart) / 0.95), 2);
    if (glow) {
      glow.style.opacity = g * (reduced ? 0.55 : 0.95);
      glow.style.transform = 'scale(' + (0.72 + 0.30 * g) + ')';
    }
    if (sweep) {
      if (reduced) { sweep.style.opacity = 0; }
      else {
        var sp = clamp((t - (T.riseStart + 0.12)) / 1.15);
        var so = (sp > 0 && sp < 1) ? Math.sin(sp * Math.PI) * 0.55 : 0;
        sweep.style.opacity = so;
        sweep.style.transform = 'translateX(' + (-45 + sp * 165) + '%) skewX(-18deg)';
      }
    }
    if (kicker) {
      var pk = 1 - Math.pow(1 - clamp((t - T.riseStart) / (reduced ? 0.40 : 0.55)), 3);
      kicker.style.opacity = pk;
      kicker.style.transform = reduced ? 'none' : ('scale(' + (0.92 + 0.08 * pk) + ')');
      kicker.style.boxShadow = (!reduced && pk > 0) ? '0 0 ' + (8 + 16 * pk) + 'px rgba(224,194,122,' + (0.28 * pk) + ')' : 'none';
    }
    if (heading) {
      var ph = 1 - Math.pow(1 - clamp((t - (T.riseStart + (reduced ? 0.04 : 0.08))) / (reduced ? 0.55 : 0.95)), 3);
      heading.style.opacity = ph;
      heading.style.transform = reduced ? ('translateY(' + (6 * (1 - ph)) + 'px)') : ('scale(' + (0.92 + 0.08 * ph) + ') translateY(' + (10 * (1 - ph)) + 'px)');
    }
    if (lead) {
      var pl = 1 - Math.pow(1 - clamp((t - (T.riseStart + 0.48)) / 0.75), 3);
      lead.style.opacity = pl;
      lead.style.transform = 'translateY(' + (14 * (1 - pl)) + 'px)';
    }
  }


  /* Lightning from the screen edge to each icon's spot, landing exactly when that icon pops. */
  var bcv = null, bctx = null, bW = 0, bH = 0;
  function ensureBoltCanvas() {
    if (bcv) return;
    bcv = document.createElement('canvas');
    bcv.id = 'boltfx'; bcv.setAttribute('aria-hidden', 'true');
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    bW = (stage && stage.clientWidth) || innerWidth; bH = (stage && stage.clientHeight) || innerHeight;
    bcv.width = Math.round(bW * dpr); bcv.height = Math.round(bH * dpr);
    bcv.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:4';
    intro.appendChild(bcv);
    bctx = bcv.getContext('2d'); bctx.scale(dpr, dpr);
  }
  function jag(x1, y1, x2, y2, depth, amp, pts) {
    if (depth === 0) { pts.push([x2, y2]); return; }
    var mx = (x1 + x2) / 2 + (Math.random() * 2 - 1) * amp, my = (y1 + y2) / 2 + (Math.random() * 2 - 1) * amp;
    jag(x1, y1, mx, my, depth - 1, amp / 2, pts); jag(mx, my, x2, y2, depth - 1, amp / 2, pts);
  }
  function strokePts(pts, w, a) {
    bctx.beginPath(); bctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) bctx.lineTo(pts[i][0], pts[i][1]);
    bctx.lineWidth = w; bctx.globalAlpha = a; bctx.stroke();
  }
  function drawBolts(realT) {
    if (qs.has('t') && !bcv) ensureBoltCanvas();
    if (!bcv) ensureBoltCanvas();
    bctx.clearRect(0, 0, bW, bH);
    var zs = T.zoomStart * K;
    if (realT > zs) { if (bcv.parentNode) bcv.style.display = 'none'; return; }
    bctx.lineJoin = 'round'; bctx.lineCap = 'round';
    /* faint edge buzz that fades during the pops */
    var edgeA = Math.max(0, 0.28 - realT * 0.12);
    if (edgeA > 0) {
      bctx.shadowColor = '#5fd3ff'; bctx.shadowBlur = 14; bctx.strokeStyle = '#7fdcff';
      var e = [[4, 4], [bW - 4, 4], [bW - 4, bH - 4], [4, bH - 4], [4, 4]];
      for (var s = 0; s < 4; s++) { var pts = [[e[s][0], e[s][1]]]; jag(e[s][0], e[s][1], e[s + 1][0], e[s + 1][1], 5, 4, pts); strokePts(pts, 1.6, edgeA); }
    }
    for (var i = 0; i < els.length; i++) {
      var pt = popTime[i] * K, d = realT - pt;
      if (d < -BOLT || d > 0.14) continue;
      var cx = pos[i][0] + size / 2, cy = pos[i][1] + size / 2;
      /* start from the nearest edge */
      var dl = cx, dr = bW - cx, dt = cy, db = bH - cy, m = Math.min(dl, dr, dt, db), sx, sy;
      var off = (Math.sin(i * 12.9898) * 0.5) * size;
      if (m === dl) { sx = 0; sy = cy + off; } else if (m === dr) { sx = bW; sy = cy + off; } else if (m === dt) { sx = cx + off; sy = 0; } else { sx = cx + off; sy = bH; }
      if (d < 0) {
        /* bolt travels from the edge to the icon spot */
        var k2 = 1 - (-d / BOLT), ex = sx + (cx - sx) * Math.min(1, k2 * 1.6), ey = sy + (cy - sy) * Math.min(1, k2 * 1.6);
        var len = Math.hypot(ex - sx, ey - sy), pts2 = [[sx, sy]];
        jag(sx, sy, ex, ey, 5, Math.min(26, len * 0.18), pts2);
        bctx.shadowColor = '#5fd3ff'; bctx.shadowBlur = 16;
        bctx.strokeStyle = '#7fdcff'; strokePts(pts2, 4, 0.45);
        bctx.strokeStyle = '#f2fdff'; strokePts(pts2, 1.6, 0.95);
      } else {
        /* impact: flash + sparks around the icon as it pops */
        var f = 1 - d / 0.14;
        bctx.shadowColor = '#5fd3ff'; bctx.shadowBlur = 20; bctx.strokeStyle = '#eafcff';
        for (var n = 0; n < 7; n++) {
          var ang = (n / 7) * Math.PI * 2 + i, r1 = size * 0.42, r2 = r1 + size * (0.18 + 0.25 * (1 - f)) + Math.random() * 6;
          bctx.beginPath(); bctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
          bctx.lineTo(cx + Math.cos(ang) * r2 + (Math.random() - 0.5) * 6, cy + Math.sin(ang) * r2 + (Math.random() - 0.5) * 6);
          bctx.lineWidth = 1.5; bctx.globalAlpha = 0.9 * f; bctx.stroke();
        }
        bctx.globalAlpha = 0.12 * f; bctx.fillStyle = '#bff0ff';
        bctx.beginPath(); bctx.arc(cx, cy, size * 0.62, 0, Math.PI * 2); bctx.fill();
      }
    }
    bctx.globalAlpha = 1; bctx.shadowBlur = 0;
  }

  function frame(now) {
    if (!t0) t0 = now;
    var t = Math.max(0, (now - t0) / 1000);
    render(t);
    drawBolts(t);
    if (analyser) readAnalyser();
    if (t >= T.total * K) finish();
    else raf = requestAnimationFrame(frame);
  }

  document.documentElement.classList.add('intro-playing');
  lockScroll();
  fitOverlay();
  layout();
  addEventListener('resize', function () { layout(); if (qs.has('t')) render(parseFloat(qs.get('t'))); });
  if (window.visualViewport) {
    visualViewport.addEventListener('resize', function () { layout(); });
    visualViewport.addEventListener('scroll', function () { fitOverlay(); });
  }
  window.__render = render;
  window.__layout = layout;
  window.__introTiming = { total: T.total * K, popGap: T.popGap * K, zoomStart: T.zoomStart * K, stingAt: T.stingAt * K, K: K, reduced: reduced };

  if (qs.has('t')) {
    var wq = document.getElementById('welcome'); if (wq && !qs.has('welcome')) wq.style.display = 'none';
    var tq = parseFloat(qs.get('t'));
    render(tq);
    drawBolts(tq);
    if (tq >= T.total * K) finish();
    return;
  }

  addEventListener('pageshow', function (e) {
    if (e.persisted && !forceIntro) { render(T.total * K); finish(); }
  });

  introRan = true;
  mountDebug();
  autoplayPolicy();
  buildPools();
  loadWebBuffers();
  render(0);

  /* ---- Welcome screen: the first tap anywhere starts sound + picture together, from 0 s ---- */
  var welcome = document.getElementById('welcome');
  var begun = false;
  function begin(e) {
    if (begun) return;
    begun = true;
    dbg.gesture = true; dbg.gestureType = (e && e.type) || 'yes';
    setAudioSession();
    var ctx = ensureCtx();
    if (ctx && ctx.state !== 'running') { try { ctx.resume(); } catch (er) { note(er); } }
    /* Inside the gesture, synchronously: zap now, every intro sound scheduled ZAP seconds later. */
    t0 = performance.now() + ZAP * 1000;
    scheduleHtmlFrom(-ZAP);
    playHtml('zap', 0, 0, 1, gen);
    if (welcome) welcome.classList.add('gone');
    startZap();
    raf = requestAnimationFrame(frame);
  }
  if (welcome) {
    welcome.addEventListener('touchend', function (e) { begin(e); }, { passive: true });
    welcome.addEventListener('click', begin);
    intro.addEventListener('click', begin);
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') begin(e);
  });

  /* Electric spark running along the screen edge (~0.7 s), white core + sky-blue glow. */
  function startZap() {
    var cv = document.createElement('canvas');
    cv.id = 'zapfx';
    cv.setAttribute('aria-hidden', 'true');
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var W = (stage && stage.clientWidth) || innerWidth, H = (stage && stage.clientHeight) || innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:5';
    intro.appendChild(cv);
    var c2 = cv.getContext('2d');
    c2.scale(dpr, dpr);
    var ins = 4, per = 2 * (W + H - 4 * ins);
    function ptAt(d) {
      d = ((d % per) + per) % per;
      var w = W - 2 * ins, h = H - 2 * ins;
      if (d < w) return [ins + d, ins, 0, 1];
      d -= w; if (d < h) return [W - ins, ins + d, -1, 0];
      d -= h; if (d < w) return [W - ins - d, H - ins, 0, -1];
      d -= w; return [ins, H - ins - d, 1, 0];
    }
    function bolt(from, len, jit, width, alpha) {
      c2.beginPath();
      for (var s = 0; s <= len; s += 9) {
        var q = ptAt(from + s), j = (Math.random() * 2 - 1) * jit;
        var x = q[0] + q[2] * j, y = q[1] + q[3] * j;
        if (s === 0) c2.moveTo(x, y); else c2.lineTo(x, y);
      }
      c2.lineWidth = width;
      c2.globalAlpha = alpha;
      c2.stroke();
    }
    var startMs = performance.now(), DURMS = ZAP * 1000;
    (function step(now) {
      var k = (now - startMs) / DURMS;
      c2.clearRect(0, 0, W, H);
      if (k >= 1) { try { cv.remove(); } catch (e) {} return; }
      var fade = k < 0.12 ? k / 0.12 : (k > 0.8 ? (1 - k) / 0.2 : 1);
      var flick = 0.65 + Math.random() * 0.35;
      c2.lineJoin = 'round'; c2.lineCap = 'round';
      c2.shadowColor = '#5fd3ff'; c2.strokeStyle = '#7fdcff'; c2.shadowBlur = 22;
      bolt(0, per, 3.5, 2.2, 0.35 * fade * flick);                       /* whole frame buzzing */
      var head = k * per * 1.15;
      c2.shadowBlur = 26; c2.strokeStyle = '#eafcff';
      for (var r2 = 0; r2 < 2; r2++) {                                    /* two bright runners, opposite corners */
        var base = head + r2 * per / 2;
        bolt(base - per * 0.22, per * 0.22, 7, 3.0, 0.95 * fade * flick);
        bolt(base - per * 0.12, per * 0.12, 11, 1.4, 0.8 * fade);
        if (Math.random() < 0.55) {                                       /* small spark branch */
          var q = ptAt(base), L = 10 + Math.random() * 22;
          c2.beginPath(); c2.moveTo(q[0], q[1]);
          c2.lineTo(q[0] + q[2] * L + (Math.random() - 0.5) * 14, q[1] + q[3] * L + (Math.random() - 0.5) * 14);
          c2.lineWidth = 1.2; c2.globalAlpha = 0.9 * fade; c2.stroke();
        }
      }
      c2.globalAlpha = 1;
      requestAnimationFrame(step);
    })(startMs);
  }
})();
