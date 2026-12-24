import './style.css';
import { layers, profile, recognition } from './content.js';
import { createScene } from './scene/network3d.js';
import { mountAttention } from './ui/attention.js';
import { mountFocus, mountProjects } from './ui/cards.js';
import { mountLab } from './ui/lab.js';
import { mountPlayground } from './ui/playground.js';

const $ = (sel, el = document) => el.querySelector(sel);
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const root = document.documentElement;

// ---------------------------------------------------------------- theme
const stored = (() => {
  try {
    return localStorage.getItem('theme');
  } catch {
    return null;
  }
})();
root.dataset.theme = stored || (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');

// ---------------------------------------------------------------- content
mountFocus($('#focus-grid'));
mountProjects($('#project-list'));
mountAttention($('#attention-root'), $('#attention-caption'));
$('#recognition').innerHTML = `
  <div><h3>Patents</h3><ul>${recognition.patents.map((p) => `<li><b>${p.id}</b> ${p.title}</li>`).join('')}</ul></div>
  <div><h3>Publications</h3><ul>${recognition.publications.map((p) => `<li><b>${p.venue}</b> ${p.title}</li>`).join('')}</ul></div>
  <div><h3>Education</h3><p>${recognition.education}</p></div>`;

// ---------------------------------------------------------------- layer navigation
const nav = $('#layer-nav');
nav.innerHTML = layers
  .map((l, i) => `<li><a href="#${l.id}" data-i="${i}"><span class="bar" aria-hidden="true"></span><span class="lab"><small>${l.label}</small>${l.name}</span></a></li>`)
  .join('');
const navLinks = [...nav.querySelectorAll('a')];
const sections = layers.map((l) => document.getElementById(l.id));

function layerFloat() {
  const vh = window.innerHeight;
  const y = window.scrollY;
  const mids = sections.map((el) => el.offsetTop + el.offsetHeight / 2 - vh / 2);
  if (y <= mids[0]) return 0;
  for (let i = 0; i < mids.length - 1; i++) {
    if (y <= mids[i + 1]) return i + (y - mids[i]) / Math.max(1, mids[i + 1] - mids[i]);
  }
  return mids.length - 1;
}

// ---------------------------------------------------------------- 3D scene
const canvas = $('#scene');
const scene = createScene(canvas, { layers: layers.length, reducedMotion: reduced.matches });
if (!scene) root.classList.add('no-webgl');

const labIndex = layers.findIndex((l) => l.id === 'lab');
function openProject(id) {
  const head = document.querySelector(`[aria-controls="proj-${id}"]`);
  if (!head) return;
  if (head.getAttribute('aria-expanded') !== 'true') head.click();
  head.scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth', block: 'center' });
}
const lab = mountLab($('#lab-root'), { scene, reduced: reduced.matches, layerCount: layers.length, onOpenProject: openProject });

let lastActive = -1;
function onScroll() {
  const f = layerFloat();
  scene?.setProgress(f / (layers.length - 1));
  // pull the camera back to show the whole network while the visitor is in the lab section
  const near = Math.max(0, 1 - Math.abs(f - labIndex) * 1.6);
  scene?.setOverview(near);
  if (Math.abs(f - labIndex) > 1.3 && lab.hasRun) lab.deactivate();
  const active = Math.round(f);
  navLinks.forEach((a, i) => {
    const act = Math.exp(-((f - i) ** 2) / 0.35);
    a.style.setProperty('--act', act.toFixed(3));
    if (i === active) a.setAttribute('aria-current', 'true');
    else a.removeAttribute('aria-current');
  });
  if (active !== lastActive) {
    lastActive = active;
    $('#layer-readout').textContent = `${layers[active].label}: ${layers[active].name}`;
  }
}
let scrollQueued = false;
window.addEventListener(
  'scroll',
  () => {
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(() => {
      scrollQueued = false;
      onScroll();
    });
  },
  { passive: true },
);
window.addEventListener('resize', () => {
  scene?.resize();
  onScroll();
});
window.addEventListener('pointermove', (e) => {
  scene?.setPointer((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
});
document.addEventListener('pointerleave', () => scene?.clearPointer());
document.addEventListener('visibilitychange', () => (document.hidden ? scene?.stop() : scene?.start()));

nav.addEventListener('click', (e) => {
  const a = e.target.closest('a');
  if (!a) return;
  e.preventDefault();
  document.getElementById(layers[Number(a.dataset.i)].id).scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth', block: 'start' });
});

// ---------------------------------------------------------------- click a neuron: fire a short cascade through the layers in view
document.addEventListener('click', (e) => {
  const el = e.target.closest('.neuron, .project-head, .attn td, .attn th');
  if (!el || !scene) return;
  const l = Math.round(layerFloat());
  scene.fire({ seed: `${el.textContent.trim().slice(0, 40)}|${l}`, from: l, to: Math.min(l + 2, layers.length - 1), stepMs: 380 });
});
let labPlayed = false;
new IntersectionObserver(
  (entries) => {
    if (labPlayed || !entries.some((e) => e.isIntersecting)) return;
    labPlayed = true;
    // show once what this section does, unless the visitor has already asked something
    if (!reduced.matches) setTimeout(() => !lab.hasRun && lab.ask(0), 900);
  },
  { threshold: 0.6 },
).observe($('#lab'));

// ---------------------------------------------------------------- playground (runs only while visible)
const playground = mountPlayground($('#playground-root'));
new IntersectionObserver((entries) => playground.setVisible(entries.some((e) => e.isIntersecting)), { threshold: 0.05 }).observe($('#playground'));

// ---------------------------------------------------------------- reveal on scroll
const io = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (e.isIntersecting) {
        e.target.classList.add('in');
        io.unobserve(e.target);
      }
    }
  },
  { threshold: 0.12 },
);
document.querySelectorAll('.reveal, .neuron, .project').forEach((el) => io.observe(el));

