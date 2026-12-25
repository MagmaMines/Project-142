/* Shared preview-only loading surface. No simulated completion, runtime
 * rename, host-page overlay, or project-code evaluation. */
(function installWebNoderBootScreen(global) {
  "use strict";
  if (global.WebNoderBootScreen) return;
  const css = `:host{all:initial;color-scheme:dark;display:block}*{box-sizing:border-box;margin:0;padding:0}.screen{background:#000;color:#fff;min-height:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;overflow:auto;padding:24px 16px}.wrap{display:flex;flex-direction:column;align-items:center;gap:24px;text-align:center;width:100%}canvas{width:clamp(64px,20vh,160px);height:clamp(64px,20vh,160px);image-rendering:pixelated}.msg{font-weight:500;letter-spacing:.2px}.g{color:#4ade80}.b{color:#60a5fa}.bar{display:flex;gap:4px;padding:4px;border:1px solid #333;width:min(340px,88%)}.seg{flex:1;height:14px;min-width:0;border:1px solid #444;background:#000}.on{background:#e5e5e5}.pct,.stage{font-size:12px;color:#aaa;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;max-width:560px}.stage{min-height:18px}footer{margin-top:28px;text-align:center;font-size:12px;color:#888;letter-spacing:.5px}button{font:inherit;color:#fff;background:#151515;border:1px solid #777;padding:7px 16px;cursor:pointer}button:focus-visible{outline:2px solid #60a5fa;outline-offset:3px}[hidden]{display:none!important}@media(max-height:450px){.wrap{gap:10px}footer{margin-top:10px}canvas{width:64px;height:64px}}`;
  const markup =
    '<div class="screen"><div class="wrap"><canvas width="40" height="40" aria-hidden="true"></canvas><p class="msg"><span class="g">Booting your app in</span> <span class="b">browser</span><span class="g">..</span></p><div class="bar" role="progressbar" aria-label="Runtime startup stages" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' +
    '<div class="seg"></div>'.repeat(20) +
    '</div><div class="pct">0%</div><p class="stage" role="status" aria-live="polite">Starting container…</p><button type="button" hidden>Dismiss</button></div><footer>Powered by Beyoneer.xyz</footer></div>';
  function draw(canvas) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const hex = (dx, dy, ap) =>
      Math.abs(dx) <= ap && 0.5 * Math.abs(dx) + 0.866 * Math.abs(dy) <= ap;
    const side = (x, y, a, b) =>
      (x - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (y - b[1]);
    const tri = (x, y, t) => {
      const d = [
        side(x, y, t[0], t[1]),
        side(x, y, t[1], t[2]),
        side(x, y, t[2], t[0]),
      ];
      return d.every((v) => v >= 0) || d.every((v) => v <= 0);
    };
    const arrows = [
      [
        [-5.6, -5.6],
        [-2.4, -11.2],
        [6.4, -8.8],
      ],
      [
        [-5.6, 2.4],
        [-2.4, -3.2],
        [6.4, -0.8],
      ],
      [
        [-5.6, 10.4],
        [-2.4, 4.8],
        [6.4, 7.2],
      ],
    ];
    for (let y = 0; y < 40; y++)
      for (let x = 0; x < 40; x++) {
        const dx = x + 0.5 - 20,
          dy = y + 0.5 - 20;
        let col = null;
        if (hex(dx, dy, 16.4)) col = hex(dx, dy, 12.2) ? "#000" : "#fff";
        if (arrows.some((t) => tri(dx, dy, t))) col = "#fff";
        if (col) {
          ctx.fillStyle = col;
          ctx.fillRect(x, y, 1, 1);
        }
      }
  }
  const scriptTag = code => '<script>' + ('(function(){' + code + '})();').replace(/<\/script/gi, '<\\/script') + '<' + '/script>';
  // Run `callback` once the host has laid out and painted at least one frame.
  // requestAnimationFrame is paused in background tabs, so a timer backs it up.
  function afterLayout(view, callback) {
    let done = false;
    const run = () => { if (done) return; done = true; view.clearTimeout(fallback); callback(); };
    const fallback = view.setTimeout(run, 250);
    if (typeof view.requestAnimationFrame === 'function') view.requestAnimationFrame(() => view.requestAnimationFrame(run));
  }
  // Render inside the preview browsing context, never as a host-page overlay.
  function mountFrame(frame, options) {
    const view = frame.ownerDocument.defaultView;
    // Authenticates the frame's messages, so it must be unguessable (NTF-169).
    const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
    let ended = false, resolveReady, rejectReady;
    let state = { value: 5, text: options.message || 'Connecting virtual app…' };
    const ready = new Promise((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
    ready.catch(() => {});
    const send = () => { if (!ended) frame.contentWindow?.postMessage({ type: 'webnoder-preview-loading', token, ...state }, '*'); };
    const receive = event => {
      if (event.source !== frame.contentWindow || event.data?.type !== 'webnoder-preview-loading-ready' || event.data.token !== token) return;
      clearTimeout(timer); send(); resolveReady();
    };
    const timer = setTimeout(() => { rejectReady(new Error('Preview loading document was blocked by iframe/CSP permissions.')); }, 60000);
    view.addEventListener('message', receive);
    const code = '(' + installWebNoderBootScreen.toString() + ')(globalThis);' +
      'const loading=WebNoderBootScreen.mount(document.documentElement,{phase:"preview"});' +
      'const token=' + JSON.stringify(token) + ';' +
      'addEventListener("message",event=>{const m=event.data;if(event.source!==parent||m?.type!=="webnoder-preview-loading"||m.token!==token)return;if(m.destroy)loading.destroy();else if(m.error)loading.fail(m.error);else loading.update(m.value,m.text);});' +
      'addEventListener("load",()=>parent.postMessage({type:"webnoder-preview-loading-ready",token},"*"),{once:true});';
    frame.onload = null;
    // A frame must be laid out at its real size BEFORE it is navigated.
    // Engines that put sandboxed frames in their own process (Chromium 159+
    // does by default) can otherwise keep a 0x0 layout viewport in the frame
    // process — the document renders nothing and never receives input, for
    // this document and every later one. Un-hiding and navigating in the same
    // task loses ~30% of the time locally; un-hide, let two animation frames
    // pass (layout + size propagation), then navigate: 0 failures in 40.
    const wasUnrendered = frame.hidden || !frame.getClientRects().length;
    frame.hidden = false;
    const html = '<!doctype html><html><head><meta charset="utf-8"><title>Loading app</title></head><body style="margin:0;background:#000">' + scriptTag(code) + '</body></html>';
    const navigate = () => { if (ended) return; frame.removeAttribute('src'); frame.srcdoc = html; };
    if (wasUnrendered) afterLayout(view, navigate); else navigate();
    const destroy = () => {
      if (ended) return;
      frame.contentWindow?.postMessage({ type: 'webnoder-preview-loading', token, destroy: true }, '*');
      ended = true; clearTimeout(timer); view.removeEventListener('message', receive);
      rejectReady(new Error('Preview loading was cancelled.'));
    };
    return Object.freeze({
      element: frame, ready, destroy,
      update(value, text) { if (ended || state.error) return; state = { value: Math.max(state.value, Math.min(95, Number(value) || 0)), text: String(text || state.text) }; send(); },
      fail(error) { if (ended) return; state = { ...state, error: String(error?.message || error || 'Preview failed') }; send(); },
      complete() { if (ended || state.error) return; destroy(); view.dispatchEvent(new view.CustomEvent('beyoneer:ready', { detail: { phase: 'preview' } })); },
    });
  }
  // Keep the loader in the actual app document until its load event (including
  // module/style/image loads), not just while the virtual HTTP request runs.
  function decoratePreview(html) {
    const code = '(' + installWebNoderBootScreen.toString() + ')(globalThis);' +
      'const previewLoading=WebNoderBootScreen.mount(document.documentElement,{phase:"preview",message:"Loading app document…"});' +
      'previewLoading.update(75);addEventListener("load",()=>previewLoading.destroy(),{once:true});';
    const script = scriptTag(code);
    if (/<head\b[^>]*>/i.test(html)) return html.replace(/<head\b[^>]*>/i, match => match + script);
    if (/<html\b[^>]*>/i.test(html)) return html.replace(/<html\b[^>]*>/i, match => match + '<head>' + script + '</head>');
    const doctype = /^\s*<!doctype[^>]*>/i.exec(html);
    return (doctype ? doctype[0] : '<!doctype html>') + '<head>' + script + '</head>' + (doctype ? html.slice(doctype[0].length) : html);
  }
  function mount(target, options = {}) {
    if (options.frame) return mountFrame(target, options);
    const doc = target.ownerDocument || target;
    const host = doc.createElement("div");
    host.setAttribute("data-webnoder-boot", "");
    host.style.cssText = options.inline
      ? "display:block;width:100%;height:100%"
      : "position:fixed;inset:0;z-index:2147483000;background:#000";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = "<style>" + css + "</style>" + markup;
    target.appendChild(host);
    draw(root.querySelector("canvas"));
    const bar = root.querySelector(".bar"),
      pct = root.querySelector(".pct"),
      stage = root.querySelector(".stage");
    let progress = 0,
      ended = false,
      failed = false;
    const view = doc.defaultView;
    const destroy = () => {
      if (ended) return;
      ended = true;
      host.remove();
    };
    const update = (value, text) => {
      if (ended || failed) return;
      progress = Math.max(progress, Math.min(95, Number(value) || 0));
      bar.setAttribute("aria-valuenow", String(progress));
      pct.textContent = progress + "%";
      root
        .querySelectorAll(".seg")
        .forEach((s, i) =>
          s.classList.toggle("on", i < Math.floor(progress / 5)),
        );
      if (text) stage.textContent = String(text);
    };
    update(5, options.message || "Starting container…");
    return Object.freeze({
      element: host,
      update,
      destroy,
      complete() {
        if (ended || failed) return;
        bar.setAttribute("aria-valuenow", "100");
        pct.textContent = "100%";
        destroy();
        view.dispatchEvent(
          new view.CustomEvent("beyoneer:ready", {
            detail: { phase: options.phase || "container" },
          }),
        );
      },
      fail(error) {
        if (ended || failed) return;
        failed = true;
        stage.setAttribute("role", "alert");
        stage.textContent = String(error?.message || error || "Startup failed");
        pct.textContent = "Startup stopped";
        bar.setAttribute("aria-valuetext", "Startup failed");
        const button = root.querySelector("button");
        button.hidden = false;
        button.onclick = destroy;
      },
    });
  }
  // A missing IDE shell is a page-level offline error, not app startup.
  function offlineDocument() {
    return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title><body><h1>Offline</h1><p>Offline and no cached workspace is available. Reconnect and reload this page.</p></body></html>';
  }
  global.WebNoderBootScreen = Object.freeze({ mount, decoratePreview, offlineDocument });
})(typeof globalThis !== "undefined" ? globalThis : self);
