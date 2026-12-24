// The connection map: boxes are neurons, lines are connections. Clicking a neuron sends a signal along its
// lines, the neurons it reaches fire one wave at a time, and then the content it leads to opens below.
import { buildMapGraph, spread, neighbours } from './mapgraph.js';

const NS = 'http://www.w3.org/2000/svg';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const COLUMNS = [
  ['focus', 'What I do'],
  ['project', 'What I build'],
  ['tech', 'What I use'],
];
const WAVE_MS = 560; // time between waves of firing
const TRAVEL_MS = 430; // time for a signal to cross one connection

export function mountMap(root, panel, { reduced = false, onFire = () => {} } = {}) {
  const g = buildMapGraph();
  root.innerHTML = `
    <div class="nmap">
      <svg class="nmap-edges" aria-hidden="true"></svg>
      ${COLUMNS.map(
        ([kind, title]) => `
        <div class="nmap-col" data-kind="${kind}">
          <h3 class="col-title">${title}</h3>
          ${g.nodes
            .filter((n) => n.kind === kind)
            .map(
              (n) => `<button type="button" class="node ${kind}" data-id="${esc(n.id)}" aria-pressed="false">
                <span class="dot" aria-hidden="true"></span>
                <span class="txt"><strong>${esc(n.label)}</strong>${n.blurb ? `<small>${esc(n.blurb)}</small>` : ''}</span>
              </button>`,
            )
            .join('')}
        </div>`,
      ).join('')}
    </div>
    <p class="nmap-hint">Click a neuron. The signal travels along its connections, then the page opens what it leads to.</p>`;

  const map = root.querySelector('.nmap');
  const svg = root.querySelector('.nmap-edges');
  const nodeEls = new Map([...root.querySelectorAll('.node')].map((el) => [el.dataset.id, el]));
  const edgeEls = g.edges.map((e) => {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('class', 'edge');
    p.setAttribute('stroke-width', (1 + e.w * 1.6).toFixed(2));
    svg.appendChild(p);
    return p;
  });

  let timers = [];
  let pulses = [];
  let raf = 0;
  let selected = null;
  let session = 0;

  // ------------------------------------------------------------------ geometry
  const wide = () => window.matchMedia('(min-width: 820px)').matches;
  function box(el) {
    let x = 0;
    let y = 0;
    for (let e = el; e && e !== map; e = e.offsetParent) {
      x += e.offsetLeft;
      y += e.offsetTop;
    }
    return { x, y, w: el.offsetWidth, h: el.offsetHeight };
  }
  function layoutEdges() {
    svg.setAttribute('viewBox', `0 0 ${map.offsetWidth} ${map.offsetHeight}`);
    const horizontal = wide();
    g.edges.forEach((e, k) => {
      const a = box(nodeEls.get(e.a));
      const b = box(nodeEls.get(e.b));
      let d;
      if (horizontal) {
        const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2, dx = (x2 - x1) * 0.5;
        d = `M${x1} ${y1} C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`;
      } else {
        const x1 = a.x + a.w / 2, y1 = a.y + a.h, x2 = b.x + b.w / 2, y2 = b.y, dy = (y2 - y1) * 0.5;
        d = `M${x1} ${y1} C${x1} ${y1 + dy} ${x2} ${y2 - dy} ${x2} ${y2}`;
      }
      edgeEls[k].setAttribute('d', d);
    });
  }
  new ResizeObserver(layoutEdges).observe(map);
  document.fonts?.ready.then(layoutEdges);
  layoutEdges();

  // ------------------------------------------------------------------ painting
  function paint({ id = null, related = new Set(), hot = new Set() } = {}) {
    const active = id !== null;
    nodeEls.forEach((el, nid) => {
      el.classList.toggle('sel', nid === id);
      el.classList.toggle('rel', active && nid !== id && related.has(nid));
      el.classList.toggle('dim', active && !related.has(nid));
      el.setAttribute('aria-pressed', String(nid === id));
    });
    edgeEls.forEach((el, k) => {
      el.classList.toggle('hot', active && hot.has(k));
      el.classList.toggle('dim', active && !hot.has(k));
    });
  }
  function flash(el) {
    el.classList.remove('fired');
    void el.offsetWidth; // restart the animation
    el.classList.add('fired');
    timers.push(setTimeout(() => el.classList.remove('fired'), 1000));
  }

  // ------------------------------------------------------------------ travelling signals
  function pulse(k) {
    const path = edgeEls[k];
    const dot = document.createElementNS(NS, 'circle');
    dot.setAttribute('class', 'pulse');
    dot.setAttribute('r', '5');
    svg.appendChild(dot);
    pulses.push({ path, dot, len: path.getTotalLength(), start: performance.now() });
    if (!raf) raf = requestAnimationFrame(tick);
  }
  function tick(now) {
    pulses = pulses.filter((p) => {
      const u = (now - p.start) / TRAVEL_MS;
      if (u >= 1) {
        p.dot.remove();
        return false;
      }
      const pt = p.path.getPointAtLength(p.len * u);
      p.dot.setAttribute('cx', pt.x);
      p.dot.setAttribute('cy', pt.y);
      return true;
    });
    raf = pulses.length ? requestAnimationFrame(tick) : 0;
  }
  function stopAll() {
    timers.forEach(clearTimeout);
    timers = [];
    pulses.forEach((p) => p.dot.remove());
    pulses = [];
    nodeEls.forEach((el) => el.classList.remove('fired'));
  }

  // ------------------------------------------------------------------ content panel
  const chip = (n) => `<button type="button" class="link ${n.kind}" data-goto="${esc(n.id)}">${esc(n.label)}</button>`;
  function panelHtml(id) {
    const node = g.byId.get(id);
    const near = neighbours(g, id);
    const group = (kind, title) => {
      const items = near.filter((n) => n.kind === kind);
      return items.length ? `<div class="linkrow"><span>${title}</span>${items.map(chip).join('')}</div>` : '';
    };
    let body = '';
    if (node.kind === 'project') {
      const p = node.project;
      body = `<p class="lead2">${esc(p.blurb)}</p>
        <dl><dt>Problem</dt><dd>${esc(p.problem)}</dd><dt>Approach</dt><dd>${esc(p.approach)}</dd><dt>Worth knowing</dt><dd>${esc(p.detail)}</dd></dl>
        <ul class="chips" aria-label="Stack">${p.stack.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
        <p class="repo">${p.repo ? `<a href="${esc(p.repo)}" rel="noopener">View the code</a>` : '<span class="soon">Code coming soon</span>'}</p>
        ${group('focus', 'Areas')}${group('tech', 'Technologies')}`;
    } else if (node.kind === 'focus') {
      const deeper = spread(g, id).order[2] || [];
      body = `<p class="lead2">${esc(node.text)}</p>${group('project', 'Projects in this area')}
        ${deeper.length ? `<div class="linkrow"><span>Technologies behind them</span>${deeper.map((t) => chip(g.byId.get(t))).join('')}</div>` : ''}`;
    } else {
      const users = near.filter((n) => n.kind === 'project');
      const areas = (spread(g, id).order[2] || []).map((a) => g.byId.get(a));
      body = `<p class="lead2">${esc(node.label)} appears in ${users.length} of ${g.nodes.filter((n) => n.kind === 'project').length} projects.</p>
        ${group('project', 'Used in')}
        ${areas.length ? `<div class="linkrow"><span>Areas it supports</span>${areas.map(chip).join('')}</div>` : ''}`;
    }
    const eyebrow = { focus: 'What I do', project: 'What I build', tech: 'What I use' }[node.kind];
    return `<div class="panel-head"><div><p class="eyebrow">${eyebrow}</p><h3>${esc(node.label)}</h3></div>
      <button type="button" class="btn small" data-clear>Back to the full map</button></div>${body}`;
  }
  function showPanel(id) {
    panel.innerHTML = panelHtml(id);
    panel.hidden = false;
    panel.classList.remove('open');
    void panel.offsetWidth;
    panel.classList.add('open');
    panel.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
  }

  // ------------------------------------------------------------------ the interaction
  function open(id, { fromLink = false } = {}) {
    if (!g.byId.has(id)) return;
    stopAll();
    const mine = ++session;
    selected = id;
    const sp = spread(g, id);
    onFire(id);
    if (fromLink) map.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    if (reduced) {
      paint({ id, related: sp.related, hot: sp.hot });
      showPanel(id);
      return;
    }
    paint(); // clear the previous selection, then fire from the clicked neuron
    nodeEls.get(id).classList.add('sel');
    flash(nodeEls.get(id));
    const reached = new Set([id]);
    const lit = new Set();
    let end = 0;
    for (let i = 1; i < sp.order.length; i++) {
      const spawn = 120 + (i - 1) * WAVE_MS;
      const arrive = spawn + TRAVEL_MS;
      end = arrive;
      timers.push(
        setTimeout(() => {
          if (mine !== session) return;
          sp.edgeWaves[i].forEach((k) => {
            lit.add(k);
            edgeEls[k].classList.add('hot');
            pulse(k);
          });
        }, spawn),
      );
      timers.push(
        setTimeout(() => {
          if (mine !== session) return;
          sp.order[i].forEach((nid) => {
            reached.add(nid);
            flash(nodeEls.get(nid));
            nodeEls.get(nid).classList.add('rel');
          });
        }, arrive),
      );
    }
    timers.push(
      setTimeout(() => {
        if (mine !== session) return;
        pulses.forEach((p) => p.dot.remove()); // no signal is left mid-flight when the content opens
        pulses = [];
        paint({ id, related: sp.related, hot: sp.hot });
        showPanel(id);
      }, end + 260),
    );
  }

  function clear() {
    stopAll();
    session += 1;
    selected = null;
    paint();
    panel.hidden = true;
    panel.innerHTML = '';
  }

  map.addEventListener('click', (e) => {
    const el = e.target.closest('.node');
    if (!el) return;
    if (el.dataset.id === selected && !panel.hidden) clear();
    else open(el.dataset.id);
  });
  panel.addEventListener('click', (e) => {
    const go = e.target.closest('[data-goto]');
    if (go) return open(go.dataset.goto, { fromLink: true });
    if (e.target.closest('[data-clear]')) {
      clear();
      map.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && selected) clear();
  });
  // hovering a neuron previews its connections
  map.addEventListener('pointerover', (e) => {
    const el = e.target.closest('.node');
    if (!el || selected) return;
    g.edges.forEach((ed, k) => edgeEls[k].classList.toggle('peek', ed.a === el.dataset.id || ed.b === el.dataset.id));
  });
  map.addEventListener('pointerleave', () => edgeEls.forEach((el) => el.classList.remove('peek')));

  return { open, clear, layoutEdges, get selected() { return selected; } };
}
