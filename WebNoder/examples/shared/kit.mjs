// Small helpers shared by the SDK example apps: DOM access, a terminal pane,
// busy-state handling, SDK error formatting and the comparison section.
// Nothing here is part of the SDK. Copy what you need into your own app.
import { COMMON_ROWS, RUNTIMES, MEASUREMENT_NOTE } from './compare-data.mjs';

export const $ = id => document.getElementById(id);
export const stripAnsi = text => String(text).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\x1b\][^\x07]*\x07/g, '');
export const escapeHtml = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const ms = value => value < 1000 ? Math.round(value) + ' ms' : (value / 1000).toFixed(value < 10000 ? 2 : 1) + ' s';

/** A scrolling, size-capped terminal pane fed by kernel stdout/stderr. */
export function terminal(pre, { limit = 200000 } = {}) {
  return {
    write(text) { pre.textContent = (pre.textContent + stripAnsi(text)).slice(-limit); pre.scrollTop = pre.scrollHeight; },
    line(text) { this.write((pre.textContent && !pre.textContent.endsWith('\n') ? '\n' : '') + text + '\n'); },
    clear() { pre.textContent = ''; },
  };
}

/** SDK errors carry a stable `error.code`; show it next to the message. */
export const describeError = error => (error && error.code ? '[' + error.code + '] ' : '') + (error && error.message ? error.message : String(error));

export function status(el, text, tone = '') { el.textContent = text; el.className = 'status' + (tone ? ' ' + tone : ''); }

/** Runs one UI action at a time and keeps the listed controls disabled while it runs. */
export function actions(controlIds, onError) {
  let busy = false;
  const sync = () => { for (const id of controlIds) { const el = $(id); if (el) el.disabled = busy; } };
  return {
    get busy() { return busy; },
    sync,
    async run(fn) {
      if (busy) return undefined;
      busy = true; sync();
      try { return await fn(); }
      catch (error) { onError(error); return undefined; }
      finally { busy = false; sync(); }
    },
  };
}

/** Saves a text file as a download (used for exports). */
export function download(name, data, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const stateLabel = { yes: '✔ Works', no: '✖ Fails', partial: '◐ Partial', na: '— n/a', docs: '◇ Documented' };

/**
 * Renders the "Compare" section: equivalent integration code for WebNoder,
 * WebContainers and NodePod, then a capability table. `spec.rows` are this
 * workload's rows; COMMON_ROWS (licensing, browsers, isolation) are appended.
 */
export function mountComparison(container, spec) {
  const section = document.createElement('section');
  section.className = 'compare';
  section.setAttribute('aria-labelledby', 'compare-title');
  const tabs = RUNTIMES.map((rt, i) => `<button role="tab" id="tab-${rt.id}" aria-controls="panel-${rt.id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${escapeHtml(rt.name)}</button>`).join('');
  const panels = RUNTIMES.map((rt, i) => `<div role="tabpanel" class="tabpanel" id="panel-${rt.id}" aria-labelledby="tab-${rt.id}" ${i === 0 ? '' : 'hidden'}><pre class="code"><code>${escapeHtml(spec.code[rt.id] || '// not applicable')}</code></pre></div>`).join('');
  const cell = value => {
    const v = typeof value === 'string' ? { state: value } : value;
    return `<td class="s"><span class="s-${v.state === 'docs' ? 'partial' : v.state}">${stateLabel[v.state] || escapeHtml(v.state)}</span>${v.note ? `<small>${escapeHtml(v.note)}</small>` : ''}</td>`;
  };
  const rows = [...spec.rows, ...COMMON_ROWS].map(row => `<tr><th scope="row">${escapeHtml(row.feature)}</th>${RUNTIMES.map(rt => cell(row[rt.id])).join('')}</tr>`).join('');
  section.innerHTML = `
    <h2 class="title" id="compare-title">Compare: the same app on WebNoder, WebContainers and NodePod</h2>
    <p class="note">${escapeHtml(spec.summary)} ${escapeHtml(MEASUREMENT_NOTE)}</p>
    <div class="tabs" role="tablist" aria-label="Equivalent integration code">${tabs}</div>${panels}
    <h3 style="font-size:14px;margin:18px 0 8px">What works for this workload</h3>
    <div style="overflow:auto"><table class="cmp"><thead><tr><th scope="col">Capability</th>${RUNTIMES.map(rt => `<th scope="col">${escapeHtml(rt.name)}<small>${escapeHtml(rt.version)}</small></th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
    <ul class="sources">${(spec.sources || []).concat(RUNTIMES.flatMap(rt => rt.sources)).map(s => `<li>${escapeHtml(s)}</li>`).join('')}</ul>`;
  container.append(section);
  const buttons = [...section.querySelectorAll('[role=tab]')];
  const select = button => {
    for (const b of buttons) { const on = b === button; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; section.querySelector('#' + b.getAttribute('aria-controls')).hidden = !on; }
    button.focus();
  };
  for (const b of buttons) {
    b.addEventListener('click', () => select(b));
    b.addEventListener('keydown', event => {
      const i = buttons.indexOf(b);
      if (event.key === 'ArrowRight') select(buttons[(i + 1) % buttons.length]);
      if (event.key === 'ArrowLeft') select(buttons[(i - 1 + buttons.length) % buttons.length]);
    });
  }
  return section;
}

/** Header shared by every example page. */
export function mountHeader(current) {
  const header = document.createElement('header');
  header.className = 'app';
  const links = [['gallery.html', 'All examples'], ['playground.html', 'Course playground'], ['rest-api.html', 'REST API + SQLite'], ['react-ide.html', 'React IDE'], ['docs-builder.html', 'Docs builder'], ['test-runner.html', 'CI test runner']];
  header.innerHTML = `<div class="brand">WebNoder SDK examples<small>Node.js-compatible runtime in the browser · Beyoneer XYZ</small></div><nav aria-label="Examples">${links.map(([href, label]) => `<a href="${href}"${href === current ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>`;
  document.body.prepend(header);
  /* Pages destroy their kernels on pagehide. If the browser later restores the
   * page from the back/forward cache, those kernels are gone; reload instead
   * of showing a page whose buttons fail. */
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
}

/* Project-relative view of kernel.files (whose keys are absolute, e.g.
 * "/project/src/App.jsx"). Returns { "src/App.jsx": { dir: false }, ... },
 * excluding node_modules. */
export function projectTree(kernel, root = '/project/') {
  const out = {};
  for (const [key, entry] of Object.entries(kernel.files || {})) {
    if (!key.startsWith(root)) continue;
    const rel = key.slice(root.length);
    if (!rel || rel === 'node_modules' || rel.startsWith('node_modules/')) continue;
    out[rel] = { dir: !!(entry && entry.d) };
  }
  return out;
}
