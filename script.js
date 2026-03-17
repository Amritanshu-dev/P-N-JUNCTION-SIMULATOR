/* ============================================================
   p-n Junction Biasing Simulator — JavaScript
   Physics: Shockley Ideal Diode Equation
   I = I₀ * (exp(V / Vt) − 1),  Vt = kT/q
   ============================================================ */

'use strict';

// ── Constants ──────────────────────────────────────────────
const IS   = 1e-9;          // Saturation current (A)
const kB   = 8.617e-5;      // Boltzmann constant (eV/K)
const IDEALITY = 1;         // Ideality factor η

// Material database
const MAT_DB = {
  Si:   { Eg: 1.12, Vbi: 0.70, color: '#9b8aff' },
  Ge:   { Eg: 0.67, Vbi: 0.35, color: '#4fa3e0' },
  GaAs: { Eg: 1.42, Vbi: 0.90, color: '#3ecf8e' },
};

// ── Simulation State ────────────────────────────────────────
const state = {
  V:        0.4,
  T:        300,
  mat:      'Si',
  biasMode: 'forward',
  tab:      'junction',
};

let ivChart     = null;
let lastTheme   = document.body.className.replace('theme-', '');

// ── Physics helpers ─────────────────────────────────────────
const Vt          = ()  => kB * state.T * IDEALITY;
const diodeCurrent = () => IS * (Math.exp(state.V / Vt()) - 1);
const deplWidth   = ()  => {
  const mat  = MAT_DB[state.mat];
  const Veff = Math.max(0.01, mat.Vbi - state.V);
  return parseFloat((Math.sqrt(Veff) * 0.60).toFixed(3));
};
const barrierV    = ()  => Math.max(0, MAT_DB[state.mat].Vbi - state.V);

function fmtCurrent(I) {
  const a = Math.abs(I);
  if (a < 1e-12) return '< 1 pA';
  if (a < 1e-9)  return (I * 1e12).toFixed(2) + ' pA';
  if (a < 1e-6)  return (I * 1e9).toFixed(2)  + ' nA';
  if (a < 1e-3)  return (I * 1e6).toFixed(2)  + ' µA';
  if (a < 1)     return (I * 1e3).toFixed(3)  + ' mA';
  return I.toFixed(4) + ' A';
}

// ── Get current CSS variable value ─────────────────────────
function cv(name) {
  return getComputedStyle(document.documentElement)
    .getPropertyValue(name).trim();
}

// ── Canvas palette (reads CSS vars) ─────────────────────────
function getPalette() {
  return {
    p:    cv('--cv-p'),
    n:    cv('--cv-n'),
    dep:  cv('--cv-dep'),
    ef:   cv('--cv-ef'),
    ec:   cv('--cv-ec'),
    ev:   cv('--cv-ev'),
    grid: cv('--cv-grid'),
    text: cv('--cv-text'),
    bg:   cv('--cv-bg'),
    amber: cv('--accent-amber'),
    purple: cv('--accent-purple'),
    red:  cv('--accent-red'),
  };
}

