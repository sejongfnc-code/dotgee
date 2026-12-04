(function () {
  var apps = (window.DOTGEE_APPS || []).filter(function (a) { return a.show !== false; }).slice(0, 20);
  var phone = document.getElementById('phone'), intro = document.getElementById('intro'),
      world = document.getElementById('world'), skip = document.getElementById('skip'),
      soundBtn = document.getElementById('sound-btn');
  var rises = [].slice.call(document.querySelectorAll('[data-rise]'));

  /* ~4 seconds total:
     pops 0.10–1.25, short hold, zoom into the camera hole 1.50–2.95,
     pure black 2.95–3.15, text rises 3.15–4.05 */
  var T = {
    popStart: .10, popGap: .042, popDur: .36,
    zoomStart: 1.50, zoomEnd: 2.95,
    veilStart: 2.82, veilEnd: 3.12,
    riseStart: 3.10, riseGap: .18, riseDur: .48,
    stingAt: 3.10,
    total: 5.00
  };

  /* Hole in the 카메라홀터치캡쳐 icon, in fractions of the icon box (measured on the 256 source). */
  var HOLE = { x: 120.5 / 256, y: 82.5 / 256, r: 9.5 / 256 };
  var CENTER_INDEX = 10; /* row 2, col 2 of a 4×5 grid — visual middle */

  var qs;
  try { qs = new URLSearchParams(location.search); }
  catch (e) { qs = { has: function (k) { return (location.search || '').indexOf(k) !== -1; }, get: function () { return null; } }; }
  var reduced = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  var forceIntro = qs.has('intro') && qs.get('intro') !== '0';
  var raf;
  var SEEN_KEY = 'dotgee-intro-seen';
  function alreadySeen() { try { return sessionStorage.getItem(SEEN_KEY) === '1'; } catch (e) { return false; } }
  function markSeen() { try { sessionStorage.setItem(SEEN_KEY, '1'); } catch (e) {} }
  function finish() {
    document.documentElement.classList.add('ended');
    document.documentElement.classList.remove('intro-playing');
    if (raf) cancelAnimationFrame(raf);
    if (!qs.has('t')) markSeen();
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
  /* Play the intro once per tab session when opening the homepage root.
     Do not skip just because the phone asks for reduced motion
     (Samsung 'animation off' / battery saver). Play a gentler cut instead.
     Do not replay after Back (app layer or other pages), a deep-link to an
     app dialog, or a later open in the same session, unless ?intro=1. */
  if (!forceIntro && !qs.has('t') && (navType() === 'back_forward' || hashIsApp() || alreadySeen())) {
    finish();
    return;
  }
  if (reduced) {
    T.popStart = .08; T.popGap = .030; T.popDur = .22;
    T.zoomStart = .90; T.zoomEnd = 1.75;
    T.veilStart = 1.62; T.veilEnd = 1.85;
    T.riseStart = 1.82; T.riseGap = .12; T.riseDur = .36;
    T.stingAt = 1.82; T.total = 2.90;
  }

  function clamp(x) { return Math.max(0, Math.min(1, x)); }
  function easeOutBack(x) { var c1 = 1.32, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); }
  function easeInOutCubic(x) { return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
  function easeInOutQuart(x) { return x < .5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2; }
  function rng(seed) { return function () { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }

  /* Keep 카메라홀터치캡쳐 in the middle cell; other icons stay in list order around it. */
  var ti = 0;
  for (var i = 0; i < apps.length; i++) if (apps[i].id === window.DOTGEE_INTRO_TARGET) ti = i;
  if (apps.length > CENTER_INDEX && ti !== CENTER_INDEX) {
    var swap = apps[CENTER_INDEX]; apps[CENTER_INDEX] = apps[ti]; apps[ti] = swap;
  }
  var target = Math.min(CENTER_INDEX, apps.length - 1);

  /* Slightly random pop order, with a tiny per-icon delay jitter. */
  var r = rng(11), order = apps.map(function (_, i) { return i; });
  for (i = order.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var tmp = order[i]; order[i] = order[j]; order[j] = tmp; }
  var popTime = [];
  order.forEach(function (n, k) { popTime[n] = T.popStart + k * T.popGap + (r() - 0.5) * 0.03; });


  /* --- Sound: on by default. Try autoplay; if the browser blocks it, start on the first gesture, synced to intro time. --- */
  var SOUND_RATES = [0.94,1.00,1.06,0.97,1.03,0.91,1.08,0.99,1.04,0.96,1.02,0.93,1.07,0.98,1.05,0.95,1.01,1.09,0.92,1.00];
  var ASSET_V = '4';
  var soundOn = true, audioCtx = null, masterGain = null, buffers = {}, voices = [], loadPromise = null;
  var WHOOSH_DUR = 1.04;
  var soundArmed = false, unlockEl = null, gestureBound = false;
  /* 1-sample silent WAV — used for muted HTMLMediaElement autoplay / unlock. */
  var SILENT_WAV = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

  function audioSupported() {
    return typeof AudioContext !== 'undefined' || typeof webkitAudioContext !== 'undefined';
  }
  function ctxRunning() { return !!(audioCtx && audioCtx.state === 'running'); }
  function ensureCtx() {
    if (audioCtx) return audioCtx;
    if (!audioSupported()) return null;
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch (e) { return null; }
    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.7;
    masterGain.connect(audioCtx.destination);
    return audioCtx;
  }
  function resumeCtx() {
    var ctx = ensureCtx();
    if (!ctx) return Promise.resolve(false);
    if (ctx.state === 'running') return Promise.resolve(true);
    try {
      var p = ctx.resume();
      if (p && p.then) return p.then(function () { return ctx.state === 'running'; }).catch(function () { return false; });
    } catch (e) {}
    return Promise.resolve(ctx.state === 'running');
  }
  function loadBuffers() {
    if (loadPromise) return loadPromise;
    var ctx = ensureCtx();
    if (!ctx) { loadPromise = Promise.resolve(); return loadPromise; }
    var preferOgg = document.createElement('audio').canPlayType('audio/ogg; codecs="vorbis"') !== '';
    var ext = preferOgg ? 'ogg' : 'mp3';
    function one(name) {
      return fetch('sfx/' + name + '.' + ext + '?v=' + ASSET_V).then(function (r) { return r.arrayBuffer(); })
        .then(function (ab) { return ctx.decodeAudioData(ab.slice(0)); })
        .then(function (buf) { buffers[name] = buf; });
    }
    loadPromise = Promise.all([one('pop'), one('whoosh'), one('tadum')]).catch(function (err) { console.warn('sfx', err); });
    return loadPromise;
  }
  function tryMutedMediaUnlock() {
    try {
      if (!unlockEl) {
        unlockEl = document.createElement('audio');
        unlockEl.preload = 'auto';
        unlockEl.muted = true;
        unlockEl.volume = 0;
        unlockEl.loop = true;
        unlockEl.setAttribute('playsinline', '');
        unlockEl.setAttribute('webkit-playsinline', 'true');
        unlockEl.src = SILENT_WAV;
        unlockEl.style.cssText = 'position:fixed;width:0;height:0;opacity:0;pointer-events:none';
        (document.body || document.documentElement).appendChild(unlockEl);
      }
      var p = unlockEl.play();
      if (p && p.then) {
        return p.then(function () {
          /* Muted autoplay succeeded. Try unmute (may still be blocked), then re-mute the dummy. */
          try { unlockEl.muted = false; unlockEl.volume = 0.01; } catch (e1) {}
          try { unlockEl.muted = true; unlockEl.volume = 0; } catch (e2) {}
          return resumeCtx();
        }).catch(function () { return resumeCtx(); });
      }
    } catch (e) {}
    return resumeCtx();
  }
  function trySilentWebAudioTick() {
    if (!ctxRunning()) return;
    try {
      var buf = audioCtx.createBuffer(1, 1, audioCtx.sampleRate);
      var src = audioCtx.createBufferSource();
      src.buffer = buf;
      src.connect(audioCtx.destination);
      src.start(0);
    } catch (e) {}
  }
  function tryAutoplayPolicy() {
    try {
      if (typeof navigator.getAutoplayPolicy === 'function') {
        var policy = navigator.getAutoplayPolicy('audiocontext');
        if (policy === 'allowed') return resumeCtx();
      }
    } catch (e) {}
    return Promise.resolve(false);
  }
  function armSound() {
    if (!soundOn || !ctxRunning() || !buffers.pop) return false;
    if (document.documentElement.classList.contains('ended')) return false;
    if (qs.has('t')) return false;
    scheduleFrom(currentT());
    soundArmed = true;
    return true;
  }
  function kickSound() {
    if (!soundOn) return Promise.resolve(false);
    return loadBuffers().then(function () {
      return tryAutoplayPolicy().then(function () { return tryMutedMediaUnlock(); }).then(function () {
        trySilentWebAudioTick();
        return resumeCtx();
      }).then(function () { return armSound(); });
    });
  }
  function stopVoices() {
    voices.forEach(function (s) { try { s.stop(); } catch (e) {} });
    voices = [];
  }
  function playBuf(name, when, rate, offset, gainVal) {
    if (!audioCtx || !buffers[name] || !soundOn) return;
    var buf = buffers[name];
    offset = offset || 0;
    if (offset >= buf.duration - 0.02) return;
    if (when < audioCtx.currentTime) {
      offset += audioCtx.currentTime - when;
      when = audioCtx.currentTime;
      if (offset >= buf.duration - 0.02) return;
    }
    var src = audioCtx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate || 1;
    var g = audioCtx.createGain();
    g.gain.value = gainVal == null ? 1 : gainVal;
    src.connect(g); g.connect(masterGain);
    try { src.start(when, offset); } catch (e) { return; }
    voices.push(src);
  }
  function scheduleFrom(t) {
    if (!soundOn || !audioCtx) return;
    stopVoices();
    var now = audioCtx.currentTime;
    order.forEach(function (n, k) {
      var pt = popTime[n];
      if (pt >= t - 0.015) playBuf('pop', now + Math.max(0, pt - t), SOUND_RATES[k], 0, 0.72);
    });
    if (t < T.zoomStart + WHOOSH_DUR) {
      var off = Math.max(0, t - T.zoomStart);
      playBuf('whoosh', now + Math.max(0, T.zoomStart - t), 1, off, 1.05);
    }
    if (t <= T.stingAt) playBuf('tadum', now + Math.max(0, T.stingAt - t), 1, 0, 1.0);
  }
  function setSoundUi() {
    if (!soundBtn) return;
    soundBtn.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
    soundBtn.setAttribute('aria-label', soundOn ? '소리 끄기' : '소리 켜기');
    soundBtn.textContent = soundOn ? '소리 끄기' : '소리 켜기';
  }
  function currentT() {
    if (document.documentElement.classList.contains('ended')) return T.total;
    if (typeof t0 === 'undefined' || t0 == null) return 0;
    return (performance.now() - t0) / 1000;
  }
  function enableSound() {
    soundOn = true; setSoundUi();
    kickSound();
  }
  function disableSound() {
    soundOn = false; setSoundUi();
    stopVoices();
    soundArmed = false;
    try { if (unlockEl) { unlockEl.pause(); } } catch (e) {}
  }
  if (soundBtn) {
    soundBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (soundOn) disableSound(); else enableSound();
    });
  }
  function onFirstGesture() {
    if (!soundOn) return;
    kickSound();
  }
  function bindGestures() {
    if (gestureBound) return;
    gestureBound = true;
    var evs = ['pointerdown','pointerup','touchstart','touchend','mousedown','click','keydown','keyup','scroll','wheel'];
    evs.forEach(function (ev) {
      document.addEventListener(ev, onFirstGesture, { capture: true, passive: true });
    });
  }
  function unbindGestures() {
    /* keep listening: user may turn sound back on, or autoplay may succeed late */
  }
  setSoundUi();
  bindGestures();
  kickSound();
  window.__introSound = function () {
    return {
      soundOn: soundOn,
      ctx: audioCtx ? audioCtx.state : 'none',
      armed: soundArmed,
      seen: alreadySeen(),
      buffers: !!(buffers.pop && buffers.whoosh && buffers.tadum)
    };
  };

  var els = [];
  apps.forEach(function (a) {
    var d = document.createElement('div'); d.className = 'ico';
    var im = new Image();
    im.src = 'img/' + a.id + '.webp?v=' + ASSET_V;
    im.alt = a.name || '';
    im.decoding = 'async';
    d.appendChild(im);
    world.appendChild(d);
    els.push(d);
  });

  var stage = phone || intro;
  var sw, sh, size, pos = [], holeX = 0, holeY = 0, holeR = 1, cover = 1;

  function layout() {
    sw = (stage && stage.clientWidth) || innerWidth; sh = (stage && stage.clientHeight) || innerHeight;
    var cols = 4, rows = 5;
    var padX = Math.max(10, Math.round(sw * 0.028));
    var gapX = Math.max(8, Math.round(sw * 0.022));
    size = Math.floor((sw - 2 * padX - (cols - 1) * gapX) / cols);
    var gw = cols * size + (cols - 1) * gapX;
    var ox = Math.floor((sw - gw) / 2);
    /* Keep cells square, but stretch the row gap so the 4×5 board fills more of the tall screen. */
    var gapY = Math.round(Math.min(size * 0.42, Math.max(gapX, (sh * 0.70 - rows * size) / (rows - 1))));
    var gh = rows * size + (rows - 1) * gapY;
    var oy = Math.floor((sh - gh) / 2);
    if (oy < 48) { gapY = Math.max(gapX, gapY - (48 - oy) * 2 / (rows - 1)); gh = rows * size + (rows - 1) * gapY; oy = Math.floor((sh - gh) / 2); }
    els.forEach(function (d, i) {
      var c = i % cols, rr = Math.floor(i / cols);
      var x = ox + c * (size + gapX), y = oy + rr * (size + gapY);
      d.style.width = d.style.height = size + 'px';
      d.style.left = x + 'px'; d.style.top = y + 'px';
      pos[i] = [x, y];
    });
    var tx = pos[target][0], ty = pos[target][1];
    holeX = tx + HOLE.x * size;
    holeY = ty + HOLE.y * size;
    holeR = HOLE.r * size;
    /* Hole must cover the whole stage (area outside the phone is already black). */
    cover = (Math.hypot(sw, sh) * 0.5 * 1.14) / holeR;
  }

  function render(t) {
    var z = easeInOutCubic(clamp((t - T.zoomStart) / (T.zoomEnd - T.zoomStart)));
    var s = Math.exp(Math.log(cover) * z);
    /* Lock onto the hole quickly (faster than the zoom), then dive in so mid-frames stay centered on the hole. */
    var zf = 1 - Math.pow(1 - z, 2.4);
    var hx = holeX * (1 - zf) + (sw / 2) * zf;
    var hy = holeY * (1 - zf) + (sh / 2) * zf;
    world.style.transform = 'translate(' + (hx - holeX * s) + 'px,' + (hy - holeY * s) + 'px) scale(' + s + ')';
    world.style.filter = 'none';

    els.forEach(function (d, i) {
      var p = clamp((t - popTime[i]) / T.popDur);
      var sc = p > 0 ? (reduced ? (1 - (1 - p) * (1 - p)) : easeOutBack(p)) : 0;
      var o = p > 0 ? Math.min(1, p * 5) : 0;
      if (i !== target) o *= 1 - clamp((t - T.zoomStart) / (reduced ? 0.22 : 0.32));
      d.style.opacity = o;
      d.style.transform = 'scale(' + sc + ')';
      if (z > 0.02 || reduced) d.style.boxShadow = 'none';
    });

    intro.style.opacity = 1 - easeInOutCubic(clamp((t - T.veilStart) / (T.veilEnd - T.veilStart)));

    /* Cinematic ending reveal only — pops/zoom are unchanged. */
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

    if (skip) skip.hidden = t >= T.riseStart;
  }

  document.documentElement.classList.add('intro-playing');
  layout();
  addEventListener('resize', function () { layout(); if (qs.has('t')) render(parseFloat(qs.get('t'))); });
  window.__render = render;
  window.__layout = layout;

  if (qs.has('t')) {
    var tq = parseFloat(qs.get('t'));
    render(tq);
    if (tq >= T.total) finish();
    return;
  }
  function endNow() {
    render(T.total);
    if (soundOn) {
      var ctx = ensureCtx();
      var sting = function () {
        if (!soundOn || !audioCtx) return;
        stopVoices();
        playBuf('tadum', audioCtx.currentTime, 1, 0, 1.0);
      };
      if (ctx && ctx.state === 'running') sting();
      else if (ctx && ctx.resume) {
        try { var rp = ctx.resume(); if (rp && rp.then) rp.then(sting); else sting(); } catch (e) { sting(); }
      }
    }
    finish();
  }
  if (skip) skip.addEventListener('click', endNow);
  addEventListener('pageshow', function (e) {
    if (e.persisted && !forceIntro && !qs.has('t')) endNow();
  });
  var t0;
  function frame(now) {
    if (!t0) t0 = now;
    var t = (now - t0) / 1000;
    render(t);
    if (t >= T.total) finish();
    else raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
})();
