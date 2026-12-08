/* Shared loading surface. Runs in a document or service worker; no network,
 * timers, simulated completion, runtime rename, or project-code evaluation. */
(function installBeownirBootScreen(global) {
  "use strict";
  if (global.BeownirBootScreen) return;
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
  function mount(target, options = {}) {
    const doc = target.ownerDocument || target;
    const host = doc.createElement("div");
    host.setAttribute("data-beownir-boot", "");
    host.style.cssText = options.inline
      ? "display:block;width:100%;height:100%"
      : "position:fixed;inset:0;z-index:2147483000;background:#000";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = "<style>" + css + "</style>" + markup;
    (options.frame ? doc.body : target).appendChild(host);
    draw(root.querySelector("canvas"));
    const bar = root.querySelector(".bar"),
      pct = root.querySelector(".pct"),
      stage = root.querySelector(".stage");
    let progress = 0,
      ended = false,
      failed = false,
      observer = null;
    const view = doc.defaultView;
    const position = () => {
      if (!options.frame) return;
      const r = target.getBoundingClientRect();
      host.style.inset = "auto";
      host.style.left = r.left + "px";
      host.style.top = r.top + "px";
      host.style.width = r.width + "px";
      host.style.height = r.height + "px";
    };
    if (options.frame) {
      position();
      view.addEventListener("resize", position);
      view.addEventListener("scroll", position, true);
      if (view.ResizeObserver) {
        observer = new view.ResizeObserver(position);
        observer.observe(target);
      }
    }
    const destroy = () => {
      if (ended) return;
      ended = true;
      observer?.disconnect();
      if (options.frame) {
        view.removeEventListener("resize", position);
        view.removeEventListener("scroll", position, true);
      }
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
  // Workers cannot render DOM. Their offline fallback is a document carrying
  // this exact component, not a second copy of the UI or a false ready timer.
  function offlineDocument() {
    const code =
      "(" +
      installBeownirBootScreen.toString() +
      ')(globalThis);BeownirBootScreen.mount(document.body).fail("Offline and no cached workspace is available. Reconnect and reload this page.");';
    return (
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Runtime unavailable</title><body style="margin:0;background:#000"><script>' +
      code +
      "<" +
      "/script></body></html>"
    );
  }
  global.BeownirBootScreen = Object.freeze({ mount, offlineDocument });
})(typeof globalThis !== "undefined" ? globalThis : self);
