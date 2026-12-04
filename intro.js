(function () {
  var apps = (window.DOTGEE_APPS || []).filter(function (a) { return a.show !== false; }).slice(0, 20);
  var phone = document.getElementById('phone'), intro = document.getElementById('intro'),
      world = document.getElementById('world');
  var rises = [].slice.call(document.querySelectorAll('[data-rise]'));

  /* Icon pops ~20% farther apart so each icon is readable; zoom/text almost unchanged, shifted only to keep the same pause after the last pop. */
  var T = {
    popStart: .10, popGap: .050, popDur: .36,
    zoomStart: 1.65, zoomEnd: 3.10,
    veilStart: 2.97, veilEnd: 3.27,
    riseStart: 3.25, riseGap: .18, riseDur: .48,
    stingAt: 3.25,
    total: 5.15
  };

  /* Whole intro is slowed by K (video, SFX schedule, reduced-motion all use the same ratio). */
  var K = 1.18;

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
  function alreadySeen() { try { return sessionStorage.getItem(SEEN_KEY) === '1'; } catch (e) { return false; } }
  function markSeen() { try { sessionStorage.setItem(SEEN_KEY, '1'); } catch (e) {} }
  function finish() {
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

  var SOUND_RATES = [0.94,1.00,1.06,0.97,1.03,0.91,1.08,0.99,1.04,0.96,1.02,0.93,1.07,0.98,1.05,0.95,1.01,1.09,0.92,1.00];
  var ASSET_V = '8';
  var MIME = { wav: 'audio/wav', m4a: 'audio/mp4', mp3: 'audio/mpeg', ogg: 'audio/ogg', mp4: 'video/mp4' };
  var AUDIO_EXTS = ['wav', 'm4a', 'mp3', 'ogg'];
  var audioCtx = null, masterGain = null, analyser = null, buffers = {}, voices = [], loadPromise = null;
  var WHOOSH_DUR = 1.04;
  var soundArmed = false, unlockEl = null, silentVideo = null;
  var htmlPool = { pop: [], whoosh: [], tadum: [] };
  var videoProto = {};
  var blobUrl = {}; /* name -> preferred object URL */
  var htmlTimers = [], sourcesStarted = 0, usedExt = '';
  var analyserMax = 0;
  var t0 = null, analyserPeak = 0, htmlFallback = false, videoFallback = false, htmlStarted = 0, videoStarted = 0;
  var SILENT_WAV = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
  var dbg = { ctx: 'none', policy: '-', decode: {}, lastError: '', gesture: false, gestureType: '', autoplay: false, ext: '', sourcesStarted: 0, analyser: 0, htmlFallback: false, videoFallback: false, htmlStarted: 0, videoStarted: 0 };
  var unlockedOnce = false;

  function note(err) {
    var msg = (err && err.message) ? err.message : String(err || '');
    dbg.lastError = msg;
    try { console.warn('intro-sfx', msg); } catch (e) {}
  }
  function audioSupported() {
    return typeof AudioContext !== 'undefined' || typeof webkitAudioContext !== 'undefined';
  }
  function ctxRunning() { return !!(audioCtx && audioCtx.state === 'running'); }
  function buffersReady() { return !!(buffers.pop && buffers.whoosh && buffers.tadum); }
  function setAudioSession() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
  }
  function setupGraph(ctx) {
    masterGain = ctx.createGain();
    masterGain.gain.value = 1;
    analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    masterGain.connect(analyser);
    analyser.connect(ctx.destination);
    ctx.addEventListener('statechange', function () { dbg.ctx = audioCtx ? audioCtx.state : 'none'; });
    dbg.ctx = ctx.state;
  }
  function ensureCtx(forceNew) {
    if (forceNew && audioCtx) {
      try { audioCtx.close(); } catch (e) {}
      audioCtx = null; masterGain = null; analyser = null; buffers = {}; loadPromise = null;
    }
    if (audioCtx) return audioCtx;
    if (!audioSupported()) return null;
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 44100 }); }
    catch (e1) {
      try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }
      catch (e2) { note(e2); return null; }
    }
    setupGraph(audioCtx);
    return audioCtx;
  }
  function resumeCtx() {
    var ctx = ensureCtx();
    if (!ctx) return Promise.resolve(false);
    if (ctx.state === 'running') return Promise.resolve(true);
    try {
      var p = ctx.resume();
      if (p && p.then) return p.then(function () { dbg.ctx = ctx.state; return ctx.state === 'running'; }).catch(function (e) { note(e); return false; });
    } catch (e) { note(e); }
    return Promise.resolve(ctx.state === 'running');
  }
  function decodeAb(ctx, ab) {
    return new Promise(function (resolve, reject) {
      var settled = false;
      function ok(buf) { if (!settled) { settled = true; resolve(buf); } }
      function fail(err) { if (!settled) { settled = true; reject(err || new Error('decode')); } }
      try {
        var p = ctx.decodeAudioData(ab.slice(0), ok, fail);
        if (p && p.then) p.then(ok, fail);
      } catch (e) { fail(e); }
    });
  }
  function fetchRaw(url, type) {
    return fetch(url, { cache: 'reload' }).then(function (res) {
      if (!res.ok) throw new Error(url + ' HTTP ' + res.status);
      return res.arrayBuffer().then(function (ab) {
        if (!ab || ab.byteLength < 64) throw new Error(url + ' empty');
        var blob = new Blob([ab], { type: type || res.headers.get('content-type') || 'application/octet-stream' });
        return { ab: ab, url: URL.createObjectURL(blob), type: blob.type, bytes: ab.byteLength };
      });
    });
  }
  function loadOneAsset(name) {
    dbg.decode[name] = 'loading';
    function tryExt(idx) {
      if (idx >= AUDIO_EXTS.length) { dbg.decode[name] = 'fail'; throw new Error(name + ' all formats failed'); }
      var ext = AUDIO_EXTS[idx];
      var url = 'sfx/' + name + '.' + ext + '?v=' + ASSET_V;
      return fetchRaw(url, MIME[ext]).then(function (got) {
        usedExt = usedExt || ext;
        dbg.ext = usedExt;
        if (!blobUrl[name]) blobUrl[name] = got.url;
        var ctx = ensureCtx();
        if (!ctx) { dbg.decode[name] = ext + ' file'; return; }
        return decodeAb(ctx, got.ab).then(function (buf) {
          buffers[name] = buf;
          dbg.decode[name] = ext + ' ok';
          if (name === 'whoosh' && buf && buf.duration) WHOOSH_DUR = buf.duration;
        }).catch(function () {
          /* file fetched; try next ext for decode */
          return tryExt(idx + 1).catch(function () { dbg.decode[name] = ext + ' file, decode fail'; });
        });
      }).catch(function () { return tryExt(idx + 1); });
    }
    return tryExt(0);
  }
  function makeMedia(tag, src, mime) {
    var el = document.createElement(tag);
    el.preload = 'auto';
    el.setAttribute('playsinline', '');
    el.setAttribute('webkit-playsinline', 'true');
    el.setAttribute('x-webkit-airplay', 'deny');
    el.controls = false;
    if (src) {
      if (mime) {
        var s = document.createElement('source');
        s.src = src; s.type = mime;
        el.appendChild(s);
        el.src = src;
      } else el.src = src;
    }
    try { el.load(); } catch (e) {}
    return el;
  }
  function preloadHtmlAndVideo() {
    ['pop', 'whoosh', 'tadum'].forEach(function (name) {
      var src = blobUrl[name] || ('sfx/' + name + '.m4a?v=' + ASSET_V);
      var mime = blobUrl[name] ? (src.indexOf('blob:') === 0 ? MIME.m4a : MIME.m4a) : MIME.m4a;
      /* Prefer already-fetched blob (correct MIME). Pre-build a pool so clones are not needed mid-gesture. */
      var n = name === 'pop' ? 8 : 2;
      for (var i = 0; i < n; i++) {
        var a = makeMedia('audio', src, blobUrl[name] ? MIME[usedExt] || MIME.m4a : MIME.m4a);
        a.muted = false; a.volume = 1;
        htmlPool[name].push(a);
      }
      var vsrc = 'sfx/' + name + '.mp4?v=' + ASSET_V;
      videoProto[name] = makeMedia('video', vsrc, MIME.mp4);
      videoProto[name].setAttribute('muted', '');
      videoProto[name].muted = true;
      videoProto[name].playsInline = true;
      videoProto[name].style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:-2px;top:-2px';
      (document.body || document.documentElement).appendChild(videoProto[name]);
    });
  }
  function refreshPoolSrc() {
    ['pop', 'whoosh', 'tadum'].forEach(function (name) {
      if (!blobUrl[name]) return;
      htmlPool[name].forEach(function (a) {
        try { a.src = blobUrl[name]; a.load(); } catch (e) {}
      });
    });
  }
  function loadBuffers() {
    if (loadPromise) return loadPromise;
    preloadHtmlAndVideo();
    loadPromise = Promise.all([loadOneAsset('pop'), loadOneAsset('whoosh'), loadOneAsset('tadum')]).then(function () {
      refreshPoolSrc();
    });
    return loadPromise;
  }
  function ensureUnlockEl() {
    if (unlockEl) return unlockEl;
    unlockEl = makeMedia('audio', SILENT_WAV, 'audio/wav');
    unlockEl.loop = true;
    unlockEl.volume = 0.01;
    unlockEl.style.cssText = 'position:fixed;width:0;height:0;opacity:0;pointer-events:none';
    (document.body || document.documentElement).appendChild(unlockEl);
    return unlockEl;
  }
  function ensureSilentVideo() {
    if (silentVideo) return silentVideo;
    silentVideo = makeMedia('video', 'sfx/silent.mp4?v=' + ASSET_V, MIME.mp4);
    silentVideo.muted = true;
    silentVideo.defaultMuted = true;
    silentVideo.setAttribute('muted', '');
    silentVideo.setAttribute('autoplay', '');
    silentVideo.autoplay = true;
    silentVideo.loop = true;
    silentVideo.playsInline = true;
    silentVideo.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:-2px;top:-2px';
    (document.body || document.documentElement).appendChild(silentVideo);
    return silentVideo;
  }
  var probe = 'pending';
  function tickSilent() {
    try {
      var v = ensureSilentVideo();
      /* 1) Probe: unmuted autoplay of a clip that has an audio track. Allowed only if the browser lets this site autoplay with sound (installed PWA / prior activation). */
      v.muted = false; v.defaultMuted = false; v.removeAttribute('muted'); v.volume = 0.01;
      var p = v.play();
      if (p && p.then) p.then(function () { probe = 'allowed'; dbg.probe = probe; armSound(); }).catch(function (err) {
        probe = 'blocked'; dbg.probe = probe; note(err);
        /* 2) Fall back to muted autoplay (always allowed) so a later gesture can unmute it. */
        try { v.muted = true; v.setAttribute('muted', ''); v.play(); } catch (e2) {}
      });
    } catch (e) { note(e); }
  }
  var standalone = false;
  try { standalone = !!((window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone); } catch (e) {}
  dbg.pwa = standalone ? 'standalone' : 'browser';
  /* Must run synchronously inside a user-gesture handler. */
  function unlockInGesture() {
    setAudioSession();
    var created = false;
    if (!audioCtx || audioCtx.state === 'closed' || audioCtx.state === 'interrupted') {
      ensureCtx(!!(audioCtx && audioCtx.state === 'closed'));
      created = true;
    } else {
      ensureCtx();
    }
    if (audioCtx && audioCtx.state !== 'running') {
      try { audioCtx.resume(); } catch (e) { note(e); }
    }
    /* Official Chrome path: start() on a node during a gesture can resume a suspended context. */
    if (audioCtx) {
      try {
        var buf = audioCtx.createBuffer(1, Math.max(1, Math.floor((audioCtx.sampleRate || 44100) * 0.05)), audioCtx.sampleRate || 44100);
        var src = audioCtx.createBufferSource();
        src.buffer = buf;
        var g = audioCtx.createGain();
        g.gain.value = 0.0001;
        src.connect(g); g.connect(audioCtx.destination);
        src.start(0);
      } catch (e4) { note(e4); }
    }
    try {
      var el = ensureUnlockEl();
      el.muted = false;
      el.volume = 0.01;
      var p = el.play();
      if (p && p.then) p.catch(function (err) { note(err); });
    } catch (e1) { note(e1); }
    try {
      var sv = ensureSilentVideo();
      sv.muted = false;
      sv.volume = 0.01;
      var pv = sv.play();
      if (pv && pv.then) pv.catch(function () {
        try { sv.muted = true; sv.play(); } catch (e3) {}
      });
    } catch (e2) { note(e2); }
    dbg.ctx = audioCtx ? audioCtx.state : 'none';
    unlockedOnce = true;
    return ctxRunning();
  }
  function autoplayPolicy() {
    var policy = '-';
    try {
      if (typeof navigator.getAutoplayPolicy === 'function') {
        policy = navigator.getAutoplayPolicy('audiocontext') || navigator.getAutoplayPolicy('mediaelement') || '-';
      }
    } catch (e) {}
    dbg.policy = String(policy);
    return policy;
  }
  function readAnalyser() {
    if (!analyser) return 0;
    try {
      var arr = new Uint8Array(analyser.fftSize);
      analyser.getByteTimeDomainData(arr);
      var peak = 0;
      for (var i = 0; i < arr.length; i++) {
        var d = Math.abs(arr[i] - 128);
        if (d > peak) peak = d;
      }
      analyserPeak = peak / 128;
      if (analyserPeak > analyserMax) analyserMax = analyserPeak;
      dbg.analyser = Math.round(analyserPeak * 1000) / 1000;
      return analyserPeak;
    } catch (e) { return 0; }
  }
  function stopVoices() {
    voices.forEach(function (s) { try { s.stop(); } catch (e) {} });
    voices = [];
    htmlTimers.forEach(function (id) { clearTimeout(id); });
    htmlTimers = [];
    ['pop', 'whoosh', 'tadum'].forEach(function (name) {
      (htmlPool[name] || []).forEach(function (a) { try { a.pause(); a.currentTime = 0; } catch (e) {} });
      if (videoProto[name]) { try { videoProto[name].pause(); videoProto[name].currentTime = 0; } catch (e) {} }
    });
  }
  function playBuf(name, when, rate, offset, gainVal) {
    if (!audioCtx || !buffers[name]) return false;
    var buf = buffers[name];
    offset = offset || 0;
    if (offset >= buf.duration - 0.02) return false;
    if (when < audioCtx.currentTime) {
      offset += audioCtx.currentTime - when;
      when = audioCtx.currentTime;
      if (offset >= buf.duration - 0.02) return false;
    }
    var src = audioCtx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate || 1;
    var g = audioCtx.createGain();
    g.gain.value = gainVal == null ? 1 : gainVal;
    src.connect(g); g.connect(masterGain);
    try { src.start(when, offset); } catch (e) { note(e); return false; }
    voices.push(src);
    sourcesStarted += 1;
    dbg.sourcesStarted = sourcesStarted;
    return true;
  }
  var poolIdx = { pop: 0, whoosh: 0, tadum: 0 };
  function nextPool(name) {
    var arr = htmlPool[name] || [];
    if (!arr.length) return null;
    var el = arr[poolIdx[name] % arr.length];
    poolIdx[name] += 1;
    return el;
  }
  function hookElement(el) {
    if (!el || el._hooked || !ctxRunning()) return;
    try {
      var src = audioCtx.createMediaElementSource(el);
      src.connect(masterGain);
      el._hooked = true;
    } catch (e) { /* already connected or not allowed */ }
  }
  function playHtmlEl(name, delay, offset) {
    var a = nextPool(name);
    if (!a) return;
    function go() {
      try {
        a.muted = false;
        a.volume = 1;
        hookElement(a);
        if (offset) {
          try { a.currentTime = offset; } catch (e0) {}
        }
        var p = a.play();
        if (p && p.then) p.then(function () {
          htmlFallback = true; htmlStarted += 1;
          dbg.htmlFallback = true; dbg.htmlStarted = htmlStarted;
        }).catch(function (err) {
          note('html ' + name + ': ' + (err && err.message || err));
          playVideoEl(name, 0, offset);
        });
      } catch (e) { note(e); playVideoEl(name, 0, offset); }
    }
    if (delay <= 0.02) go();
    else htmlTimers.push(setTimeout(go, delay * 1000));
  }
  function playVideoEl(name, delay, offset) {
    var proto = videoProto[name];
    if (!proto) return;
    var v = proto.cloneNode(true);
    v.muted = false;
    v.volume = 1;
    v.playsInline = true;
    v.style.cssText = proto.style.cssText;
    (document.body || document.documentElement).appendChild(v);
    function go() {
      try {
        if (offset) { try { v.currentTime = offset; } catch (e0) {} }
        var p = v.play();
        if (p && p.then) p.then(function () {
          videoFallback = true; videoStarted += 1;
          dbg.videoFallback = true; dbg.videoStarted = videoStarted;
        }).catch(function (err) { note('video ' + name + ': ' + (err && err.message || err)); });
      } catch (e) { note(e); }
    }
    if (delay <= 0.02) go();
    else htmlTimers.push(setTimeout(go, delay * 1000));
  }
  function scheduleMediaFrom(t, useVideo) {
    var play = useVideo ? playVideoEl : playHtmlEl;
    order.forEach(function (idx) {
      var pt = popTime[idx] * K;
      if (pt >= t - 0.015) play('pop', Math.max(0, pt - t), 0);
    });
    if (t < T.zoomStart * K + WHOOSH_DUR) play('whoosh', Math.max(0, T.zoomStart * K - t), Math.max(0, t - T.zoomStart * K));
    if (t <= T.stingAt * K) play('tadum', Math.max(0, T.stingAt * K - t), 0);
  }
  function scheduleWebFrom(t) {
    if (!audioCtx || !buffersReady()) return 0;
    var now = audioCtx.currentTime;
    var n = 0;
    order.forEach(function (idx, k) {
      var pt = popTime[idx] * K;
      if (pt >= t - 0.015) { if (playBuf('pop', now + Math.max(0, pt - t), SOUND_RATES[k], 0, 1)) n++; }
    });
    if (t < T.zoomStart * K + WHOOSH_DUR) {
      var off = Math.max(0, t - T.zoomStart * K);
      if (playBuf('whoosh', now + Math.max(0, T.zoomStart * K - t), 1, off, 1)) n++;
    }
    if (t <= T.stingAt * K) {
      if (playBuf('tadum', now + Math.max(0, T.stingAt * K - t), 1, 0, 1)) n++;
    }
    return n;
  }
  function scheduleFrom(t) {
    if (document.documentElement.classList.contains('ended')) return false;
    if (qs.has('t')) return false;
    stopVoices();
    analyserMax = 0;
    var n = 0;
    /* Prefer Web Audio when we can start nodes (Chrome: start() during a gesture can resume a suspended context). */
    if (audioCtx && buffersReady()) n = scheduleWebFrom(t);
    if (n > 0) soundArmed = true;
    else {
      scheduleMediaFrom(t, false);
      htmlFallback = true;
      dbg.htmlFallback = true;
      soundArmed = true;
    }
    htmlTimers.push(setTimeout(function () {
      readAnalyser();
      if (analyserMax < 0.02 && htmlStarted === 0 && !(sourcesStarted > 0 && ctxRunning())) {
        scheduleMediaFrom(currentT(), false);
        htmlTimers.push(setTimeout(function () {
          if (htmlStarted === 0 && videoStarted === 0) scheduleMediaFrom(currentT(), true);
        }, 160));
      }
    }, 180));
    return true;
  }
  function armSound() {
    if (document.documentElement.classList.contains('ended') || qs.has('t')) return false;
    return scheduleFrom(currentT());
  }
  function currentT() {
    if (document.documentElement.classList.contains('ended')) return T.total * K;
    if (t0 == null) return 0;
    return (performance.now() - t0) / 1000;
  }

  function onUnlockGesture(e) {
    if (document.documentElement.classList.contains('ended')) return;
    dbg.gesture = true;
    dbg.gestureType = (e && e.type) || 'yes';
    unlockInGesture();
    if (buffersReady() || (htmlPool.pop && htmlPool.pop.length)) armSound();
    else loadBuffers().then(function () { resumeCtx().then(function () { armSound(); }); });
    /* Re-resume after the async resume() settles, still usually within sticky activation. */
    resumeCtx().then(function (ok) {
      if (ok && !soundArmed && !htmlStarted) armSound();
      if (ok && sourcesStarted === 0 && buffersReady() && htmlStarted === 0) scheduleWebFrom(currentT());
    });
  }
  function bindUnlockGestures() {
    /* Samsung Internet treats touchend/click/keydown as user gestures; Chrome also pointerup.
       scroll/wheel/visibilitychange are best-effort (often not a trusted activation). */
    ['pointerup', 'pointerdown', 'touchend', 'touchstart', 'click', 'mousedown', 'keydown', 'scroll', 'wheel', 'touchmove'].forEach(function (ev) {
      document.addEventListener(ev, onUnlockGesture, { capture: true, passive: true });
    });
    function onMaybeResume(e) {
      if (document.documentElement.classList.contains('ended')) return;
      if (audioCtx && audioCtx.state !== 'running') {
        try { audioCtx.resume(); } catch (err) {}
      }
      /* pageshow/focus/visibility are not trusted gestures; only retry if a real gesture already unlocked audio. */
      if (unlockedOnce) onUnlockGesture(e);
    }
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) onMaybeResume({ type: 'visibilitychange' });
    });
    window.addEventListener('pageshow', function () { onMaybeResume({ type: 'pageshow' }); });
    window.addEventListener('focus', function () { onMaybeResume({ type: 'focus' }); });
  }

  function fitOverlay() {
    if (!intro || phone) return;
    var vv = window.visualViewport;
    var w = (vv && vv.width) || window.innerWidth;
    var h = (vv && vv.height) || window.innerHeight;
    intro.style.width = w + 'px';
    intro.style.height = h + 'px';
    intro.style.left = ((vv && vv.offsetLeft) || 0) + 'px';
    intro.style.top = ((vv && vv.offsetTop) || 0) + 'px';
  }
  function lockScroll() {
    try {
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
    } catch (e) {}
  }
  function unlockScroll() {
    try {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
    } catch (e) {}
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
      autoplayPolicy();
      readAnalyser();
      dbg.ctx = audioCtx ? audioCtx.state : 'none';
      var dec = [];
      ['pop', 'whoosh', 'tadum'].forEach(function (n) { dec.push(n + ':' + (dbg.decode[n] || '-')); });
      el.textContent = [
        'ctx ' + dbg.ctx,
        'mode ' + dbg.pwa + ' probe ' + (dbg.probe || probe),
        'policy ' + dbg.policy,
        'decode ' + dec.join(' '),
        'ext ' + (dbg.ext || usedExt || '-'),
        'gesture ' + (dbg.gesture ? (dbg.gestureType || 'yes') : 'no'),
        'autoplay ' + (dbg.autoplay ? 'yes' : 'no'),
        'webStart ' + dbg.sourcesStarted,
        'htmlStart ' + dbg.htmlStarted,
        'videoStart ' + dbg.videoStarted,
        'analyser ' + dbg.analyser,
        'err ' + (dbg.lastError || '-')
      ].join('\n');
      if (document.getElementById('intro-debug')) requestAnimationFrame(tick);
    }
    tick();
  }

  autoplayPolicy();
  window.__introSound = function () {
    readAnalyser();
    return {
      soundOn: true,
      ctx: audioCtx ? audioCtx.state : 'none',
      armed: soundArmed,
      started: t0 != null,
      sourcesStarted: sourcesStarted,
      htmlStarted: htmlStarted,
      videoStarted: videoStarted,
      analyser: analyserPeak,
      ext: usedExt,
      htmlFallback: htmlFallback,
      videoFallback: videoFallback,
      seen: alreadySeen(),
      buffers: buffersReady(),
      decode: dbg.decode,
      lastError: dbg.lastError,
      gesture: dbg.gesture,
      probe: probe,
      pwa: dbg.pwa,
      total: T.total * K,
      popGap: T.popGap * K,
      K: K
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
    if (!phone) fitOverlay();
    sw = (stage && stage.clientWidth) || innerWidth; sh = (stage && stage.clientHeight) || innerHeight;
    var cols = 4, rows = 5;
    var padX = Math.max(10, Math.round(sw * 0.028));
    var gapX = Math.max(8, Math.round(sw * 0.022));
    size = Math.floor((sw - 2 * padX - (cols - 1) * gapX) / cols);
    var gw = cols * size + (cols - 1) * gapX;
    var ox = Math.floor((sw - gw) / 2);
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
    if (debugOn) readAnalyser();
  }

  function frame(now) {
    if (!t0) t0 = now;
    var t = (now - t0) / 1000;
    render(t);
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
    var tq = parseFloat(qs.get('t'));
    render(tq);
    if (tq >= T.total * K) finish();
    return;
  }

  addEventListener('pageshow', function (e) {
    if (e.persisted && !forceIntro && !qs.has('t')) { render(T.total * K); finish(); }
  });

  mountDebug();
  bindUnlockGestures();
  tickSilent();
  loadBuffers().then(function () {
    resumeCtx().then(function (ok) {
      if (ok && ctxRunning()) {
        dbg.autoplay = true;
        armSound();
      } else {
        /* Autoplay blocked: still try muted-to-audible media; HTML play() may reject until a gesture. */
        armSound();
      }
    });
  });
  raf = requestAnimationFrame(frame);
})();