// ── DRAW: Junction Diagram ──────────────────────────────────
function drawJunction(canvas) {
  const W = canvas.clientWidth  || 600;
  const H = canvas.clientHeight || 260;
  canvas.width  = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  const pal = getPalette();
  const cx  = W / 2;
  const dw  = deplWidth();
  const norm = Math.min(dw / 0.8, 1);
  const dhPx = norm * W * 0.15 + 14;

  // Region fills
  ctx.fillStyle = hexAlpha(pal.p, 0.08);
  ctx.fillRect(0, 0, cx - dhPx, H);
  ctx.fillStyle = hexAlpha(pal.n, 0.08);
  ctx.fillRect(cx + dhPx, 0, W - cx - dhPx, H);

  // Depletion region
  ctx.fillStyle = pal.dep;
  ctx.fillRect(cx - dhPx, 0, dhPx * 2, H);

  // Depletion boundary lines
  ctx.save();
  ctx.setLineDash([5, 6]);
  ctx.strokeStyle = hexAlpha(pal.purple, 0.4);
  ctx.lineWidth   = 1;
  [cx - dhPx, cx + dhPx].forEach(x => {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  });
  ctx.restore();

  // Region labels
  ctx.font      = '600 13px Syne, sans-serif';
  ctx.fillStyle = pal.p;
  ctx.textAlign = 'left';
  ctx.fillText('p-type', 16, 26);
  ctx.fillStyle = pal.n;
  ctx.textAlign = 'right';
  ctx.fillText('n-type', W - 16, 26);

  // Depletion label
  ctx.fillStyle = hexAlpha(pal.purple, 0.8);
  ctx.font      = '500 11px Syne, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`depletion  W = ${dw.toFixed(2)} nm`, cx, H - 12);

  // Carrier circles
  const boost      = Math.min(Math.exp(state.V / Vt()), 6);
  const numCarriers = Math.max(2, Math.round(6 * boost / 6));
  const r = 6;

  for (let i = 0; i < numCarriers; i++) {
    const t   = (i + 0.5) / numCarriers;
    const x   = 18 + t * (cx - dhPx - 36);
    const y   = H * 0.3 + Math.sin(i * 2.1) * (H * 0.22);
    drawCarrierCircle(ctx, x, y, r, pal.p, '+');
  }
  for (let i = 0; i < numCarriers; i++) {
    const t   = (i + 0.5) / numCarriers;
    const x   = cx + dhPx + 18 + t * (W - cx - dhPx - 36);
    const y   = H * 0.3 + Math.sin(i * 1.9 + 1) * (H * 0.22);
    drawCarrierCircle(ctx, x, y, r, pal.n, '−');
  }

  // Current arrow
  if (Math.abs(state.V) > 0.05) {
    drawCurrentArrow(ctx, cx, H, dhPx, pal);
  }

  // Built-in field arrow in depletion region
  drawFieldArrow(ctx, cx, H, pal);

  ctx.textAlign = 'left';
}

function drawCarrierCircle(ctx, x, y, r, color, symbol) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 10px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(symbol, x, y + (symbol === '+' ? 0.5 : 0));
  ctx.textBaseline = 'alphabetic';
}

function drawCurrentArrow(ctx, cx, H, dhPx, pal) {
  const isForward = state.V > 0;
  const color     = isForward ? pal.p : pal.red;
  const dir       = isForward ? -1 : 1;
  const startX    = isForward ? cx + dhPx + 18 : cx - dhPx - 18;
  const len       = 44;
  const y         = H / 2 + 20;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle   = color;
  ctx.lineWidth   = 2;
  ctx.beginPath();
  ctx.moveTo(startX, y);
  ctx.lineTo(startX + dir * len, y);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(startX + dir * len, y);
  ctx.lineTo(startX + dir * (len - 8), y - 5);
  ctx.lineTo(startX + dir * (len - 8), y + 5);
  ctx.closePath();
  ctx.fill();
  ctx.font      = '500 11px Syne, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('I', startX + dir * len / 2, y - 8);
  ctx.restore();
}

function drawFieldArrow(ctx, cx, H, pal) {
  const y = H * 0.72;
  ctx.save();
  ctx.strokeStyle = hexAlpha(pal.purple, 0.6);
  ctx.fillStyle   = hexAlpha(pal.purple, 0.6);
  ctx.lineWidth   = 1.5;
  const len = 22;
  ctx.beginPath();
  ctx.moveTo(cx + len, y);
  ctx.lineTo(cx - len, y);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - len, y);
  ctx.lineTo(cx - len + 7, y - 4);
  ctx.lineTo(cx - len + 7, y + 4);
  ctx.closePath();
  ctx.fill();
  ctx.font      = '10px Syne, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('E-field', cx, y - 7);
  ctx.restore();
}

