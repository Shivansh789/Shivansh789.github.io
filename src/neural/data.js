// 2-D classification datasets and input features for the playground. Coordinates lie in [-1, 1].
import { mulberry32, gaussian } from './mlp.js';

export const DATASETS = {
  circle: 'Circle',
  xor: 'XOR',
  spiral: 'Spiral',
  moons: 'Moons',
  blobs: 'Two blobs',
};

const clamp = (v) => Math.max(-1, Math.min(1, v));

/** Returns {X: [[x, y], ...], Y: [0|1, ...]} with `n` points. */
export function makeDataset(name, n = 200, noise = 0.05, seed = 7) {
  const rng = mulberry32(seed);
  const X = [];
  const Y = [];
  const add = (x, y, c) => {
    X.push([clamp(x + gaussian(rng) * noise), clamp(y + gaussian(rng) * noise)]);
    Y.push(c);
  };
  for (let i = 0; i < n; i++) {
    const c = i % 2;
    if (name === 'circle') {
      const a = rng() * 2 * Math.PI;
      const r = c ? 0.3 * Math.sqrt(rng()) : 0.6 + 0.35 * rng();
      add(r * Math.cos(a), r * Math.sin(a), c);
    } else if (name === 'xor') {
      const x = (rng() * 2 - 1) * 0.9;
      const y = (rng() * 2 - 1) * 0.9;
      const px = x > 0 ? 1 : 0;
      const py = y > 0 ? 1 : 0;
      add(x + Math.sign(x) * 0.08, y + Math.sign(y) * 0.08, px ^ py);
    } else if (name === 'spiral') {
      const t = (0.12 + 0.88 * rng()) * 3.2 * Math.PI;
      const r = (t / (3.2 * Math.PI)) * 0.95;
      const a = t + c * Math.PI;
      add(r * Math.cos(a), r * Math.sin(a), c);
    } else if (name === 'moons') {
      const a = rng() * Math.PI;
      if (c) add(0.5 * Math.cos(a) - 0.25, 0.5 * Math.sin(a) - 0.12, 1);
      else add(0.5 * Math.cos(a + Math.PI) + 0.25, 0.5 * Math.sin(a + Math.PI) + 0.12, 0);
    } else {
      // blobs
      add((c ? 0.45 : -0.45) + gaussian(rng) * 0.14, (c ? 0.35 : -0.35) + gaussian(rng) * 0.14, c);
    }
  }
  return { X, Y };
}

export const FEATURES = {
  x: { label: 'x', f: (x) => x },
  y: { label: 'y', f: (_, y) => y },
  x2: { label: 'x²', f: (x) => x * x },
  y2: { label: 'y²', f: (_, y) => y * y },
  xy: { label: 'xy', f: (x, y) => x * y },
  sinx: { label: 'sin x', f: (x) => Math.sin(3 * x) },
  siny: { label: 'sin y', f: (_, y) => Math.sin(3 * y) },
};

export function featurize(point, keys) {
  const [x, y] = point;
  return keys.map((k) => FEATURES[k].f(x, y));
}
