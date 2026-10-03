(function () {
  'use strict';

  var ROUNDS = 5;
  var PREFIX = 'match-the-color:';
  var MAX_DIST = Math.sqrt(3 * Math.pow(255, 2));

  function sGet(key) {
    try { return localStorage.getItem(PREFIX + key); } catch (e) { return null; }
  }
  function sSet(key, value) {
    try { localStorage.setItem(PREFIX + key, String(value)); } catch (e) { /* storage unavailable */ }
  }

  var $ = function (id) { return document.getElementById(id); };
  var app = $('app');
  var colorBlock = $('colorBlock');
  var mine = $('mine');
  var targetHexEl = $('targetHex');
  var mineHexEl = $('mineHex');
  var resultEl = $('result');
  var resultPoints = $('resultPoints');
  var resultPct = $('resultPct');
  var sv = $('sv');
  var svThumb = $('svThumb');
  var hue = $('hue');
  var hueThumb = $('hueThumb');
  var message = $('message');
  var roundsEl = $('rounds');
  var slots = roundsEl.querySelectorAll('.slot');
  var checkButton = $('checkButton');
  var roundEl = $('round');
  var totalScoreEl = $('totalScore');
  var bestEl = $('best');
  var overlay = $('overlay');
  var againButton = $('againButton');

  // ---------- state ----------
  var round = 1;
  var totalScore = 0;
  var best = parseInt(sGet('best'), 10);
  if (isNaN(best)) best = null;
  var targetColor = '#000000';
  var phase = 'pick'; // 'pick' | 'reveal' | 'over'
  var h = 210, s = 0.5, v = 0.75; // picker state (HSV)
  var history = [];

  // ---------- color helpers ----------
  function getRandomColor() {
    var letters = '0123456789ABCDEF';
    var color = '#';
    for (var i = 0; i < 6; i++) color += letters[Math.floor(Math.random() * 16)];
    return color;
  }

  function hexToRgb(hex) {
    var r = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return r ? { r: parseInt(r[1], 16), g: parseInt(r[2], 16), b: parseInt(r[3], 16) } : null;
  }

  function hsvToHex(hh, ss, vv) {
    var c = vv * ss;
    var x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
    var m = vv - c;
    var r = 0, g = 0, b = 0;
    if (hh < 60) { r = c; g = x; }
    else if (hh < 120) { r = x; g = c; }
    else if (hh < 180) { g = c; b = x; }
    else if (hh < 240) { g = x; b = c; }
    else if (hh < 300) { r = x; b = c; }
    else { r = c; b = x; }
    function to(n) {
      var t = Math.round((n + m) * 255).toString(16).toUpperCase();
      return t.length < 2 ? '0' + t : t;
    }
    return '#' + to(r) + to(g) + to(b);
  }

  function euclideanDistance(a, b) {
    return Math.sqrt(Math.pow(a.r - b.r, 2) + Math.pow(a.g - b.g, 2) + Math.pow(a.b - b.b, 2));
  }

  function isLight(hex) {
    var c = hexToRgb(hex);
    return (c.r * 299 + c.g * 587 + c.b * 114) / 1000 > 150;
  }

  function pickedColor() { return hsvToHex(h % 360, s, v); }

  // ---------- rendering ----------
  function renderPicker() {
    var hex = pickedColor();
    sv.style.backgroundColor = 'hsl(' + h + ', 100%, 50%)';
    svThumb.style.left = (s * 100) + '%';
    svThumb.style.top = ((1 - v) * 100) + '%';
    svThumb.style.backgroundColor = hex;
    hueThumb.style.left = (h / 360 * 100) + '%';
    hueThumb.style.backgroundColor = 'hsl(' + h + ', 100%, 50%)';
    if (phase === 'pick') {
      mine.style.backgroundColor = hex;
      mine.classList.toggle('light', isLight(hex));
      mineHexEl.textContent = hex;
    }
  }

  function renderStats() {
    roundEl.textContent = Math.min(round, ROUNDS);
    totalScoreEl.textContent = totalScore;
    bestEl.textContent = best === null ? '–' : best;
  }

  function renderSlots() {
    for (var i = 0; i < slots.length; i++) {
      var r = history[i];
      var el = slots[i];
      el.className = 'slot' + (i === round - 1 && phase === 'pick' ? ' current' : '') + (r ? ' done' : '');
      if (r) {
        el.style.background = 'linear-gradient(135deg, ' + r.target + ' 50%, ' + r.picked + ' 50%)';
        el.textContent = r.score;
        el.classList.toggle('light', isLight(r.target));
      } else {
        el.style.background = '';
        el.textContent = i + 1;
      }
    }
  }

  function newTarget() {
    targetColor = getRandomColor();
    colorBlock.style.backgroundColor = targetColor;
    colorBlock.classList.toggle('light', isLight(targetColor));
    targetHexEl.textContent = '';
  }

  function startRound() {
    phase = 'pick';
    app.classList.remove('revealed');
    resultEl.hidden = true;
    checkButton.textContent = 'Check Match';
    newTarget();
    renderPicker();
    renderStats();
    renderSlots();
  }

  function restartGame() {
    round = 1;
    totalScore = 0;
    history = [];
    overlay.hidden = true;
    message.textContent = 'Recreate the target color. A perfect match gives you 1000 points. Five rounds, good luck!';
    message.style.color = '';
    startRound();
  }

  // ---------- game ----------
  function check() {
    var picked = pickedColor();
    var targetRgb = hexToRgb(targetColor);
    var pickedRgb = hexToRgb(picked);
    var diff = euclideanDistance(targetRgb, pickedRgb);
    var roundScore = Math.max(0, Math.round((1 - diff / MAX_DIST) * 1000));
    var percentageMatch = ((roundScore / 1000) * 100).toFixed(2);
    totalScore += roundScore;
    history.push({ target: targetColor, picked: picked, score: roundScore });

    var text, color;
    if (picked === targetColor) { text = 'You’ve matched the color!'; color = '#4CAF50'; }
    else if (percentageMatch > 90) { text = 'So close! Great eye.'; color = '#f9a825'; }
    else if (percentageMatch > 80) { text = 'That was close!'; color = '#fb8c00'; }
    else if (percentageMatch > 70) { text = 'Not bad! Keep going.'; color = '#ff7043'; }
    else if (percentageMatch > 50) { text = 'Good effort!'; color = '#f44336'; }
    else if (percentageMatch > 30) { text = 'You can do better!'; color = '#f44336'; }
    else { text = 'Are you even trying!?'; color = '#e53935'; }
    message.textContent = 'Round ' + round + ': ' + text;
    message.style.color = color;

    phase = 'reveal';
    app.classList.add('revealed');
    targetHexEl.textContent = targetColor;
    resultPoints.textContent = roundScore;
    resultPct.textContent = percentageMatch + '% match';
    resultEl.hidden = false;
    resultEl.classList.remove('pop');
    void resultEl.offsetWidth;
    resultEl.classList.add('pop');
    checkButton.textContent = round >= ROUNDS ? 'See Final Score' : 'Next Round →';
    renderStats();
    renderSlots();
  }

  function finish() {
    phase = 'over';
    var isRecord = best === null || totalScore > best;
    if (isRecord) { best = totalScore; sSet('best', best); }
    renderStats();
    $('finalScore').textContent = totalScore;
    var avg = totalScore / ROUNDS;
    var rating = avg >= 950 ? 'Color master! Your eye is razor sharp.' :
      avg >= 900 ? 'Excellent eye for color!' :
      avg >= 800 ? 'Nice work, you have a good sense of color.' :
      avg >= 650 ? 'Not bad! Practice makes perfect.' : 'Keep practicing: try matching the hue first.';
    $('finalRating').textContent = rating;
    var fr = $('finalRounds');
    fr.textContent = '';
    history.forEach(function (r, i) {
      var d = document.createElement('div');
      d.className = 'fr';
      d.innerHTML = '<span class="fr-sw" style="background:' + r.target + '"></span>' +
        '<span class="fr-sw" style="background:' + r.picked + '"></span>' +
        '<span class="fr-n">' + (i + 1) + '</span><b>' + r.score + '</b>';
      fr.appendChild(d);
    });
    $('finalBest').textContent = isRecord ? 'New best score!' : 'Best score: ' + best;
    $('finalBest').classList.toggle('record', isRecord);
    overlay.hidden = false;
    setTimeout(function () { againButton.focus(); }, 50);
  }

  function primary() {
    if (phase === 'pick') check();
    else if (phase === 'reveal') {
      if (round >= ROUNDS) finish();
      else { round++; message.textContent = 'Round ' + round + ' of ' + ROUNDS + ': match the new color.'; message.style.color = ''; startRound(); }
    } else restartGame();
  }

  // ---------- picker input (Pointer Events) ----------
  function drag(el, onMove) {
    el.addEventListener('pointerdown', function (e) {
      if (phase !== 'pick') return;
      e.preventDefault();
      el.focus({ preventScroll: true });
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      el.classList.add('dragging');
      onMove(e);
      function move(ev) { if (ev.pointerId === e.pointerId) onMove(ev); }
      function up(ev) {
        if (ev.pointerId !== e.pointerId) return;
        el.classList.remove('dragging');
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
      }
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    });
  }

  function clamp01(x) { return Math.max(0, Math.min(1, x)); }

  drag(sv, function (e) {
    var r = sv.getBoundingClientRect();
    s = clamp01((e.clientX - r.left) / r.width);
    v = clamp01(1 - (e.clientY - r.top) / r.height);
    renderPicker();
  });
  drag(hue, function (e) {
    var r = hue.getBoundingClientRect();
    h = Math.round(clamp01((e.clientX - r.left) / r.width) * 359);
    renderPicker();
  });

  checkButton.addEventListener('click', function () { primary(); });
  againButton.addEventListener('click', function () { restartGame(); });

  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var step = e.shiftKey ? 0.1 : 0.02;
    var hstep = e.shiftKey ? 15 : 3;
    var handled = true;
    if (e.key === 'Enter' || e.key === ' ') { if (!e.repeat) primary(); }
    else if (phase !== 'pick') handled = false;
    else if (e.key === 'ArrowLeft') s = clamp01(s - step);
    else if (e.key === 'ArrowRight') s = clamp01(s + step);
    else if (e.key === 'ArrowUp') v = clamp01(v + step);
    else if (e.key === 'ArrowDown') v = clamp01(v - step);
    else if (e.key === 'a' || e.key === 'A') h = (h - hstep + 360) % 360;
    else if (e.key === 'd' || e.key === 'D') h = (h + hstep) % 360;
    else handled = false;
    if (handled) { e.preventDefault(); renderPicker(); }
  });

  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  restartGame();

  // small hook for automated screenshots/tests (no effect on the game)
  window.__mtc = {
    get target() { return targetColor; },
    setHsv: function (a, b, c) { h = a; s = b; v = c; renderPicker(); },
    matchNear: function (k) {
      var t = hexToRgb(targetColor), mx = Math.max(t.r, t.g, t.b) / 255, mn = Math.min(t.r, t.g, t.b) / 255, d = mx - mn, hh = 0;
      if (d) {
        if (mx === t.r / 255) hh = 60 * (((t.g - t.b) / 255 / d) % 6);
        else if (mx === t.g / 255) hh = 60 * ((t.b - t.r) / 255 / d + 2);
        else hh = 60 * ((t.r - t.g) / 255 / d + 4);
      }
      h = Math.round((hh + 360 + (k || 0) * 25) % 360); s = clamp01((mx ? d / mx : 0) - (k || 0) * 0.1); v = clamp01(mx + (k || 0) * 0.08);
      renderPicker();
    }
  };
})();
