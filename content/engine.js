/*
 * ClearView redesign engine.
 *
 * Two layers:
 *  1. A stylesheet built from the profile. On websites it is inserted as a
 *     USER stylesheet by the background worker, so its !important rules win
 *     over anything the site sets. On extension pages it is a <style> tag.
 *  2. A JavaScript pass over the page for things CSS cannot express:
 *     "raise text to at least N px", "fix this text's contrast against its
 *     real background", "unpin this sticky header". It re-runs on new content.
 *
 * Rule: the stylesheet never sets font-size, color (website-colours theme),
 * position, top or bottom, because the JS pass sets those inline.
 */
(function () {
  const CV = (window.ClearView = window.ClearView || {});
  const C = CV.color;

  const HOST_TAG = "clearview-ui";
  const HTML_NS = "http://www.w3.org/1999/xhtml";
  const SKIP = new Set([
    "script", "style", "noscript", "template", "img", "video", "audio", "canvas", "iframe",
    "object", "embed", "picture", "source", "track", "br", "hr", "meta", "link", "head",
    "title", "svg", "math", "wbr", HOST_TAG
  ]);
  const FORM = new Set(["input", "textarea", "select", "button"]);
  const HEADING = { h1: 1.9, h2: 1.6, h3: 1.4, h4: 1.25, h5: 1.1, h6: 1.0 };
  const SMALL = new Set(["small", "sub", "sup"]);
  const ICON_FONT = /icon|awesome|material|glyph|symbol|dashicons|fontello|icomoon|octicon|ionicons|feather/i;
  const CHUNK = 1500;

  const isExtensionPage = location.protocol === "chrome-extension:";

  let profile = null;
  let cssText = "";
  let styleTag = null;
  let observer = null;
  let htmlObserver = null;
  const touched = new Map(); // element -> { prop: [oldValue, oldPriority] }
  let pending = new Set();
  let flushTimer = 0;
  let generation = 0;

  /* ---------------- Stylesheet ---------------- */

  function svgUrl(svg) {
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }

  const ARROW = (fill, stroke) =>
    svgUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 32 32">` +
        `<path d="M4 2 L4 26 L10 20.5 L14 29 L18.2 27.2 L14.3 18.8 L22 18.8 Z" fill="${fill}" stroke="${stroke}" stroke-width="2" stroke-linejoin="round"/></svg>`
    );
  const IBEAM = svgUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="48" viewBox="0 0 40 48">` +
      `<path d="M13 5h14M20 5v38M13 43h14" stroke="#fff" stroke-width="8" stroke-linecap="round" fill="none"/>` +
      `<path d="M13 5h14M20 5v38M13 43h14" stroke="#000" stroke-width="4" stroke-linecap="round" fill="none"/></svg>`
  );

  function fontUrl(weight) {
    try {
      return chrome.runtime.getURL(`fonts/AtkinsonHyperlegible-${weight}.woff2`);
    } catch (e) {
      return "";
    }
  }

  function buildCSS(p) {
    const H = "html[data-cv]";
    const B = `${H} body`;
    // Never restyle icon fonts: swapping their font turns icons into words.
    const EX =
      ':not([data-cv-icon]):not([class*="icon" i]):not([class*="material-symbols" i])' +
      ':not([class*="material-icons" i]):not(.fa):not([class*="fa-"]):not([class*="glyph" i])';
    const out = [];

    if (p.readableFont) {
      out.push(
        `@font-face{font-family:"CV Atkinson";src:url("${fontUrl(400)}") format("woff2");font-weight:100 550;font-display:swap}`,
        `@font-face{font-family:"CV Atkinson";src:url("${fontUrl(700)}") format("woff2");font-weight:551 1000;font-display:swap}`,
        `${B}, ${B} *${EX}:not(code, pre, kbd, samp, code *, pre *) {` +
          `font-family: "CV Atkinson", "Atkinson Hyperlegible", Verdana, Tahoma, sans-serif !important; }`
      );
    }

    if (p.lineHeight) {
      out.push(
        // Every element, not a tag list: many sites use custom tags
        // (YouTube's yt-formatted-string) with fixed line heights.
        `${B} *${EX} { line-height: ${p.lineHeight} !important; }`,
        // Big headings need less space between their lines.
        `${B} :is(h1, h2, h3, h4, h5, h6, [role=heading])${EX}, ${B} :is(h1, h2, h3, h4, h5, h6, [role=heading]) *${EX}${EX} {` +
          ` line-height: ${Math.min(p.lineHeight, 1.3)} !important; }`
      );
    }
    if (p.letterSpacing || p.wordSpacing) {
      out.push(
        `${B}, ${B} *${EX} {` +
          (p.letterSpacing ? `letter-spacing: ${p.letterSpacing}em !important;` : "") +
          (p.wordSpacing ? `word-spacing: ${p.wordSpacing}em !important;` : "") +
          `}`
      );
    }
    if (p.boldText) {
      out.push(`${B} *${EX} { font-weight: 700 !important; }`);
    }
    if (p.maxLineWidth) {
      out.push(`${B} :is(p, li, dd, blockquote, figcaption) { max-width: 70ch !important; }`);
    }
    if (p.fontSize) {
      // Bigger text needs room: let long words wrap instead of overflowing.
      out.push(`${B} :is(p, li, td, th, dd, a, span, h1, h2, h3, h4, h5, h6) { overflow-wrap: break-word; }`);
    }

    if (p.underlineLinks) {
      out.push(
        `${B} a[href]:not(:has(img, svg, picture, video))${EX} {` +
          `text-decoration-line: underline !important; text-decoration-thickness: 2px !important;` +
          `text-underline-offset: 0.18em !important; }`
      );
    }

    if (p.focusRing) {
      out.push(
        `${H} :focus-visible { outline: 4px solid #ffb703 !important; outline-offset: 2px !important;` +
          `box-shadow: 0 0 0 8px #000 !important; }`
      );
    }

    if (p.bigTargets) {
      out.push(
        `${B} :is(button, select, summary, [role=button], [role=tab], [role=menuitem], input[type=button], input[type=submit], input[type=reset])${EX} {` +
          `min-height: 44px !important; min-width: 44px !important; }`,
        `${B} :is(input:not([type]), input[type=text], input[type=email], input[type=password], input[type=search], input[type=tel], input[type=url], input[type=number], input[type=date], textarea) {` +
          `min-height: 44px !important; }`,
        `${B} :is(input[type=checkbox], input[type=radio]) { width: 24px !important; height: 24px !important; }`,
        `${B} :is(nav, [role=navigation], header, footer, menu) a[href]${EX} { padding-block: 0.3em !important; }`
      );
    }

    if (p.bigCursor) {
      const arrow = ARROW("#000", "#fff");
      const hand = ARROW("#ffd400", "#000");
      out.push(
        `${B}, ${B} * { cursor: ${arrow} 6 3, auto !important; }`,
        `${B} :is(a[href], button, [role=button], [role=link], [role=tab], [role=menuitem], summary, label, select, input[type=checkbox], input[type=radio], input[type=submit], input[type=button], [onclick]),` +
          `${B} :is(a[href], button, [role=button], [role=link]) * { cursor: ${hand} 6 3, pointer !important; }`,
        `${B} :is(input:not([type=checkbox], [type=radio], [type=submit], [type=button], [type=range], [type=color], [type=file]), textarea, [contenteditable=""], [contenteditable=true]) {` +
          `cursor: ${IBEAM} 20 24, text !important; }`
      );
    }

    if (p.reduceMotion) {
      out.push(
        `${H} *, ${H} *::before, ${H} *::after { animation-duration: 0.001s !important; animation-delay: 0s !important;` +
          `animation-iteration-count: 1 !important; transition-duration: 0.001s !important; transition-delay: 0s !important;` +
          `scroll-behavior: auto !important; }`
      );
    }

    if (p.hideClutter) {
      out.push(
        `${B} :is(ins.adsbygoogle, [id^="google_ads"], [id^="div-gpt-ad"], [data-google-query-id], [data-ad-slot], [data-ad-unit], ` +
          `[data-adunit], .ad-container, .ad-slot, .ad-banner, .advertisement, [class*="advert" i], [id*="advert" i], ` +
          `[aria-label="advertisement" i], [aria-label="ads" i], [id*="taboola" i], [class*="taboola" i], ` +
          `[id*="outbrain" i], [class*="outbrain" i], iframe[src*="doubleclick"], iframe[src*="googlesyndication"], ` +
          `iframe[src*="adservice"], iframe[id^="google_ads"]) { display: none !important; }`
      );
    }

    const t = CV.THEMES[p.theme];
    if (p.theme !== "original" && t) {
      const T = `${H}[data-cv-theme]`;
      const TB = `${T} body`;
      const dark = p.theme !== "light";
      out.push(
        `${T} { --cv-bg: ${t.bg}; --cv-fg: ${t.fg}; --cv-link: ${t.link}; --cv-visited: ${t.visited};` +
          `--cv-border: ${t.border}; --cv-input-bg: ${t.inputBg}; --cv-mark: ${t.mark}; color-scheme: ${dark ? "dark" : "light"}; }`,
        `${T}, ${TB} { background: var(--cv-bg) !important; color: var(--cv-fg) !important; }`,
        `${TB} *:not(img, video, canvas, svg, svg *, picture, iframe, object, embed, math, math *) {` +
          `background-color: var(--cv-bg) !important; color: var(--cv-fg) !important;` +
          `text-shadow: none !important; -webkit-text-fill-color: currentColor !important; }`,
        // Empty layers stacked on top of content (hover effects, ripples) stay see-through.
        `${TB} [data-cv-clear] { background-color: transparent !important; }`,
        // Only real dividers get a strong border colour; hidden spacing borders stay hidden.
        `${TB} :is(hr, table, th, td, fieldset) { border-color: var(--cv-border) !important; }`,
        `${TB} [data-cv-bgtext] { background-image: none !important; }`,
        `${TB} a[href], ${TB} a[href] *:not(svg, svg *) { color: var(--cv-link) !important; }`,
        `${TB} a[href]:visited { color: var(--cv-visited) !important; }`,
        `${TB} :is(input, textarea, select, button, [contenteditable=""], [contenteditable=true]):not([type=checkbox], [type=radio], [type=range], [type=color]) {` +
          `background-color: var(--cv-input-bg) !important; border: 2px solid var(--cv-border) !important; }`,
        `${TB} ::placeholder { color: var(--cv-fg) !important; opacity: 0.75 !important; }`,
        `${TB} mark { background-color: var(--cv-mark) !important; }`,
        `${T} ::selection { background: var(--cv-fg) !important; color: var(--cv-bg) !important; }`
      );
    }

    return out.join("\n");
  }

  /* ---------------- Inserting the stylesheet ---------------- */

  function useStyleTag(css) {
    if (!styleTag) {
      styleTag = document.createElement("style");
      styleTag.id = "clearview-style";
    }
    styleTag.textContent = css;
    if (!styleTag.isConnected) (document.head || document.documentElement).appendChild(styleTag);
  }

  function setStylesheet(css) {
    const prev = cssText;
    cssText = css;
    if (prev === css) return;
    if (isExtensionPage) {
      useStyleTag(css);
      return;
    }
    // A USER stylesheet beats every site rule, even inline !important ones.
    try {
      chrome.runtime.sendMessage({ type: "cv-css", css, prev }, (res) => {
        if (chrome.runtime.lastError || !res || !res.ok) useStyleTag(cssText);
      });
    } catch (e) {
      useStyleTag(css);
    }
  }

  /* ---------------- Inline changes we can undo ---------------- */

  function setStyle(el, prop, value) {
    let rec = touched.get(el);
    if (!rec) {
      rec = {};
      touched.set(el, rec);
    }
    if (!(prop in rec)) rec[prop] = [el.style.getPropertyValue(prop), el.style.getPropertyPriority(prop)];
    if (el.style.getPropertyValue(prop) !== value || el.style.getPropertyPriority(prop) !== "important") {
      el.style.setProperty(prop, value, "important");
    }
  }

  function restoreAll() {
    for (const [el, rec] of touched) {
      for (const prop of Object.keys(rec)) {
        const [value, priority] = rec[prop];
        if (value) el.style.setProperty(prop, value, priority);
        else el.style.removeProperty(prop);
      }
    }
    touched.clear();
    for (const el of document.querySelectorAll("[data-cv-icon], [data-cv-bgtext], [data-cv-clear]")) {
      el.removeAttribute("data-cv-icon");
      el.removeAttribute("data-cv-bgtext");
      el.removeAttribute("data-cv-clear");
    }
  }

  /* ---------------- The JavaScript pass ---------------- */

  function hasDirectText(el) {
    for (let n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3 && n.nodeValue.trim()) return true;
    }
    return false;
  }

  function minSizeFor(el, base) {
    const tag = el.localName;
    if (HEADING[tag]) return base * HEADING[tag];
    if (el.getAttribute("role") === "heading") {
      const level = Number(el.getAttribute("aria-level")) || 2;
      return base * (HEADING["h" + Math.min(6, Math.max(1, level))] || 1);
    }
    if (SMALL.has(tag)) return base * 0.85;
    return base;
  }

  /** Effective background colour behind `el`, or null when there is an image. */
  function backgroundOf(el, cache) {
    const chain = [];
    let node = el;
    let base = C.WHITE;
    while (node && node.nodeType === 1) {
      if (cache.has(node)) {
        base = cache.get(node);
        break;
      }
      chain.push(node);
      node = node.parentElement;
    }
    for (let i = chain.length - 1; i >= 0; i--) {
      const n = chain[i];
      const cs = getComputedStyle(n);
      const bg = C.parse(cs.backgroundColor);
      if (bg && bg.a >= 0.99) base = { r: bg.r, g: bg.g, b: bg.b, a: 1 };
      else if (bg && bg.a > 0 && base) base = C.over(bg, base);
      if (cs.backgroundImage && cs.backgroundImage !== "none") base = null;
      cache.set(n, base);
    }
    return base;
  }

  function collect(roots) {
    const list = [];
    const seen = new Set();
    for (const root of roots) {
      if (!root || root.nodeType !== 1 || !root.isConnected) continue;
      if (root.closest && root.closest(HOST_TAG)) continue;
      if (!seen.has(root)) {
        seen.add(root);
        list.push(root);
      }
      const all = root.getElementsByTagName("*");
      for (let i = 0; i < all.length; i++) {
        const el = all[i];
        if (!seen.has(el)) {
          seen.add(el);
          list.push(el);
        }
      }
    }
    return list;
  }

  function processChunk(els, p, gen) {
    if (gen !== generation) return;
    const vh = window.innerHeight || 800;
    const bgCache = new Map();
    const writes = [];

    // Read everything first, then write, so our changes don't skew the reads.
    for (const el of els) {
      if (!el.isConnected || el.namespaceURI !== HTML_NS) continue;
      const tag = el.localName;

      if (tag === "video" && p.reduceMotion && el.autoplay && !el.paused && !el.dataset.cvPaused) {
        writes.push({ el, pauseVideo: true });
        continue;
      }
      if (SKIP.has(tag)) continue;

      const cs = getComputedStyle(el);
      if (cs.display === "none") continue;

      const text = hasDirectText(el);
      const form = FORM.has(tag);
      const w = { el };

      if (ICON_FONT.test(cs.fontFamily)) {
        w.icon = true;
        writes.push(w);
        continue;
      }

      if (p.fontSize && (text || form)) {
        const size = parseFloat(cs.fontSize) || 16;
        const min = Math.round(minSizeFor(el, p.fontSize));
        if (size < min - 0.5) w.fontSize = min + "px";
      }

      if (
        p.theme !== "original" &&
        (cs.position === "absolute" || cs.position === "fixed") &&
        !el.hasAttribute("data-cv-clear") &&
        !(el.textContent || "").trim() &&
        !el.querySelector("img, svg, video, canvas, input, textarea, select, iframe")
      ) {
        w.clear = true;
      }

      if (p.theme !== "original" && cs.backgroundImage !== "none") {
        // Remove pictures behind text, and big decorative backgrounds.
        // Small ones (icons drawn as backgrounds) stay.
        if (text) w.bgText = true;
        else {
          const r = el.getBoundingClientRect();
          if (r.width > 160 && r.height > 100) w.bgText = true;
        }
      }

      if (p.theme === "original" && p.contrastTarget && (text || form)) {
        const bg = backgroundOf(el, bgCache);
        const fg = C.parse(cs.color);
        if (!bg && fg && text && cs.textShadow === "none") {
          // Text on a picture or gradient: we can't measure the background,
          // so give the letters a solid outline in the opposite colour.
          const light = C.luminance(fg) > 0.4;
          const halo = light ? "0,0,0" : "255,255,255";
          w.halo = `0 0 2px rgb(${halo}), 0 0 4px rgb(${halo}), 0 0 8px rgba(${halo},0.8)`;
        }
        if (bg && fg) {
          const fgSolid = fg.a < 1 ? C.over(fg, bg) : fg;
          if (C.contrast(fgSolid, bg) < p.contrastTarget - 0.05) {
            w.color = C.toCss(C.fixContrast(fgSolid, bg, p.contrastTarget));
          }
        }
      }

      if (p.unpinSticky && (cs.position === "fixed" || cs.position === "sticky") && el !== document.body) {
        const role = el.getAttribute("role");
        const modal = role === "dialog" || role === "alertdialog" || el.getAttribute("aria-modal") === "true";
        if (!modal) {
          const rect = el.getBoundingClientRect();
          if (rect.height > 0 && rect.height < vh * 0.6) w.unpin = true;
        }
      }

      if (w.fontSize || w.bgText || w.clear || w.color || w.halo || w.unpin) writes.push(w);
    }

    for (const w of writes) {
      const el = w.el;
      if (w.pauseVideo) {
        try {
          el.pause();
          el.dataset.cvPaused = "1";
        } catch (e) {}
        continue;
      }
      if (w.icon) {
        el.setAttribute("data-cv-icon", "");
        continue;
      }
      if (w.fontSize) setStyle(el, "font-size", w.fontSize);
      if (w.bgText) el.setAttribute("data-cv-bgtext", "");
      if (w.clear) el.setAttribute("data-cv-clear", "");
      if (w.color) setStyle(el, "color", w.color);
      if (w.halo) setStyle(el, "text-shadow", w.halo);
      if (w.unpin) {
        setStyle(el, "position", "relative");
        setStyle(el, "top", "auto");
        setStyle(el, "bottom", "auto");
      }
    }
  }

  function processRoots(roots) {
    if (!profile || !document.body) return;
    const p = profile;
    const gen = generation;
    const els = collect(roots);
    let i = 0;
    const step = () => {
      if (gen !== generation) return;
      processChunk(els.slice(i, i + CHUNK), p, gen);
      i += CHUNK;
      if (i < els.length) setTimeout(step, 0);
    };
    step();
  }

  function schedule(el) {
    pending.add(el);
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = 0;
      const roots = Array.from(pending);
      pending = new Set();
      // Drop roots that are inside another root.
      const top = roots.filter((r) => !roots.some((o) => o !== r && o.contains && o.contains(r)));
      processRoots(top);
    }, 200);
  }

  function startObserving() {
    stopObserving();
    observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === "childList") {
          for (const n of m.addedNodes) {
            if (n.nodeType === 1) schedule(n);
            else if (n.nodeType === 3 && n.parentElement) schedule(n.parentElement);
          }
        } else if (m.type === "attributes" && m.target.nodeType === 1) {
          // Headers that turn sticky on scroll, colour changes from class swaps.
          processChunk([m.target], profile, generation);
        }
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class"]
    });
    // Keep our marker on <html> if the site rewrites its attributes.
    htmlObserver = new MutationObserver(() => markHtml());
    htmlObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-cv", "data-cv-theme"] });
  }

  function stopObserving() {
    if (observer) observer.disconnect();
    if (htmlObserver) htmlObserver.disconnect();
    observer = htmlObserver = null;
    clearTimeout(flushTimer);
    flushTimer = 0;
    pending = new Set();
  }

  function markHtml() {
    const root = document.documentElement;
    if (!profile) {
      root.removeAttribute("data-cv");
      root.removeAttribute("data-cv-theme");
      return;
    }
    if (!root.hasAttribute("data-cv")) root.setAttribute("data-cv", "");
    if (profile.theme !== "original") {
      if (root.getAttribute("data-cv-theme") !== profile.theme) root.setAttribute("data-cv-theme", profile.theme);
    } else if (root.hasAttribute("data-cv-theme")) {
      root.removeAttribute("data-cv-theme");
    }
  }

  function whenBody(fn) {
    if (document.body) fn();
    else document.addEventListener("DOMContentLoaded", fn, { once: true });
  }

  /* ---------------- Public API ---------------- */

  function remove() {
    generation++;
    stopObserving();
    restoreAll();
    profile = null;
    markHtml();
    setStylesheet("");
  }

  function apply(p) {
    remove();
    if (!p || !CV.isProfileActive(p)) return;
    profile = p;
    const gen = generation;
    markHtml();
    setStylesheet(buildCSS(p));
    whenBody(() => {
      if (gen !== generation) return;
      processRoots([document.body]);
      startObserving();
    });
  }

  CV.engine = { apply, remove, buildCSS };
})();
