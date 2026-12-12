/*
 * Focus view: pulls the main text out of the page and shows it as one narrow
 * column in the centre of the screen, without menus, sidebars or ads.
 * Built for tunnel vision (everything stays inside a small field of view) but
 * useful for anyone. Open from the panel or with Alt+Shift+R.
 */
(function () {
  const CV = (window.ClearView = window.ClearView || {});

  const REMOVE =
    "script, style, noscript, iframe, form, button, input, select, textarea, nav, aside, footer, svg, canvas, video, audio, " +
    "object, embed, [aria-hidden='true'], [hidden], [role='navigation'], [role='complementary'], [role='banner'], " +
    ".advertisement, [class*='advert' i], [class*='share' i], [class*='social' i], [class*='related' i], [class*='newsletter' i]";
  const KEEP_ATTRS = new Set(["href", "src", "alt", "colspan", "rowspan", "title"]);

  let overlay = null;
  let lastFocus = null;

  /** Finds the element that holds the page's main text. */
  function findMain() {
    const score = new Map();
    const add = (el, n) => el && el !== document.documentElement && score.set(el, (score.get(el) || 0) + n);
    for (const p of document.body.querySelectorAll("p, pre, blockquote, li")) {
      if (p.closest("nav, aside, footer, header, [role='navigation'], clearview-ui")) continue;
      const len = (p.innerText || "").trim().length;
      if (len < 40) continue;
      add(p.parentElement, len);
      add(p.parentElement && p.parentElement.parentElement, len / 2);
    }
    let best = null;
    let bestScore = 0;
    for (const [el, s] of score) {
      if (s > bestScore) {
        best = el;
        bestScore = s;
      }
    }
    // Prefer a proper <article>/<main> that contains the best block.
    const semantic = best && best.closest("article, main, [role='main'], [itemprop='articleBody']");
    if (semantic && semantic !== document.body) best = semantic;
    return { el: best, chars: bestScore };
  }

  function cleanClone(source) {
    // Copy the real image addresses first (lazy-loaded pictures use data-src).
    const srcImgs = Array.from(source.querySelectorAll("img"));
    const clone = source.cloneNode(true);
    Array.from(clone.querySelectorAll("img")).forEach((img, i) => {
      const orig = srcImgs[i];
      if (!orig) return;
      const src = orig.currentSrc || orig.src || orig.getAttribute("data-src") || "";
      if (src) img.setAttribute("src", src);
      if (orig.width && orig.width < 48) img.remove(); // icons, tracking pixels
    });
    clone.querySelectorAll(REMOVE).forEach((n) => n.remove());
    for (const el of [clone, ...clone.querySelectorAll("*")]) {
      for (const a of Array.from(el.attributes)) if (!KEEP_ATTRS.has(a.name)) el.removeAttribute(a.name);
      if (el.localName === "a") {
        el.setAttribute("target", "_blank");
        el.setAttribute("rel", "noopener");
      }
    }
    // Drop empty leftovers.
    clone.querySelectorAll("div, span, section").forEach((n) => {
      if (!n.textContent.trim() && !n.querySelector("img")) n.remove();
    });
    return clone;
  }

  function open() {
    const profile = CV.main && CV.main.profile ? CV.main.profile() : CV.sanitizeProfile({});
    const { el, chars } = findMain();
    const h = CV.ui.h;
    if (!overlay) {
      overlay = h("div", { class: "reader", role: "dialog", "aria-modal": "true", "aria-label": "Focus view" });
      overlay.addEventListener("keydown", (e) => {
        if (e.key === "Escape") close();
      });
      CV.ui.root.append(overlay);
    }
    overlay.textContent = "";
    overlay.classList.toggle("dark", CV.isDarkTheme(profile));
    const width = profile.focusColumn || 60;
    const size = Math.max(20, profile.fontSize || 20);
    const column = h("article", { class: "reader-col" });
    column.style.maxWidth = `${width}ch`;
    column.style.fontSize = `${size}px`;

    const closeBtn = h("button", { class: "btn primary reader-close", type: "button", text: "✕ Close Focus view", onclick: close });
    const bar = h("div", { class: "reader-bar" }, [
      h("button", { class: "btn", type: "button", text: "A−", "aria-label": "Smaller text", onclick: () => resize(column, -2) }),
      h("button", { class: "btn", type: "button", text: "A+", "aria-label": "Bigger text", onclick: () => resize(column, 2) }),
      h("button", { class: "btn", type: "button", text: "◀ Narrower", onclick: () => rewidth(column, -6) }),
      h("button", { class: "btn", type: "button", text: "Wider ▶", onclick: () => rewidth(column, 6) }),
      closeBtn
    ]);

    if (!el || chars < 400) {
      column.append(
        h("h1", { text: "Nothing to focus on here" }),
        h("p", { text: "Focus view works on pages with a block of text, like articles, news stories, blog posts and help pages. This page doesn't have one." })
      );
    } else {
      const content = cleanClone(el);
      if (!content.querySelector("h1")) {
        const h1 = document.querySelector("h1");
        column.append(h("h1", { text: (h1 && h1.innerText.trim()) || document.title }));
      }
      column.append(content);
      column.append(h("p", { class: "reader-src", text: `From ${location.hostname}` }));
    }
    overlay.append(bar, h("div", { class: "reader-scroll" }, [column]));
    lastFocus = document.activeElement;
    overlay.hidden = false;
    document.documentElement.style.setProperty("overflow", "hidden", "important");
    closeBtn.focus();
  }

  function resize(column, d) {
    const now = parseFloat(column.style.fontSize) || 20;
    column.style.fontSize = Math.max(14, Math.min(48, now + d)) + "px";
  }

  function rewidth(column, d) {
    const now = parseFloat(column.style.maxWidth) || 60;
    column.style.maxWidth = Math.max(25, Math.min(100, now + d)) + "ch";
  }

  function close() {
    if (!overlay || overlay.hidden) return;
    overlay.hidden = true;
    document.documentElement.style.removeProperty("overflow");
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function toggle() {
    if (overlay && !overlay.hidden) close();
    else open();
  }

  // Alt+Shift+R anywhere on the page.
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.altKey && e.shiftKey && (e.code === "KeyR" || e.key === "R")) {
        e.preventDefault();
        toggle();
      }
    },
    true
  );

  CV.reader = { open, close, toggle };
})();
