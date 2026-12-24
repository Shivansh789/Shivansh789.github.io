// The 3D neural network behind the page. Scrolling moves the camera forward through its layers.
import * as THREE from 'three';
import { mulberry32 } from '../neural/mlp.js';

const LAYERS = 6;
const SPACING = 12;
const NODES_PER_LAYER = 9;
const CAMERA_OFFSET = 9.5; // camera sits this far in front of the layer it is showing
const PULSES = 150;

function sprite() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function createScene(canvas, { reducedMotion = false } = {}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch {
    return null; // no WebGL: the page falls back to its CSS background
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
  const rng = mulberry32(2024);

  // --- nodes: a ring plus a centre point per layer, jittered so it feels organic
  const nodes = [];
  for (let l = 0; l < LAYERS; l++) {
    for (let i = 0; i < NODES_PER_LAYER; i++) {
      const ring = i < NODES_PER_LAYER - 1;
      const a = (i / (NODES_PER_LAYER - 1)) * Math.PI * 2 + l * 0.45;
      const r = ring ? 3.2 + rng() * 2.2 : rng() * 1.2;
      nodes.push({
        layer: l,
        pos: new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r * 0.75, -l * SPACING + (rng() - 0.5) * 1.2),
        phase: rng() * Math.PI * 2,
      });
    }
  }
  const byLayer = (l) => nodes.filter((n) => n.layer === l);

  // --- edges between neighbouring layers (each node links to 4 random nodes of the next layer)
  const edges = [];
  for (let l = 0; l < LAYERS - 1; l++) {
    const next = byLayer(l + 1);
    for (const a of byLayer(l)) {
      const picks = new Set();
      while (picks.size < 4) picks.add(Math.floor(rng() * next.length));
      for (const k of picks) edges.push([a, next[k]]);
    }
  }
  const linePos = new Float32Array(edges.length * 6);
  edges.forEach(([a, b], i) => {
    linePos.set([a.pos.x, a.pos.y, a.pos.z, b.pos.x, b.pos.y, b.pos.z], i * 6);
  });
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
  const lineMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.16 });
  scene.add(new THREE.LineSegments(lineGeo, lineMat));

  // --- node spheres (instanced, per-instance colour carries the activation)
  const sphereGeo = new THREE.SphereGeometry(0.17, 16, 12);
  const sphereMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mesh = new THREE.InstancedMesh(sphereGeo, sphereMat, nodes.length);
  const dummy = new THREE.Object3D();
  nodes.forEach((n, i) => {
    dummy.position.copy(n.pos);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, new THREE.Color(0x888888));
  });
  scene.add(mesh);

  // --- glow behind each node
  const tex = sprite();
  const glowPos = new Float32Array(nodes.length * 3);
  nodes.forEach((n, i) => glowPos.set([n.pos.x, n.pos.y, n.pos.z], i * 3));
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.BufferAttribute(glowPos, 3));
  const glowMat = new THREE.PointsMaterial({ size: 0.6, map: tex, transparent: true, opacity: 0.4, depthWrite: false, sizeAttenuation: true });
  scene.add(new THREE.Points(glowGeo, glowMat));

  // --- pulses travelling along edges: signals flowing forward through the network
  const pulses = Array.from({ length: PULSES }, () => ({ e: Math.floor(rng() * edges.length), t: rng(), speed: 0.12 + rng() * 0.22 }));
  const pulsePos = new Float32Array(PULSES * 3);
  const pulseGeo = new THREE.BufferGeometry();
  pulseGeo.setAttribute('position', new THREE.BufferAttribute(pulsePos, 3));
  const pulseMat = new THREE.PointsMaterial({ size: 0.4, map: tex, transparent: true, depthWrite: false, sizeAttenuation: true });
  const pulsePoints = new THREE.Points(pulseGeo, pulseMat);
  scene.add(pulsePoints);

  // --- theme colours (read from CSS so the toggle just works)
  const colors = { a: new THREE.Color(), b: new THREE.Color(), c: new THREE.Color(), dim: new THREE.Color(), additive: true };
  function readTheme() {
    const css = getComputedStyle(document.documentElement);
    colors.a.set(css.getPropertyValue('--node-a').trim() || '#38bdf8');
    colors.b.set(css.getPropertyValue('--node-b').trim() || '#a78bfa');
    colors.c.set(css.getPropertyValue('--node-c').trim() || '#34d399');
    colors.dim.set(css.getPropertyValue('--node-dim').trim() || '#3b4a63');
    colors.additive = document.documentElement.dataset.theme !== 'light';
    const blending = colors.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    glowMat.blending = pulseMat.blending = blending;
    glowMat.opacity = colors.additive ? 0.4 : 0.22;
    lineMat.color.set(css.getPropertyValue('--edge').trim() || '#5b7aa8');
    lineMat.opacity = colors.additive ? 0.16 : 0.28;
    pulseMat.color.copy(colors.a);
    glowMat.color.copy(colors.b);
    glowMat.needsUpdate = pulseMat.needsUpdate = true;
  }
  readTheme();

  // --- state
  const state = { progress: 0, pointer: new THREE.Vector2(0, 0), smooth: new THREE.Vector2(0, 0), camZ: CAMERA_OFFSET, shift: 0, running: false, raf: 0 };
  const tmp = new THREE.Vector3();
  const color = new THREE.Color();
  const pointerNdc = new THREE.Vector2(9, 9);

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 0.8 ? 62 : 42; // wider view on portrait phones
    state.shift = w / h > 1.25 ? -3.4 : 0; // on wide screens the network sits right of the text
    camera.updateProjectionMatrix();
  }

  function frame(time) {
    const t = time * 0.001;
    const targetZ = CAMERA_OFFSET - state.progress * (LAYERS - 1) * SPACING;
    state.camZ += (targetZ - state.camZ) * (reducedMotion ? 1 : 0.08);
    state.smooth.lerp(state.pointer, reducedMotion ? 0 : 0.05);
    camera.position.set(state.shift + state.smooth.x * 1.1, state.smooth.y * 0.8, state.camZ);
    camera.lookAt(state.shift + state.smooth.x * 0.4, state.smooth.y * 0.3, state.camZ - 10);
    camera.updateMatrixWorld();

    // pulses advance along their edge; when finished they hop to an edge leaving the node they reached
    for (let i = 0; i < PULSES; i++) {
      const p = pulses[i];
      if (!reducedMotion) p.t += p.speed * 0.016;
      if (p.t >= 1) {
        const dest = edges[p.e][1];
        const out = [];
        for (let k = 0; k < edges.length; k++) if (edges[k][0] === dest) out.push(k);
        p.e = out.length ? out[Math.floor(Math.random() * out.length)] : Math.floor(Math.random() * edges.length);
        p.t = 0;
      }
      const [a, b] = edges[p.e];
      pulsePos[i * 3] = a.pos.x + (b.pos.x - a.pos.x) * p.t;
      pulsePos[i * 3 + 1] = a.pos.y + (b.pos.y - a.pos.y) * p.t;
      pulsePos[i * 3 + 2] = a.pos.z + (b.pos.z - a.pos.z) * p.t;
    }
    pulseGeo.attributes.position.needsUpdate = true;

    // node brightness: layers near the camera light up (the forward pass), and nodes near the pointer too
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const dz = n.pos.z - (state.camZ - CAMERA_OFFSET);
      let act = Math.exp(-(dz * dz) / (2 * 4.6 * 4.6));
      act += 0.12 * (0.5 + 0.5 * Math.sin(t * 1.4 + n.phase)) * (reducedMotion ? 0 : 1);
      tmp.copy(n.pos).project(camera);
      const d = Math.hypot(tmp.x - pointerNdc.x, tmp.y - pointerNdc.y);
      if (tmp.z < 1) act += Math.max(0, 1 - d / 0.22) * 0.9;
      act = Math.min(act, 1.4);
      color.copy(colors.dim).lerp(n.layer % 2 ? colors.b : colors.a, Math.min(act, 1));
      if (act > 1) color.lerp(colors.c, Math.min(act - 1, 0.4) / 0.4);
      mesh.setColorAt(i, color);
    }
    mesh.instanceColor.needsUpdate = true;
    renderer.render(scene, camera);
  }

  function loop(time) {
    if (!state.running) return;
    frame(time);
    state.raf = requestAnimationFrame(loop);
  }

  const api = {
    setProgress(p) {
      state.progress = Math.min(1, Math.max(0, p));
      if (!state.running) requestAnimationFrame(frame); // on-demand render when animation is off
    },
    setPointer(x, y) {
      state.pointer.set(x, y);
      pointerNdc.set(x, y);
    },
    clearPointer() {
      pointerNdc.set(9, 9);
    },
    start() {
      if (reducedMotion || state.running) return;
      state.running = true;
      state.raf = requestAnimationFrame(loop);
    },
    stop() {
      state.running = false;
      cancelAnimationFrame(state.raf);
    },
    resize() {
      resize();
      if (!state.running) requestAnimationFrame(frame);
    },
    refreshTheme() {
      readTheme();
      if (!state.running) requestAnimationFrame(frame);
    },
    dispose() {
      api.stop();
      renderer.dispose();
    },
  };
  resize();
  return api;
}
