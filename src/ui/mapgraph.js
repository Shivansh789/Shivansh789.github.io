// The connection map as data: three layers of neurons (areas -> projects -> technologies),
// and how a signal spreads from a clicked neuron. Pure logic, no DOM, so it is unit-tested.
import { focus, projects, tech } from '../content.js';

export const kindOf = (id) => ({ f: 'focus', p: 'project', t: 'tech' })[id[0]];

export function buildMapGraph() {
  const nodes = [
    ...focus.map((f) => ({ id: `f:${f.id}`, kind: 'focus', label: f.title, text: f.text })),
    ...projects.map((p) => ({ id: `p:${p.id}`, kind: 'project', label: p.name, blurb: p.blurb, project: p })),
    ...tech.map((t) => ({ id: `t:${t}`, kind: 'tech', label: t })),
  ];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  // edges always point left to right: area -> project -> technology
  const edges = [];
  for (const p of projects) {
    for (const f of p.focus) edges.push({ a: `f:${f}`, b: `p:${p.id}`, w: 1 });
    for (const [t, w] of Object.entries(p.uses)) if (w > 0) edges.push({ a: `p:${p.id}`, b: `t:${t}`, w });
  }
  for (const e of edges) if (!byId.has(e.a) || !byId.has(e.b)) throw new Error(`edge references an unknown node: ${e.a} -> ${e.b}`);
  return { nodes, edges, byId };
}

/**
 * How a signal spreads from `id`. An area sends it right (to projects, then technologies), a technology sends it
 * left, and a project sends it both ways, one hop each. Returns the nodes and edges reached at each step.
 * @returns {{ order: string[][], edgeWaves: number[][], related: Set<string>, hot: Set<number> }}
 */
export function spread(graph, id, maxHops = 2) {
  if (!graph.byId.has(id)) throw new Error(`unknown node: ${id}`);
  const kind = kindOf(id);
  const dirs = kind === 'focus' ? [1] : kind === 'tech' ? [-1] : [-1, 1];
  const order = [[id]];
  const edgeWaves = [[]];
  const seen = new Set([id]);
  const hot = new Set();
  let frontier = dirs.map((dir) => ({ id, dir }));
  for (let hop = 1; hop <= maxHops && frontier.length; hop++) {
    const next = [];
    const nodes = [];
    const es = [];
    for (const { id: from, dir } of frontier) {
      graph.edges.forEach((e, k) => {
        const [near, far] = dir === 1 ? [e.a, e.b] : [e.b, e.a];
        if (near !== from) return;
        es.push(k);
        hot.add(k);
        if (!seen.has(far)) {
          seen.add(far);
          nodes.push(far);
        }
        if (!next.some((n) => n.id === far && n.dir === dir)) next.push({ id: far, dir });
      });
    }
    if (!nodes.length) break;
    order.push(nodes);
    edgeWaves.push(es);
    frontier = next;
  }
  return { order, edgeWaves, related: seen, hot };
}

/** Neighbours of a node, grouped by kind (used for the "connected to" links in the content panel). */
export function neighbours(graph, id) {
  const out = new Set();
  for (const e of graph.edges) {
    if (e.a === id) out.add(e.b);
    if (e.b === id) out.add(e.a);
  }
  return [...out].map((n) => graph.byId.get(n));
}
