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
  const HEADING = { h1: 1.5, h2: 1.3, h3: 1.2, h4: 1.1, h5: 1.0, h6: 1.0 };
  const SMALL = new Set(["small", "sub", "sup"]);
  const ICON_FONT = /icon|awesome|material|glyph|symbol|dashicons|fontello|icomoon|octicon|ionicons|feather/i;
  const CHUNK = 1500;
  const THEME_MARKS = ["data-cv-bg", "data-cv-field", "data-cv-border", "data-cv-outline", "data-cv-invert"];
  const MARKS = ["data-cv-icon", "data-cv-bgtext", "data-cv-cue", "data-cv-cue-field", ...THEME_MARKS];
  const BAD_WORDS =
    /\b(out of stock|sold out|unavailable|not available|error|invalid|incorrect|failed|failure|declined|rejected|denied|required|expired|wrong|offline|closed|cancell?ed|overdue|missing|loss|delayed|no)\b/i;
  const GOOD_WORDS =
    /\b(in stock|available|success(ful)?|completed?|confirmed|verified|online|open( now)?|delivered|paid|active|approved|passed|saved|on time|yes|done|valid|correct)\b/i;
  const CHANGE = /^[+\-−–]\s?[\d.,]+\s?%?$|^[\d.,]+\s?%$/;
  const FIELD_SKIP = /^(submit|button|reset|checkbox|radio|range|color|file|image|hidden)$/i;

  const isExtensionPage = location.protocol === "chrome-extension:";
  const SVG_NS = "http://www.w3.org/2000/svg";
  const SVG_SHAPES = new Set(["rect", "path", "circle", "ellipse", "line", "polyline", "polygon", "text", "tspan", "stop"]);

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
        `${B} *${EX}:not(button, button *, [role=button], [role=button] *, input, select, textarea) { line-height: ${p.lineHeight} !important; }`,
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
      out.push(`${B} :is(p, li, dd, blockquote, figcaption) { max-width: ${p.focusColumn || 70}ch !important; }`);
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

    if (p.hideClutter || p.blockAds) {
      out.push(
        `${B} :is(ins.adsbygoogle, [id^="google_ads"], [id^="div-gpt-ad"], [data-google-query-id], [data-ad-slot], [data-ad-unit], ` +
          `[data-adunit], .ad-container, .ad-slot, .ad-banner, .advertisement, [class*="advert" i], [id*="advert" i], ` +
          `[aria-label="advertisement" i], [aria-label="ads" i], [id*="taboola" i], [class*="taboola" i], ` +
          `[id*="outbrain" i], [class*="outbrain" i], iframe[src*="doubleclick"], iframe[src*="googlesyndication"], ` +
          `iframe[src*="adservice"], iframe[id^="google_ads"], iframe[src*="amazon-adsystem"], iframe[src*="adnxs"], ` +
          `[id^="ad-slot" i], [class*="ad-slot" i], [id*="sponsored-ad" i], .adsbox, .ad-wrapper, .ad-unit, .adunit, ` +
          `amp-ad, amp-embed[type="taboola"], [data-testid="ad"], [data-ad], [data-ad-client], ` +
          `[id*="vidcrunch" i], [class*="vidcrunch" i], [id*="primis" i], [class*="primis-player" i], [class*="cnx-player" i], ` +
          `[id*="aniview" i], [class*="aniview" i], [id*="vdo_ai" i], [id*="ezoic-pub-ad" i], [class*="ezoic-ad" i], ` +
          `.adthrive-ad, [id^="AdThrive"], .mv-ad-box, [class*="mediavine" i], [id*="freestar" i], [class*="adpushup" i]) { display: none !important; }`
      );
    }

    if (p.colorCues) {
      // Meaning that was carried by colour alone gets a symbol too.
      out.push(
        `${B} [data-cv-cue]::before { font-weight: 700 !important; margin-inline-end: 0.3em !important;` +
          `text-decoration: none !important; display: inline !important; font-family: inherit !important; }`,
        `${B} [data-cv-cue="good"]::before { content: "\\2714\\FE0E" !important; }`,
        `${B} [data-cv-cue="bad"]::before { content: "\\2716\\FE0E" !important; }`,
        `${B} [data-cv-cue="up"]::before { content: "\\25B2\\FE0E" !important; }`,
        `${B} [data-cv-cue="down"]::before { content: "\\25BC\\FE0E" !important; }`,
        `${B} :is([aria-invalid="true"], [data-cv-cue-field]) { outline: 3px dashed currentColor !important; outline-offset: 2px !important; }`
      );
    }

    // Photos and image files: colour correction and/or dimming. Charts drawn
    // as SVG are recoloured like text instead, so they keep matching legends.
    const imgFilters = [];
    if (p.recolorImages && C.isRecolorType(p.colorBlind)) imgFilters.push('url("#cv-correct")');
    if (p.dimImages > 0) imgFilters.push(`brightness(${(1 - p.dimImages).toFixed(2)})`);
    if (imgFilters.length) {
      // Embedded frames too (maps, embedded charts and videos).
      out.push(`${B} :is(img, picture, video, canvas, iframe, embed, object) { filter: ${imgFilters.join(" ")} !important; }`);
    }


    const t = CV.themeOf(p);
    if (p.theme !== "original" && t && t.bg) {
      const T = `${H}[data-cv-theme]`;
      const TB = `${T} body`;
      const dark = CV.isDarkTheme(p);
      out.push(
        `${T} { --cv-bg: ${t.bg}; --cv-fg: ${t.fg}; --cv-link: ${t.link}; --cv-visited: ${t.visited};` +
          `--cv-border: ${t.border}; --cv-input-bg: ${t.inputBg}; --cv-mark: ${t.mark}; color-scheme: ${dark ? "dark" : "light"}; }`,
        `${T}, ${TB} { background: var(--cv-bg) !important; color: var(--cv-fg) !important; }`,
        `${TB} *:not(img, video, canvas, svg, svg *, picture, iframe, object, embed, math, math *) {` +
          `color: var(--cv-fg) !important; text-shadow: none !important; -webkit-text-fill-color: currentColor !important; }`,
        // Backgrounds and borders are only recoloured where the site actually
        // painted one (the JS pass marks those). Invisible layers stay invisible.
        `${TB} [data-cv-bg] { background-color: var(--cv-bg) !important; }`,
        `${TB} [data-cv-field] { background-color: var(--cv-input-bg) !important; }`,
        `${TB} [data-cv-border] { border-color: var(--cv-border) !important; }`,
        `${TB} [data-cv-outline] { background-color: var(--cv-input-bg) !important; box-shadow: inset 0 0 0 2px var(--cv-border) !important; }`,
        `${TB} hr { border-color: var(--cv-border) !important; }`,
        `${TB} [data-cv-bgtext] { background-image: none !important; }`,
        `${TB} a[href], ${TB} a[href] *:not(svg, svg *) { color: var(--cv-link) !important; }`,
        `${TB} a[href]:visited { color: var(--cv-visited) !important; }`,
        // Coloured buttons become solid: dark fill, light text.
        // On light themes: dark fill, light text. On dark themes a bright fill
        // would be a glare spot, so it becomes a raised tile with a bright edge.
        dark
          ? `${TB} [data-cv-invert][data-cv-invert] { background-color: var(--cv-input-bg) !important; background-image: none !important;` +
              `color: var(--cv-link) !important; border-color: var(--cv-link) !important; box-shadow: inset 0 0 0 2px var(--cv-link) !important; }`
          : `${TB} [data-cv-invert][data-cv-invert] { background-color: var(--cv-fg) !important; background-image: none !important;` +
              `color: var(--cv-bg) !important; border-color: var(--cv-fg) !important; }`,
        `${TB} [data-cv-invert][data-cv-invert] *:not(svg *) { color: ${dark ? "var(--cv-link)" : "var(--cv-bg)"} !important; background-color: transparent !important; }`,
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

  /** Swaps the stylesheet. Resolves once the new one is in place. */
  function setStylesheet(css) {
    return new Promise((resolve) => {
      const prev = cssText;
      cssText = css;
      if (prev === css) return resolve();
      if (isExtensionPage) {
        useStyleTag(css);
        return resolve();
      }
      // A USER stylesheet beats every site rule, even inline !important ones.
      try {
        chrome.runtime.sendMessage({ type: "cv-css", css, prev }, (res) => {
          if (chrome.runtime.lastError || !res || !res.ok) useStyleTag(cssText);
          resolve();
        });
      } catch (e) {
        useStyleTag(css);
        resolve();
      }
    });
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
    const sel = MARKS.map((m) => `[${m}]`).join(", ");
    for (const el of document.querySelectorAll(sel)) for (const m of MARKS) el.removeAttribute(m);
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

  let bgRemap = null;

  function ownText(el) {
    let t = "";
    for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3) t += n.nodeValue;
    return t.replace(/\s+/g, " ").trim();
  }

  /** Which symbol, if any, a red or green piece of text should get. */
  function cueFor(text, hue) {
    if (!text || text.length > 40 || /^[\u2714\u2716\u2713\u2717\u25B2\u25BC\u26A0\u2705\u274C]/.test(text)) return "";
    if (CHANGE.test(text)) {
      if (/^[\-−–]/.test(text)) return "down";
      if (/^\+/.test(text)) return "up";
      return hue === "green" ? "up" : "down";
    }
    if (BAD_WORDS.test(text) && !/\bin stock\b/i.test(text)) return "bad";
    if (GOOD_WORDS.test(text)) return "good";
    return "";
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
      let bg = C.parse(cs.backgroundColor);
      if (bg && bgRemap) bg = C.remapForCvd(bg, bgRemap);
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

  function visibleBorder(cs) {
    for (const side of ["Top", "Right", "Bottom", "Left"]) {
      if (parseFloat(cs[`border${side}Width`]) > 0 && cs[`border${side}Style`] !== "none" && cs[`border${side}Style`] !== "hidden") {
        const c = C.parse(cs[`border${side}Color`]);
        if (c && c.a > 0.1) return true;
      }
    }
    return false;
  }

  function isInteractive(el, tag) {
    if (tag === "button" || tag === "summary") return true;
    if (tag === "a" && el.hasAttribute("href")) return true;
    if (tag === "input" && /^(submit|button|reset)$/i.test(el.type)) return true;
    const role = el.getAttribute("role");
    return role === "button" || role === "link" || role === "tab" || role === "menuitem";
  }

  /** Decides how an element is recoloured in a colour theme. */
  function themeMarks(el, cs, tag) {
    const marks = [];
    const bg = C.parse(cs.backgroundColor);
    const hasBg = bg && bg.a >= 0.1;
    const border = visibleBorder(cs);
    const field = (tag === "input" && !FIELD_SKIP.test(el.type)) || tag === "textarea" || tag === "select";
    if (field) {
      if (border) marks.push("data-cv-field", "data-cv-border");
      else {
        // Draw a box unless the site already frames the field (like a search bar).
        const p1 = el.parentElement;
        const p2 = p1 && p1.parentElement;
        const framed = [p1, p2].some((n) => n && visibleBorder(getComputedStyle(n)));
        if (!framed) marks.push("data-cv-outline");
        // Dark themes: a white box inside the frame would glare.
        else if (CV.isDarkTheme(profile)) marks.push("data-cv-field");
      }
      return marks;
    }
    if (hasBg && isInteractive(el, tag)) {
      // Strong colour (blue "Buy", green "Sign in") -> solid dark button.
      // Pale tint (grey pill) -> clear outline.
      const solid = C.over(bg, C.WHITE);
      marks.push(C.luminance(solid) < 0.55 ? "data-cv-invert" : "data-cv-outline");
      if (border) marks.push("data-cv-border");
      return marks;
    }
    if (hasBg) marks.push("data-cv-bg");
    if (border) marks.push("data-cv-border");
    return marks;
  }

  function processChunk(els, p, gen) {
    if (gen !== generation) return;
    const vh = window.innerHeight || 800;
    const bgCache = new Map();
    bgRemap = p.recolorText && p.theme === "original" && C.isRecolorType(p.colorBlind) ? p.colorBlind : null;
    const writes = [];

    // Read everything first, then write, so our changes don't skew the reads.
    const recolorAll = p.recolorText && p.theme === "original" && C.isRecolorType(p.colorBlind);
    for (const el of els) {
      if (!el.isConnected) continue;
      if (el.namespaceURI === SVG_NS) {
        // Charts and icons drawn in SVG: same colour shift as text.
        if (recolorAll && SVG_SHAPES.has(el.localName)) {
          const cs = getComputedStyle(el);
          const w = { el };
          for (const prop of el.localName === "stop" ? ["stop-color"] : ["fill", "stroke"]) {
            const c = C.parse(cs.getPropertyValue(prop));
            if (!c || c.a === 0) continue;
            const r = C.remapForCvd(c, p.colorBlind);
            if (r !== c) (w.svg = w.svg || {})[prop] = C.toCss(r);
          }
          if (w.svg) writes.push(w);
        }
        continue;
      }
      if (el.namespaceURI !== HTML_NS) continue;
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
        // The page is zoomed already; only text that is still small is raised.
        const min = Math.round(minSizeFor(el, p.fontSize / zoomFor(p)));
        if (size < min - 0.5) w.fontSize = min + "px";
      }

      if (p.theme !== "original" && !THEME_MARKS.some((m) => el.hasAttribute(m))) {
        w.marks = themeMarks(el, cs, tag);
      }

      if (p.theme !== "original" && cs.backgroundImage !== "none") {
        // Remove pictures behind text, and big decorative backgrounds.
        // Small ones (icons drawn as backgrounds) stay.
        const r = el.getBoundingClientRect();
        const big = r.width > 160 && r.height > 100;
        const holdsText = text || ((r.width > 48 || r.height > 48) && (el.textContent || "").trim());
        if (big || holdsText) w.bgText = true;
      }

      const recolor = recolorAll;
      const fixContrast = p.theme === "original" && p.contrastTarget;
      if ((text || form) && (recolor || fixContrast)) {
        let fg = C.parse(cs.color);
        let changed = false;
        if (fg && recolor) {
          const r = C.remapForCvd(fg, p.colorBlind);
          if (r !== fg) {
            fg = r;
            changed = true;
          }
        }
        if (fixContrast) {
          const bg = backgroundOf(el, bgCache);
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
              fg = C.fixContrast(fgSolid, bg, p.contrastTarget);
              changed = true;
            }
          }
        }
        if (changed && fg) w.color = C.toCss(fg);
      }

      if (recolor) {
        const bg = C.parse(cs.backgroundColor);
        if (bg && bg.a >= 0.1) {
          const r = C.remapForCvd(bg, p.colorBlind);
          if (r !== bg) w.bgColor = C.toCss(r);
        }
        if (visibleBorder(cs)) {
          const bc = C.parse(cs.borderTopColor);
          const r = bc && C.remapForCvd(bc, p.colorBlind);
          if (r && r !== bc) w.borderColor = C.toCss(r);
        }
      }

      if (p.colorCues && !el.hasAttribute("data-cv-cue")) {
        if (text) {
          const hue = C.signalHue(C.parse(cs.color)) || C.signalHue(C.parse(cs.backgroundColor));
          if (hue) w.cue = cueFor(ownText(el), hue);
        }
        if (form && el.getAttribute("aria-invalid") !== "true" && visibleBorder(cs) && C.signalHue(C.parse(cs.borderTopColor)) === "red") {
          w.cueField = true;
        }
      }

      if (p.unpinSticky && (cs.position === "fixed" || cs.position === "sticky") && el !== document.body) {
        const role = el.getAttribute("role");
        const modal = role === "dialog" || role === "alertdialog" || el.getAttribute("aria-modal") === "true";
        // Pop-up messages must stay where they are (alerts handle them).
        const message =
          role === "alert" || role === "status" || el.hasAttribute("aria-live") ||
          /toast|snackbar|notif|flash|popup|modal|tooltip/i.test((el.getAttribute("class") || "") + " " + el.id);
        if (!modal && !message) {
          const rect = el.getBoundingClientRect();
          const vw = window.innerWidth || 1200;
          // Only bars that cover the screen edge: headers, footers, banners.
          if (rect.height > 0 && rect.height < vh * 0.6 && rect.width >= vw * 0.5) w.unpin = true;
        }
      }

      if (w.fontSize || w.bgText || (w.marks && w.marks.length) || w.color || w.halo || w.unpin || w.bgColor || w.borderColor || w.cue || w.cueField) {
        writes.push(w);
      }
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
      if (w.svg) {
        for (const [prop, value] of Object.entries(w.svg)) setStyle(el, prop, value);
        continue;
      }
      if (w.fontSize) setStyle(el, "font-size", w.fontSize);
      if (w.bgText) el.setAttribute("data-cv-bgtext", "");
      if (w.marks) for (const m of w.marks) el.setAttribute(m, "");
      if (w.color) setStyle(el, "color", w.color);
      if (w.halo) setStyle(el, "text-shadow", w.halo);
      if (w.bgColor) setStyle(el, "background-color", w.bgColor);
      if (w.borderColor) setStyle(el, "border-color", w.borderColor);
      if (w.cue) el.setAttribute("data-cv-cue", w.cue);
      if (w.cueField) el.setAttribute("data-cv-cue-field", "");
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
          // Headers that turn sticky on scroll, colour changes from class or
          // style swaps, sections (ads, menus) that were hidden and now show.
          const t = m.target;
          if (t.childElementCount && t.getElementsByTagName("*").length <= 300) schedule(t);
          else processChunk([t], profile, generation);
        }
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style"]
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

  let zoom = 1;
  let filtersSvg = null;
  let simType = null;
  let simStyle = null;

  /** Keeps the hidden <svg> with the colour filters up to date. */
  function updateFilters() {
    const correct = profile && profile.recolorImages && C.correctionMatrix(profile.colorBlind, profile.cvdStrength);
    const simulate = simType && C.simulateMatrix(simType);
    const warm = profile && profile.warmth > 0 && C.warmMatrix(profile.warmth);
    // Whole-page filters (warm tint, colour-blind simulation) share one rule.
    const pageFilters = [warm && 'url("#cv-warm")', simulate && 'url("#cv-simulate")'].filter(Boolean);
    if (pageFilters.length) {
      if (!simStyle) {
        simStyle = document.createElement("style");
        simStyle.id = "clearview-page-filter";
      }
      simStyle.textContent = `html { filter: ${pageFilters.join(" ")} !important; }`;
      if (!simStyle.isConnected) (document.head || document.documentElement).appendChild(simStyle);
    } else if (simStyle) {
      simStyle.remove();
    }
    if (!correct && !simulate && !warm) {
      if (filtersSvg) filtersSvg.remove();
      return;
    }
    if (!filtersSvg) {
      filtersSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      filtersSvg.setAttribute("id", "cv-filters");
      filtersSvg.setAttribute("aria-hidden", "true");
      filtersSvg.setAttribute("style", "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none");
    }
    const filter = (id, values) =>
      values
        ? `<filter id="${id}" color-interpolation-filters="linearRGB"><feColorMatrix type="matrix" values="${values}"/></filter>`
        : "";
    filtersSvg.innerHTML = filter("cv-correct", correct) + filter("cv-simulate", simulate) + filter("cv-warm", warm);
    if (!filtersSvg.isConnected) document.documentElement.appendChild(filtersSvg);
  }

  /** Shows the page the way a colour-blind person sees it (for demos and designers). */
  function setSimulation(type) {
    simType = C.simulateMatrix(type) ? type : null;
    updateFilters();
  }

  // ClearView's own pages can't use tab zoom, so text there is raised directly.
  function zoomFor(p) {
    return isExtensionPage ? 1 : CV.zoomFor(p);
  }

  /** Page zoom: the site re-lays itself out, so nothing gets cut off. */
  function setZoom(factor) {
    if (factor === zoom || isExtensionPage) return;
    zoom = factor;
    try {
      chrome.runtime.sendMessage({ type: "cv-zoom", factor }, () => void chrome.runtime.lastError);
    } catch (e) {}
  }

  function teardown() {
    generation++;
    stopObserving();
    restoreAll();
    profile = null;
    markHtml();
    setStylesheet("");
  }

  function remove() {
    teardown();
    setZoom(1);
    updateFilters();
  }

  /** Applies a profile, plus the user's own custom CSS (free mode) if any. */
  function apply(p, customCss) {
    teardown();
    // In a layer: for !important rules a layered rule beats an unlayered one,
    // so what the user asked for always wins over ClearView's own theme.
    const extra = customCss ? `\n/* Your custom changes */\n@layer cv-custom {\n${customCss}\n}` : "";
    if (!p || !CV.isProfileActive(p)) {
      setZoom(1);
      if (extra) setStylesheet(extra);
      return;
    }
    profile = p;
    const gen = generation;
    markHtml();
    setZoom(zoomFor(p));
    updateFilters();
    // Measure the page only once the new stylesheet is in and the old
    // changes have finished undoing (short transitions can still be running),
    // otherwise we would read the previous setup's sizes and colours.
    setStylesheet(buildCSS(p) + extra).then(() =>
      setTimeout(
        () =>
          whenBody(() => {
            if (gen !== generation) return;
            processRoots([document.body]);
            startObserving();
          }),
        50
      )
    );
  }

  CV.engine = {
    apply,
    remove,
    buildCSS,
    setSimulation,
    get simulation() {
      return simType;
    }
  };
})();
