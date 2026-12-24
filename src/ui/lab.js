// "Ask the network": pick a question, watch neurons fire layer by layer, and read the output.
import { lab, labStages, projects } from '../content.js';

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function mountLab(root, { scene, reduced, layerCount, onOpenProject }) {
  root.innerHTML = `
    <div class="lab-top">
      <h2 class="lab-title">Fire the network</h2>
      <p class="lab-sub">Pick a question. Specific neurons fire layer by layer, and the signal comes out at the project that answers it.</p>
      <div class="questions" role="group" aria-label="Pick a question to ask the network">
        ${lab.map((l, i) => `<button type="button" class="q" data-i="${i}" aria-pressed="false">${esc(l.q)}</button>`).join('')}
      </div>
    </div>
    <div class="lab-bottom">
      <ol class="steps" aria-label="Signal path through the network">
        ${Array.from({ length: layerCount }, (_, i) => `<li data-s="${i}"><small>${esc(labStages[i] ?? `Layer ${i + 1}`)}</small><span></span></li>`).join('')}
      </ol>
      <p class="lab-result" aria-live="polite"><span class="res-text">Pick a question to fire the network.</span>
        <button type="button" class="btn small" data-open hidden></button>
        <a class="btn small down" href="#explore">Explore the network ↓</a></p>
    </div>`;

  const buttons = [...root.querySelectorAll('.q')];
  const steps = [...root.querySelectorAll('.steps li')];
  const resText = root.querySelector('.res-text');
  const openBtn = root.querySelector('[data-open]');
  let run = 0;
  let timers = [];
  let current = null;

  function reset() {
    timers.forEach(clearTimeout);
    timers = [];
    steps.forEach((li) => {
      li.classList.remove('lit', 'last');
      li.querySelector('span').textContent = '';
    });
    openBtn.hidden = true;
  }

  function light(item, id, layer) {
    if (id !== run) return;
    const li = steps[layer];
    if (!li) return;
    li.classList.add('lit');
    li.querySelector('span').textContent = item.steps[layer] ?? '';
    if (layer === layerCount - 1) finish(item);
  }

  function finish(item) {
    const project = projects.find((p) => p.id === item.project);
    steps[layerCount - 1].classList.add('last');
    resText.textContent = `Output: ${item.steps[layerCount - 1]}.`;
    if (project) {
      openBtn.textContent = `See the project: ${project.name}`;
      openBtn.hidden = false;
      current = project.id;
    }
  }

  function ask(i) {
    const item = lab[i];
    const id = ++run;
    reset();
    buttons.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    resText.textContent = 'Firing…';
    const target = Math.max(0, projects.findIndex((p) => p.id === item.project));
    if (scene) {
      scene.fire({
        seed: `lab-${i}`,
        from: 0,
        to: layerCount - 1,
        target,
        persist: true,
        onStep: (layer) => light(item, id, layer),
      });
    } else {
      // no WebGL: walk the steps with timers so the explanation still plays
      for (let l = 0; l < layerCount; l++) timers.push(setTimeout(() => light(item, id, l), reduced ? 0 : 350 + l * 520));
    }
  }

  buttons.forEach((b) => b.addEventListener('click', () => ask(Number(b.dataset.i))));
  openBtn.addEventListener('click', () => current && onOpenProject(current));

  return {
    ask,
    /** Clear the highlighted path when the visitor scrolls away. */
    deactivate() {
      if (run === 0) return;
      run += 1;
      reset();
      buttons.forEach((b) => b.setAttribute('aria-pressed', 'false'));
      resText.textContent = 'Pick a question to fire the network.';
      scene?.clearFire();
    },
    get hasRun() {
      return run > 0;
    },
  };
}
