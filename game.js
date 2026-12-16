/* Match the Color — original PewPlay game.
   Recreate a mystery swatch with an HSV square, a hue bar and R/G/B sliders.
   Scoring uses perceptual distance (CIE76 ΔE in Lab space), so a shade that
   looks close scores close. Gentle describes the target in words, Memory
   hides it after 4 seconds (peek costs 100 points), points ×1.5 there. */
(function () {
  'use strict';

  var PREFIX = 'match-the-color:';
  var ROUNDS = 5;
  var MODES = {
    gentle:  { label: 'Gentle',        mult: 1,   describe: true,  hideAfter: 0 },
    classic: { label: 'Classic',       mult: 1,   describe: false, hideAfter: 0 },
    memory:  { label: 'Memory ×1.5',   mult: 1.5, describe: false, hideAfter: 4000 }
  };

  function $(id) { return document.getElementById(id); }
  function sGet(k) { try { return localStorage.getItem(PREFIX + k); } catch (e) { return null; } }
  function sSet(k, v) { try { localStorage.setItem(PREFIX + k, String(v)); } catch (e) { /* no storage */ } }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  /* ---------- color math (written for this game) ---------- */
  function hsvToRgb(h, s, v) {
    h = ((h % 360) + 360) % 360;
    var c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c, r, g, b;
    if (h < 60) { r = c; g = x; b = 0; }
    else if (h < 120) { r = x; g = c; b = 0; }
    else if (h < 180) { r = 0; g = c; b = x; }
    else if (h < 240) { r = 0; g = x; b = c; }
    else if (h < 300) { r = x; g = 0; b = c; }
    else { r = c; g = 0; b = x; }
    return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255) };
  }
  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h = 0;
    if (d > 0) {
      if (mx === r) h = 60 * (((g - b) / d) % 6);
      else if (mx === g) h = 60 * ((b - r) / d + 2);
      else h = 60 * ((r - g) / d + 4);
    }
    return { h: ((h % 360) + 360) % 360, s: mx === 0 ? 0 : d / mx, v: mx };
  }
  function hex(rgb) {
    function t(n) { var s = clamp(Math.round(n), 0, 255).toString(16).toUpperCase(); return s.length < 2 ? '0' + s : s; }
    return '#' + t(rgb.r) + t(rgb.g) + t(rgb.b);
  }
  function rgbToLab(r, g, b) {
    function lin(n) { n /= 255; return n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4); }
    var R = lin(r), G = lin(g), B = lin(b);
    var x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
    var y = (R * 0.2126 + G * 0.7152 + B * 0.0722) / 1.0;
    var z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
    function f(t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; }
    var fx = f(x), fy = f(y), fz = f(z);
    return { l: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
  }
  function deltaE(c1, c2) {
    var p = rgbToLab(c1.r, c1.g, c1.b), q = rgbToLab(c2.r, c2.g, c2.b);
    return Math.sqrt(Math.pow(p.l - q.l, 2) + Math.pow(p.a - q.a, 2) + Math.pow(p.b - q.b, 2));
  }
  function pointsFor(de) { return Math.round(1000 * Math.exp(-de / 18)); }
  function gradeFor(pts) {
    if (pts >= 970) return '★ Perfect melt!';
    if (pts >= 900) return '★ Nearly identical';
    if (pts >= 850) return '★ Very close';
    if (pts >= 700) return 'Close';
    if (pts >= 500) return 'In the family';
    if (pts >= 300) return 'Same neighbourhood';
    return 'A different color entirely';
  }
  var HUE_NAMES = ['red', 'orange', 'yellow', 'yellow-green', 'green', 'teal', 'cyan', 'sky blue', 'blue', 'violet', 'magenta', 'pink-red'];
  function describe(rgb) {
    var hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    var name = hsv.s < 0.12 ? 'grey' : HUE_NAMES[Math.floor(((hsv.h + 15) % 360) / 30)];
    var light = hsv.v < 0.32 ? 'dark' : (hsv.v > 0.82 ? 'bright' : 'mid-bright');
    var vivid = hsv.s < 0.25 ? 'muted' : (hsv.s > 0.7 ? 'vivid' : 'softly saturated');
    var chans = [['red', rgb.r], ['green', rgb.g], ['blue', rgb.b]].sort(function (a, b) { return b[1] - a[1]; });
    var strong = chans[0][1] - chans[2][1] < 24 ? 'channels are fairly even' : 'strongest channel is ' + chans[0][0] + ', weakest is ' + chans[2][0];
    return 'Target in words: <strong>' + light + ', ' + vivid + ' ' + name + '</strong> — ' + strong + '.';
  }

  /* ---------- sound (WebAudio, from code) ---------- */
  var audioCtx = null, muted = sGet('muted') === '1';
  function beep(freq, dur, type, gain) {
    if (muted) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(gain || 0.08, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + dur);
    } catch (e) { /* audio unavailable */ }
  }

  /* ---------- state ---------- */
  var mode = MODES[sGet('mode')] ? sGet('mode') : 'classic';
  var phase = 'start'; /* start | pick | reveal | over | paused */
  var prevPhase = 'pick';
  var round = 1, score = 0, streak = 0, history = [];
  var target = { r: 31, g: 157, b: 143 };
  var mine = { h: 210, s: 0.55, v: 0.8 };
  var hidden = false, peeked = false, hideTimer = null, peekTimer = null, hideAt = 0, hideLeft = 0;

  var els = {};
  ['play', 'start', 'overlay', 'hud-mode', 'hud-mode-name', 'scoreboard', 'stat-round', 'stat-score', 'stat-streak', 'sw-target', 'sw-mine',
   'hex-target', 'hex-mine', 'veil', 'veil-sub', 'result', 'result-points', 'result-grade',
   'describe', 'sv', 'sv-thumb', 'hue', 'hue-thumb', 'in-r', 'in-g', 'in-b', 'val-r', 'val-g', 'val-b',
   'slots', 'log', 'btn-check', 'btn-peek', 'btn-pause', 'btn-sound', 'btn-fullscreen', 'record',
   'ov-title', 'ov-name', 'ov-text', 'ov-rounds', 'ov-main', 'ov-menu'].forEach(function (id) { els[id] = $(id); });

  function myRgb() { return hsvToRgb(mine.h, mine.s, mine.v); }
  function best(m) { var b = parseInt(sGet('best-' + m), 10); return isNaN(b) ? null : b; }

  function render() {
    var rgb = myRgb();
    els['sw-target'].style.background = hex(target);
    els['sw-mine'].style.background = hex(rgb);
    els['hex-mine'].textContent = hex(rgb);
    els['hex-target'].textContent = (phase === 'reveal' || phase === 'over') ? hex(target) : '';
    els.veil.classList.toggle('hidden', !hidden);
    els.sv.style.background = 'hsl(' + mine.h + ', 100%, 50%)';
    els['sv-thumb'].style.left = (mine.s * 100) + '%';
    els['sv-thumb'].style.top = ((1 - mine.v) * 100) + '%';
    els['sv-thumb'].style.background = hex(rgb);
    els['hue-thumb'].style.left = (mine.h / 360 * 100) + '%';
    els['hue-thumb'].style.background = 'hsl(' + mine.h + ', 100%, 50%)';
    els['in-r'].value = rgb.r; els['in-g'].value = rgb.g; els['in-b'].value = rgb.b;
    els['val-r'].textContent = rgb.r; els['val-g'].textContent = rgb.g; els['val-b'].textContent = rgb.b;
    els['hud-mode-name'].textContent = MODES[mode].label;
    els['stat-round'].textContent = 'Round ' + round + ' / ' + ROUNDS;
    els['stat-score'].textContent = score;
    els['stat-streak'].textContent = streak;
    els['btn-peek'].classList.toggle('hidden', !(mode === 'memory' && hidden && phase === 'pick'));
    if (MODES[mode].describe && phase !== 'start') {
      els.describe.innerHTML = describe(target);
      els.describe.classList.remove('hidden');
    } else els.describe.classList.add('hidden');
    var slots = els.slots.children;
    for (var i = 0; i < slots.length; i++) {
      var h = history[i];
      slots[i].className = 'slot' + (h ? ' done' : '');
      slots[i].style.background = h ? 'linear-gradient(90deg,' + hex(h.target) + ' 50%,' + hex(h.mine) + ' 50%)' : '';
      slots[i].textContent = h ? h.points : (i + 1);
    }
  }
  function log(msg) { els.log.innerHTML = msg; }

  function randomTarget() {
    /* vivid enough to be interesting, never near-white/black */
    return hsvToRgb(Math.random() * 360, 0.35 + Math.random() * 0.65, 0.3 + Math.random() * 0.7);
  }
  function startRound() {
    target = randomTarget();
    var guard = 0;
    do {
      mine = { h: Math.random() * 360, s: 0.3 + Math.random() * 0.6, v: 0.35 + Math.random() * 0.6 };
      guard++;
    } while (deltaE(target, myRgb()) < 35 && guard < 60);
    hidden = false; peeked = false; phase = 'pick';
    els.result.classList.add('hidden');
    els['btn-check'].textContent = 'Check match';
    clearTimeout(hideTimer); clearTimeout(peekTimer);
    if (MODES[mode].hideAfter) {
      hideAt = Date.now() + MODES[mode].hideAfter;
      els['veil-sub'].textContent = 'from memory!';
      log('Memorize the target — it hides in <strong>4 seconds</strong>!');
      hideTimer = setTimeout(function () {
        if (phase !== 'pick') return;
        hidden = true; render();
        log('Target hidden. Mix it from memory — peek (eye / P) costs 100 points.');
        beep(330, 0.15, 'triangle');
      }, MODES[mode].hideAfter);
    } else {
      log('Round ' + round + ': recreate the ◎ target on the ◆ side, then check.');
    }
    render();
  }
  function startGame() {
    round = 1; score = 0; streak = 0; history = [];
    els.start.classList.add('hidden');
    els.play.classList.remove('hidden');
    els['hud-mode'].classList.remove('hidden');
    els.scoreboard.classList.remove('hidden');
    els.overlay.classList.add('hidden');
    startRound();
    beep(660, 0.12, 'triangle');
  }

  function check() {
    if (phase !== 'pick') return;
    clearTimeout(hideTimer); clearTimeout(peekTimer);
    hidden = false;
    var rgb = myRgb(), de = deltaE(target, rgb);
    var pts = Math.round(pointsFor(de) * MODES[mode].mult);
    if (peeked) pts = Math.max(0, pts - 100);
    score += pts;
    streak = pointsFor(de) >= 850 ? streak + 1 : 0;
    history.push({ target: { r: target.r, g: target.g, b: target.b }, mine: rgb, points: pts, de: de });
    phase = 'reveal';
    els['result-points'].innerHTML = pts + '<small> pts</small>';
    els['result-grade'].textContent = gradeFor(pointsFor(de)) + (peeked ? ' (−100 peek)' : '');
    els.result.classList.remove('hidden');
    function chan(name, diff) {
      if (Math.abs(diff) <= 8) return name + ' ✓';
      return name + (diff > 0 ? ' needs +' + diff : ' needs ' + diff);
    }
    log('Target <strong>' + hex(target) + '</strong>, yours <strong>' + hex(rgb) + '</strong> — perceptual distance ΔE ' +
      de.toFixed(1) + '. ' + chan('R', target.r - rgb.r) + ' · ' + chan('G', target.g - rgb.g) + ' · ' + chan('B', target.b - rgb.b) + '.');
    els['btn-check'].textContent = round >= ROUNDS ? 'See final score' : 'Next round';
    beep(440 + pointsFor(de) * 0.6, 0.22, 'sine', 0.1);
    render();
  }
  function next() {
    if (round >= ROUNDS) return finish();
    round++;
    startRound();
  }
  function finish() {
    phase = 'over';
    var b = best(mode), isBest = b === null || score > b;
    if (isBest) sSet('best-' + mode, score);
    var max = Math.round(1000 * MODES[mode].mult) * ROUNDS;
    els['ov-title'].textContent = MODES[mode].label + ' · final score';
    els['ov-name'].textContent = score + ' / ' + max;
    els['ov-text'].textContent = (score >= max * 0.85 ? 'A designer’s eye! The swatches barely stood a chance.'
      : score >= max * 0.65 ? 'Sharp eyes — most rounds melted together.'
      : score >= max * 0.45 ? 'A solid mix. Hue first, then brightness, then the sliders.'
      : 'Tricky, isn’t it? Try Gentle for the target described in words.') +
      (isBest ? ' New best for ' + MODES[mode].label + '!' : ' Best on ' + MODES[mode].label + ': ' + b + '.');
    els['ov-rounds'].innerHTML = history.map(function (h, i) {
      return '<div class="ov-row"><span>Round ' + (i + 1) + '</span>' +
        '<span class="ov-pair"><span style="background:' + hex(h.target) + '"></span><span style="background:' + hex(h.mine) + '"></span></span>' +
        '<span>' + hex(h.target) + ' vs ' + hex(h.mine) + '</span><span class="pts">' + h.points + '</span></div>';
    }).join('');
    els['ov-main'].textContent = 'Play again';
    els.overlay.classList.remove('hidden');
    render();
    updateRecord();
  }
  function peek() {
    if (!(mode === 'memory' && hidden && phase === 'pick')) return;
    peeked = true; hidden = false;
    log('Peek! −100 points this round. Hiding again…');
    beep(880, 0.1, 'triangle');
    clearTimeout(peekTimer);
    peekTimer = setTimeout(function () { if (phase === 'pick') { hidden = true; render(); } }, 1500);
    render();
  }
  function pause() {
    if (phase !== 'pick' && phase !== 'reveal') return;
    prevPhase = phase; phase = 'paused';
    clearTimeout(hideTimer); clearTimeout(peekTimer);
    hideLeft = Math.max(0, hideAt - Date.now());
    els['ov-title'].textContent = 'Paused';
    els['ov-name'].textContent = 'Round ' + round + ' · ' + score + ' pts';
    els['ov-text'].textContent = 'Take a breath. The swatch is not going anywhere' + (mode === 'memory' && !hidden ? ' — and its hiding timer is paused too.' : '.');
    els['ov-rounds'].innerHTML = '';
    els['ov-main'].textContent = 'Keep mixing';
    els.overlay.classList.remove('hidden');
  }
  function resume() {
    phase = prevPhase;
    els.overlay.classList.add('hidden');
    if (mode === 'memory' && phase === 'pick' && !hidden && hideLeft > 0) {
      hideAt = Date.now() + hideLeft;
      hideTimer = setTimeout(function () {
        if (phase !== 'pick') return;
        hidden = true; render(); log('Target hidden. Mix it from memory.');
      }, hideLeft);
    }
    render();
  }
  function toStart() {
    phase = 'start';
    clearTimeout(hideTimer); clearTimeout(peekTimer);
    els.overlay.classList.add('hidden');
    els.play.classList.add('hidden');
    els['hud-mode'].classList.add('hidden');
    els.scoreboard.classList.add('hidden');
    els.start.classList.remove('hidden');
    updateRecord();
  }
  function updateRecord() {
    var parts = [];
    Object.keys(MODES).forEach(function (m) {
      var b = best(m);
      if (b !== null) parts.push(MODES[m].label + ' best: ' + b);
    });
    els.record.textContent = parts.length ? parts.join(' · ') : 'No matches mixed yet — your best scores will live here.';
  }

  /* ---------- input ---------- */
  function drag(el, fn) {
    var active = false;
    function pos(e) {
      var r = el.getBoundingClientRect();
      fn(clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1));
    }
    el.addEventListener('pointerdown', function (e) {
      if (phase !== 'pick') return;
      active = true; el.setPointerCapture(e.pointerId); pos(e); e.preventDefault();
    });
    el.addEventListener('pointermove', function (e) { if (active && phase === 'pick') pos(e); });
    el.addEventListener('pointerup', function () { active = false; });
    el.addEventListener('pointercancel', function () { active = false; });
  }
  drag(els.sv, function (x, y) { mine.s = x; mine.v = 1 - y; render(); });
  drag(els.hue, function (x) { mine.h = x * 360; render(); });
  ['r', 'g', 'b'].forEach(function (c) {
    els['in-' + c].addEventListener('input', function () {
      if (phase !== 'pick') { render(); return; }
      var rgb = myRgb();
      rgb[c] = parseInt(els['in-' + c].value, 10);
      var hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
      if (hsv.s > 0.02) mine.h = hsv.h;
      mine.s = hsv.s; mine.v = hsv.v;
      render();
    });
  });

  els['btn-check'].addEventListener('click', function () {
    if (phase === 'pick') check();
    else if (phase === 'reveal') next();
  });
  els['btn-peek'].addEventListener('click', peek);
  els['btn-pause'].addEventListener('click', pause);
  
  els['ov-main'].addEventListener('click', function () {
    if (phase === 'paused') resume();
    else startGame();
  });
  els['ov-menu'].addEventListener('click', toStart);

  /* one card per mode: the card button picks the mode and starts */
  document.querySelectorAll('.mode-play').forEach(function (b) {
    b.addEventListener('click', function () {
      mode = b.getAttribute('data-play-mode');
      sSet('mode', mode); startGame();
    });
  });

  /* fullscreen: red button inside the game, menu included.
     iPhone Safari has no element fullscreen: the button stays hidden.
     If the request is refused (iframe without allowfullscreen) it hides. */
  var btnFs = els['btn-fullscreen'];
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() {
    var el = document.documentElement;
    return !!((document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
              (el.requestFullscreen || el.webkitRequestFullscreen));
  }
  function syncFs() { btnFs.setAttribute('aria-label', fsElement() ? 'Exit fullscreen' : 'Enter fullscreen'); }
  if (!fsSupported()) btnFs.classList.add('hidden');
  document.addEventListener('fullscreenchange', syncFs);
  document.addEventListener('webkitfullscreenchange', syncFs);
  btnFs.addEventListener('click', function () {
    try {
      var pr;
      if (fsElement()) pr = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen();
      else {
        var el = document.documentElement;
        pr = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen();
      }
      if (pr && pr.catch) pr.catch(function () { btnFs.classList.add('hidden'); });
      btnFs.blur();
    } catch (err) { btnFs.classList.add('hidden'); }
  });

  function syncSound() {
    els['btn-sound'].setAttribute('aria-pressed', muted ? 'false' : 'true');
    els['btn-sound'].setAttribute('aria-label', muted ? 'Sound off' : 'Sound on');
    els['btn-sound'].style.opacity = muted ? '0.45' : '1';
  }
  els['btn-sound'].addEventListener('click', function () {
    muted = !muted; sSet('muted', muted ? '1' : '0'); syncSound();
    if (!muted) beep(660, 0.09, 'triangle');
  });

  document.addEventListener('keydown', function (e) {
    var k = e.key;
    if (k === 'm' || k === 'M') { els['btn-sound'].click(); return; }
    if (phase === 'start') { if (k === 'Enter') { e.preventDefault(); startGame(); } return; }
    if (k === 'Escape' && fsElement()) return; /* Esc leaves fullscreen, no pause */
    if (k === 'Escape' || k === 'p' && phase === 'paused') {
      if (phase === 'paused') resume(); else pause();
      return;
    }
    if (phase === 'paused') { if (k === 'Enter') { e.preventDefault(); resume(); } return; }
    if (phase === 'over') { if (k === 'Enter') { e.preventDefault(); startGame(); } return; }
    if (k === 'Enter') { e.preventDefault(); if (phase === 'pick') check(); else if (phase === 'reveal') next(); return; }
    if (phase !== 'pick') return;
    var step = e.shiftKey ? 0.08 : 0.02, used = true;
    if (k === 'ArrowLeft') mine.s = clamp(mine.s - step, 0, 1);
    else if (k === 'ArrowRight') mine.s = clamp(mine.s + step, 0, 1);
    else if (k === 'ArrowUp') mine.v = clamp(mine.v + step, 0, 1);
    else if (k === 'ArrowDown') mine.v = clamp(mine.v - step, 0, 1);
    else if (k === 'a' || k === 'A') mine.h = (mine.h - (e.shiftKey ? 12 : 3) + 360) % 360;
    else if (k === 'd' || k === 'D') mine.h = (mine.h + (e.shiftKey ? 12 : 3)) % 360;
    else if (k === 'p' || k === 'P') peek();
    else used = false;
    if (used) { render(); e.preventDefault(); }
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && (phase === 'pick' || phase === 'reveal')) pause();
  });

  /* slots */
  for (var i = 0; i < ROUNDS; i++) {
    var d = document.createElement('div');
    d.className = 'slot'; d.textContent = i + 1;
    els.slots.appendChild(d);
  }
  syncSound(); updateRecord(); render();

  /* hooks for screenshots/tests */
  window.MatchTheColor = {
    state: function () {
      return { phase: phase, mode: mode, round: round, score: score, streak: streak,
        target: hex(target), mine: hex(myRgb()), hidden: hidden, peeked: peeked,
        history: history.map(function (h) { return h.points; }) };
    },
    arrange: function (kind) {
      if (phase === 'start') startGame();
      clearTimeout(hideTimer); clearTimeout(peekTimer);
      if (kind === 'memory') {
        mode = 'memory'; round = 2; score = 1230; streak = 1;
        history = [{ target: { r: 46, g: 190, b: 160 }, mine: { r: 52, g: 182, b: 166 }, points: 1230, de: 4 }];
        target = { r: 238, g: 128, b: 44 };
        mine = rgbToHsv(214, 96, 58);
        hidden = true; phase = 'pick';
        log('Target hidden. Mix it from memory — peek (eye / P) costs 100 points.');
      } else if (kind === 'reveal') {
        mode = 'classic'; round = 3; score = 1710; streak = 1;
        history = [
          { target: { r: 46, g: 190, b: 160 }, mine: { r: 52, g: 182, b: 166 }, points: 820, de: 3.6 },
          { target: { r: 238, g: 128, b: 44 }, mine: { r: 226, g: 140, b: 60 }, points: 890, de: 2.1 }];
        target = { r: 38, g: 150, b: 190 };
        mine = rgbToHsv(44, 158, 182);
        hidden = false; phase = 'pick';
        check();
      } else {
        mode = 'gentle'; round = 1; score = 0; streak = 0; history = [];
        target = { r: 46, g: 190, b: 160 };
        mine = rgbToHsv(70, 170, 190);
        hidden = false; phase = 'pick';
        els.result.classList.add('hidden');
        els['btn-check'].textContent = 'Check match';
        log('Round 1: recreate the ◎ target on the ◆ side, then check.');
      }
      render();
    },
    setMine: function (r, g, b) { mine = rgbToHsv(r, g, b); render(); },
    setTarget: function (r, g, b) { target = { r: r, g: g, b: b }; render(); },
    deltaE: deltaE, pointsFor: pointsFor
  };
})();