// ---------------------------------------------------------------- lite mode (smoother on computers without a GPU)
const perf = $('#perf-toggle');
function syncPerf() {
  const lite = scene.quality >= 1;
  root.classList.toggle('lite', lite);
  perf.setAttribute('aria-pressed', String(lite));
  perf.title = lite ? 'Lite mode is on. Click for full effects.' : 'Smoother on slow computers. Click for lite mode.';
  perf.setAttribute('aria-label', perf.title);
}
if (scene) {
  const forced = new URLSearchParams(location.search).get('quality') || (() => {
    try {
      return localStorage.getItem('quality');
    } catch {
      return null;
    }
  })();
  scene.onQuality = syncPerf;
  if (forced === 'lite') scene.setQuality(1);
  else if (forced === 'full') scene.setQuality(0);
  perf.hidden = false;
  perf.addEventListener('click', () => {
    const next = scene.quality >= 1 ? 0 : 1;
    scene.setQuality(next);
    try {
      localStorage.setItem('quality', next ? 'lite' : 'full');
    } catch {
      /* storage unavailable: the choice just won't persist */
    }
  });
  syncPerf();
}

// ---------------------------------------------------------------- theme toggle
const toggle = $('#theme-toggle');
function syncToggle() {
  const dark = root.dataset.theme !== 'light';
  toggle.setAttribute('aria-pressed', String(!dark));
  toggle.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
  toggle.textContent = dark ? '☾' : '☀';
}
toggle.addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
  try {
    localStorage.setItem('theme', root.dataset.theme);
  } catch {
    /* storage unavailable: the choice just won't persist */
  }
  syncToggle();
  scene?.refreshTheme();
  playground.refreshTheme();
});
syncToggle();

// ---------------------------------------------------------------- profile links
$('#year').textContent = new Date().getFullYear();
document.querySelectorAll('[data-link="linkedin"]').forEach((a) => (a.href = profile.linkedin));
document.querySelectorAll('[data-link="github"]').forEach((a) => (a.href = profile.github));

scene?.resize();
scene?.refreshTheme();
onScroll();
scene?.start();
