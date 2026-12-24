// The network's wiring, kept free of any 3D library so it can be unit-tested in Node.
import { mulberry32 } from '../neural/mlp.js';

/** FNV-1a hash of a string, for turning labels into reproducible seeds. */
export function hashString(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Build layers of nodes and the edges between neighbouring layers.
 * Every node after the first layer is guaranteed at least two incoming edges, so a
 * signal can always be traced back from any node to the input.
 */
export function buildGraph({ layers, nodesPerLayer = 9, spacing = 12, seed = 2024, fanOut = 4, minIncoming = 2 }) {
  const rng = mulberry32(seed);
  const nodes = [];
  for (let l = 0; l < layers; l++) {
    for (let i = 0; i < nodesPerLayer; i++) {
      const ring = i < nodesPerLayer - 1;
      const a = (i / (nodesPerLayer - 1)) * Math.PI * 2 + l * 0.45;
      const r = ring ? 3.2 + rng() * 2.2 : rng() * 1.2;
      nodes.push({
        idx: nodes.length,
        layer: l,
        i,
        x: Math.cos(a) * r,
        y: Math.sin(a) * r * 0.75,
        z: -l * spacing + (rng() - 0.5) * 1.2,
        phase: rng() * Math.PI * 2,
      });
    }
  }
  const byLayer = Array.from({ length: layers }, (_, l) => nodes.filter((n) => n.layer === l).map((n) => n.idx));
  const edges = [];
  const incoming = nodes.map(() => []);
  const outgoing = nodes.map(() => []);
  const link = new Set();
  const add = (a, b) => {
    const key = a * 100000 + b;
    if (link.has(key)) return;
    link.add(key);
    const k = edges.length;
    edges.push({ a, b });
    outgoing[a].push(k);
    incoming[b].push(k);
  };
  for (let l = 0; l < layers - 1; l++) {
    const next = byLayer[l + 1];
    for (const a of byLayer[l]) {
      const picks = new Set();
      while (picks.size < Math.min(fanOut, next.length)) picks.add(Math.floor(rng() * next.length));
      for (const k of picks) add(a, next[k]);
    }
  }
  for (let l = 1; l < layers; l++) {
    for (const b of byLayer[l]) {
      let guard = 0;
      while (incoming[b].length < minIncoming && guard++ < 50) {
        add(byLayer[l - 1][Math.floor(rng() * byLayer[l - 1].length)], b);
      }
    }
  }
  return { layers, nodes, edges, incoming, outgoing, byLayer, spacing };
}

/**
 * Trace a signal path from layer `from` to layer `to`, ending at one node of the last layer.
 * Works backwards from the target so that every lit node is connected, through real edges,
 * to a lit node in the layer before it.
 *
 * @param target index (0..nodesPerLayer-1) within layer `to`; random (seeded) when omitted
 * @returns array of {layer, nodes:number[], edgesIn:number[]} for layers from..to
 */
export function tracePath(graph, { from = 0, to = graph.layers - 1, target = null, seed = 1, width = 2, cap = 5 } = {}) {
  if (from < 0 || to >= graph.layers || from > to) throw new Error('invalid layer range');
  const rng = mulberry32(seed);
  const last = graph.byLayer[to];
  const t = target === null || target === undefined ? last[Math.floor(rng() * last.length)] : last[target % last.length];
  const steps = new Array(to - from + 1);
  steps[to - from] = { layer: to, nodes: [t], edgesIn: [] };
  let cur = [t];
  for (let l = to; l > from; l--) {
    const edgesIn = [];
    const sources = new Set();
    const shuffled = cur.map((n) => shuffle(graph.incoming[n], rng));
    // one edge per node first, so nothing is left disconnected...
    shuffled.forEach((inc) => {
      edgesIn.push(inc[0]);
      sources.add(graph.edges[inc[0]].a);
    });
    // ...then extra edges up to the cap, for a wider-looking signal
    for (const inc of shuffled) {
      for (const k of inc.slice(1, width)) {
        if (sources.size >= cap) break;
        edgesIn.push(k);
        sources.add(graph.edges[k].a);
      }
    }
    steps[l - from].edgesIn = edgesIn;
    cur = [...sources];
    steps[l - 1 - from] = { layer: l - 1, nodes: cur, edgesIn: [] };
  }
  return steps;
}
