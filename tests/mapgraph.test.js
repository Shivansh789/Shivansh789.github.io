import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMapGraph, spread, neighbours, kindOf } from '../src/ui/mapgraph.js';
import { projects, focus, tech } from '../src/content.js';

const g = buildMapGraph();

test('every project connects to at least one area and one technology', () => {
  for (const p of projects) {
    const ns = neighbours(g, `p:${p.id}`);
    assert.ok(ns.some((n) => n.kind === 'focus'), `${p.id} has no area`);
    assert.ok(ns.some((n) => n.kind === 'tech'), `${p.id} has no technology`);
  }
});

test('every area and every technology is used by something', () => {
  for (const f of focus) assert.ok(neighbours(g, `f:${f.id}`).length > 0, f.id);
  for (const t of tech) assert.ok(neighbours(g, `t:${t}`).length > 0, t);
});

test('edges run left to right and reference real nodes', () => {
  for (const e of g.edges) {
    const pair = `${kindOf(e.a)}>${kindOf(e.b)}`;
    assert.ok(['focus>project', 'project>tech'].includes(pair), pair);
    assert.ok(e.w > 0 && e.w <= 1);
  }
});

test('an area fires its projects, then the technologies those projects use', () => {
  const r = spread(g, 'f:agents');
  const wantProjects = projects.filter((p) => p.focus.includes('agents')).map((p) => `p:${p.id}`).sort();
  assert.deepEqual([...r.order[1]].sort(), wantProjects);
  const wantTech = new Set();
  for (const p of projects.filter((p) => p.focus.includes('agents'))) for (const t of Object.keys(p.uses)) wantTech.add(`t:${t}`);
  assert.deepEqual([...r.order[2]].sort(), [...wantTech].sort());
  assert.equal(r.order.length, 3);
});

test('a technology fires the projects that use it, then their areas, never the other way', () => {
  const r = spread(g, 't:Elasticsearch');
  const users = projects.filter((p) => p.uses.Elasticsearch).map((p) => `p:${p.id}`).sort();
  assert.deepEqual([...r.order[1]].sort(), users);
  for (const id of r.order[2]) assert.equal(kindOf(id), 'focus');
  assert.ok(!r.order.flat().some((id) => id.startsWith('t:') && id !== 't:Elasticsearch'), 'no sideways jumps to other technologies');
});

test('a project fires its areas and technologies together, one hop each way', () => {
  const r = spread(g, 'p:mcp');
  assert.equal(r.order.length, 2);
  const kinds = new Set(r.order[1].map(kindOf));
  assert.deepEqual([...kinds].sort(), ['focus', 'tech']);
  assert.equal(r.order[1].length, neighbours(g, 'p:mcp').length);
});

test('hot edges connect consecutive waves and every fired node is reachable through them', () => {
  for (const n of g.nodes) {
    const r = spread(g, n.id);
    assert.ok(r.related.has(n.id));
    for (const k of r.hot) {
      const e = g.edges[k];
      assert.ok(r.related.has(e.a) && r.related.has(e.b), `${n.id}: edge ${k} leaves the fired set`);
    }
    r.order.slice(1).forEach((wave, i) => {
      for (const id of wave) {
        assert.ok(r.edgeWaves[i + 1].some((k) => g.edges[k].a === id || g.edges[k].b === id), `${n.id}: ${id} fired without an edge`);
      }
    });
  }
});

test('spreading is deterministic and rejects unknown nodes', () => {
  assert.deepEqual(spread(g, 'f:rag'), spread(g, 'f:rag'));
  assert.throws(() => spread(g, 'f:nope'), /unknown node/);
});
