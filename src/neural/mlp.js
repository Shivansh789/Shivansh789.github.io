// A small multilayer perceptron with hand-written backpropagation and Adam.
// Pure JavaScript, no dependencies, deterministic for a given seed.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(rng) {
  let u = 0;
  while (u === 0) u = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

export const ACTIVATIONS = {
  tanh: { f: Math.tanh, d: (a) => 1 - a * a }, // derivative in terms of the output a
  relu: { f: (z) => (z > 0 ? z : 0), d: (a) => (a > 0 ? 1 : 0) },
  sigmoid: { f: (z) => 1 / (1 + Math.exp(-z)), d: (a) => a * (1 - a) },
};

const EPS = 1e-12;
const sigmoid = (z) => 1 / (1 + Math.exp(-z));

export function bce(p, y) {
  const q = Math.min(Math.max(p, EPS), 1 - EPS);
  return -(y * Math.log(q) + (1 - y) * Math.log(1 - q));
}

export class MLP {
  /**
   * @param {number[]} sizes layer sizes, e.g. [2, 6, 4, 1]; the last must be 1 (binary output)
   * @param {{activation?: keyof typeof ACTIVATIONS, seed?: number}} opts
   */
  constructor(sizes, { activation = 'tanh', seed = 1 } = {}) {
    if (sizes[sizes.length - 1] !== 1) throw new Error('output layer must have exactly 1 unit');
    if (!ACTIVATIONS[activation]) throw new Error(`unknown activation: ${activation}`);
    this.sizes = sizes.slice();
    this.activation = activation;
    this.act = ACTIVATIONS[activation];
    this.rng = mulberry32(seed);
    this.L = sizes.length - 1; // number of weight layers
    this.W = [];
    this.b = [];
    for (let l = 0; l < this.L; l++) {
      const nin = sizes[l];
      const nout = sizes[l + 1];
      const scale = activation === 'relu' ? Math.sqrt(2 / nin) : Math.sqrt(1 / nin);
      const w = new Float64Array(nout * nin);
      for (let i = 0; i < w.length; i++) w[i] = gaussian(this.rng) * scale;
      this.W.push(w);
      this.b.push(new Float64Array(nout));
    }
    this.a = sizes.map((n) => new Float64Array(n));
    this.gW = this.W.map((w) => new Float64Array(w.length));
    this.gb = this.b.map((b) => new Float64Array(b.length));
    this.mW = this.W.map((w) => new Float64Array(w.length));
    this.vW = this.W.map((w) => new Float64Array(w.length));
    this.mb = this.b.map((b) => new Float64Array(b.length));
    this.vb = this.b.map((b) => new Float64Array(b.length));
    this.t = 0;
  }

  /** Forward pass for one input vector. Returns P(class 1). Activations are kept in this.a. */
  forward(x) {
    this.a[0].set(x);
    for (let l = 0; l < this.L; l++) {
      const nin = this.sizes[l];
      const nout = this.sizes[l + 1];
      const W = this.W[l];
      const b = this.b[l];
      const ain = this.a[l];
      const aout = this.a[l + 1];
      const last = l === this.L - 1;
      for (let j = 0; j < nout; j++) {
        let s = b[j];
        const row = j * nin;
        for (let i = 0; i < nin; i++) s += W[row + i] * ain[i];
        aout[j] = last ? sigmoid(s) : this.act.f(s);
      }
    }
    return this.a[this.L][0];
  }

  predict(x) {
    return this.forward(x);
  }

  /** Accumulate gradients of the BCE loss for one sample into gW / gb. Returns the sample loss. */
  accumulate(x, y) {
    const p = this.forward(x);
    let delta = new Float64Array([p - y]); // dLoss/dz at the output for sigmoid + BCE
    for (let l = this.L - 1; l >= 0; l--) {
      const nin = this.sizes[l];
      const nout = this.sizes[l + 1];
      const W = this.W[l];
      const gW = this.gW[l];
      const gb = this.gb[l];
      const ain = this.a[l];
      for (let j = 0; j < nout; j++) {
        const dj = delta[j];
        gb[j] += dj;
        const row = j * nin;
        for (let i = 0; i < nin; i++) gW[row + i] += dj * ain[i];
      }
      if (l > 0) {
        const next = new Float64Array(nin);
        for (let i = 0; i < nin; i++) {
          let s = 0;
          for (let j = 0; j < nout; j++) s += W[j * nin + i] * delta[j];
          next[i] = s * this.act.d(ain[i]);
        }
        delta = next;
      }
    }
    return bce(p, y);
  }

  zeroGrad() {
    for (let l = 0; l < this.L; l++) {
      this.gW[l].fill(0);
      this.gb[l].fill(0);
    }
  }

  /** One Adam step on a mini-batch given as index list into X / Y. Returns mean batch loss. */
  step(X, Y, idx, lr = 0.03, { beta1 = 0.9, beta2 = 0.999, l2 = 0 } = {}) {
    this.zeroGrad();
    let total = 0;
    for (const k of idx) total += this.accumulate(X[k], Y[k]);
    const n = idx.length || 1;
    this.t += 1;
    const c1 = 1 - Math.pow(beta1, this.t);
    const c2 = 1 - Math.pow(beta2, this.t);
    for (let l = 0; l < this.L; l++) {
      this._adam(this.W[l], this.gW[l], this.mW[l], this.vW[l], n, lr, beta1, beta2, c1, c2, l2);
      this._adam(this.b[l], this.gb[l], this.mb[l], this.vb[l], n, lr, beta1, beta2, c1, c2, 0);
    }
    return total / n;
  }

  _adam(w, g, m, v, n, lr, b1, b2, c1, c2, l2) {
    for (let i = 0; i < w.length; i++) {
      const gi = g[i] / n + l2 * w[i];
      m[i] = b1 * m[i] + (1 - b1) * gi;
      v[i] = b2 * v[i] + (1 - b2) * gi * gi;
      w[i] -= (lr * (m[i] / c1)) / (Math.sqrt(v[i] / c2) + 1e-8);
    }
  }

  loss(X, Y) {
    let s = 0;
    for (let i = 0; i < X.length; i++) s += bce(this.forward(X[i]), Y[i]);
    return X.length ? s / X.length : 0;
  }

  accuracy(X, Y) {
    let ok = 0;
    for (let i = 0; i < X.length; i++) ok += (this.forward(X[i]) >= 0.5 ? 1 : 0) === Y[i] ? 1 : 0;
    return X.length ? ok / X.length : 0;
  }

  /** Largest absolute weight, used to scale the network drawing. */
  maxAbsWeight() {
    let m = 1e-9;
    for (const w of this.W) for (let i = 0; i < w.length; i++) m = Math.max(m, Math.abs(w[i]));
    return m;
  }
}

/** Fisher-Yates shuffle of 0..n-1 using the given rng. */
export function permutation(n, rng) {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