// ── DRAW: Energy Band Diagram ───────────────────────────────
function drawBand(canvas) {
  const W = canvas.clientWidth  || 600;
  const H = canvas.clientHeight || 260;
  canvas.width  = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  const pal  = getPalette();
  const mat  = MAT_DB[state.mat];
  const cx   = W / 2;
  const dw   = deplWidth();
  const norm = Math.min(dw / 0.8, 1);
  const dhPx = norm * W * 0.15 + 14;

  const Veff   = mat.Vbi - state.V;
  const scale  = (H * 0.55) / 2.0;
  const midY   = H * 0.55;

  const pEc = midY - mat.Eg * scale * 0.4;
  const pEv = pEc + mat.Eg * scale;
  const nEc = pEc - Veff * scale * 0.5;
  const nEv = nEc + mat.Eg * scale;

  // Fermi level
  const efY = (pEc + pEv) / 2 + scale * 0.1;
  ctx.save();
  ctx.setLineDash([6, 5]);
  ctx.strokeStyle = pal.ef;
  ctx.lineWidth   = 1.5;
  ctx.beginPath();
  ctx.moveTo(20, efY);
  ctx.lineTo(W - 20, efY);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = pal.amber;
  ctx.font      = '500 11px JetBrains Mono, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('Ef', 5, efY - 4);

  // Draw Ec band
  drawBandLine(ctx, 0, W, cx, dhPx, pEc, nEc, pal.ec, 2);
  // Draw Ev band
  drawBandLine(ctx, 0, W, cx, dhPx, pEv, nEv, pal.ev, 2);

  // Band fill (bandgap shading)
  ctx.save();
  ctx.globalAlpha = 0.06;
  ctx.fillStyle   = pal.p;
  const pathEc = buildBandPath(W, cx, dhPx, pEc, nEc);
  const pathEv = buildBandPath(W, cx, dhPx, pEv, nEv);
  ctx.beginPath();
  traceBandPath(ctx, pathEc);
  traceReversePath(ctx, pathEv);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Labels
  ctx.font      = '500 11px JetBrains Mono, monospace';
  ctx.fillStyle = pal.ec;
  ctx.textAlign = 'left';
  ctx.fillText('Ec', 6, pEc - 4);
  ctx.fillStyle = pal.ev;
  ctx.fillText('Ev', 6, pEv + 13);

  // Bandgap annotation
  const annotX = 40;
  ctx.save();
  ctx.strokeStyle = hexAlpha(pal.text, 0.4);
  ctx.lineWidth   = 1;
  ctx.setLineDash([2, 3]);
  ctx.beginPath(); ctx.moveTo(annotX, pEc); ctx.lineTo(annotX, pEv); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = hexAlpha(pal.text, 0.6);
  ctx.font      = '10px JetBrains Mono, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('Eg=' + mat.Eg + 'eV', annotX, (pEc + pEv) / 2 + 4);

  // qV label
  ctx.fillStyle = pal.amber;
  ctx.font      = '11px JetBrains Mono, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('qV = ' + state.V.toFixed(2) + ' eV', W / 2, H - 10);
  ctx.textAlign = 'left';
}

function drawBandLine(ctx, x0, W, cx, dhPx, pY, nY, color, lw) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth   = lw;
  ctx.beginPath();
  ctx.moveTo(x0, pY);
  ctx.lineTo(cx - dhPx, pY);
  ctx.bezierCurveTo(cx - dhPx / 2, pY, cx + dhPx / 2, nY, cx + dhPx, nY);
  ctx.lineTo(W, nY);
  ctx.stroke();
  ctx.restore();
}

function buildBandPath(W, cx, dhPx, pY, nY) {
  return { W, cx, dhPx, pY, nY };
}

function traceBandPath(ctx, p) {
  ctx.moveTo(0, p.pY);
  ctx.lineTo(p.cx - p.dhPx, p.pY);
  ctx.bezierCurveTo(p.cx - p.dhPx / 2, p.pY, p.cx + p.dhPx / 2, p.nY, p.cx + p.dhPx, p.nY);
  ctx.lineTo(p.W, p.nY);
}

function traceReversePath(ctx, p) {
  ctx.lineTo(p.W, p.nY);
  ctx.lineTo(p.cx + p.dhPx, p.nY);
  ctx.bezierCurveTo(p.cx + p.dhPx / 2, p.nY, p.cx - p.dhPx / 2, p.pY, p.cx - p.dhPx, p.pY);
  ctx.lineTo(0, p.pY);
}

