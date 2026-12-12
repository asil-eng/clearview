/*
 * ClearView's own on-page UI: the launcher button, the panel, alert boxes,
 * the finder highlight and the image viewer. Everything lives inside one
 * closed-off shadow root so the website's CSS (and ours) cannot change it.
 */
(function () {
  const CV = (window.ClearView = window.ClearView || {});
  const HOST_TAG = "clearview-ui";

  let host = null;
  let root = null;
  let panel = null;
  let launcher = null;
  let alertsBox = null;
  let hl = null;
  let hlTarget = null;
  let hlRaf = 0;

  const STYLES = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    .cv { font-family: "CV Atkinson", "Atkinson Hyperlegible", Verdana, Tahoma, sans-serif; font-size: 20px; line-height: 1.45;
          color: #111; letter-spacing: 0.01em; }
    button, input, textarea { font: inherit; color: inherit; letter-spacing: inherit; }
    button { cursor: pointer; }
    :focus-visible { outline: 4px solid #ffb703; outline-offset: 2px; box-shadow: 0 0 0 7px #000; }

    .launcher { position: fixed; right: 20px; bottom: 20px; z-index: 2147483646; width: 64px; height: 64px;
      border-radius: 50%; border: 3px solid #fff; background: #0b3d91; color: #fff; display: grid; place-items: center;
      box-shadow: 0 4px 16px rgba(0,0,0,.45); padding: 0; }
    .launcher:hover { background: #082c6b; }
    .launcher svg { width: 36px; height: 36px; }

    .panel { position: fixed; right: 20px; bottom: 96px; z-index: 2147483647; width: min(440px, calc(100vw - 24px));
      max-height: calc(100vh - 120px); overflow: auto; background: #fff; border: 3px solid #111; border-radius: 14px;
      box-shadow: 0 10px 40px rgba(0,0,0,.5); padding: 18px; }
    .panel[hidden] { display: none; }
    .panel header { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 6px; }
    .panel h1 { font-size: 26px; margin: 0; }
    .panel h2 { font-size: 21px; margin: 18px 0 8px; }
    .status { margin: 0 0 12px; font-size: 18px; }
    .row { display: flex; gap: 10px; flex-wrap: wrap; margin: 8px 0; }
    .btn { min-height: 48px; padding: 8px 16px; border-radius: 10px; border: 2px solid #111; background: #fff; font-weight: 700; }
    .btn:hover { background: #f0f0f0; }
    .btn.primary { background: #0b3d91; border-color: #0b3d91; color: #fff; }
    .btn.primary:hover { background: #082c6b; }
    .btn.icon { min-width: 48px; padding: 8px; display: inline-grid; place-items: center; }
    .btn[aria-pressed="true"] { background: #111; color: #fff; }
    .btn.listening { background: #b00020; border-color: #b00020; color: #fff; }
    .close { min-width: 48px; min-height: 48px; border-radius: 10px; border: 2px solid #111; background: #fff; font-size: 24px; font-weight: 700; }
    .field { display: flex; gap: 8px; }
    .field input, .field textarea { flex: 1; min-height: 52px; padding: 10px 12px; border: 2px solid #111; border-radius: 10px; background: #fff; min-width: 0; }
    .field textarea { resize: vertical; min-height: 80px; }
    .hint { font-size: 17px; color: #333; margin: 6px 0 0; }
    .msg { font-size: 18px; margin: 10px 0 0; padding: 10px 12px; border-radius: 10px; background: #eef3ff; border: 2px solid #0b3d91; }
    .msg.error { background: #fdecee; border-color: #b00020; }
    .msg[hidden] { display: none; }
    .results { list-style: none; margin: 10px 0 0; padding: 0; display: grid; gap: 6px; }
    .results button { width: 100%; text-align: left; min-height: 48px; padding: 8px 12px; border: 2px solid #111; border-radius: 10px; background: #fff; }
    .results button[aria-current="true"] { background: #ffe08a; }
    .results .kind { font-size: 15px; color: #333; display: block; }
    footer { margin-top: 18px; padding-top: 12px; border-top: 2px solid #ddd; }

    .alerts { position: fixed; z-index: 2147483647; display: grid; gap: 10px; width: min(460px, calc(100vw - 24px)); }
    .alert { background: #fff; color: #111; border: 4px solid #111; border-left-width: 14px; border-radius: 12px; padding: 14px 16px;
      box-shadow: 0 10px 40px rgba(0,0,0,.55); }
    .alert.error { border-color: #b00020; }
    .alert.success { border-color: #1b5e20; }
    .alert.info { border-color: #0b3d91; }
    .alert .title { font-weight: 700; font-size: 18px; display: flex; gap: 8px; align-items: center; }
    .alert .text { font-size: 24px; margin: 6px 0 10px; overflow-wrap: anywhere; }
    .alert .where { font-size: 17px; color: #333; margin: -4px 0 10px; }

    .hl { position: fixed; z-index: 2147483645; pointer-events: none; border: 6px solid #ffb703; border-radius: 10px;
      box-shadow: 0 0 0 6px #000, 0 0 0 9999px rgba(0,0,0,.45); transition: none; }
    .hl-label { position: absolute; left: -6px; top: -50px; background: #000; color: #ffe94d; font-weight: 700; font-size: 20px;
      padding: 6px 12px; border-radius: 8px; white-space: nowrap; }
    @keyframes cvpulse { 0%,100% { border-color: #ffb703; } 50% { border-color: #ffffff; } }
    .hl.pulse { animation: cvpulse 0.6s ease-in-out 4; }

    /* Dark mode (dark themes, light sensitivity) */
    .cv.dark { color: #e9dfcf; }
    .cv.dark .panel, .cv.dark .alert { background: #1d1b18; border-color: #8a7f70; }
    .cv.dark .btn, .cv.dark .close, .cv.dark .results button { background: #2a2723; border-color: #8a7f70; color: #e9dfcf; }
    .cv.dark .btn:hover { background: #36322c; }
    .cv.dark .btn.primary { background: #f2bd6b; border-color: #f2bd6b; color: #1d1b18; }
    .cv.dark .btn[aria-pressed="true"] { background: #e9dfcf; color: #1d1b18; }
    .cv.dark .field input, .cv.dark .field textarea { background: #2a2723; border-color: #8a7f70; color: #e9dfcf; }
    .cv.dark .hint, .cv.dark .alert .where, .cv.dark .results .kind { color: #c9bfae; }
    .cv.dark .msg { background: #2a2723; border-color: #f2bd6b; }
    .cv.dark .msg.error { border-color: #ff8a80; }
    .cv.dark .results button[aria-current="true"] { background: #5a4410; }
    .cv.dark footer { border-top-color: #3a352e; }
    .cv.dark .launcher { background: #2a2723; color: #f2bd6b; border-color: #8a7f70; }
    .cv.dark .alert.error { border-color: #ff8a80; }
    .cv.dark .alert.success { border-color: #9ccc65; }
    .cv.dark .alert.info { border-color: #f2bd6b; }

    .boost-label { font-weight: 700; align-self: center; margin-right: auto; }
    .cvd { border-top: 2px solid #ddd; border-bottom: 2px solid #ddd; padding: 4px 0; margin: 8px 0; }
    .cv.dark .cvd { border-color: #3a352e; }

    /* Focus view */
    .reader { position: fixed; inset: 0; z-index: 2147483647; background: #fffdf5; color: #111; display: flex; flex-direction: column; }
    .reader-bar { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; padding: 12px; border-bottom: 3px solid #111; background: inherit; }
    .reader-scroll { flex: 1; overflow: auto; padding: 32px 20px 80px; }
    .reader-col { margin: 0 auto; line-height: 1.65; font-family: "CV Atkinson", "Atkinson Hyperlegible", Verdana, sans-serif; overflow-wrap: break-word; }
    .reader-col h1 { font-size: 1.6em; line-height: 1.25; margin: 0 0 0.8em; }
    .reader-col h2 { font-size: 1.3em; line-height: 1.3; margin: 1.4em 0 0.5em; }
    .reader-col h3, .reader-col h4 { font-size: 1.1em; margin: 1.2em 0 0.4em; }
    .reader-col p, .reader-col li, .reader-col blockquote { margin: 0 0 1em; }
    .reader-col img { max-width: 100%; height: auto; display: block; margin: 1em auto; border-radius: 6px; }
    .reader-col a { color: #0034c4; text-decoration-thickness: 2px; text-underline-offset: 3px; }
    .reader-col table { border-collapse: collapse; width: 100%; font-size: 0.9em; }
    .reader-col td, .reader-col th { border: 1px solid #555; padding: 6px; text-align: left; }
    .reader-col pre { white-space: pre-wrap; background: rgba(0,0,0,.05); padding: 10px; border-radius: 6px; }
    .reader-col blockquote { border-left: 5px solid #888; padding-left: 14px; }
    .reader-src { color: #555; font-size: 0.8em; margin-top: 2em; }
    .reader.dark { background: #1d1b18; color: #e9dfcf; }
    .reader.dark .reader-bar { border-bottom-color: #8a7f70; }
    .reader.dark .btn { background: #2a2723; border-color: #8a7f70; color: #e9dfcf; }
    .reader.dark .btn.primary { background: #f2bd6b; border-color: #f2bd6b; color: #1d1b18; }
    .reader.dark .reader-col a { color: #f2bd6b; }
    .reader.dark .reader-src { color: #c9bfae; }
    .reader.dark img { filter: brightness(0.85); }

    /* Read aloud highlighting */
    .reader-col .cv-reading { background: rgba(255, 212, 0, 0.18); outline: 3px solid #f2bd6b; outline-offset: 4px; border-radius: 4px; }
    ::highlight(cv-word) { background-color: #ffd400; color: #000; }

    /* One word at a time */
    .rsvp { position: absolute; left: 50%; transform: translateX(-50%); width: min(900px, 94vw); background: #000; color: #ffe94d;
      border: 4px solid #ffe94d; border-radius: 18px; padding: 24px; text-align: center; box-shadow: 0 10px 50px rgba(0,0,0,.6); }
    .rsvp-above { top: 12%; } .rsvp-below { bottom: 8%; } .rsvp-left { top: 30%; left: 30%; } .rsvp-right { top: 30%; left: 70%; }
    .rsvp-word { font-size: clamp(48px, 9vw, 120px); font-weight: 700; line-height: 1.2; min-height: 1.3em; font-family: "CV Atkinson", Verdana, sans-serif; }
    .rsvp-bar { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; margin-top: 18px; }
    .rsvp .btn { background: #222; color: #ffe94d; border-color: #ffe94d; }
    .rsvp .btn.primary { background: #ffe94d; color: #000; }
    .rsvp-info { display: block; margin-top: 10px; font-size: 18px; color: #e8e0a0; }

    /* Side magnifier and crosshair */
    .lens { position: fixed; z-index: 2147483646; pointer-events: none; max-width: min(900px, 92vw); background: #000; color: #fff;
      border: 4px solid #ffd400; border-radius: 14px; padding: 10px 18px; line-height: 1.3; font-weight: 700;
      font-family: "CV Atkinson", Verdana, sans-serif; box-shadow: 0 8px 30px rgba(0,0,0,.6); }
    .lens mark { background: #ffd400; color: #000; padding: 0 6px; border-radius: 6px; }
    .xh { position: fixed; z-index: 2147483645; pointer-events: none; background: #ffd400; box-shadow: 0 0 0 2px #000; }

    .ask-result { margin: 10px 0 0; padding: 10px 12px; border-radius: 10px; border: 2px solid #1b5e20; background: #eef7ee; }
    .ask-result.warn { border-color: #b26a00; background: #fff4e0; }
    .ask-result.error { border-color: #b00020; background: #fdecee; }
    .ask-result p { margin: 0 0 8px; font-size: 18px; }
    .ask-result .ask-asked { font-size: 16px; opacity: .8; font-style: italic; }
    .ask-result .ask-head { font-weight: 700; margin: 10px 0 4px; }
    .ask-result .ask-list { margin: 0 0 8px; padding-left: 22px; font-size: 17px; line-height: 1.4; }
    .ask-result .ask-list li { margin: 0 0 4px; }
    .ask-tip { color: #4a3b00; }
    .ask-warn { font-weight: 700; color: #7a3d00; }
    .ask-scope { font-size: 16px !important; color: #333; }
    .cv.dark .ask-result { background: #2a2723; border-color: #9ccc65; }
    .cv.dark .ask-result.warn { border-color: #f2bd6b; }
    .cv.dark .ask-tip, .cv.dark .ask-warn, .cv.dark .ask-scope { color: #e9dfcf; }

    .zoom-btn { position: fixed; z-index: 2147483645; min-width: 48px; min-height: 48px; padding: 6px 12px; border-radius: 10px;
      border: 3px solid #fff; background: #111; color: #fff; font-weight: 700; font-size: 18px; box-shadow: 0 3px 10px rgba(0,0,0,.5); }
    .zoom-btn[hidden] { display: none; }
    .viewer { position: fixed; inset: 0; z-index: 2147483647; background: rgba(0,0,0,.96); display: flex; flex-direction: column; }
    .viewer[hidden] { display: none; }
    .viewer .bar { display: flex; gap: 10px; padding: 12px; justify-content: center; flex-wrap: wrap; }
    .viewer .bar .btn:not(.primary) { background: #fff; }
    .viewer .bar .btn.primary { background: #ffd400; border-color: #fff; color: #000; }
    .viewer .stage { flex: 1; overflow: auto; display: grid; place-items: center; }
    .viewer img { max-width: none; image-rendering: auto; background: #fff; }
  `;

  const EYE = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 12s3.8-7 10.5-7 10.5 7 10.5 7-3.8 7-10.5 7S1.5 12 1.5 12z"/><circle cx="12" cy="12" r="3.4"/></svg>`;
  const MIC = `<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`;

  function h(tag, attrs, children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === "class") el.className = v;
      else if (k === "html") el.innerHTML = v;
      else if (k === "text") el.textContent = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const c of [].concat(children || [])) if (c) el.append(c);
    return el;
  }

  /* ---------------- Speech in ---------------- */

  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  function listen(button, onText) {
    if (!Recognition) return;
    const rec = new Recognition();
    rec.lang = document.documentElement.lang || navigator.language || "en-US";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    button.classList.add("listening");
    button.setAttribute("aria-label", "Listening… speak now");
    const done = () => {
      button.classList.remove("listening");
      button.setAttribute("aria-label", "Speak instead of typing");
    };
    rec.onresult = (e) => onText(e.results[0][0].transcript);
    rec.onerror = done;
    rec.onend = done;
    try {
      rec.start();
    } catch (e) {
      done();
    }
  }

  function micButton(onText) {
    if (!Recognition) return null;
    const b = h("button", { class: "btn icon", type: "button", "aria-label": "Speak instead of typing", html: MIC });
    b.addEventListener("click", () => listen(b, onText));
    return b;
  }

  /* ---------------- Panel ---------------- */

  let els = {};

  function buildPanel() {
    els.status = h("p", { class: "status", text: "" });
    els.smaller = h("button", { class: "btn", type: "button", text: "A− Smaller", onclick: () => CV.main.adjustFont(-2) });
    els.bigger = h("button", { class: "btn", type: "button", text: "A+ Bigger", onclick: () => CV.main.adjustFont(2) });
    els.site = h("button", { class: "btn", type: "button", "aria-pressed": "true", onclick: () => CV.main.toggleSite() });
    els.sim = h("button", { class: "btn", type: "button", onclick: cycleSimulation });
    els.read = h("button", {
      class: "btn",
      type: "button",
      text: "🔊 Read this page (Alt+Shift+S)",
      onclick: () => {
        closePanel();
        CV.reader.open({ read: true });
      }
    });
    els.lensSide = h("button", { class: "btn", type: "button", hidden: true, onclick: () => CV.main.cycleLensSide() });
    els.focus = h("button", {
      class: "btn",
      type: "button",
      text: "📖 Focus view (Alt+Shift+R)",
      title: "Read this page's main text in one narrow column in the middle of the screen",
      onclick: () => {
        closePanel();
        CV.reader.open();
      }
    });
    els.boostLabel = h("span", { class: "boost-label", "aria-live": "polite" });
    els.cvdType = h("button", { class: "btn", type: "button", onclick: () => CV.main.toggleCvdType() });
    els.cvdRow = h("div", { class: "cvd", hidden: true }, [
      h("div", { class: "row" }, [
        els.boostLabel,
        h("button", { class: "btn icon", type: "button", text: "−", "aria-label": "Weaker colour correction", onclick: () => CV.main.adjustCvd(-0.25) }),
        h("button", { class: "btn icon", type: "button", text: "+", "aria-label": "Stronger colour correction", onclick: () => CV.main.adjustCvd(0.25) })
      ]),
      h("div", { class: "row" }, [els.cvdType])
    ]);
    updateSimLabel();

    // Where is it?
    els.findInput = h("input", {
      type: "search",
      placeholder: "e.g. login, checkout, price",
      "aria-label": "What are you looking for?"
    });
    els.results = h("ol", { class: "results", "aria-label": "Matches" });
    els.findMsg = h("p", { class: "msg", hidden: true, role: "status" });
    els.findNav = h("div", { class: "row", hidden: true }, [
      h("button", { class: "btn", type: "button", text: "◀ Previous", onclick: () => CV.finder.step(-1) }),
      h("button", { class: "btn", type: "button", text: "Next ▶", onclick: () => CV.finder.step(1) }),
      h("button", { class: "btn", type: "button", text: "Clear", onclick: () => CV.finder.clear() })
    ]);
    const findForm = h("form", { class: "field" }, [
      els.findInput,
      micButton((t) => {
        els.findInput.value = t;
        CV.finder.find(t);
      }),
      h("button", { class: "btn primary", type: "submit", text: "Find" })
    ]);
    findForm.addEventListener("submit", (e) => {
      e.preventDefault();
      CV.finder.find(els.findInput.value);
    });

    // Tell us what you need
    els.askInput = h("textarea", {
      placeholder: "e.g. Make the text bigger and remove the ads",
      "aria-label": "Tell us what you need"
    });
    els.askBtn = h("button", { class: "btn primary", type: "submit", text: "Remodel" });
    els.askMsg = h("p", { class: "msg", hidden: true, role: "status" });
    els.askResult = h("div", { class: "ask-result", hidden: true, role: "status" });
    els.askTools = h("div", { class: "row" }, [
      h("button", { class: "btn", type: "button", text: "↩ Undo last change", onclick: undoLast }),
      h("button", { class: "btn", type: "button", text: "🧹 Remove my custom changes", onclick: clearCustom })
    ]);
    const askForm = h("form", {}, [
      h("div", { class: "field" }, [
        els.askInput,
        micButton((t) => {
          els.askInput.value = t;
        })
      ]),
      h("div", { class: "row" }, [els.askBtn])
    ]);
    askForm.addEventListener("submit", (e) => {
      e.preventDefault();
      ask(els.askInput.value);
    });

    els.closeBtn = h("button", { class: "close", type: "button", "aria-label": "Close ClearView panel", text: "✕", onclick: closePanel });

    panel = h(
      "div",
      { class: "panel", role: "dialog", "aria-label": "ClearView", hidden: true },
      [
        h("header", {}, [h("h1", { text: "ClearView" }), els.closeBtn]),
        els.status,
        h("div", { class: "row" }, [els.smaller, els.bigger]),
        h("div", { class: "row" }, [els.site]),
        h("div", { class: "row" }, [els.focus]),
        h("div", { class: "row" }, [els.read]),
        h("div", { class: "row" }, [els.lensSide]),
        h("div", { class: "row" }, [els.sim]),
        els.cvdRow,
        h("h2", { text: "Where is it?" }),
        findForm,
        els.findMsg,
        els.results,
        els.findNav,
        h("h2", { text: "Tell us what you need" }),
        askForm,
        els.askMsg,
        els.askResult,
        els.askTools,
        h("footer", {}, [
          h("button", {
            class: "btn",
            type: "button",
            text: "All settings",
            onclick: () => chrome.runtime.sendMessage({ type: "cv-open-options" })
          })
        ])
      ]
    );
    panel.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closePanel();
    });
    return panel;
  }

  const SIMS = [
    [null, "Off"],
    ["red-green", "Green-weak"],
    ["red-weak", "Red-weak"],
    ["blue-yellow", "Blue-yellow"],
    ["complete", "No colour"]
  ];

  function updateSimLabel() {
    const current = SIMS.find(([t]) => t === (CV.engine && CV.engine.simulation)) || SIMS[0];
    els.sim.textContent = `👁 See it colour blind: ${current[1]}`;
    els.sim.setAttribute("aria-pressed", current[0] ? "true" : "false");
    els.sim.title = "Shows this page the way a colour-blind person sees it";
  }

  function cycleSimulation() {
    const i = SIMS.findIndex(([t]) => t === CV.engine.simulation);
    CV.engine.setSimulation(SIMS[(i + 1) % SIMS.length][0]);
    updateSimLabel();
  }

  function showMsg(el, text, isError) {
    el.hidden = !text;
    el.textContent = text || "";
    el.classList.toggle("error", Boolean(isError));
  }

  async function ask(text) {
    text = (text || "").trim();
    if (!text) return;
    els.askBtn.disabled = true;
    els.askResult.hidden = true;
    showMsg(els.askMsg, ""); // the working steps show here while the AI works
    const res = await CV.remodel.run(text);
    els.askBtn.disabled = false;
    showMsg(els.askMsg, "");
    if (res && res.ok) {
      // Ready for the next request; ClearView remembers this one.
      res.asked = text;
      els.askInput.value = "";
      els.askInput.placeholder = "Anything else? e.g. a bit darker, or make the links bigger";
      els.askInput.focus({ preventScroll: true });
    }
    renderResult(res);
  }

  /** Shows what the AI did: message, tip, warning, where it applies, undo. */
  function renderResult(res) {
    const box = els.askResult;
    box.textContent = "";
    box.hidden = false;
    if (!res || !res.ok) {
      box.className = "ask-result error";
      box.append(h("p", { text: (res && res.error) || "Something went wrong. Please try again." }));
      return;
    }
    box.className = `ask-result${res.warning ? " warn" : ""}`;
    if (res.asked) box.append(h("p", { class: "ask-asked", text: `You asked: “${res.asked}”` }));
    box.append(h("p", { class: "ask-msg", text: res.message || "Done." }));
    const section = (title, items) => {
      if (!items || !items.length) return;
      box.append(h("p", { class: "ask-head", text: title }));
      const ul = h("ul", { class: "ask-list" });
      for (const t of items) ul.append(h("li", { text: t }));
      box.append(ul);
    };
    section(res.researched ? "🔎 What I learned (from the web)" : "🔎 What I learned", res.learned);
    section("🎨 What I changed", res.did);
    if (res.tip) box.append(h("p", { class: "ask-tip", text: `💡 ${res.tip}` }));
    if (res.warning) box.append(h("p", { class: "ask-warn", text: `⚠️ ${res.warning}` }));
    const row = h("div", { class: "row" });
    if (res.css || (res.changes && Object.keys(res.changes).length)) {
      row.append(h("button", { class: "btn primary", type: "button", text: "↩ Undo", onclick: undoLast }));
      if (res.warning) row.append(h("button", { class: "btn", type: "button", text: "Keep it", onclick: () => (box.hidden = true) }));
    }
    if (res.ruleId) {
      const everywhere = res.scope === "everywhere";
      box.append(h("p", { class: "ask-scope", text: everywhere ? "Applies on every website." : `Applies on ${location.hostname} only.` }));
      row.append(
        h("button", {
          class: "btn",
          type: "button",
          text: everywhere ? "Only this site" : "Use on every site",
          onclick: async () => {
            const r = await CV.remodel.setScope(res.ruleId, everywhere ? "site" : "everywhere");
            if (r && r.ok) renderResult(Object.assign({}, res, { scope: r.scope }));
          }
        })
      );
    }
    if (row.children.length) box.append(row);
    box.scrollIntoView({ block: "nearest" });
  }

  async function undoLast() {
    const r = await CV.remodel.undo();
    els.askResult.hidden = true;
    showMsg(els.askMsg, (r && (r.message || r.error)) || "Could not undo.");
  }

  async function clearCustom() {
    const r = await CV.remodel.clear();
    els.askResult.hidden = true;
    showMsg(els.askMsg, (r && (r.message || r.error)) || "Could not remove them.");
  }

  function openPanel(section) {
    mount();
    panel.hidden = false;
    launcher.setAttribute("aria-expanded", "true");
    const target = section === "find" ? els.findInput : section === "ask" ? els.askInput : els.closeBtn;
    setTimeout(() => target.focus(), 0);
  }

  function closePanel() {
    if (!panel) return;
    panel.hidden = true;
    launcher.setAttribute("aria-expanded", "false");
    launcher.focus();
  }

  function togglePanel() {
    if (panel && !panel.hidden) closePanel();
    else openPanel();
  }

  function setState({ label, siteOn, host: siteHost, showLauncher, dark, cvd, lensSide }) {
    mount();
    els.lensSide.hidden = !lensSide;
    const where = { above: "above", below: "below", left: "to the left of", right: "to the right of" }[lensSide];
    if (lensSide) els.lensSide.textContent = `🔍 Magnifier: ${where} the pointer (tap to change)`;
    els.cvdRow.hidden = !cvd;
    if (cvd) {
      els.boostLabel.textContent = `🎨 Colour boost: ${Math.round(cvd.strength * 100)}%`;
      els.cvdType.textContent = `Type: ${cvd.type === "red-weak" ? "Red-weak" : "Green-weak"} (tap to switch)`;
    }
    root.querySelector(".cv").classList.toggle("dark", Boolean(dark));
    els.status.textContent = label ? `Your setup: ${label}` : "No setup chosen yet. Open the ClearView button in your toolbar to pick one.";
    els.site.textContent = `On this site (${siteHost}): ${siteOn ? "ON" : "OFF"}`;
    els.site.setAttribute("aria-pressed", siteOn ? "true" : "false");
    launcher.hidden = !showLauncher;
    launcher.style.display = showLauncher ? "" : "none";
  }

  /* ---------------- Alerts ---------------- */

  function showAlert({ text, kind, where, onGo, onSpeak, onDismiss, position }) {
    mount();
    const icon = kind === "error" ? "⚠️" : kind === "success" ? "✅" : "🔔";
    const title = kind === "error" ? "Problem on the page" : kind === "success" ? "Done" : "New message on the page";
    const box = h("div", { class: `alert ${kind}`, role: "alert" });
    const remove = () => {
      box.remove();
      if (onDismiss) onDismiss();
    };
    box.append(
      h("div", { class: "title" }, [h("span", { text: icon, "aria-hidden": "true" }), h("span", { text: title })]),
      h("div", { class: "text", text }),
      where ? h("div", { class: "where", text: where }) : null,
      h("div", { class: "row" }, [
        onGo ? h("button", { class: "btn primary", type: "button", text: "Take me there", onclick: () => { remove(); onGo(); } }) : null,
        onSpeak ? h("button", { class: "btn", type: "button", text: "🔊 Read aloud", onclick: onSpeak }) : null,
        h("button", { class: "btn", type: "button", text: "Dismiss", onclick: remove })
      ])
    );
    alertsBox.append(box);
    while (alertsBox.children.length > 3) alertsBox.firstElementChild.remove();
    placeAlerts(position);
    return { remove };
  }

  function placeAlerts(pos) {
    const w = Math.min(460, window.innerWidth - 24);
    let x = window.innerWidth / 2 - w / 2;
    let y = window.innerHeight * 0.3;
    if (pos) {
      x = pos.x - w / 2;
      y = pos.y + 30;
    }
    const maxY = window.innerHeight - Math.min(alertsBox.offsetHeight || 240, window.innerHeight * 0.8) - 12;
    x = Math.max(12, Math.min(x, window.innerWidth - w - 12));
    y = Math.max(12, Math.min(y, maxY));
    alertsBox.style.left = x + "px";
    alertsBox.style.top = y + "px";
  }

  /* ---------------- Finder highlight ---------------- */

  function highlight(el, label) {
    mount();
    hlTarget = el;
    hl.hidden = false;
    hl.querySelector(".hl-label").textContent = label || "Here";
    hl.classList.remove("pulse");
    void hl.offsetWidth;
    hl.classList.add("pulse");
    cancelAnimationFrame(hlRaf);
    const follow = () => {
      if (!hlTarget || !hlTarget.isConnected) return clearHighlight();
      const r = hlTarget.getBoundingClientRect();
      const pad = 8;
      Object.assign(hl.style, {
        left: r.left - pad + "px",
        top: r.top - pad + "px",
        width: r.width + pad * 2 + "px",
        height: r.height + pad * 2 + "px"
      });
      const label = hl.querySelector(".hl-label");
      label.style.top = r.top < 60 ? `${r.height + pad * 2 + 6}px` : "-50px";
      hlRaf = requestAnimationFrame(follow);
    };
    follow();
  }

  function clearHighlight() {
    hlTarget = null;
    cancelAnimationFrame(hlRaf);
    if (hl) hl.hidden = true;
  }

  /* ---------------- Mounting ---------------- */

  function mount() {
    if (host && host.isConnected) return;
    if (!host) {
      host = document.createElement(HOST_TAG);
      root = host.attachShadow({ mode: "open" });
      const wrap = h("div", { class: "cv" });
      root.append(h("style", { text: STYLES }), wrap);
      launcher = h("button", {
        class: "launcher",
        type: "button",
        "aria-label": "Open ClearView",
        "aria-expanded": "false",
        title: "ClearView (Alt+Shift+M)",
        html: EYE,
        onclick: togglePanel
      });
      alertsBox = h("div", { class: "alerts", "aria-live": "assertive" });
      hl = h("div", { class: "hl", hidden: true }, [h("span", { class: "hl-label" })]);
      wrap.append(hl, launcher, buildPanel(), alertsBox);
    }
    document.documentElement.appendChild(host);
  }

  function unmount() {
    clearHighlight();
    if (host) host.remove();
  }

  function isOurs(node) {
    return node === host || (node && node.nodeType === 1 && node.localName === HOST_TAG);
  }

  CV.ui = {
    mount,
    unmount,
    isOurs,
    h,
    get root() {
      mount();
      return root.querySelector(".cv");
    },
    openPanel,
    closePanel,
    togglePanel,
    setState,
    showAlert,
    placeAlerts,
    highlight,
    clearHighlight,
    finderEls: () => els,
    showMsg
  };
})();
