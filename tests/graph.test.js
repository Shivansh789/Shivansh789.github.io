import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGraph, tracePath, hashString } from '../src/scene/graph.js';

const g = buildGraph({ layers: 7, nodesPerLayer: 9 });

test('graph has the expected shape and only connects neighbouring layers', () => {
  assert.equal(g.nodes.length, 7 * 9);
  for (const e of g.edges) assert.equal(g.nodes[e.b].layer, g.nodes[e.a].layer + 1);
});

test('every node after the input has at least two incoming edges', () => {
  for (const n of g.nodes) if (n.layer > 0) assert.ok(g.incoming[n.idx].length >= 2, `node ${n.idx}`);
});

test('graph construction is deterministic', () => {
  assert.deepEqual(buildGraph({ layers: 7 }).edges, g.edges);
});

test('a traced path ends at the requested output node and is fully connected', () => {
  for (const target of [0, 1, 2, 3, 4]) {
    for (const seed of [1, 7, 99, hashString('lab-0'), hashString('lab-4')]) {
      const path = tracePath(g, { target, seed });
      assert.equal(path.length, 7);
      assert.deepEqual(path[6].nodes, [g.byLayer[6][target]]);
      path.forEach((step, k) => {
        assert.equal(step.layer, k);
        assert.ok(step.nodes.length >= 1 && step.nodes.length <= 5, `layer ${k} width ${step.nodes.length}`);
        if (k === 0) return;
        const prev = new Set(path[k - 1].nodes);
        const here = new Set(step.nodes);
        // every edge goes from a lit node in the previous layer into a lit node here
        for (const e of step.edgesIn) {
          assert.ok(prev.has(g.edges[e].a), 'edge source is lit');
          assert.ok(here.has(g.edges[e].b), 'edge target is lit');
        }
        // every lit node is reached by at least one edge, and every previous node feeds forward
        for (const n of step.nodes) assert.ok(step.edgesIn.some((e) => g.edges[e].b === n), `node ${n} has no incoming path edge`);
        for (const n of path[k - 1].nodes) assert.ok(step.edgesIn.some((e) => g.edges[e].a === n), `node ${n} feeds nothing`);
      });
    }
  }
});

test('different questions light different neurons, the same question always the same ones', () => {
  const a = tracePath(g, { target: 0, seed: hashString('why did my build fail') });
  const b = tracePath(g, { target: 0, seed: hashString('why did my build fail') });
  const c = tracePath(g, { target: 1, seed: hashString('which stages fail most') });
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.map((s) => s.nodes), c.map((s) => s.nodes));
});

test('partial ranges work for local firing, including a single layer', () => {
  const p = tracePath(g, { from: 2, to: 4, seed: 5 });
  assert.deepEqual(p.map((s) => s.layer), [2, 3, 4]);
  const one = tracePath(g, { from: 3, to: 3, seed: 5 });
  assert.equal(one.length, 1);
  assert.equal(one[0].nodes.length, 1);
  assert.throws(() => tracePath(g, { from: 4, to: 2 }), /invalid layer range/);
});

test('hashString is stable and spreads inputs', () => {
  assert.equal(hashString('abc'), hashString('abc'));
  assert.notEqual(hashString('abc'), hashString('abd'));
});
