/*
 * "Where is it?": the user names what they are looking for ("checkout",
 * "login", "price") and we highlight it, scroll to it and step through matches.
 * Plain text matching with synonyms first; the AI is only asked when that finds
 * nothing and an API key is set.
 */
(function () {
  const CV = (window.ClearView = window.ClearView || {});

  const SYNONYMS = [
    ["log in", "login", "sign in", "signin", "my account", "account"],
    ["log out", "logout", "sign out", "signout"],
    ["sign up", "register", "create account", "join", "get started"],
    ["checkout", "check out", "proceed to checkout", "place order", "buy now", "proceed to buy", "pay", "payment", "cart", "basket", "bag"],
    ["cart", "basket", "bag", "trolley", "shopping cart"],
    ["add to cart", "add to basket", "add to bag"],
    ["search", "find", "look up"],
    ["menu", "navigation", "nav", "hamburger", "more"],
    ["home", "homepage", "main page"],
    ["contact", "contact us", "support", "help", "customer service"],
    ["close", "dismiss", "×", "✕", "no thanks"],
    ["next", "continue", "proceed"],
    ["back", "previous", "go back"],
    ["settings", "preferences", "options"],
    ["profile", "my account", "account"],
    ["submit", "send", "confirm", "done", "save"],
    ["download", "save file"],
    ["accept", "accept cookies", "agree", "allow", "ok"]
  ];
  const FILLER = /^(where('s| is| are)?|find|show( me)?|take me to|go to|how (do|can) i|i want to|i need( to)?|the|a|an|my|button|link)\s+/i;
  const PRICE_WORDS = /\b(price|cost|how much|total|amount|fare)\b/i;
  const PRICE_TEXT = /([$€£₹¥]|\brs\.?|\binr\b|\busd\b|\beur\b)\s?\d|\d[\d,.]*\s?([$€£₹¥]|\binr\b|\busd\b|\beur\b)/i;
  const CANDIDATES =
    'a[href], button, input:not([type=hidden]), select, textarea, summary, label, [role=button], [role=link], [role=tab], ' +
    "[role=menuitem], [role=checkbox], [role=switch], [role=searchbox], [role=combobox], [onclick], [tabindex]:not([tabindex='-1']), " +
    "h1, h2, h3, h4, h5, h6, [role=heading], [aria-label], img[alt]";

  let results = [];
  let index = -1;

  function norm(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}×✕$€£₹¥\s]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function cleanQuery(q) {
    let s = norm(q);
    for (let i = 0; i < 4; i++) s = s.replace(FILLER, "");
    return s.trim();
  }

  function labelOf(el) {
    const aria = el.getAttribute("aria-label");
    if (aria && aria.trim()) return aria.trim();
    const by = el.getAttribute("aria-labelledby");
    if (by) {
      const t = by
        .split(/\s+/)
        .map((id) => document.getElementById(id))
        .filter(Boolean)
        .map((n) => n.textContent)
        .join(" ")
        .trim();
      if (t) return t;
    }
    const tag = el.localName;
    if (tag === "input" || tag === "select" || tag === "textarea") {
      const lab = el.labels && el.labels[0] ? el.labels[0].innerText : "";
      const v = tag === "input" && /^(submit|button|reset)$/i.test(el.type) ? el.value : "";
      return (lab || v || el.placeholder || el.title || el.name || "").trim();
    }
    if (tag === "img") return (el.alt || "").trim();
    const text = (el.innerText || "").replace(/\s+/g, " ").trim();
    if (text) return text.slice(0, 140);
    const img = el.querySelector("img[alt]");
    return ((img && img.alt) || el.title || "").trim();
  }

  function kindOf(el) {
    const tag = el.localName;
    const role = el.getAttribute("role");
    if (/^h[1-6]$/.test(tag) || role === "heading") return "Heading";
    if (tag === "a" || role === "link") return "Link";
    if (tag === "input" || tag === "textarea" || role === "searchbox" || role === "combobox") {
      return /^(submit|button|reset)$/i.test(el.type) ? "Button" : "Text box";
    }
    if (tag === "select") return "Dropdown";
    if (tag === "img") return "Picture";
    if (tag === "label") return "Label";
    return "Button";
  }

  function visible(el) {
    if (CV.ui.isOurs(el) || el.closest("clearview-ui")) return false;
    if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2;
  }

  function wordMatch(hay, needle) {
    return new RegExp(`(^|\\s)${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`).test(hay);
  }

  function scoreLabel(label, term) {
    if (!label || !term) return 0;
    if (label === term) return 100;
    if (label.startsWith(term + " ")) return 80;
    if (wordMatch(label, term)) return 65;
    if (term.length >= 3 && label.includes(term)) return 40;
    return 0;
  }

  function expand(q) {
    const terms = [{ t: q, w: 1 }];
    for (const group of SYNONYMS) {
      if (group.some((g) => g === q || wordMatch(q, g) || wordMatch(g, q))) {
        for (const g of group) if (g !== q) terms.push({ t: g, w: 0.85 });
      }
    }
    return terms;
  }

  function search(query) {
    const q = cleanQuery(query);
    if (!q) return [];
    const terms = expand(q);
    const words = q.split(" ").filter((w) => w.length > 2);
    const wantPrice = PRICE_WORDS.test(q);
    const scored = [];
    const consider = (el, base) => {
      if (!visible(el)) return;
      const label = labelOf(el);
      const nl = norm(label);
      let best = base;
      for (const { t, w } of terms) best = Math.max(best, scoreLabel(nl, t) * w);
      if (!best && words.length > 1) {
        const hits = words.filter((w) => nl.includes(w)).length;
        if (hits) best = (hits / words.length) * 35;
      }
      if (!best) {
        // Icon-only buttons: look at class and id ("cart-icon", "searchBtn").
        const names = norm(((el.getAttribute("class") || "") + " " + (el.id || "")).replace(/[-_]/g, " "));
        for (const { t, w } of terms) if (t.length >= 3 && names.includes(t)) best = Math.max(best, 20 * w);
      }
      if (best > 0) {
        const r = el.getBoundingClientRect();
        if (kindOf(el) !== "Heading" && kindOf(el) !== "Label") best += 8;
        best += Math.min(6, (r.width * r.height) / 20000);
        scored.push({ el, label: label || kindOf(el), kind: kindOf(el), score: best });
      }
    };

    for (const el of document.body.querySelectorAll(CANDIDATES)) consider(el, 0);

    if (wantPrice) {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const seen = new Set();
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const v = n.nodeValue;
        if (!v || v.length > 60 || !PRICE_TEXT.test(v)) continue;
        const el = n.parentElement;
        if (!el || seen.has(el) || !visible(el)) continue;
        seen.add(el);
        const names = (el.getAttribute("class") || "") + " " + (el.id || "");
        scored.push({ el, label: v.trim(), kind: "Price", score: 70 + (/price|amount|total/i.test(names) ? 15 : 0) });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    const out = [];
    for (const s of scored) {
      if (out.some((o) => o.el === s.el || o.el.contains(s.el) || s.el.contains(o.el))) continue;
      out.push(s);
      if (out.length >= 8) break;
    }
    return out;
  }

  /** Short descriptions of what is on the page, for the AI fallback. */
  function inventory() {
    const items = [];
    for (const el of document.body.querySelectorAll(CANDIDATES)) {
      if (!visible(el)) continue;
      const label = labelOf(el);
      if (!label) continue;
      items.push({ el, kind: kindOf(el), label: label.slice(0, 80) });
      if (items.length >= 250) break;
    }
    return items;
  }

  function render(message) {
    const els = CV.ui.finderEls();
    els.results.textContent = "";
    results.forEach((r, i) => {
      const b = CV.ui.h("button", { type: "button", "aria-current": i === index ? "true" : "false", onclick: () => go(i) }, [
        CV.ui.h("span", { class: "kind", text: r.kind }),
        CV.ui.h("span", { text: r.label.length > 70 ? r.label.slice(0, 67) + "…" : r.label })
      ]);
      els.results.append(CV.ui.h("li", {}, [b]));
    });
    els.findNav.hidden = results.length < 2;
    CV.ui.showMsg(els.findMsg, message);
  }

  function go(i) {
    if (!results.length) return;
    index = (i + results.length) % results.length;
    const r = results[index];
    r.el.scrollIntoView({ block: "center", inline: "center", behavior: "auto" });
    CV.ui.highlight(r.el, `${r.kind}: ${r.label.length > 40 ? r.label.slice(0, 37) + "…" : r.label}`);
    if (/^(input|select|textarea)$/.test(r.el.localName)) r.el.focus({ preventScroll: true });
    render(results.length > 1 ? `Showing ${index + 1} of ${results.length}.` : "Found it.");
  }

  async function find(query) {
    CV.ui.openPanel();
    results = search(query);
    index = -1;
    if (results.length) {
      go(0);
      return;
    }
    render("Looking more carefully…");
    const items = inventory();
    chrome.runtime.sendMessage(
      { type: "cv-ai-find", query, items: items.map((it, i) => ({ i, kind: it.kind, label: it.label })) },
      (res) => {
        if (chrome.runtime.lastError || !res || !res.ok || res.index < 0 || !items[res.index]) {
          const why = res && res.code === "NO_KEY" ? "" : res && res.error ? ` (${res.error})` : "";
          render(`Sorry, I couldn't find "${query}" on this page.${why}`);
          return;
        }
        const it = items[res.index];
        results = [{ el: it.el, label: it.label, kind: it.kind }];
        go(0);
      }
    );
  }

  function step(d) {
    go(index + d);
  }

  function clear() {
    results = [];
    index = -1;
    CV.ui.clearHighlight();
    render("");
  }

  CV.finder = { find, step, clear, search };
})();
