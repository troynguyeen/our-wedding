/* =============================================================
   Thành & Trinh — invitation runtime
   Vanilla ES2019, no dependencies.
   ============================================================= */
(function () {
  'use strict';

  var CFG   = window.WEDDING || {};
  var $     = function (s, r) { return (r || document).querySelector(s); };
  var $$    = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var REDUCE = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------------------------------------------------
     1 ▸ The deck — pages 1-8, advanced by tapping the screen.
         Each page cross-fades into the next; page 6 moves on by
         itself once the film has played out.
     --------------------------------------------------------- */
  var ROOT    = document.documentElement;
  var deck    = $('#deck');
  var scenes  = $$('.scene', deck);
  var LAST    = scenes.length;
  var bar     = $('#progress-bar');
  var cueText = $('#cue-text');
  var at      = 0;          // 1-based page; 0 = nothing shown yet
  var busy    = false;      // ignore taps while a turn is still playing out
  // how long a turn holds off the next tap, per kind of turn (see show)
  var HOLD    = REDUCE ? { fade: 20, freeze: 20, gate: 20 }
                       : { fade: 1100, freeze: 1500, gate: 2000 };

  var CUE = { 1: 'tap to open', 6: 'tap to skip', 8: 'tap for the details' };

  function show(n) {
    if (n > LAST) { finishDeck(); return; }
    if (n < 1 || n === at) return;
    var from = at;

    // How this turn is staged:
    //   fade   — the next page drifts in over the last one, which holds
    //            still underneath until it is covered (every turn not
    //            listed below; CSS: .scene / .stage)
    //   freeze — 1→2, 2→3 and 3→4: the next page begins on the very frame
    //            the last one ended on (one envelope travels through all
    //            four pages), so it is swapped in with no fade at all and
    //            simply moves on from there — a cross-fade would make the
    //            envelope blink out and back, or ghost two of them
    //   gate   — 4→5: the sealed letter opens like a folded card
    // Going back is always a fade: the special turns only run forwards.
    var mode = 'fade';
    if (!REDUCE) {
      if (n === from + 1 && from >= 1 && from <= 3) mode = 'freeze';
      else if (from === 4 && n === 5) mode = 'gate';
    }

    var swapped = [];
    if (mode !== 'fade') {
      if (scenes[from - 1]) swapped.push(scenes[from - 1]);
      swapped.push(scenes[n - 1]);
      var how = mode === 'freeze' ? 'freeze' : 'snap';
      swapped.forEach(function (s) { s.classList.add(how); });
      if (mode === 'gate') gateOpen(scenes[from - 1]);
    }

    at = n;
    for (var i = 0; i < scenes.length; i++) scenes[i].classList.toggle('is-live', i === n - 1);
    if (swapped.length) requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        swapped.forEach(function (s) { s.classList.remove('freeze', 'snap'); });
      });
    });

    ROOT.setAttribute('data-at', String(n));
    if (bar) bar.style.width = (n / LAST * 100) + '%';
    if (cueText) cueText.textContent = CUE[n] || 'tap to continue';
    // the film has its own soundtrack — the two must never talk over each other
    if (n === 6) { music.hush(true); video.enter(); }
    else         { video.leave();    music.hush(false); }
    if (n === 7) music.wantPlay();
    if (n === 2) {
      // still inside the tap that turned the page: the one moment a phone
      // lets us wake the audio the scratch will need
      sfx.prime();
      if (scratch) window.setTimeout(scratch.remeasure, 40);
    }
    preload(n + 1);
    paintBack();
    busy = true;
    window.setTimeout(function () { busy = false; }, HOLD[mode]);
  }

  /* 4 → 5: the sealed letter is copied into two leaves that swing open from
     the centre seam like the covers of a folded card; page 5 is already
     lying underneath them. Styles: .gate in scenes.css. */
  function gateOpen(page) {
    if (!page || !deck) return;
    var gate = document.createElement('div');
    gate.className = 'gate';
    gate.setAttribute('aria-hidden', 'true');
    ['l', 'r'].forEach(function (side) {
      var leaf = document.createElement('div');
      leaf.className = 'gate__leaf gate__leaf--' + side;
      var copy = page.cloneNode(true);       // its images are already decoded
      copy.removeAttribute('aria-label');
      copy.classList.remove('snap', 'freeze');
      copy.classList.add('is-live');         // inserted live: lands on its final frame
      leaf.appendChild(copy);
      var shade = document.createElement('i');
      shade.className = 'gate__shade';
      leaf.appendChild(shade);
      gate.appendChild(leaf);
    });
    deck.appendChild(gate);
    void gate.offsetWidth;
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { gate.classList.add('go'); });
    });
    window.setTimeout(function () {
      if (gate.parentNode) gate.parentNode.removeChild(gate);
    }, 2400);
  }

  var gateTries = 0;
  function next() {
    if (busy) return;
    // page 2 asks to be scratched first — but never trap a guest there
    if (at === 2 && scratch && !scratch.done) {
      if (++gateTries >= 3) { scratch.reveal(); return; }
      var hint = $('#scratch');
      if (hint) { hint.classList.remove('nudge'); void hint.offsetWidth; hint.classList.add('nudge'); }
      return;
    }
    show(at + 1);
  }
  function prev() { if (!busy && at > 1) show(at - 1); }

  /* Pages 3-8 ship as placeholders (data-src / data-srcset). A page's images
     are only requested when the guest is one page away, so a phone on a slow
     connection never downloads the whole film-and-artwork set up front. */
  function hydrate(n) {
    var s = scenes[n - 1];
    if (!s) return;
    $$('img[data-src]', s).forEach(function (im) {
      if (im.dataset.srcset) im.setAttribute('srcset', im.dataset.srcset);
      im.setAttribute('src', im.dataset.src);
      im.removeAttribute('data-src');
      im.removeAttribute('data-srcset');
    });
  }
  function preload(n) {
    hydrate(n);
    var s = scenes[n - 1];
    if (!s) return;
    $$('img', s).forEach(function (im) {
      im.setAttribute('fetchpriority', 'high');
      if (!im.complete && im.decode) im.decode().catch(function () {});
    });
  }

  // scroll without the page-wide smooth scrolling: a jump between pages
  // should land, not glide
  function jumpTo(y) {
    var was = ROOT.style.scrollBehavior;
    ROOT.style.scrollBehavior = 'auto';
    window.scrollTo(0, y);
    ROOT.style.scrollBehavior = was;
  }

  var standDown = 0;
  function finishDeck() {
    video.leave();
    ROOT.classList.remove('deck-on');
    ROOT.classList.add('deck-done');
    ROOT.removeAttribute('data-at');
    jumpTo(0);
    startReveals();
    document.dispatchEvent(new Event('deckdone'));
    paintBack();
    // let the deck fade out, then stand it down completely
    window.clearTimeout(standDown);
    standDown = window.setTimeout(function () {
      for (var i = 0; i < scenes.length; i++) scenes[i].classList.remove('is-live');
      at = 0;
    }, REDUCE ? 20 : 1200);
  }

  // back from H1: the deck comes back on its last page
  function reopenDeck() {
    window.clearTimeout(standDown);
    for (var i = 0; i < scenes.length; i++) scenes[i].classList.remove('is-live');
    at = 0;
    ROOT.classList.remove('deck-done');
    ROOT.classList.add('deck-on');
    jumpTo(0);
    show(LAST);
  }

  /* --- the back button (top-left) ---------------------------
     One step back from wherever the guest is: a deck page → the page
     before it, H1 → the last deck page, H2 → H1, the page-8 pop-up →
     closed. Hidden on page 1, where there is nothing behind. */
  var backBtn = $('#back');
  function paintBack() {
    if (!backBtn) return;
    var on = ROOT.classList.contains('deck-on') ? at > 1 : true;
    backBtn.classList.toggle('is-on', on);
  }
  function goBack() {
    if (pop.isOpen()) { pop.close(); return; }
    if (details.isOpen()) { details.close(); return; }
    if (ROOT.classList.contains('deck-done')) { reopenDeck(); return; }
    prev();
  }
  if (backBtn) backBtn.addEventListener('click', function (e) { e.stopPropagation(); goBack(); });

  /* --- tap / swipe ----------------------------------------- */
  var INTERACTIVE = 'button, a, input, select, textarea, label, canvas, .modal, .pop';
  var down = null, slid = 0;

  if (deck) {
    deck.addEventListener('pointerdown', function (e) {
      down = { x: e.clientX, y: e.clientY, t: Date.now() }; slid = 0;
    });
    deck.addEventListener('pointermove', function (e) {
      if (down) slid = Math.max(slid, Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y));
    });
    deck.addEventListener('pointercancel', function () { down = null; });
    deck.addEventListener('pointerup', function (e) {
      if (!down) return;
      var dx = e.clientX - down.x, dy = e.clientY - down.y, dt = Date.now() - down.t;
      down = null;
      if (e.target.closest && e.target.closest(INTERACTIVE)) return;

      if (Math.abs(dy) > 56 && Math.abs(dy) > Math.abs(dx) * 1.3) { dy < 0 ? next() : prev(); return; }
      if (slid < 14 && dt < 800) next();
    });
  }

  document.addEventListener('keydown', function (e) {
    if (!ROOT.classList.contains('deck-on') || pop.isOpen()) return;
    var t = e.target;
    // typing in a field owns every key; a focused button or link only owns
    // the keys that press it — the arrows still turn the page
    if (t && t.closest && t.closest('input, select, textarea')) return;
    var pressKey = e.key === ' ' || e.key === 'Enter';
    if (pressKey && t && t.closest && t.closest('button, a')) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || pressKey) {
      e.preventDefault(); next();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault(); prev();
    }
  });

  /* ---------------------------------------------------------
     2 ▸ Reveal-on-scroll for the long sections.
         Held back until the deck is done, otherwise H1 would
         animate itself away behind the deck.
     --------------------------------------------------------- */
  var revealIO = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (e.isIntersecting) { e.target.classList.add('is-in'); revealIO.unobserve(e.target); }
    });
  }, { threshold: 0.15, rootMargin: '0px 0px -6% 0px' });
  var revealsOn = false;
  function startReveals() {
    if (revealsOn) return;
    revealsOn = true;
    $$('.sect .anim').forEach(function (el) { revealIO.observe(el); });
  }

  /* ---------------------------------------------------------
     3a ▸ Scratch sound — paper under a coin, only while the
          finger is actually moving.
          Web Audio rather than <audio>: iOS ignores
          HTMLMediaElement.volume, and pausing an element mid-wave
          clicks, while a GainNode fades in and out cleanly.
          Any failure is swallowed — the scratch must never depend
          on the sound.
     --------------------------------------------------------- */
  var sfx = (function () {
    var AC  = window.AudioContext || window.webkitAudioContext;
    var SRC = ('SCRATCH_SFX' in CFG) ? CFG.SCRATCH_SFX : 'assets/audio/sfx-scratch.m4a';
    var VOL = CFG.SCRATCH_SFX_VOLUME || 0.6;
    var NONE = function () {};
    if (!AC || !SRC) return { prime: NONE, start: NONE, stop: NONE };

    var ctx = null, buffer = null, decoding = null, source = null, gain = null;
    var wanted = false, dead = false;
    // the bytes are tiny (35 KB): fetch them now, decode once there is a context
    var bytes = fetch(SRC).then(function (r) { return r.ok ? r.arrayBuffer() : null; })
                          .catch(function () { return null; });

    function ensureCtx() {
      if (ctx || dead) return;
      try { ctx = new AC(); } catch (e) { dead = true; }
    }
    function wake() {
      if (ctx && ctx.state === 'suspended') {
        var p = ctx.resume(); if (p && p.catch) p.catch(NONE);
      }
    }
    function decode() {
      if (buffer || !ctx) return Promise.resolve();
      if (!decoding) {
        decoding = bytes.then(function (b) {
          if (!b) return null;
          // older Safari only knows the callback form of decodeAudioData
          return new Promise(function (done) {
            try {
              var p = ctx.decodeAudioData(b, done, function () { done(null); });
              if (p && p.then) p.then(done, function () { done(null); });
            } catch (e) { done(null); }
          });
        }).then(function (buf) { buffer = buf || null; });
      }
      return decoding;
    }
    function play() {
      if (dead || source || !ctx || !buffer) return;
      gain = ctx.createGain();
      gain.connect(ctx.destination);
      source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain);
      var t = ctx.currentTime;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(VOL, t + 0.04);
      // start somewhere random, so repeated strokes never sound like one loop
      source.start(t, Math.random() * buffer.duration);
    }
    return {
      prime: function () { ensureCtx(); wake(); decode(); },
      start: function () {
        if (dead) return;
        wanted = true;
        ensureCtx(); wake();
        if (!ctx) return;
        if (buffer) play();
        else decode().then(function () { if (wanted) play(); });
      },
      stop: function () {
        wanted = false;
        if (!source) return;
        var t = ctx.currentTime, g = gain.gain;
        g.cancelScheduledValues(t);
        g.setValueAtTime(g.value, t);
        g.linearRampToValueAtTime(0, t + 0.15);
        try { source.stop(t + 0.15); } catch (e) {}
        source = null; gain = null;
      }
    };
  })();

  /* ---------------------------------------------------------
     3b ▸ Scratch-to-reveal (scene 2)
     --------------------------------------------------------- */
  function Scratch(root) {
    var canvas  = $('.scratch__canvas', root);
    var img     = $('.scratch__foil', root);
    var ctx     = canvas.getContext('2d', { willReadFrequently: false });
    var GRID    = 22;
    var cells   = new Uint8Array(GRID * GRID);
    var filled  = 0;
    var done    = false;
    var painting = false;
    var ready   = false;
    var last    = null;

    function size() {
      // offsetWidth/Height are the LAYOUT box: unlike getBoundingClientRect they
      // ignore the entrance transform, so the foil is never drawn into a canvas
      // that is still squashed mid-animation.
      var cw = canvas.offsetWidth, ch = canvas.offsetHeight;
      if (!cw || !ch) return false;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = Math.round(cw * dpr), h = Math.round(ch * dpr);
      if (canvas.width === w && canvas.height === h && ready) return true;
      canvas.width = w; canvas.height = h;
      ctx.drawImage(img, 0, 0, w, h);
      ctx.globalCompositeOperation = 'destination-out';
      ready = true;
      return true;
    }

    function pt(ev) {
      var r = canvas.getBoundingClientRect();
      return { x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height };
    }

    function brush(p) {
      var R = canvas.width * 0.085;
      var x = p.x * canvas.width, y = p.y * canvas.height;
      var g = ctx.createRadialGradient(x, y, 0, x, y, R);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.62, 'rgba(0,0,0,.95)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, R, 0, 6.2832); ctx.fill();
      mark(p);
    }

    function mark(p) {
      var gx = Math.floor(p.x * GRID), gy = Math.floor(p.y * GRID);
      for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) {
        var ax = gx + dx, ay = gy + dy;
        if (ax < 0 || ay < 0 || ax >= GRID || ay >= GRID) continue;
        if (dx * dx + dy * dy > 5) continue;
        var i = ay * GRID + ax;
        if (!cells[i]) { cells[i] = 1; filled++; }
      }
      if (!done && filled / (GRID * GRID) >= (CFG.SCRATCH_THRESHOLD || 0.52)) finish();
    }

    function line(a, b) {
      var d = Math.hypot(b.x - a.x, b.y - a.y);
      var steps = Math.max(1, Math.ceil(d * 26));
      for (var i = 1; i <= steps; i++) {
        brush({ x: a.x + (b.x - a.x) * i / steps, y: a.y + (b.y - a.y) * i / steps });
      }
    }

    var still = 0;            // the finger has stopped moving → hush
    function down(ev) {
      if (done || !size()) return;
      painting = true; last = pt(ev); brush(last);
      canvas.setPointerCapture && canvas.setPointerCapture(ev.pointerId);
      root.classList.add('is-scratching');
      sfx.prime();
      ev.preventDefault();
    }
    function move(ev) {
      if (!painting || done) return;
      var p = pt(ev); line(last, p); last = p; ev.preventDefault();
      sfx.start();
      window.clearTimeout(still);
      still = window.setTimeout(sfx.stop, 120);
    }
    function up() { painting = false; last = null; window.clearTimeout(still); sfx.stop(); }

    /* Once enough has come off, the rest of the foil is swept away as one
       soft wave down the card. Fading a half-scratched slab out instead
       just looks like the reveal stopped halfway. */
    function sweep(after) {
      var W = canvas.width, H = canvas.height;
      var FEATHER = H * 0.30, DUR = REDUCE ? 1 : 950, t0 = performance.now();
      (function step(t) {
        var k = Math.min(1, (t - t0) / DUR);
        var e = 1 - Math.pow(1 - k, 3);                 // ease-out cubic
        var front = e * (H + FEATHER);
        var top = Math.max(0, front - FEATHER);
        if (top > 0) { ctx.fillStyle = 'rgba(0,0,0,1)'; ctx.fillRect(0, 0, W, top); }
        var g = ctx.createLinearGradient(0, top, 0, front);
        g.addColorStop(0, 'rgba(0,0,0,1)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, top, W, front - top);
        if (k < 1) requestAnimationFrame(step); else if (after) after();
      })(t0);
    }

    /* Enough is off: sweep the rest away, let the hint line bow out, and go
       straight on to page 3 — where the lettering inks itself in — without
       waiting for a tap. */
    function finish() {
      if (done) return;
      done = true;
      painting = false;
      window.clearTimeout(still);
      sfx.stop();
      document.documentElement.setAttribute('data-scratched', '1');
      sweep(function () {
        root.classList.add('is-revealed');
        window.setTimeout(function () { if (at === 2) show(3); }, 180);
      });
    }

    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    canvas.addEventListener('touchstart', function (e) { e.preventDefault(); }, { passive: false });
    canvas.addEventListener('touchmove',  function (e) { e.preventDefault(); }, { passive: false });
    window.addEventListener('resize', function () { ready = false; });

    if (img.complete) size(); else img.addEventListener('load', size);

    return {
      get done() { return done; },
      remeasure: function () { if (!done) { ready = false; size(); } },
      // the guest tapped past the card three times: do the scratch for them
      reveal: function () { if (!done) { size(); finish(); } }
    };
  }

  var scratch = $('#scratch') ? Scratch($('#scratch')) : null;

  /* ---------------------------------------------------------
     4 ▸ Page-6 film
     --------------------------------------------------------- */
  var video = (function () {
    var v = $('#film');
    var started = false, timer = 0, guard = 0;

    function done() {
      // the film is the one page that turns itself
      if (at === 6) { busy = false; show(7); }
    }

    if (v) {
      v.addEventListener('ended', done);
      // a stalled or un-decodable file must not strand the guest on page 6
      v.addEventListener('error', function () {
        window.clearTimeout(guard);
        guard = window.setTimeout(done, 3500);
      });
    }

    return {
      enter: function () {
        if (!v) return;
        if (!v.getAttribute('src') && v.dataset.src) {
          // phones get the lighter 960 px encode; everything else the 1280 px one
          var small = window.matchMedia('(max-width: 760px)').matches && v.dataset.mobile;
          v.setAttribute('src', small ? v.dataset.mobile : v.dataset.src);
          v.load();
        }
        window.clearTimeout(timer);

        // The film has its own soundtrack, so play() must fire inside the very
        // tap that turned the page — Safari only grants sound to a play() call
        // that sits in the user-gesture stack. Any delay here loses the audio.
        v.muted = false;
        var p = v.play();
        if (p && p.catch) p.catch(function () {
          // sound refused: play it silently rather than not at all
          v.muted = true;
          var q = v.play();
          if (q && q.catch) q.catch(function () {
            window.clearTimeout(guard);
            guard = window.setTimeout(done, 4000);
          });
        });
        if (!started) { started = true; document.documentElement.setAttribute('data-film', '1'); }

        // backstop: whatever happens, page 6 never holds for longer than the
        // film plus a beat. Uses real duration once the metadata has landed.
        window.clearTimeout(guard);
        var len = (v.duration && isFinite(v.duration) ? v.duration : 31) * 1000;
        guard = window.setTimeout(done, len + 5000);
      },
      leave: function () {
        window.clearTimeout(timer); window.clearTimeout(guard);
        if (v && !v.paused) v.pause();
        if (v) { try { v.currentTime = 0; } catch (e) {} }
      }
    };
  })();

  /* ---------------------------------------------------------
     5 ▸ Music — "The Ordinary"
     --------------------------------------------------------- */
  var music = (function () {
    var el = null;
    var on = false;        // audible right now
    var blocked = false;   // we asked to play and the browser said no
    var missing = false;   // the file could not be loaded at all
    var tried = false;     // page 7 has already made its one attempt
    var btns = $$('[data-music]');   // the vinyl on page 7 + the small one that
    var raf = 0;                     // stays with the guest after the deck

    function audio() {
      if (el) return el;
      el = new Audio();
      el.src = CFG.MUSIC_SRC;
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0;
      el.addEventListener('error', function () {
        missing = true; blocked = false; on = false; paint();
      });
      return el;
    }

    function fade(to, ms) {
      var a = audio(), from = a.volume, t0 = performance.now();
      cancelAnimationFrame(raf);
      (function step(t) {
        var k = Math.min(1, (t - t0) / ms);
        a.volume = Math.max(0, Math.min(1, from + (to - from) * k));
        if (k < 1) raf = requestAnimationFrame(step);
        else if (to === 0) a.pause();
      })(t0);
    }

    function paint() {
      btns.forEach(function (btn) {
        btn.classList.toggle('is-playing', on);
        // the pulsing ring means "the browser is holding the music back",
        // never "the guest chose silence".
        btn.classList.toggle('is-blocked', blocked && !on && !missing);
        btn.classList.toggle('is-missing', missing);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        btn.setAttribute('aria-label',
          (on ? 'Pause ' : 'Play ') + (CFG.MUSIC_TITLE || 'the music'));
      });
    }

    function start() {
      var p = audio().play();
      if (!p || !p.then) { on = true; blocked = false; fade(CFG.MUSIC_VOLUME || 0.55, 1400); paint(); return; }
      p.then(function () {
        on = true; blocked = false;
        fade(CFG.MUSIC_VOLUME || 0.55, 1400);
        paint();
      }).catch(function () {
        on = false; blocked = !missing;
        paint();
      });
    }

    btns.forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        tried = true;
        if (on) { on = false; blocked = false; fade(0, 500); paint(); }
        else { start(); }
      });
    });

    var hushed = false;
    return {
      // called once, when the guest first reaches page 7
      wantPlay: function () { if (!tried) { tried = true; start(); } },
      // page 6 silences the music for the film, and hands it back afterwards
      hush: function (q) {
        if (q) { if (on) { hushed = true; on = false; fade(0, 300); paint(); } }
        else if (hushed) { hushed = false; start(); }
      },
      stop: function () { if (on) { on = false; blocked = false; fade(0, 400); paint(); } }
    };
  })();

  /* ---------------------------------------------------------
     6 ▸ Countdown
     --------------------------------------------------------- */
  (function countdown() {
    var box = $('#countdown');
    if (!box) return;
    var slots = { d: $('[data-cd="d"]', box), h: $('[data-cd="h"]', box),
                  m: $('[data-cd="m"]', box), s: $('[data-cd="s"]', box) };
    var target = Date.parse(CFG.EVENT_ISO || '2027-03-28T18:00:00+07:00');
    function pad(n) { return n < 10 ? '0' + n : '' + n; }
    function tick() {
      var ms = Math.max(0, target - Date.now());
      var sec = Math.floor(ms / 1000);
      var d = Math.floor(sec / 86400);
      var h = Math.floor(sec % 86400 / 3600);
      var m = Math.floor(sec % 3600 / 60);
      var s = sec % 60;
      if (slots.d) slots.d.textContent = String(d);
      if (slots.h) slots.h.textContent = pad(h);
      if (slots.m) slots.m.textContent = pad(m);
      if (slots.s) slots.s.textContent = pad(s);
    }
    tick(); setInterval(tick, 1000);
  })();

  /* ---------------------------------------------------------
     7 ▸ Page 7's "Our Story" seal opens page 8 as a pop-up
     --------------------------------------------------------- */
  var NOOP = function () {};
  var pop = (function () {
    var el = $('#story8');
    if (!el) return { isOpen: function () { return false; }, close: NOOP };
    var x = $('.pop__x', el);
    var lastFocus = null, hideT = 0;

    function open() {
      if (!el.hidden && el.classList.contains('is-open')) return;
      window.clearTimeout(hideT);
      lastFocus = document.activeElement;
      // page 8's artwork is already on its way: page 7 preloads the page after it
      hydrate(LAST);
      el.hidden = false;
      void el.offsetWidth;
      el.classList.add('is-open');
      if (x) x.focus({ preventScroll: true });
      paintBack();
    }
    function close() {
      if (el.hidden) return;
      el.classList.remove('is-open');
      hideT = window.setTimeout(function () { el.hidden = true; paintBack(); }, REDUCE ? 20 : 520);
      if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    }
    $$('[data-pop="story8"]').forEach(function (b) {
      b.addEventListener('click', function (e) { e.stopPropagation(); open(); });
    });
    if (x) x.addEventListener('click', function (e) { e.stopPropagation(); close(); });
    el.addEventListener('click', function (e) { if (e.target === el) close(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !el.hidden) close();
    });
    return { isOpen: function () { return !el.hidden; }, close: close };
  })();

  /* ---------------------------------------------------------
     7b ▸ H1 and H2 are two separate pages. Tapping the "Our Wedding
          Details" plate on H1 replaces H1 with H2 (H1 is no longer
          there to scroll back into); the back button returns to H1,
          at the plate.
     --------------------------------------------------------- */
  var details = (function () {
    var h1 = $('#h1'), h2 = $('#h2'), plate = $('.plate-hit');
    var none = { isOpen: function () { return false; }, close: NOOP };
    if (!h1 || !h2) return none;
    var open = false, moving = false;
    var LEAVE = REDUCE ? 0 : 450;

    // fade the page that is there, swap, land at the right spot
    function swap(toH2) {
      if (moving || open === toH2) return;
      moving = true;
      ROOT.classList.add('sect-leaving');
      window.setTimeout(function () {
        open = toH2;
        ROOT.classList.toggle('details-open', toH2);
        ROOT.classList.remove('sect-leaving');
        if (toH2) jumpTo(0);
        else if (plate) {
          var r = plate.getBoundingClientRect();
          jumpTo(window.pageYOffset + r.top + r.height / 2 - window.innerHeight / 2);
        }
        moving = false;
        paintBack();
      }, LEAVE);
    }
    $$('[data-open-details]').forEach(function (b) {
      b.addEventListener('click', function (e) { e.preventDefault(); swap(true); });
    });
    return {
      isOpen: function () { return open; },
      close: function () { swap(false); }
    };
  })();

  /* ---------------------------------------------------------
     8 ▸ QR modal — the letter for guests who cannot come
     --------------------------------------------------------- */
  (function qr() {
    var open = $('#letter'), modal = $('#qr'), close = $('#qr-close');
    if (!open || !modal) return;
    var lastFocus = null;
    function show() {
      lastFocus = document.activeElement;
      modal.hidden = false;
      requestAnimationFrame(function () { modal.classList.add('is-open'); });
      document.body.classList.add('is-locked');
      (close || modal).focus({ preventScroll: true });   // never scroll the card down to the button
    }
    function hide() {
      modal.classList.remove('is-open');
      document.body.classList.remove('is-locked');
      window.setTimeout(function () { modal.hidden = true; }, 320);
      if (lastFocus) lastFocus.focus({ preventScroll: true });
    }
    open.addEventListener('click', show);
    if (close) close.addEventListener('click', hide);
    modal.addEventListener('click', function (e) { if (e.target === modal) hide(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !modal.hidden) hide();
    });
  })();

  /* ---------------------------------------------------------
     9 ▸ RSVP
     --------------------------------------------------------- */
  (function rsvp() {
    var form = $('#rsvp-form');
    if (!form) return;
    var btn   = $('#rsvp-send', form);
    var state = $('#rsvp-state');
    var wishes = $('#rsvp-wishes', form);
    var THANKS = {
      yes:   'Your seat is saved. ♥',
      no:    'You will be missed — thank you for your wishes. ♥',
      other: 'We have received your message. ♥'
    };

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = (form.elements.name.value || '').trim();
      if (!name) {
        form.elements.name.focus();
        form.classList.add('is-invalid');
        window.setTimeout(function () { form.classList.remove('is-invalid'); }, 1200);
        return;
      }
      form.classList.remove('is-error');
      var attending = (form.elements.attending && form.elements.attending.value) || '';
      if (!attending) {
        form.classList.add('is-error');
        if (state) state.textContent = 'Please let us know whether you can make it.';
        return;
      }
      var data = {
        name: name,
        attending: attending,
        // someone who declines brings nobody, whatever the picker says
        guests: attending === 'no' ? 0 : parseInt(form.elements.guests.value, 10) || 1,
        wishes: (wishes && wishes.value || '').trim(),
        hp_note: form.elements.hp_note.value,
        ua: navigator.userAgent
      };

      btn.disabled = true;
      form.classList.add('is-sending');

      var url = CFG.RSVP_ENDPOINT;
      var finish = function (ok) {
        form.classList.remove('is-sending');
        form.classList.add(ok ? 'is-sent' : 'is-error');
        if (state) {
          state.textContent = ok
            ? 'Thank you, ' + name + '. ' + THANKS[attending]
            : 'We could not reach the server — please try again, or text us directly.';
        }
        if (!ok) btn.disabled = false;
      };

      // nowhere to store it: say so, never pretend the reply arrived
      if (!url) { finish(false); return; }

      // the script takes a few seconds, so answer the tap straight away
      if (state) state.textContent = 'Sending your reply…';

      fetch(url, {
        method: 'POST',
        // text/plain keeps this a "simple request": no CORS preflight,
        // which Apps Script web apps cannot answer.
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(data)
      })
        .then(function (r) { return r.json().catch(function () { return { ok: r.ok }; }); })
        .then(function (j) { finish(!!(j && j.ok)); })
        .catch(function () { finish(false); });
    });

    // "Other: leave your wishes here" focuses the textarea
    $$('input[name="attending"]', form).forEach(function (r) {
      r.addEventListener('change', function () {
        form.setAttribute('data-choice', r.value);
        form.classList.remove('is-error');
        form.elements.guests.disabled = r.value === 'no';
        if (r.value === 'other' && wishes) wishes.focus();
      });
    });
  })();

  /* ---------------------------------------------------------
     9b ▸ Venue link
     --------------------------------------------------------- */
  (function maps() {
    var a = document.getElementById('maplink');
    if (a && CFG.MAPS_URL) a.setAttribute('href', CFG.MAPS_URL);
  })();

  /* ---------------------------------------------------------
     10 ▸ Progressive asset warm-up
     --------------------------------------------------------- */
  /* No background warm-up: pages 3-8 are fetched one page ahead (see
     preload/hydrate above), so a phone never pulls the full artwork set on load. */

  /* ---------------------------------------------------------
     11 ▸ Boot
     --------------------------------------------------------- */
  ROOT.classList.add('js');
  if (deck && scenes.length) {
    ROOT.classList.add('deck-on');
    show(1);
  } else {
    startReveals();            // no deck in the markup — just show the sections
  }
  window.addEventListener('load', function () {
    ROOT.classList.add('is-loaded');
  });
})();
