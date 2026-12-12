/*
 * "Tell us what you need" (free mode): sends the request plus a short outline
 * of the page to the AI, then checks the result didn't accidentally make the
 * page unreadable. Undo and "remove my custom changes" live here too.
 */
(function () {
  const CV = (window.ClearView = window.ClearView || {});
  const LANDMARKS =
    "header, nav, main, article, aside, footer, [role=banner], [role=navigation], [role=main], [role=complementary], " +
    "[role=contentinfo], [role=search], h1, h2, h3, form, table, ul, ol, img, button, a";

  function send(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => resolve(chrome.runtime.lastError ? null : res));
      } catch (e) {
        resolve(null);
      }
    });
  }

  function describe(el) {
    let d = el.localName;
    if (el.id) d += "#" + el.id;
    const cls = (el.getAttribute("class") || "").trim().split(/\s+/).filter((c) => c && c.length < 40).slice(0, 3);
    if (cls.length) d += "." + cls.join(".");
    const role = el.getAttribute("role");
    if (role) d += `[role=${role}]`;
    return d;
  }

  /** A short text outline of the page so the AI can target the right parts. */
  function outline() {
    const lines = [];
    const seenKinds = new Map();
    for (const el of document.body.querySelectorAll(LANDMARKS)) {
      if (el.closest("clearview-ui")) continue;
      const tag = el.localName;
      // Only a few of the very common ones.
      const n = (seenKinds.get(tag) || 0) + 1;
      seenKinds.set(tag, n);
      if ((tag === "a" || tag === "img" || tag === "button") && n > 4) continue;
      if ((tag === "ul" || tag === "ol" || tag === "h3") && n > 6) continue;
      const text = (el.innerText || el.getAttribute("alt") || "").replace(/\s+/g, " ").trim().slice(0, 50);
      lines.push(`${describe(el)}${text ? ` "${text}"` : ""}`);
      if (lines.length >= 60) break;
    }
    // Most-used class names (good, stable selectors).
    const counts = new Map();
    for (const el of document.body.querySelectorAll("[class]")) {
      for (const c of (el.getAttribute("class") || "").split(/\s+/)) {
        if (c && c.length < 30 && !/^(cv-|js-)/.test(c)) counts.set(c, (counts.get(c) || 0) + 1);
      }
    }
    const top = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([c, n]) => `.${c} (${n})`);
    return lines.join("\n") + (top.length ? `\nCommon classes: ${top.join(", ")}` : "");
  }

  /** The colours actually on screen now (after ClearView's own changes). */
  function seenColours() {
    const C = CV.color;
    const hex = (c) => (c ? "#" + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("") : "");
    const bgOf = (el) => {
      for (let p = el; p && p.nodeType === 1; p = p.parentElement) {
        const c = C.parse(getComputedStyle(p).backgroundColor);
        if (c && c.a >= 0.9) return c;
      }
      return C.WHITE;
    };
    const para = Array.from(document.querySelectorAll("main p, article p, p")).find(
      (el) => !el.closest("clearview-ui") && (el.innerText || "").trim().length > 40
    );
    const el = para || document.body;
    return { pageBackground: hex(bgOf(el)), text: hex(C.parse(getComputedStyle(el).color)) };
  }

  /** How much of the page's text can't be seen right now (0-1), or -1 if the page is hidden. */
  function unreadableShare() {
    const body = document.body;
    const bcs = getComputedStyle(body);
    if (bcs.display === "none" || bcs.visibility === "hidden" || parseFloat(bcs.opacity) < 0.2) return -1;
    const C = CV.color;
    let total = 0;
    let bad = 0;
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n && total < 150; n = walker.nextNode()) {
      if (n.nodeValue.trim().length < 15) continue;
      const el = n.parentElement;
      if (!el || el.closest("clearview-ui, script, style, noscript")) continue;
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight * 3) continue;
      total++;
      const cs = getComputedStyle(el);
      const hidden = el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
      if (hidden || r.width < 2 || parseFloat(cs.fontSize) < 6) {
        bad++;
        continue;
      }
      // Text colour vs the first solid background behind it.
      let bg = null;
      for (let p = el; p && p.nodeType === 1; p = p.parentElement) {
        const c = C.parse(getComputedStyle(p).backgroundColor);
        if (c && c.a >= 0.9) {
          bg = c;
          break;
        }
      }
      const fg = C.parse(cs.color);
      if (fg && C.contrast(fg.a < 1 ? C.over(fg, bg || C.WHITE) : fg, bg || C.WHITE) < 1.5) bad++;
    }
    return total >= 5 ? bad / total : 0;
  }

  /**
   * Did a change hide the page or make most text impossible to see?
   * Compared with how the page was before, because many sites keep lots of
   * hidden text (menus, panels) that was never visible in the first place.
   */
  function readabilityProblem(before = 0) {
    const now = unreadableShare();
    if (now === -1 && before !== -1) return "This change hid the whole page.";
    if (now > 0.6 && now - Math.max(0, before) > 0.3) return "This change made most of the text very hard to see.";
    return "";
  }

  async function run(request) {
    const before = unreadableShare();
    const W = CV.working;
    W && W.start();
    const onProgress = (m) => {
      if (m && m.type === "cv-remodel-progress" && W) W.step(m.step, m.text);
    };
    chrome.runtime.onMessage.addListener(onProgress);
    let res;
    try {
      res = await send({
      type: "cv-ai-remodel",
      request,
        page: { title: document.title, host: location.hostname, outline: outline(), colours: seenColours() }
      });
      if (!res) return { ok: false, error: "Could not reach ClearView. Try reloading the page." };
      const settingsChanged = Boolean(res.changes && Object.keys(res.changes).length);
      if (res.ok && (res.css || settingsChanged)) {
        // A real step: the new styles go in, then we check nothing went badly wrong.
        W && W.step("apply", "✨ Applying your changes…");
        await new Promise((r) => setTimeout(r, 700));
        const problem = readabilityProblem(before);
        if (problem) res.warning = `${problem} You can undo it, or keep it if this is what you wanted.`;
        W && W.finish();
        if (W && !problem) W.reveal(res.cssText, settingsChanged);
      }
      return res;
    } finally {
      chrome.runtime.onMessage.removeListener(onProgress);
      W && W.finish();
    }
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg && msg.type === "cv-remodel") {
      run(msg.request).then(sendResponse);
      return true;
    }
  });

  CV.remodel = {
    run,
    undo: () => send({ type: "cv-undo", host: location.hostname }),
    clear: () => send({ type: "cv-clear-custom", host: location.hostname }),
    setScope: (id, scope) => send({ type: "cv-rule-scope", id, scope, host: location.hostname }),
    outline,
    readabilityProblem
  };
})();
