/*
 * The "ClearView is working" animation for Tell us what you need.
 *
 * It is tied to real work, never to a timer:
 *  - nothing shows for quick answers (under SHOW_AFTER_MS),
 *  - each step ticks off when that step really finishes,
 *  - it stops the moment the answer is ready (fades out in 0.3 s).
 * With Reduce motion (ClearView setting or the system one) there is no
 * moving light and no fading: a still outline and the steps only.
 */
(function () {
  const CV = (window.ClearView = window.ClearView || {});
  const SHOW_AFTER_MS = 700;
  const LOOK_EVERY_MS = 450;
  const TARGETS = "h1, h2, h3, nav, header, main, article, aside, footer, form, img, picture, video, button, table, [role=navigation], [role=banner]";

  const STYLE = `
    .cvw { position: fixed; inset: 0; z-index: 2147483640; pointer-events: none; overflow: hidden; opacity: 1; transition: opacity .3s ease; }
    .cvw.out { opacity: 0; }
    .cvw.still { box-shadow: inset 0 0 0 4px rgba(64, 132, 255, .75); transition: none; }
    .cvw-band { position: absolute; left: 0; right: 0; height: 28vh; top: -28vh;
      background: linear-gradient(to bottom, rgba(64,132,255,0) 0%, rgba(64,132,255,.10) 80%, rgba(64,132,255,.45) 99%, rgba(64,132,255,0) 100%);
      animation: cvw-sweep 2.6s linear infinite; }
    @keyframes cvw-sweep { from { transform: translateY(0); } to { transform: translateY(calc(100vh + 28vh)); } }
    .cvw-look { position: fixed; border: 3px solid rgba(64,132,255,.85); border-radius: 8px; background: rgba(64,132,255,.06);
      opacity: 0; transition: opacity .3s ease; }
    .cvw-look.on { opacity: 1; }
    .cvw-glow { position: fixed; border: 3px solid #2e9e4f; border-radius: 8px; box-shadow: 0 0 0 4px rgba(46,158,79,.35), 0 0 22px rgba(46,158,79,.6);
      opacity: 1; transition: opacity .4s ease; }
    .cvw-glow.page { inset: 0; border-radius: 0; border-width: 4px; }
    .cvw-glow.out { opacity: 0; }
    .cvw-steps { list-style: none; margin: 10px 0 0; padding: 10px 12px; border: 2px solid #6b8fd6; border-radius: 10px; font-size: 18px; }
    .cvw-steps li { margin: 2px 0; }
    .cvw-steps li.done { opacity: .8; }
    .cv.dark .cvw-steps { border-color: #8a7f70; }
  `;

  let state = null; // the run in progress

  function reduced() {
    const p = CV.main && CV.main.profile && CV.main.profile();
    return Boolean((p && p.enabled && p.reduceMotion) || matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function container() {
    const cv = CV.ui && CV.ui.root;
    if (!cv) return null;
    if (!cv.querySelector("style.cvw-style")) cv.append(CV.ui.h("style", { class: "cvw-style", text: STYLE }));
    return cv;
  }

  function visibleTargets() {
    const out = [];
    for (const el of document.querySelectorAll(TARGETS)) {
      if (CV.ui.isOurs && CV.ui.isOurs(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 40 || r.height < 16 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
      out.push(el);
      if (out.length >= 30) break;
    }
    return out;
  }

  function place(box, el) {
    const r = el.getBoundingClientRect();
    Object.assign(box.style, { left: `${r.left - 4}px`, top: `${r.top - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px` });
  }

  /* ---------- The steps list in the panel ---------- */

  function renderSteps() {
    if (!state || !state.shown) return;
    const els = CV.ui.finderEls && CV.ui.finderEls();
    if (!els || !els.askMsg || !els.askMsg.isConnected) return;
    if (!state.list) {
      state.list = CV.ui.h("ul", { class: "cvw-steps", role: "status", "aria-live": "polite" });
      els.askMsg.after(state.list);
      state.list.scrollIntoView({ block: "nearest" });
    }
    state.list.textContent = "";
    for (const s of state.steps) state.list.append(CV.ui.h("li", { class: s.done ? "done" : "", text: `${s.text}${s.done ? " ✔" : ""}` }));
  }

  /* ---------- Show / hide ---------- */

  function show() {
    if (!state || state.shown) return;
    const cv = container();
    if (!cv) return;
    state.shown = true;
    const still = reduced();
    const layer = CV.ui.h("div", { class: `cvw${still ? " still" : ""}`, "aria-hidden": "true" });
    if (!still) {
      layer.append(CV.ui.h("div", { class: "cvw-band" }));
      // Gently outline the parts of the page one by one: "looking at" them.
      const boxes = [CV.ui.h("div", { class: "cvw-look" }), CV.ui.h("div", { class: "cvw-look" })];
      layer.append(...boxes);
      let i = 0;
      let targets = visibleTargets();
      const look = () => {
        if (!targets.length) return;
        const box = boxes[i % 2];
        boxes[(i + 1) % 2].classList.remove("on");
        place(box, targets[i % targets.length]);
        box.classList.add("on");
        i++;
        if (i % targets.length === 0) targets = visibleTargets(); // page may have scrolled
      };
      look();
      state.lookTimer = setInterval(look, LOOK_EVERY_MS);
    }
    cv.append(layer);
    state.layer = layer;
    if (!state.steps.length) state.steps.push({ id: "work", text: "Working on it…" });
    renderSteps();
  }

  function hide(s) {
    clearTimeout(s.showTimer);
    clearInterval(s.lookTimer);
    if (s.list) s.list.remove();
    const layer = s.layer;
    if (!layer) return;
    if (reduced()) return layer.remove();
    layer.classList.add("out");
    setTimeout(() => layer.remove(), 320);
  }

  /* ---------- Public: driven by real events ---------- */

  /** The request went out. Shows nothing unless it takes longer than a moment. */
  function start() {
    if (state) hide(state);
    state = { steps: [], shown: false };
    state.showTimer = setTimeout(show, SHOW_AFTER_MS);
  }

  /** A real step began: the previous one is finished. */
  function step(id, text) {
    if (!state) return;
    for (const s of state.steps) s.done = true;
    const existing = state.steps.find((s) => s.id === id);
    if (existing) existing.done = false;
    else state.steps.push({ id, text, done: false });
    if (id === "apply" && !state.shown) {
      // The AI was quick: our own short final check never shows the animation.
      clearTimeout(state.showTimer);
      return;
    }
    // Long work (research) is announced straight away.
    if (!state.shown) show();
    renderSteps();
  }

  /** The answer is ready (or failed): stop now. */
  function finish() {
    if (!state) return;
    const s = state;
    state = null;
    hide(s);
  }

  /** After a change: a short glow on what changed (about a second). */
  function reveal(cssText, wholePage) {
    const cv = container();
    if (!cv) return;
    const targets = new Set();
    if (cssText && !wholePage) {
      const selectors = cssText
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\{[^{}]*\}/g, "\n")
        .split(/[\n,]/)
        .map((x) => x.trim())
        .filter((x) => x && !x.startsWith("@") && !/^(html|body|\*|:root)$/i.test(x));
      for (const sel of selectors) {
        try {
          for (const el of document.querySelectorAll(sel)) {
            const r = el.getBoundingClientRect();
            if (r.width > 8 && r.height > 8 && r.bottom > 0 && r.top < innerHeight) targets.add(el);
            if (targets.size >= 12) break;
          }
        } catch (e) {}
        if (targets.size >= 12) break;
      }
    }
    const layer = CV.ui.h("div", { class: "cvw", "aria-hidden": "true" });
    if (targets.size) {
      for (const el of targets) {
        const g = CV.ui.h("div", { class: "cvw-glow" });
        place(g, el);
        layer.append(g);
      }
    } else {
      layer.append(CV.ui.h("div", { class: "cvw-glow page" }));
    }
    cv.append(layer);
    setTimeout(() => {
      if (reduced()) return layer.remove();
      for (const g of layer.children) g.classList.add("out");
      setTimeout(() => layer.remove(), 420);
    }, 1000);
  }

  CV.working = { start, step, finish, reveal };
})();
