// Interactive playground: train a small neural network in the browser and watch it learn.
import { MLP, mulberry32, permutation } from '../neural/mlp.js';
import { DATASETS, FEATURES, featurize, makeDataset } from '../neural/data.js';

const GRID = 44; // heatmap resolution (cells per side)
const SIZE = 360; // heatmap logical size in px
const NET_W = 560;
const NET_H = 300;
const LOSS_W = 560;
const LOSS_H = 110;
const BATCH = 16;
const HISTORY = 400;

const css = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

function prepareCanvas(canvas, w, h) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

export function mountPlayground(root) {
  const s = {
    dataset: 'circle',
    noise: 0.05,
    features: ['x', 'y'],
    hiddenLayers: 2,
    neurons: 4,
    activation: 'tanh',
    lr: 0.03,
    playing: false,
    addClass: 1,
    seed: 1,
    epoch: 0,
    probe: null,
    visible: true,
    raf: 0,
    frames: 0,
  };
  let pts = []; // {p:[x,y], y:0|1, train:boolean}
  let net;
  let rng = mulberry32(5);
  let lossHist = { train: [], test: [] };

  // ------------------------------------------------------------------ DOM
  root.innerHTML = `
    <div class="pg-controls" role="group" aria-label="Playground controls">
      <label>Dataset
        <select data-k="dataset">${Object.entries(DATASETS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      </label>
      <label>Noise <output data-o="noise"></output>
        <input type="range" data-k="noise" min="0" max="0.25" step="0.01" />
      </label>
      <label>Hidden layers
        <select data-k="hiddenLayers"><option>0</option><option>1</option><option>2</option><option>3</option></select>
      </label>
      <label>Neurons per layer <output data-o="neurons"></output>
        <input type="range" data-k="neurons" min="1" max="8" step="1" />
      </label>
      <label>Activation
        <select data-k="activation"><option>tanh</option><option>relu</option><option>sigmoid</option></select>
      </label>
      <label>Learning rate
        <select data-k="lr"><option>0.003</option><option>0.01</option><option>0.03</option><option>0.1</option><option>0.3</option></select>
      </label>
    </div>
    <fieldset class="pg-features"><legend>Input features</legend>
      ${Object.entries(FEATURES).map(([k, f]) => `<label class="chip"><input type="checkbox" data-f="${k}"><span>${f.label}</span></label>`).join('')}
    </fieldset>
    <div class="pg-main">
      <div class="pg-left">
        <canvas data-c="heat" aria-label="Decision boundary. Hover to probe a point, click to add a point."></canvas>
        <div class="pg-add" role="group" aria-label="Class to add when clicking the plot">
          <span>Click the plot to add</span>
          <button type="button" data-add="0" class="dot a">orange</button>
          <button type="button" data-add="1" class="dot b">blue</button>
        </div>
      </div>
      <div class="pg-right">
        <canvas data-c="net" aria-label="Network diagram. Line colour shows weight sign, thickness shows size."></canvas>
        <canvas data-c="loss" aria-label="Loss curve"></canvas>
        <div class="pg-stats" aria-live="off">
          <span>epoch <b data-s="epoch">0</b></span>
          <span>train loss <b data-s="train">–</b></span>
          <span>test loss <b data-s="test">–</b></span>
          <span>accuracy <b data-s="acc">–</b></span>
        </div>
        <div class="pg-actions">
          <button type="button" data-a="play" class="btn primary">Train</button>
          <button type="button" data-a="step" class="btn">Step</button>
          <button type="button" data-a="reset" class="btn">Reset</button>
        </div>
      </div>
    </div>`;
  const $ = (sel) => root.querySelector(sel);
  const heat = $('[data-c="heat"]');
  const netC = $('[data-c="net"]');
  const lossC = $('[data-c="loss"]');
  const heatCtx = prepareCanvas(heat, SIZE, SIZE);
  const netCtx = prepareCanvas(netC, NET_W, NET_H);
  const lossCtx = prepareCanvas(lossC, LOSS_W, LOSS_H);
  const off = document.createElement('canvas');
  off.width = off.height = GRID;
  const offCtx = off.getContext('2d');
  const img = offCtx.createImageData(GRID, GRID);

  // ------------------------------------------------------------------ model & data
  const featKeys = () => Object.keys(FEATURES).filter((k) => s.features.includes(k));
  const layerSizes = () => [featKeys().length, ...Array(s.hiddenLayers).fill(s.neurons), 1];

  function buildNet() {
    net = new MLP(layerSizes(), { activation: s.activation, seed: s.seed });
    s.epoch = 0;
    lossHist = { train: [], test: [] };
    rng = mulberry32(5 + s.seed);
  }
  function buildData() {
    const { X, Y } = makeDataset(s.dataset, 240, s.noise, 7 + s.seed);
    pts = X.map((p, i) => ({ p, y: Y[i], train: i % 10 < 7 }));
  }
  const split = (train) => {
    const sel = pts.filter((q) => q.train === train);
    return { X: sel.map((q) => featurize(q.p, featKeys())), Y: sel.map((q) => q.y) };
  };

  function trainEpochs(n) {
    const { X, Y } = split(true);
    if (!X.length) return;
    for (let e = 0; e < n; e++) {
      const order = permutation(X.length, rng);
      for (let i = 0; i < order.length; i += BATCH) net.step(X, Y, order.slice(i, i + BATCH), s.lr);
      s.epoch += 1;
    }
    const te = split(false);
    lossHist.train.push(net.loss(X, Y));
    lossHist.test.push(te.X.length ? net.loss(te.X, te.Y) : NaN);
    if (lossHist.train.length > HISTORY) {
      lossHist.train.shift();
      lossHist.test.shift();
    }
  }

  // ------------------------------------------------------------------ drawing
  function drawHeat() {
    const a = hexToRgb(css('--pg-a', '#f59e0b'));
    const b = hexToRgb(css('--pg-b', '#38bdf8'));
    const bg = hexToRgb(css('--pg-bg', '#0b1020'));
    const keys = featKeys();
    for (let j = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        const x = ((i + 0.5) / GRID) * 2 - 1;
        const y = 1 - ((j + 0.5) / GRID) * 2;
        const p = net.forward(featurize([x, y], keys));
        const strength = Math.abs(p - 0.5) * 2; // 0 at the boundary, 1 when sure
        const c = mix(bg, p >= 0.5 ? b : a, 0.1 + 0.5 * strength);
        const k = (j * GRID + i) * 4;
        img.data[k] = c[0];
        img.data[k + 1] = c[1];
        img.data[k + 2] = c[2];
        img.data[k + 3] = 255;
      }
    }
    offCtx.putImageData(img, 0, 0);
    heatCtx.imageSmoothingEnabled = true;
    heatCtx.imageSmoothingQuality = 'high';
    heatCtx.drawImage(off, 0, 0, SIZE, SIZE);
    const stroke = css('--pg-point-stroke', '#e5e7eb');
    for (const q of pts) {
      const px = ((q.p[0] + 1) / 2) * SIZE;
      const py = ((1 - q.p[1]) / 2) * SIZE;
      heatCtx.beginPath();
      heatCtx.arc(px, py, q.train ? 3.6 : 3, 0, Math.PI * 2);
      heatCtx.fillStyle = `rgb(${(q.y ? b : a).join(',')})`;
      heatCtx.fill();
      heatCtx.lineWidth = q.train ? 1.2 : 1.6;
      heatCtx.strokeStyle = q.train ? stroke : css('--pg-test-stroke', '#ffffff');
      if (!q.train) heatCtx.setLineDash([2, 2]);
      heatCtx.stroke();
      heatCtx.setLineDash([]);
    }
    if (s.probe) {
      const px = ((s.probe[0] + 1) / 2) * SIZE;
      const py = ((1 - s.probe[1]) / 2) * SIZE;
      heatCtx.strokeStyle = stroke;
      heatCtx.lineWidth = 1;
      heatCtx.beginPath();
      heatCtx.moveTo(px - 8, py);
      heatCtx.lineTo(px + 8, py);
      heatCtx.moveTo(px, py - 8);
      heatCtx.lineTo(px, py + 8);
      heatCtx.stroke();
    }
  }

  function drawNet() {
    const ctx = netCtx;
    ctx.clearRect(0, 0, NET_W, NET_H);
    const sizes = net.sizes;
    const maxW = net.maxAbsWeight();
    const a = hexToRgb(css('--pg-a', '#f59e0b'));
    const b = hexToRgb(css('--pg-b', '#38bdf8'));
    const text = css('--muted', '#94a3b8');
    const pad = 54;
    const xs = sizes.map((_, l) => pad + (l / (sizes.length - 1)) * (NET_W - pad * 2));
    const ys = sizes.map((n) => Array.from({ length: n }, (_, i) => ((i + 1) / (n + 1)) * NET_H));
    // activations at the probe (or the origin) for node fill
    const probe = s.probe || [0, 0];
    net.forward(featurize(probe, featKeys()));
    for (let l = 0; l < net.L; l++) {
      const nin = sizes[l];
      for (let j = 0; j < sizes[l + 1]; j++) {
        for (let i = 0; i < nin; i++) {
          const w = net.W[l][j * nin + i];
          const m = Math.abs(w) / maxW;
          ctx.strokeStyle = `rgba(${(w >= 0 ? b : a).join(',')},${0.12 + 0.7 * m})`;
          ctx.lineWidth = 0.4 + 3.2 * m;
          ctx.beginPath();
          ctx.moveTo(xs[l], ys[l][i]);
          ctx.lineTo(xs[l + 1], ys[l + 1][j]);
          ctx.stroke();
        }
      }
    }
    const bgc = css('--pg-bg', '#0b1020');
    for (let l = 0; l < sizes.length; l++) {
      for (let i = 0; i < sizes[l]; i++) {
        const raw = net.a[l][i];
        const signed = l === 0 || (l < sizes.length - 1 && net.activation === 'tanh');
        const v = signed ? (raw + 1) / 2 : raw;
        const c = mix(a, b, Math.min(1, Math.max(0, v)));
        ctx.beginPath();
        ctx.arc(xs[l], ys[l][i], 8, 0, Math.PI * 2);
        ctx.fillStyle = `rgb(${c.join(',')})`;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = bgc;
        ctx.stroke();
      }
    }
    ctx.fillStyle = text;
    ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'right';
    featKeys().forEach((k, i) => ctx.fillText(FEATURES[k].label, xs[0] - 14, ys[0][i] + 4));
    ctx.textAlign = 'center';
    ctx.fillText('input', xs[0], NET_H - 6);
    ctx.fillText('output', xs[sizes.length - 1], NET_H - 6);
    if (sizes.length > 2) ctx.fillText('hidden layers', (xs[1] + xs[sizes.length - 2]) / 2, NET_H - 6);
  }

  function drawLoss() {
    const ctx = lossCtx;
    ctx.clearRect(0, 0, LOSS_W, LOSS_H);
    const colA = css('--pg-a', '#f59e0b');
    const colB = css('--pg-b', '#38bdf8');
    ctx.strokeStyle = css('--border', '#243044');
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, LOSS_W - 1, LOSS_H - 1);
    const n = lossHist.train.length;
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = colB;
    ctx.fillText('train loss', 10, 14);
    ctx.fillStyle = colA;
    ctx.fillText('test loss', 76, 14);
    if (n < 2) return;
    const maxV = Math.min(1.5, Math.max(0.2, ...lossHist.train, ...lossHist.test.filter(Number.isFinite)));
    const line = (arr, color) => {
      ctx.beginPath();
      let started = false;
      arr.forEach((v, i) => {
        if (!Number.isFinite(v)) return;
        const x = 6 + (i / (n - 1)) * (LOSS_W - 12);
        const y = LOSS_H - 6 - Math.min(v / maxV, 1) * (LOSS_H - 28);
        if (started) ctx.lineTo(x, y);
        else {
          ctx.moveTo(x, y);
          started = true;
        }
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      ctx.stroke();
    };
    line(lossHist.train, colB);
    line(lossHist.test, colA);
  }

  function updateStats() {
    const tr = split(true);
    const te = split(false);
    const set = (k, v) => ($(`[data-s="${k}"]`).textContent = v);
    set('epoch', s.epoch);
    set('train', tr.X.length ? net.loss(tr.X, tr.Y).toFixed(3) : '–');
    set('test', te.X.length ? net.loss(te.X, te.Y).toFixed(3) : '–');
    set('acc', te.X.length ? `${Math.round(net.accuracy(te.X, te.Y) * 100)}%` : '–');
  }

  function render() {
    drawHeat();
    drawNet();
    drawLoss();
    updateStats();
  }

  // ------------------------------------------------------------------ loop
  function tick() {
    s.raf = 0;
    if (!s.playing || !s.visible) return;
    trainEpochs(1);
    s.frames += 1;
    render();
    s.raf = requestAnimationFrame(tick);
  }
  function setPlaying(on) {
    s.playing = on;
    $('[data-a="play"]').textContent = on ? 'Pause' : 'Train';
    $('[data-a="play"]').setAttribute('aria-pressed', String(on));
    if (on && !s.raf) s.raf = requestAnimationFrame(tick);
  }
  function resetAll({ data = false } = {}) {
    s.seed += 1;
    if (data) buildData();
    buildNet();
    render();
  }

  // ------------------------------------------------------------------ wiring
  function syncControls() {
    root.querySelectorAll('[data-k]').forEach((el) => {
      el.value = String(s[el.dataset.k]);
      const out = root.querySelector(`[data-o="${el.dataset.k}"]`);
      if (out) out.textContent = el.value;
    });
    root.querySelectorAll('[data-f]').forEach((el) => (el.checked = s.features.includes(el.dataset.f)));
    root.querySelectorAll('[data-add]').forEach((el) => el.setAttribute('aria-pressed', String(Number(el.dataset.add) === s.addClass)));
  }
  root.querySelectorAll('[data-k]').forEach((el) => {
    el.addEventListener('input', () => {
      const k = el.dataset.k;
      s[k] = ['noise', 'lr'].includes(k) ? parseFloat(el.value) : ['hiddenLayers', 'neurons'].includes(k) ? parseInt(el.value, 10) : el.value;
      const out = root.querySelector(`[data-o="${k}"]`);
      if (out) out.textContent = el.value;
      resetAll({ data: k === 'dataset' || k === 'noise' });
    });
  });
  root.querySelectorAll('[data-f]').forEach((el) => {
    el.addEventListener('change', () => {
      const next = Object.keys(FEATURES).filter((k) => (k === el.dataset.f ? el.checked : s.features.includes(k)));
      if (!next.length) {
        el.checked = true; // at least one input is required
        return;
      }
      s.features = next;
      resetAll();
    });
  });
  root.querySelectorAll('[data-add]').forEach((el) =>
    el.addEventListener('click', () => {
      s.addClass = Number(el.dataset.add);
      syncControls();
    }),
  );
  $('[data-a="play"]').addEventListener('click', () => setPlaying(!s.playing));
  $('[data-a="step"]').addEventListener('click', () => {
    setPlaying(false);
    trainEpochs(1);
    render();
  });
  $('[data-a="reset"]').addEventListener('click', () => {
    setPlaying(false);
    resetAll({ data: true });
  });

  const toPoint = (ev) => {
    const r = heat.getBoundingClientRect();
    const x = ((ev.clientX - r.left) / r.width) * 2 - 1;
    const y = 1 - ((ev.clientY - r.top) / r.height) * 2;
    return [Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, y))];
  };
  heat.addEventListener('pointermove', (ev) => {
    s.probe = toPoint(ev);
    if (!s.playing) render();
  });
  heat.addEventListener('pointerleave', () => {
    s.probe = null;
    if (!s.playing) render();
  });
  heat.addEventListener('click', (ev) => {
    pts.push({ p: toPoint(ev), y: s.addClass, train: true });
    render();
  });

  // ------------------------------------------------------------------ start
  syncControls();
  buildData();
  buildNet();
  render();

  return {
    setVisible(v) {
      s.visible = v;
      if (v && s.playing && !s.raf) s.raf = requestAnimationFrame(tick);
    },
    refreshTheme: render,
    get state() {
      return s;
    },
  };
}
