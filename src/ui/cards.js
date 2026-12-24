// "Neuron" cards for the focus areas and the projects.
import { focus, projects } from '../content.js';

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function mountFocus(root) {
  root.innerHTML = focus
    .map(
      (f, i) => `
      <article class="neuron" style="--i:${i}">
        <span class="neuron-dot" aria-hidden="true"></span>
        <h3>${esc(f.title)}</h3>
        <p>${esc(f.text)}</p>
      </article>`,
    )
    .join('');
}

export function mountProjects(root) {
  root.innerHTML = projects
    .map(
      (p, i) => `
      <article class="project" style="--i:${i}">
        <button class="project-head" type="button" aria-expanded="false" aria-controls="proj-${p.id}">
          <span class="neuron-dot" aria-hidden="true"></span>
          <span class="project-title"><strong>${esc(p.name)}</strong><span>${esc(p.blurb)}</span></span>
          <span class="chev" aria-hidden="true"></span>
        </button>
        <div class="project-body" id="proj-${p.id}" role="region" aria-label="${esc(p.name)} details" hidden>
          <dl>
            <dt>Problem</dt><dd>${esc(p.problem)}</dd>
            <dt>Approach</dt><dd>${esc(p.approach)}</dd>
            <dt>Worth knowing</dt><dd>${esc(p.detail)}</dd>
          </dl>
          <ul class="chips" aria-label="Stack">${p.stack.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
          <p class="repo">${p.repo ? `<a href="${esc(p.repo)}" rel="noopener">View the code</a>` : '<span class="soon">Code coming soon</span>'}</p>
        </div>
      </article>`,
    )
    .join('');
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('.project-head');
    if (!btn) return;
    const open = btn.getAttribute('aria-expanded') === 'true';
    btn.setAttribute('aria-expanded', String(!open));
    btn.closest('.project').classList.toggle('open', !open);
    document.getElementById(btn.getAttribute('aria-controls')).hidden = open;
  });
}
