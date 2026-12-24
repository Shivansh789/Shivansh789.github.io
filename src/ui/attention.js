// Attention-style map: which technologies each project uses. Hover or focus a row or column to follow it.
import { projects, tech } from '../content.js';

export function mountAttention(root, caption) {
  const defaultText = 'Hover or focus a technology or a project to follow its connections.';
  const rows = projects;
  root.innerHTML = `
    <table class="attn" aria-label="Projects against technologies. Darker cells mean heavier use.">
      <colgroup><col>${tech.map(() => '<col>').join('')}</colgroup>
      <thead><tr><td></td>${tech.map((t, c) => `<th scope="col" tabindex="0" data-c="${c}"><span>${t}</span></th>`).join('')}</tr></thead>
      <tbody>
        ${rows
          .map(
            (p, r) => `<tr><th scope="row" tabindex="0" data-r="${r}">${p.name}</th>${tech
              .map((t, c) => {
                const v = p.uses[t] ?? 0;
                return `<td data-r="${r}" data-c="${c}" style="--v:${v}" title="${p.name} · ${t}: ${v ? Math.round(v * 100) + '%' : 'not used'}"></td>`;
              })
              .join('')}</tr>`,
          )
          .join('')}
      </tbody>
    </table>`;
  const cells = [...root.querySelectorAll('td[data-r], th[data-r], th[data-c]')];

  function highlight(r, c) {
    for (const el of cells) {
      const er = el.dataset.r === undefined ? null : Number(el.dataset.r);
      const ec = el.dataset.c === undefined ? null : Number(el.dataset.c);
      const on = (r !== null && er === r) || (c !== null && ec === c);
      el.classList.toggle('on', on);
      el.classList.toggle('dim', (r !== null || c !== null) && !on);
    }
    if (r === null && c === null) caption.textContent = defaultText;
    else if (c !== null && r === null) {
      const users = rows.filter((p) => p.uses[tech[c]]);
      caption.textContent = `${tech[c]} appears in ${users.length} of ${rows.length} projects: ${users.map((p) => p.name).join(', ')}.`;
    } else if (r !== null && c === null) {
      const used = tech.filter((t) => rows[r].uses[t]);
      caption.textContent = `${rows[r].name} uses ${used.join(', ')}.`;
    } else {
      const v = rows[r].uses[tech[c]] ?? 0;
      caption.textContent = `${rows[r].name} · ${tech[c]}: ${v ? `${Math.round(v * 100)}% weight` : 'not used'}.`;
    }
  }
  const pick = (el) => {
    const r = el.dataset.r === undefined ? null : Number(el.dataset.r);
    const c = el.dataset.c === undefined ? null : Number(el.dataset.c);
    return [r, c];
  };
  root.addEventListener('pointerover', (e) => {
    const el = e.target.closest('[data-r],[data-c]');
    if (el) highlight(...pick(el));
  });
  root.addEventListener('pointerleave', () => highlight(null, null));
  root.addEventListener('focusin', (e) => {
    const el = e.target.closest('[data-r],[data-c]');
    if (el) highlight(...pick(el));
  });
  root.addEventListener('focusout', () => highlight(null, null));
  highlight(null, null);
}