// ── DRAW: I-V Curve ─────────────────────────────────────────
function drawIV(canvas) {
  const W = canvas.clientWidth  || 600;
  const H = canvas.clientHeight || 260;
  canvas.width  = W;
  canvas.height = H;

  if (ivChart) { ivChart.destroy(); ivChart = null; }

  const pal = getPalette();
  const vt  = Vt();

  const labels = [];
  const data   = [];
  for (let v = -2.0; v <= 0.72; v += 0.04) {
    const vr = parseFloat(v.toFixed(2));
    labels.push(vr);
    const I = IS * (Math.exp(vr / vt) - 1);
    data.push(parseFloat(Math.min(Math.max(I * 1e6, -0.005), 2000).toFixed(5)));
  }

  const opV = parseFloat(state.V.toFixed(2));
  const opI = parseFloat((diodeCurrent() * 1e6).toFixed(5));
  const clampedOpI = Math.min(Math.max(opI, -0.01), 2000);

  const gridColor = hexAlpha(pal.text, 0.1);
  const tickColor = hexAlpha(pal.text, 0.5);

  ivChart = new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'I-V characteristic',
          data,
          borderColor:      pal.ec,
          borderWidth:      2.5,
          pointRadius:      0,
          tension:          0.35,
          fill:             false,
        },
        {
          label:                'Operating point',
          data:                 [{ x: opV, y: clampedOpI }],
          parsing:              false,
          type:                 'scatter',
          pointRadius:          8,
          pointHoverRadius:     10,
          pointBackgroundColor: pal.amber,
          pointBorderColor:     'transparent',
        },
      ],
    },
    options: {
      responsive:           false,
      animation:            false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (item) => {
              if (item.datasetIndex === 1) {
                return `V=${item.parsed.x.toFixed(2)}V   I=${item.parsed.y.toFixed(2)}µA`;
              }
              return `I = ${item.parsed.y.toFixed(3)} µA`;
            },
          },
        },
      },
      scales: {
        x: {
          title: { display: true, text: 'Voltage  (V)', color: tickColor, font: { size: 11, family: 'JetBrains Mono' } },
          ticks: { maxTicksLimit: 8, color: tickColor, font: { size: 10 } },
          grid:  { color: gridColor },
        },
        y: {
          title: { display: true, text: 'Current  (µA)', color: tickColor, font: { size: 11, family: 'JetBrains Mono' } },
          ticks: { maxTicksLimit: 6, color: tickColor, font: { size: 10 }, callback: (v) => v.toFixed(1) },
          grid:  { color: gridColor },
          min:   -0.02,
          max:   Math.min(clampedOpI * 1.6 + 2, 1000),
        },
      },
    },
  });
}

// ── DRAW: Carrier Profile ────────────────────────────────────
function drawCarrierProfile(canvas) {
  const W = canvas.clientWidth  || 600;
  const H = canvas.clientHeight || 140;
  canvas.width  = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  const pal  = getPalette();
  const cx   = W / 2;
  const dw   = deplWidth();
  const norm = Math.min(dw / 0.8, 1);
  const dhPx = norm * W * 0.15 + 14;

  // Depletion fill
  ctx.fillStyle = pal.dep;
  ctx.fillRect(cx - dhPx, 0, dhPx * 2, H);

  // Carrier boost from bias
  const boost  = Math.min(Math.exp(Math.max(state.V, 0) / Vt()), 20);
  const holeH  = Math.min(H * 0.7 * (0.5 + boost / 40), H * 0.88);
  const elecH  = Math.min(H * 0.7 * (0.5 + boost / 40), H * 0.88);

  // Hole profile (p-side)
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, H - holeH * 0.5);
  for (let x = 0; x <= cx - dhPx; x += 3) {
    const frac = x / Math.max(cx - dhPx, 1);
    const y    = H - holeH * (0.5 + frac * 0.5 * expdecay(frac));
    ctx.lineTo(x, y);
  }
  ctx.lineTo(cx - dhPx, H);
  ctx.closePath();
  ctx.fillStyle = hexAlpha(pal.p, 0.4);
  ctx.fill();

  // Electron profile (n-side)
  ctx.beginPath();
  ctx.moveTo(W, H);
  ctx.lineTo(W, H - elecH * 0.5);
  for (let x = W; x >= cx + dhPx; x -= 3) {
    const frac = (W - x) / Math.max(W - cx - dhPx, 1);
    const y    = H - elecH * (0.5 + frac * 0.5 * expdecay(frac));
    ctx.lineTo(x, y);
  }
  ctx.lineTo(cx + dhPx, H);
  ctx.closePath();
  ctx.fillStyle = hexAlpha(pal.n, 0.4);
  ctx.fill();

  // Minority carriers (inject across junction in forward bias)
  if (state.V > 0.1) {
    const injectLen = Math.min((state.V / 0.7) * (W * 0.2), W * 0.18);
    ctx.beginPath();
    ctx.moveTo(cx + dhPx, H);
    for (let x = cx + dhPx; x <= cx + dhPx + injectLen; x += 2) {
      const f = (x - cx - dhPx) / injectLen;
      const y = H - holeH * 0.4 * Math.exp(-f * 4);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(cx + dhPx + injectLen, H);
    ctx.closePath();
    ctx.fillStyle = hexAlpha(pal.p, 0.25);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx - dhPx, H);
    for (let x = cx - dhPx; x >= cx - dhPx - injectLen; x -= 2) {
      const f = (cx - dhPx - x) / injectLen;
      const y = H - elecH * 0.4 * Math.exp(-f * 4);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(cx - dhPx - injectLen, H);
    ctx.closePath();
    ctx.fillStyle = hexAlpha(pal.n, 0.25);
    ctx.fill();
  }

  // Labels
  ctx.font      = '500 11px Syne, sans-serif';
  ctx.fillStyle = pal.p;
  ctx.textAlign = 'left';
  ctx.fillText('holes (p)', 8, 16);
  ctx.fillStyle = pal.n;
  ctx.textAlign = 'right';
  ctx.fillText('electrons (n)', W - 8, 16);
  ctx.fillStyle = hexAlpha(pal.purple, 0.7);
  ctx.textAlign = 'center';
  ctx.fillText('depletion W', cx, H - 6);
  ctx.textAlign = 'left';
}

