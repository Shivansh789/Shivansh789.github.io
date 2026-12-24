import test from 'node:test';
import assert from 'node:assert/strict';
import { MLP, mulberry32, permutation, bce } from '../src/neural/mlp.js';
import { makeDataset, featurize, DATASETS } from '../src/neural/data.js';

function train(net, X, Y, epochs, { lr = 0.03, batch = 16, seed = 3 } = {}) {
  const rng = mulberry32(seed);
  for (let e = 0; e < epochs; e++) {
    const order = permutation(X.length, rng);
    for (let i = 0; i < order.length; i += batch) net.step(X, Y, order.slice(i, i + batch), lr);
  }
}

for (const activation of ['tanh', 'relu', 'sigmoid']) {
  test(`analytic gradients match numeric gradients (${activation})`, () => {
    const net = new MLP([3, 4, 3, 1], { activation, seed: 11 });
    const x = [0.3, -0.7, 0.5];
    const y = 1;
    net.zeroGrad();
    net.accumulate(x, y);
    const h = 1e-6;
    let worst = 0;
    for (let l = 0; l < net.L; l++) {
      for (const [param, grad] of [[net.W[l], net.gW[l]], [net.b[l], net.gb[l]]]) {
        for (let i = 0; i < param.length; i++) {
          const orig = param[i];
          param[i] = orig + h;
          const up = bce(net.forward(x), y);
          param[i] = orig - h;
          const down = bce(net.forward(x), y);
          param[i] = orig;
          const numeric = (up - down) / (2 * h);
          worst = Math.max(worst, Math.abs(numeric - grad[i]));
        }
      }
    }
    assert.ok(worst < 1e-5, `max gradient error ${worst}`);
  });
}

test('learns XOR with a small hidden layer', () => {
  const X = [[0, 0], [0, 1], [1, 0], [1, 1]];
  const Y = [0, 1, 1, 0];
  const net = new MLP([2, 4, 1], { activation: 'tanh', seed: 5 });
  train(net, X, Y, 1500, { lr: 0.05, batch: 4 });
  assert.equal(net.accuracy(X, Y), 1);
  assert.ok(net.loss(X, Y) < 0.05);
});

test('a network with no hidden layer cannot learn XOR', () => {
  const X = [[0, 0], [0, 1], [1, 0], [1, 1]];
  const Y = [0, 1, 1, 0];
  const net = new MLP([2, 1], { seed: 5 });
  train(net, X, Y, 800, { lr: 0.05, batch: 4 });
  assert.ok(net.accuracy(X, Y) <= 0.75);
});

test('learns the circle dataset, generalising to held-out points', () => {
  const { X, Y } = makeDataset('circle', 300, 0.04, 21);
  const feats = ['x', 'y', 'x2', 'y2'];
  const F = X.map((p) => featurize(p, feats));
  const Ftr = F.slice(0, 200), Ytr = Y.slice(0, 200);
  const Fte = F.slice(200), Yte = Y.slice(200);
  const net = new MLP([feats.length, 4, 1], { activation: 'tanh', seed: 2 });
  train(net, Ftr, Ytr, 150);
  assert.ok(net.accuracy(Ftr, Ytr) > 0.95, `train acc ${net.accuracy(Ftr, Ytr)}`);
  assert.ok(net.accuracy(Fte, Yte) > 0.9, `test acc ${net.accuracy(Fte, Yte)}`);
});

test('learns the spiral with a deeper network', () => {
  const { X, Y } = makeDataset('spiral', 240, 0.02, 4);
  const feats = ['x', 'y', 'sinx', 'siny'];
  const F = X.map((p) => featurize(p, feats));
  const net = new MLP([feats.length, 10, 8, 1], { activation: 'tanh', seed: 9 });
  train(net, F, Y, 400, { lr: 0.03, batch: 20 });
  assert.ok(net.accuracy(F, Y) > 0.9, `acc ${net.accuracy(F, Y)}`);
});

test('training is deterministic for a given seed', () => {
  const { X, Y } = makeDataset('moons', 100, 0.05, 1);
  const run = () => {
    const net = new MLP([2, 5, 1], { seed: 42 });
    train(net, X, Y, 20);
    return net.loss(X, Y);
  };
  assert.equal(run(), run());
});

test('datasets are balanced, in range, and reproducible', () => {
  for (const name of Object.keys(DATASETS)) {
    const a = makeDataset(name, 200, 0.05, 3);
    const b = makeDataset(name, 200, 0.05, 3);
    assert.deepEqual(a, b, name);
    assert.equal(a.X.length, 200);
    for (const [x, y] of a.X) assert.ok(Math.abs(x) <= 1 && Math.abs(y) <= 1, name);
    const ones = a.Y.reduce((s, v) => s + v, 0);
    assert.ok(ones > 60 && ones < 140, `${name} class balance ${ones}`);
  }
});

test('invalid configurations are rejected', () => {
  assert.throws(() => new MLP([2, 3, 2]), /exactly 1 unit/);
  assert.throws(() => new MLP([2, 3, 1], { activation: 'bogus' }), /unknown activation/);
});
