// The 3D neural network behind the page.
//  - scrolling moves the camera forward through the layers (a forward pass)
//  - near the "Ask the network" section the camera pulls back to show every layer side by side
//  - fire() sends a signal through chosen neurons and edges, ending at one output neuron
import * as THREE from 'three';
import { buildGraph, tracePath, hashString } from './graph.js';

const SPACING = 12;
const NODES_PER_LAYER = 9;
const CAMERA_OFFSET = 9.5; // camera sits this far in front of the layer it is showing
const PULSES = 150;
const FIRE_PULSES = 72;
const AFTERGLOW = 0.68; // how brightly persistent firing stays lit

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
const smooth = (t) => t * t * (3 - 2 * t);
const PERF = typeof location !== 'undefined' && location.search.includes('perf'); // ?perf logs per-frame CPU cost to the console

// Machines without a GPU (VDIs, some VMs) render WebGL in software, which is slow.
function detectSoftwareRenderer() {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    if (!gl) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch {
    return false;
  }
}

export function createScene(canvas, { layers = 6, reducedMotion = false } = {}) {
  const software = detectSoftwareRenderer();
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !software, alpha: true, powerPreference: 'low-power' });
  } catch {
    return null; // no WebGL: the page falls back to its CSS background
  }
  // 1.5x is plenty for a soft, glowing background, and it keeps high-density screens fast enough for 120 Hz
  const maxDpr = Math.min(window.devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(maxDpr);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
  const graph = buildGraph({ layers, nodesPerLayer: NODES_PER_LAYER, spacing: SPACING });
  const { nodes, edges } = graph;
  const P = nodes.map((n) => new THREE.Vector3(n.x, n.y, n.z));
  const tex = sprite();

  // --- connections: smooth S-curves (cubic Béziers that leave and arrive along the signal direction),
  //     drawn by a shader so a faint shimmer runs along them and fired ones can light up
  const SEG = 8;
  const VERTS = SEG * 2;
  const ctrl = edges.map((e) => {
    const mid = P[e.a].z + (P[e.b].z - P[e.a].z) * 0.5;
    return [new THREE.Vector3(P[e.a].x, P[e.a].y, mid), new THREE.Vector3(P[e.b].x, P[e.b].y, mid)];
  });
  const v3 = new THREE.Vector3();
  function bez(k, u, out) {
    const A = P[edges[k].a];
    const B = P[edges[k].b];
    const [C1, C2] = ctrl[k];
    const v = 1 - u;
    const w0 = v * v * v;
    const w1 = 3 * v * v * u;
    const w2 = 3 * v * u * u;
    const w3 = u * u * u;
    out.x = w0 * A.x + w1 * C1.x + w2 * C2.x + w3 * B.x;
    out.y = w0 * A.y + w1 * C1.y + w2 * C2.y + w3 * B.y;
    out.z = w0 * A.z + w1 * C1.z + w2 * C2.z + w3 * B.z;
    return out;
  }
  const edgePos = new Float32Array(edges.length * VERTS * 3);
  const edgeT = new Float32Array(edges.length * VERTS);
  const edgePhase = new Float32Array(edges.length * VERTS);
  const edgeFireV = new Float32Array(edges.length * VERTS);
  edges.forEach((_, k) => {
    for (let sg = 0; sg < SEG; sg++) {
      for (let end = 0; end < 2; end++) {
        const u = (sg + end) / SEG;
        bez(k, u, v3);
        const i = k * VERTS + sg * 2 + end;
        edgePos.set([v3.x, v3.y, v3.z], i * 3);
        edgeT[i] = u;
        edgePhase[i] = k * 0.73;
      }
    }
  });
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(edgePos, 3));
  lineGeo.setAttribute('aT', new THREE.BufferAttribute(edgeT, 1));
  lineGeo.setAttribute('aPhase', new THREE.BufferAttribute(edgePhase, 1));
  const fireAttr = new THREE.BufferAttribute(edgeFireV, 1);
  fireAttr.setUsage(THREE.DynamicDrawUsage);
  lineGeo.setAttribute('aFire', fireAttr);
  const edgeMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uBase: { value: new THREE.Color() }, uFire: { value: new THREE.Color() }, uAlpha: { value: 0.3 } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float aT;
      attribute float aPhase;
      attribute float aFire;
      uniform float uTime;
      varying float vI;
      varying float vFire;
      void main() {
        vFire = aFire;
        vI = 0.5 + 0.5 * sin(aT * 9.0 - uTime * 1.5 + aPhase);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uBase;
      uniform vec3 uFire;
      uniform float uAlpha;
      varying float vI;
      varying float vFire;
      void main() {
        vec3 c = mix(uBase, uFire, vFire);
        float a = mix(uAlpha * (0.45 + 0.9 * vI * vI), 1.0, vFire);
        gl_FragColor = vec4(c, a);
        #include <colorspace_fragment>
      }`,
  });
  const edgeLines = new THREE.LineSegments(lineGeo, edgeMat);
  edgeLines.frustumCulled = false;
  scene.add(edgeLines);

  // --- each layer is a block: a double hexagonal frame and a faint slab, like a transformer block
  const FRAME_R = 7.6;
  const SQUASH = 0.8;
  const framePos = [];
  for (let l = 0; l < layers; l++) {
    for (const r of [FRAME_R, FRAME_R - 0.5]) {
      for (let i = 0; i < 6; i++) {
        const a0 = (i / 6) * Math.PI * 2;
        const a1 = ((i + 1) / 6) * Math.PI * 2;
        framePos.push(Math.cos(a0) * r, Math.sin(a0) * r * SQUASH, -l * SPACING, Math.cos(a1) * r, Math.sin(a1) * r * SQUASH, -l * SPACING);
      }
    }
  }
  const frameGeo = new THREE.BufferGeometry();
  frameGeo.setAttribute('position', new THREE.Float32BufferAttribute(framePos, 3));
  const frameMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.22, depthWrite: false });
  scene.add(new THREE.LineSegments(frameGeo, frameMat));
  const planes = new THREE.Group();
  const planeMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.035, depthWrite: false, side: THREE.DoubleSide });
  const planeGeo = new THREE.CircleGeometry(FRAME_R, 6);
  for (let l = 0; l < layers; l++) {
    const m = new THREE.Mesh(planeGeo, planeMat);
    m.scale.y = SQUASH;
    m.position.z = -l * SPACING - 0.01;
    planes.add(m);
  }
  scene.add(planes);

  // --- the residual stream: a spine through every block, with packets flowing forward along it
  const SPINE_TOP = 6;
  const spineLen = (layers - 1) * SPACING + SPINE_TOP + 6;
  const spineGeo = new THREE.BufferGeometry();
  spineGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, SPINE_TOP, 0, 0, SPINE_TOP - spineLen], 3));
  const spineMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.32, depthWrite: false });
  scene.add(new THREE.Line(spineGeo, spineMat));
  const SPINE_PACKETS = 18;
  const spinePos = new Float32Array(SPINE_PACKETS * 3);
  const spinePacketGeo = new THREE.BufferGeometry();
  spinePacketGeo.setAttribute('position', new THREE.BufferAttribute(spinePos, 3));
  const spinePacketMat = new THREE.PointsMaterial({ size: 0.55, map: tex, transparent: true, depthWrite: false, sizeAttenuation: true });
  const spinePoints = new THREE.Points(spinePacketGeo, spinePacketMat);
  spinePoints.frustumCulled = false;
  scene.add(spinePoints);

  // --- skip connections: arcs that jump over a layer, like residual connections
  const skipPos = [];
  const SK = 14;
  for (let l = 0; l < layers - 2; l++) {
    for (let i = 0; i < NODES_PER_LAYER - 1; i++) {
      const A = P[l * NODES_PER_LAYER + i];
      const B = P[(l + 2) * NODES_PER_LAYER + i];
      const dz = B.z - A.z;
      const C1 = new THREE.Vector3(A.x * 1.5, A.y * 1.5, A.z + dz * 0.33);
      const C2 = new THREE.Vector3(B.x * 1.5, B.y * 1.5, A.z + dz * 0.66);
      let prev = null;
      for (let k = 0; k <= SK; k++) {
        const u = k / SK;
        const v = 1 - u;
        const p = new THREE.Vector3(
          v * v * v * A.x + 3 * v * v * u * C1.x + 3 * v * u * u * C2.x + u * u * u * B.x,
          v * v * v * A.y + 3 * v * v * u * C1.y + 3 * v * u * u * C2.y + u * u * u * B.y,
          v * v * v * A.z + 3 * v * v * u * C1.z + 3 * v * u * u * C2.z + u * u * u * B.z,
        );
        if (prev) skipPos.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
        prev = p;
      }
    }
  }
  const skipGeo = new THREE.BufferGeometry();
  skipGeo.setAttribute('position', new THREE.Float32BufferAttribute(skipPos, 3));
  const skipMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.1, depthWrite: false });
  const skipLines = new THREE.LineSegments(skipGeo, skipMat);
  skipLines.frustumCulled = false;
  scene.add(skipLines);

  // --- nodes: one point cloud drawn as flat discs (much cheaper than a mesh per node);
  //     per-node colour and size carry activation and firing
  const nodeColors = new Float32Array(nodes.length * 3);
  const nodeSizes = new Float32Array(nodes.length);
  const nodePos = new Float32Array(nodes.length * 3);
  P.forEach((p, i) => nodePos.set([p.x, p.y, p.z], i * 3));
  const nodeGeo = new THREE.BufferGeometry();
  nodeGeo.setAttribute('position', new THREE.BufferAttribute(nodePos, 3));
  const nodeColorAttr = new THREE.BufferAttribute(nodeColors, 3);
  const nodeSizeAttr = new THREE.BufferAttribute(nodeSizes, 1);
  nodeColorAttr.setUsage(THREE.DynamicDrawUsage);
  nodeSizeAttr.setUsage(THREE.DynamicDrawUsage);
  nodeGeo.setAttribute('color', nodeColorAttr);
  nodeGeo.setAttribute('size', nodeSizeAttr);
  const nodeMat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 600 } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float size;
      attribute vec3 color;
      varying vec3 vColor;
      uniform float uScale;
      void main() {
        vColor = color;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = min(size * uScale / max(-mv.z, 0.1), 220.0);
      }`,
    fragmentShader: `
      varying vec3 vColor;
      float hexd(vec2 p) {
        p = abs(p);
        return max(p.x * 0.8660254 + p.y * 0.5, p.y);
      }
      void main() {
        float d = hexd((gl_PointCoord - 0.5) * 2.3); // flat-topped hexagon, 1.0 at its edge
        if (d > 1.0) discard;
        float rim = smoothstep(0.55, 0.92, d);
        float core = 1.0 - smoothstep(0.0, 0.3, d);
        vec3 c = vColor * (0.5 + 0.5 * rim) + vColor * 0.55 * core;
        gl_FragColor = vec4(c, 1.0 - smoothstep(0.9, 1.0, d));
        #include <colorspace_fragment>
      }`,
  });
  const nodePoints = new THREE.Points(nodeGeo, nodeMat);
  nodePoints.frustumCulled = false;
  scene.add(nodePoints);

  // --- soft glow behind each node
  const glowPos = new Float32Array(nodes.length * 3);
  P.forEach((p, i) => glowPos.set([p.x, p.y, p.z], i * 3));
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.BufferAttribute(glowPos, 3));
  const glowMat = new THREE.PointsMaterial({ size: 0.6, map: tex, transparent: true, opacity: 0.4, depthWrite: false, sizeAttenuation: true });
  const glowPoints = new THREE.Points(glowGeo, glowMat);
  scene.add(glowPoints);

  // --- ambient pulses drifting along edges
  const rng = (() => {
    let s = 12345;
    return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  })();
  const pulses = Array.from({ length: PULSES }, () => ({ e: Math.floor(rng() * edges.length), t: rng(), speed: 0.12 + rng() * 0.22 }));
  const pulsePos = new Float32Array(PULSES * 3);
  const pulseGeo = new THREE.BufferGeometry();
  pulseGeo.setAttribute('position', new THREE.BufferAttribute(pulsePos, 3));
  const pulseMat = new THREE.PointsMaterial({ size: 0.4, map: tex, transparent: true, depthWrite: false, sizeAttenuation: true });
  const pulsePoints = new THREE.Points(pulseGeo, pulseMat);
  scene.add(pulsePoints);

  // --- bright pulses that carry a fired signal along its edges
  const firePulses = Array.from({ length: FIRE_PULSES }, () => ({ e: -1, start: 0, dur: 1 }));
  const firePos = new Float32Array(FIRE_PULSES * 3).fill(0);
  for (let i = 0; i < FIRE_PULSES; i++) firePos[i * 3 + 1] = -9999;
  const fireGeo = new THREE.BufferGeometry();
  fireGeo.setAttribute('position', new THREE.BufferAttribute(firePos, 3));
  const fireMat = new THREE.PointsMaterial({ size: 0.7, map: tex, transparent: true, depthWrite: false, sizeAttenuation: true });
  const fireFrustumFix = new THREE.Points(fireGeo, fireMat);
  fireFrustumFix.frustumCulled = false;
  scene.add(fireFrustumFix);

  // --- theme colours, read from CSS so the theme toggle just works
  const colors = { a: new THREE.Color(), b: new THREE.Color(), c: new THREE.Color(), dim: new THREE.Color(), fire: new THREE.Color(), edge: new THREE.Color(), additive: true };
  function readTheme() {
    const css = getComputedStyle(document.documentElement);
    const get = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
    colors.a.set(get('--node-a', '#38bdf8'));
    colors.b.set(get('--node-b', '#a78bfa'));
    colors.c.set(get('--node-c', '#34d399'));
    colors.dim.set(get('--node-dim', '#3b4a63'));
    colors.fire.set(get('--node-fire', '#fbbf24'));
    colors.edge.set(get('--edge', '#5b7aa8'));
    colors.additive = document.documentElement.dataset.theme !== 'light';
    const blending = colors.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    glowMat.blending = pulseMat.blending = fireMat.blending = blending;
    glowMat.opacity = colors.additive ? 0.4 : 0.22;
    pulseMat.color.copy(colors.a);
    glowMat.color.copy(colors.b);
    fireMat.color.copy(colors.fire);
    glowMat.needsUpdate = pulseMat.needsUpdate = fireMat.needsUpdate = true;
    // connections, blocks, spine and skip arcs
    edgeMat.uniforms.uBase.value.copy(colors.edge);
    edgeMat.uniforms.uFire.value.copy(colors.fire);
    edgeMat.uniforms.uAlpha.value = colors.additive ? 0.34 : 0.6;
    for (const m of [edgeMat, frameMat, planeMat, spineMat, skipMat, spinePacketMat]) {
      m.blending = blending;
      m.needsUpdate = true;
    }
    frameMat.color.copy(colors.b);
    planeMat.color.copy(colors.b);
    planeMat.opacity = colors.additive ? 0.035 : 0.05;
    spineMat.color.copy(colors.a);
    spinePacketMat.color.copy(colors.a);
    skipMat.color.copy(colors.b);
    skipMat.opacity = colors.additive ? 0.11 : 0.2;
    frameMat.opacity = colors.additive ? 0.22 : 0.3;
  }
  readTheme();

  // --- state
  const fireNode = new Float32Array(nodes.length);
  const floorNode = new Float32Array(nodes.length);
  const fireEdge = new Float32Array(edges.length);
  const floorEdge = new Float32Array(edges.length);
  let events = [];
  const state = {
    progress: 0, pointer: new THREE.Vector2(), smooth: new THREE.Vector2(), camZ: CAMERA_OFFSET, shift: 0,
    ovTarget: 0, ob: 0, ovDist: 60, stretch: 0.3, running: false, raf: 0, last: 0,
    quality: 0, lock: false, activePulses: PULSES, minFrameMs: 0, ema: 0.016, slowFor: 0, lastRender: 0, born: performance.now(),
  };

  // Quality levels: 0 full, 1 lite (lower resolution, no glow or slabs, fewer pulses), 2 minimal (even lower, no ambient pulses, 30 fps cap).
  function applyQuality(level) {
    state.quality = level;
    renderer.setPixelRatio([maxDpr, Math.min(maxDpr, 0.75), 0.5][level]);
    glowPoints.visible = level === 0;
    planes.visible = level === 0;
    skipLines.visible = level < 2;
    state.activePulses = [PULSES, 40, 0][level];
    pulseGeo.setDrawRange(0, state.activePulses);
    pulsePoints.visible = level < 2;
    state.minFrameMs = [0, 0, 33][level]; // only the minimal level caps the frame rate; lite draws every frame it can
    if (canvas.clientWidth) resize();
    api.onQuality?.(level);
  }
  const tmp = new THREE.Vector3();
  const color = new THREE.Color();
  const pointerNdc = new THREE.Vector2(9, 9);
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const ovPos = new THREE.Vector3();
  const ovLook = new THREE.Vector3();

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 0.8 ? 62 : 42; // wider view on portrait phones
    camera.updateProjectionMatrix();
    nodeMat.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    state.shift = w / h > 1.25 ? -3.4 : 0;
    state.stretch = w / h < 0.8 ? 2.6 : 0.3; // portrait screens are narrow, so the side-on network is stretched taller // on wide screens the network sits right of the text
    const halfWidth = ((layers - 1) * SPACING) / 2 + 7;
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
    state.ovDist = Math.max(34, halfWidth / tanH);
  }

  function spawnFirePulse(e, dur) {
    const slot = firePulses.find((p) => p.e < 0) || firePulses[0];
    slot.e = e;
    slot.start = performance.now();
    slot.dur = dur;
  }

  const perf = { js: 0, submit: 0, n: 0, since: 0 };
  function frame(time) {
    const nowMs = performance.now();
    const dt = Math.min(0.25, Math.max(0, (time - state.last) / 1000));
    state.last = time;
    // easing is time-based so the camera moves at the same speed on 30 fps and 144 Hz screens
    const ease = (rate) => (reducedMotion ? 1 : 1 - Math.exp(-dt * rate));

    // frame-rate governor: if frames stay slow, drop to a cheaper quality level (ignored while starting up or when the visitor chose)
    if (state.running && !state.lock && dt > 0 && performance.now() - state.born > 2500) {
      state.ema = state.ema * 0.9 + dt * 0.1;
      const limit = state.quality === 0 ? 0.045 : 0.07; // ~22 fps, then ~14 fps
      state.slowFor = state.ema > limit ? state.slowFor + dt : Math.max(0, state.slowFor - dt);
      if (state.slowFor > 1.5 && state.quality < 2) {
        state.slowFor = 0;
        applyQuality(state.quality + 1);
      }
    }
    const t = time * 0.001;

    while (events.length && events[0].at <= nowMs) events.shift().run();

    // camera: travel through layers, blended with a side-on overview of the whole network
    state.ob += (state.ovTarget - state.ob) * ease(4.5);
    const ob = smooth(Math.min(1, Math.max(0, state.ob)));
    const targetZ = CAMERA_OFFSET - state.progress * (layers - 1) * SPACING;
    state.camZ += (targetZ - state.camZ) * ease(5);
    state.smooth.lerp(state.pointer, reducedMotion ? 0 : ease(3.5));
    const shift = state.shift * (1 - ob);
    camPos.set(shift + state.smooth.x * 1.1, state.smooth.y * 0.8, state.camZ);
    camLook.set(shift + state.smooth.x * 0.4, state.smooth.y * 0.3, state.camZ - 10);
    const z0 = -((layers - 1) * SPACING) / 2;
    ovPos.set(state.ovDist, 10 + state.smooth.y * 4, z0 + state.smooth.x * 8);
    ovLook.set(0, 7.2, z0); // looking above the network pushes it down the screen, clear of the text
    camera.position.lerpVectors(camPos, ovPos, ob);
    tmp.lerpVectors(camLook, ovLook, ob);
    camera.lookAt(tmp);
    camera.updateMatrixWorld();

    // sizes grow when seen from far away so nodes and glow stay visible in the overview
    glowMat.size = 0.6 * (1 + 3.5 * ob);
    pulseMat.size = 0.4 * (1 + 3 * ob);
    fireMat.size = 0.7 * (1 + 2.2 * ob);
    const nodeScale = 1 + 2.3 * ob;
    // stretch the network vertically in the overview so it fills the gap between the text blocks
    const sy = 1 + state.stretch * ob;
    scene.scale.set(1, sy, 1);
    scene.updateMatrixWorld(true);

    // ambient pulses hop to an edge leaving the node they reached
    for (let i = 0; i < state.activePulses; i++) {
      const p = pulses[i];
      if (!reducedMotion) p.t += p.speed * dt;
      if (p.t >= 1) {
        const out = graph.outgoing[edges[p.e].b];
        p.e = out.length ? out[Math.floor(rng() * out.length)] : Math.floor(rng() * edges.length);
        p.t = 0;
      }
      bez(p.e, p.t, v3);
      pulsePos[i * 3] = v3.x;
      pulsePos[i * 3 + 1] = v3.y;
      pulsePos[i * 3 + 2] = v3.z;
    }
    pulseGeo.attributes.position.needsUpdate = true;

    // fired signals travelling along their edges
    for (let i = 0; i < FIRE_PULSES; i++) {
      const p = firePulses[i];
      if (p.e < 0) {
        firePos[i * 3 + 1] = -9999;
        continue;
      }
      const u = (nowMs - p.start) / p.dur;
      if (u >= 1) {
        p.e = -1;
        firePos[i * 3 + 1] = -9999;
        continue;
      }
      bez(p.e, u, v3);
      firePos[i * 3] = v3.x;
      firePos[i * 3 + 1] = v3.y;
      firePos[i * 3 + 2] = v3.z;
    }
    fireGeo.attributes.position.needsUpdate = true;

    // node colour and size: proximity to the camera (forward pass), pointer, and firing
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const dz = n.z - (state.camZ - CAMERA_OFFSET);
      let act = Math.exp(-(dz * dz) / (2 * 4.6 * 4.6)) * (1 - ob) + 0.42 * ob;
      act += 0.12 * (0.5 + 0.5 * Math.sin(t * 1.4 + n.phase)) * (reducedMotion ? 0 : 1);
      tmp.set(P[i].x, P[i].y * sy, P[i].z).project(camera);
      const d = Math.hypot(tmp.x - pointerNdc.x, tmp.y - pointerNdc.y);
      if (tmp.z < 1) act += Math.max(0, 1 - d / 0.22) * 0.9;
      act = Math.min(act, 1.4);
      color.copy(colors.dim).lerp(n.layer % 2 ? colors.b : colors.a, Math.min(act, 1));
      if (act > 1) color.lerp(colors.c, Math.min(act - 1, 0.4) / 0.4);
      fireNode[i] = Math.max(floorNode[i], fireNode[i] - dt * 0.9);
      const f = fireNode[i];
      if (f > 0.001) color.lerp(colors.fire, Math.min(1, f * 1.2));
      nodeColors[i * 3] = color.r;
      nodeColors[i * 3 + 1] = color.g;
      nodeColors[i * 3 + 2] = color.b;
      nodeSizes[i] = 0.44 * nodeScale * (1 + 1.4 * f); // world-space diameter
    }
    nodeColorAttr.needsUpdate = true;
    nodeSizeAttr.needsUpdate = true;

    // connections: bright when part of a fired path (the shader does the colour and the shimmer)
    for (let e = 0; e < edges.length; e++) {
      fireEdge[e] = Math.max(floorEdge[e], fireEdge[e] - dt * 1.2);
      edgeFireV.fill(Math.min(1, fireEdge[e] * 1.4), e * VERTS, (e + 1) * VERTS);
    }
    fireAttr.needsUpdate = true;
    edgeMat.uniforms.uTime.value = t;

    // residual stream: packets drift forward along the spine
    for (let i = 0; i < SPINE_PACKETS; i++) {
      const z = SPINE_TOP - (((reducedMotion ? 0 : t * 5) + (i * spineLen) / SPINE_PACKETS) % spineLen);
      spinePos[i * 3 + 2] = z;
    }
    spinePacketGeo.attributes.position.needsUpdate = true;

    if (PERF) {
      const tj = performance.now();
      renderer.render(scene, camera);
      const t1 = performance.now();
      perf.js += tj - nowMs;
      perf.submit += t1 - tj;
      perf.n += 1;
      if (t1 - perf.since > 2000) {
        console.log(`PERF js=${(perf.js / perf.n).toFixed(2)}ms submit=${(perf.submit / perf.n).toFixed(2)}ms frames=${perf.n} quality=${state.quality}`);
        perf.js = perf.submit = perf.n = 0;
        perf.since = t1;
      }
      return;
    }
    renderer.render(scene, camera);
  }

  function loop(time) {
    if (!state.running) return;
    state.raf = requestAnimationFrame(loop);
    if (state.minFrameMs && time - state.lastRender < state.minFrameMs - 2) return; // frame cap in lite modes
    state.lastRender = time;
    frame(time);
  }
  const renderOnce = () => requestAnimationFrame(frame);

  const api = {
    setProgress(p) {
      state.progress = Math.min(1, Math.max(0, p));
      if (!state.running) renderOnce();
    },
    /** 0 = travel through layers, 1 = side-on view of the whole network */
    setOverview(b) {
      state.ovTarget = Math.min(1, Math.max(0, b));
      if (!state.running) renderOnce();
    },
    setPointer(x, y) {
      state.pointer.set(x, y);
      pointerNdc.set(x, y);
    },
    clearPointer() {
      pointerNdc.set(9, 9);
    },

    /**
     * Fire a signal through the network.
     * @param seed        any string; the same seed always lights the same neurons
     * @param from, to    layer range
     * @param target      index of the output neuron within layer `to` (random if omitted)
     * @param persist     keep the path softly lit afterwards (until the next persistent fire or clearFire)
     * @param onStep      called with (layerIndex, step) as each layer fires
     * @param onDone      called after the last layer has fired
     */
    fire({ seed = '', from = 0, to = layers - 1, target = null, stepMs = 620, persist = false, onStep = () => {}, onDone = () => {} } = {}) {
      const path = tracePath(graph, { from, to, target, seed: hashString(String(seed)) });
      if (persist) api.clearFire();
      if (reducedMotion) {
        for (const step of path) {
          if (persist) {
            const isOutput = step === path[path.length - 1] && path.length > 1;
            step.nodes.forEach((n) => (fireNode[n] = floorNode[n] = isOutput ? 1.1 : AFTERGLOW));
            step.edgesIn.forEach((e) => (fireEdge[e] = floorEdge[e] = AFTERGLOW * 0.8));
          }
          onStep(step.layer, step);
        }
        onDone();
        renderOnce();
        return;
      }
      const t0 = performance.now() + 40;
      const dur = stepMs * 0.75;
      path.forEach((step, k) => {
        const tSpawn = t0 + k * stepMs;
        if (k > 0) events.push({ at: tSpawn, run: () => step.edgesIn.forEach((e) => spawnFirePulse(e, dur)) });
        events.push({
          at: k === 0 ? tSpawn : tSpawn + dur,
          run: () => {
            const isOutput = k === path.length - 1 && path.length > 1;
            step.nodes.forEach((n) => {
              fireNode[n] = isOutput ? 1.9 : 1;
              if (persist) floorNode[n] = isOutput ? 1.1 : AFTERGLOW; // the answer stays the brightest neuron
            });
            step.edgesIn.forEach((e) => {
              fireEdge[e] = 1;
              if (persist) floorEdge[e] = AFTERGLOW * 0.8;
            });
            onStep(step.layer, step);
          },
        });
      });
      events.push({ at: t0 + (path.length - 1) * stepMs + dur + 250, run: onDone });
      events.sort((x, y) => x.at - y.at);
      if (!state.running && !document.hidden) api.start();
    },
    /** Let the persistent glow fade out. */
    clearFire() {
      floorNode.fill(0);
      floorEdge.fill(0);
      if (!state.running) renderOnce();
    },
    /** 0 = full effects, 1 = lite, 2 = minimal. `lock` stops the automatic governor from changing it. */
    setQuality(level, { lock = true } = {}) {
      state.lock = lock;
      state.slowFor = 0;
      applyQuality(Math.min(2, Math.max(0, level)));
      if (!state.running) renderOnce();
    },
    get quality() {
      return state.quality;
    },
    get software() {
      return software;
    },
    onQuality: null,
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
      if (!state.running) renderOnce();
    },
    refreshTheme() {
      readTheme();
      if (!state.running) renderOnce();
    },
    dispose() {
      api.stop();
      renderer.dispose();
    },
    get graph() {
      return graph;
    },
  };
  resize();
  if (software) applyQuality(1);
  return api;
}