function expdecay(f) { return 1 - Math.exp(-f * 5); }

// ── RENDER: dispatch to correct draw fn ─────────────────────
function render() {
  const mainCanvas    = document.getElementById('mainCanvas');
  const carrierCanvas = document.getElementById('carrierCanvas');

  if (!mainCanvas) return;

  if (state.tab === 'junction') drawJunction(mainCanvas);
  else if (state.tab === 'band') drawBand(mainCanvas);
  else if (state.tab === 'iv')   drawIV(mainCanvas);

  drawCarrierProfile(carrierCanvas);
  updateMetrics();
  updateLegend();
  updateStatusTags();
}

// ── UPDATE: metrics panel ────────────────────────────────────
function updateMetrics() {
  const I = diodeCurrent();
  safeSet('m-current',   fmtCurrent(I));
  safeSet('m-depletion', deplWidth().toFixed(2) + ' nm');
  safeSet('m-barrier',   barrierV().toFixed(3) + ' V');
  safeSet('m-vt',        (Vt() * 1000).toFixed(2) + ' mV');
  safeSet('chipMat',     state.mat);
}

// ── UPDATE: legend below main canvas ────────────────────────
function updateLegend() {
  const el  = document.getElementById('vizLegend');
  if (!el) return;
  const pal = getPalette();

  if (state.tab === 'junction') {
    el.innerHTML = legendItem(pal.p, 'p-type (holes)')
                 + legendItem(pal.n, 'n-type (electrons)')
                 + legendItem(pal.dep.replace(/rgba\(/, 'rgba(').slice(0, -2) + ', 1)', 'depletion region');
  } else if (state.tab === 'band') {
    el.innerHTML = legendItem(pal.ec, 'Conduction band (Ec)')
                 + legendItem(pal.ev, 'Valence band (Ev)')
                 + legendItem(pal.ef, 'Fermi level (Ef)');
  } else {
    el.innerHTML = legendItem(pal.ec, 'I-V characteristic')
                 + legendItem(pal.amber, 'Operating point');
  }
}

function legendItem(color, label) {
  return `<div class="legend-item">
    <div class="legend-dot" style="background:${color}"></div>
    <span>${label}</span>
  </div>`;
}

// ── UPDATE: status tags ──────────────────────────────────────
function updateStatusTags() {
  const el = document.getElementById('statusTags');
  if (!el) return;

  if (state.biasMode === 'forward') {
    el.innerHTML = stag('fwd', 'Forward biased')
                 + stag('fwd', 'Depletion narrows')
                 + stag('fwd', 'Majority carriers flow');
  } else if (state.biasMode === 'reverse') {
    el.innerHTML = stag('rev', 'Reverse biased')
                 + stag('rev', 'Depletion widens')
                 + stag('rev', 'Leakage current only');
  } else {
    el.innerHTML = stag('zero', 'No bias — equilibrium')
                 + stag('zero', 'No net current');
  }
}

function stag(type, text) {
  return `<span class="stag stag-${type}">${text}</span>`;
}

// ── CONTROLS: setBias ────────────────────────────────────────
function setBias(mode) {
  state.biasMode = mode;
  const vals = { forward: 0.4, zero: 0.0, reverse: -2.0 };
  state.V = vals[mode];

  const slider = document.getElementById('voltSlider');
  if (slider) { slider.value = state.V; }
  safeSet('voltLabel', state.V.toFixed(2) + ' V');

  ['fwd','zero','rev'].forEach(b => {
    const btn = document.getElementById('btn-' + b);
    if (btn) btn.classList.remove('active');
  });
  const map = { forward: 'fwd', zero: 'zero', reverse: 'rev' };
  const activeBtn = document.getElementById('btn-' + map[mode]);
  if (activeBtn) activeBtn.classList.add('active');

  render();
}

// ── CONTROLS: onVoltChange ───────────────────────────────────
function onVoltChange(v) {
  state.V = parseFloat(v);
  state.biasMode = state.V > 0.05 ? 'forward' : state.V < -0.05 ? 'reverse' : 'zero';
  safeSet('voltLabel', state.V.toFixed(2) + ' V');

  ['fwd','zero','rev'].forEach(b => {
    const btn = document.getElementById('btn-' + b);
    if (btn) btn.classList.remove('active');
  });
  const map = { forward: 'btn-fwd', zero: 'btn-zero', reverse: 'btn-rev' };
  const btn = document.getElementById(map[state.biasMode]);
  if (btn) btn.classList.add('active');

  render();
}

// ── CONTROLS: onTempChange ───────────────────────────────────
function onTempChange(t) {
  state.T = parseInt(t, 10);
  safeSet('tempLabel', t + ' K');
  render();
}

// ── CONTROLS: onMatChange ────────────────────────────────────
function onMatChange(mat) {
  state.mat = mat;
  document.querySelectorAll('.mat-card').forEach(c => {
    c.classList.toggle('active', c.dataset.mat === mat);
  });
  safeSet('chipMat', mat);
  render();
}

// ── CONTROLS: setTab ─────────────────────────────────────────
function setTab(tab) {
  state.tab = tab;
  ['junction','band','iv'].forEach(t => {
    const btn = document.getElementById('tab-' + t);
    if (btn) btn.classList.toggle('active', t === tab);
  });
  render();
}

// ── CONTROLS: theme switcher ─────────────────────────────────
document.querySelectorAll('.theme-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const theme = btn.dataset.theme;
    document.body.className    = 'theme-' + theme;
    document.querySelectorAll('.theme-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    // Slight delay to let CSS vars update before redraw
    setTimeout(render, 40);
  });
});

// ── UTILITY ─────────────────────────────────────────────────
function safeSet(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

function hexAlpha(color, alpha) {
  // If already rgba, replace alpha
  if (color.startsWith('rgba(')) {
    return color.replace(/[\d.]+\)$/, alpha + ')');
  }
  // If hex
  if (color.startsWith('#')) {
    const r = parseInt(color.slice(1,3), 16);
    const g = parseInt(color.slice(3,5), 16);
    const b = parseInt(color.slice(5,7), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  // If rgb()
  if (color.startsWith('rgb(')) {
    return color.replace('rgb(', 'rgba(').replace(')', `,${alpha})`);
  }
  return color;
}

// ── RESIZE ──────────────────────────────────────────────────
let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(render, 60);
});

// ── INIT ─────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  setTimeout(render, 80);
});

// Expose controls globally (called from HTML)
window.setBias      = setBias;
window.onVoltChange = onVoltChange;
window.onTempChange = onTempChange;
window.onMatChange  = onMatChange;
window.setTab       = setTab;