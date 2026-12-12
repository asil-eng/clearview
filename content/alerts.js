/*
 * Off-screen alerts: when an error, warning or "added to cart" style message
 * appears somewhere the user is not looking, bring it to them.
 */
(function () {
  const CV = (window.ClearView = window.ClearView || {});

  const ROLES = new Set(["alert", "alertdialog", "status"]);
  const NAME_HINT = /error|alert|warning|warn\b|toast|snackbar|notif|invalid|flash|validation|danger|success|feedback/i;
  const TEXT_HINT =
    /added to (your )?(cart|basket|bag|list|wishlist)|(is|are) required|required field|invalid|incorrect|wrong (password|email|username|code)|try again|failed|error|expired|not found|does(n'| no)t match|please (enter|select|fill|choose|check|provide)|session (will )?(expire|time)/i;
  const ERROR_HINT = /error|invalid|incorrect|wrong|fail|required|danger|expired|try again|not found|doesn'?t match|does not match|denied|problem/i;
  const SUCCESS_HINT = /success|added to|saved|sent|complete|thank|confirmed|updated/i;
  const GRACE_MS = 1500;

  let profile = null;
  let observer = null;
  let startedAt = 0;
  let pending = new Map(); // element -> was it newly added?
  let timer = 0;
  const seen = new WeakMap(); // element -> text already handled
  const recent = new Map(); // text -> time shown
  let pointer = null;
  let lastFocus = null;

  function attr(el, name) {
    return (el.getAttribute && el.getAttribute(name)) || "";
  }

  function isLiveRegion(el) {
    const live = attr(el, "aria-live");
    return ROLES.has(attr(el, "role")) || live === "assertive" || live === "polite";
  }

  /** Finds the element that holds the whole message for a changed node. */
  function messageRoot(node) {
    let el = node.nodeType === 1 ? node : node.parentElement;
    if (!el || CV.ui.isOurs(el)) return null;
    const live = el.closest('[role="alert"], [role="alertdialog"], [role="status"], [aria-live="assertive"], [aria-live="polite"]');
    if (live) return live;
    return el;
  }

  function looksLikeMessage(el, text, added) {
    if (isLiveRegion(el)) return true;
    const names = attr(el, "class") + " " + attr(el, "id");
    if (NAME_HINT.test(names) && text.length <= 200) return true;
    // A brand-new short piece of text that reads like a message.
    return added && text.length <= 150 && TEXT_HINT.test(text);
  }

  function visibleRect(el) {
    if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    return r;
  }

  function offscreen(r) {
    return r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth;
  }

  function whereText(r) {
    if (r.bottom < 0) return window.scrollY + r.top < 200 ? "It appeared at the top of the page." : "It appeared above where you are.";
    if (r.top > window.innerHeight) return "It appeared below where you are.";
    return r.left > window.innerWidth ? "It appeared to the right, off screen." : "It appeared to the left, off screen.";
  }

  /** Is the message far from where the user is looking (tunnel vision)? */
  function outsideView(r) {
    const look = lookingAt() || { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const radius = profile.viewRadius || 300;
    const dx = Math.max(r.left - look.x, 0, look.x - r.right);
    const dy = Math.max(r.top - look.y, 0, look.y - r.bottom);
    return Math.hypot(dx, dy) > radius;
  }

  function cornerText(r) {
    const cx = (r.left + r.right) / 2;
    const cy = (r.top + r.bottom) / 2;
    const v = cy < window.innerHeight / 3 ? "top" : cy > (window.innerHeight * 2) / 3 ? "bottom" : "middle";
    const h = cx < window.innerWidth / 3 ? "left" : cx > (window.innerWidth * 2) / 3 ? "right" : "";
    const spot = v === "middle" ? (h ? `${h} side` : "middle") : `${v}${h ? " " + h : ""}`;
    return `It appeared at the ${spot} of the screen.`;
  }

  function speak(text) {
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 0.95;
      speechSynthesis.speak(u);
    } catch (e) {}
  }

  function kindOf(el, text) {
    const names = attr(el, "class") + " " + attr(el, "id");
    if (ERROR_HINT.test(text) || /error|invalid|danger|warn/i.test(names) || attr(el, "role") === "alert") {
      return SUCCESS_HINT.test(text) && !ERROR_HINT.test(text) ? "success" : "error";
    }
    if (SUCCESS_HINT.test(text) || /success/i.test(names)) return "success";
    return "info";
  }

  function lookingAt() {
    if (lastFocus && Date.now() - lastFocus.t < 15000 && lastFocus.el.isConnected) {
      const r = lastFocus.el.getBoundingClientRect();
      if (!offscreen(r)) return { x: r.left + r.width / 2, y: r.bottom };
    }
    return pointer;
  }

  function check(el, added) {
    if (!el || !el.isConnected || CV.ui.isOurs(el)) return;
    if (el === document.body || el === document.documentElement) return;
    const text = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
    if (text.length < 2 || text.length > 300) return;
    if (seen.get(el) === text) return;
    if (!looksLikeMessage(el, text, added)) return;
    const r = visibleRect(el);
    if (!r) return;
    seen.set(el, text);

    if (Date.now() - startedAt < GRACE_MS) return; // already there when the page loaded
    const away = offscreen(r) || (profile.alertMode === "outside-view" && outsideView(r));
    if (profile.alertMode !== "all" && !away) return;
    const last = recent.get(text);
    if (last && Date.now() - last < 8000) return;
    recent.set(text, Date.now());

    const short = text.length > 200 ? text.slice(0, 197) + "…" : text;
    const kind = kindOf(el, text);
    CV.ui.showAlert({
      text: short,
      kind,
      where: offscreen(r) ? whereText(r) : away ? cornerText(r) : "",
      position: lookingAt(),
      onGo: () => {
        el.scrollIntoView({ block: "center", behavior: "auto" });
        CV.ui.highlight(el, "The message");
        setTimeout(() => CV.ui.clearHighlight(), 5000);
      },
      onSpeak: () => speak(short)
    });
    if (profile.speakAlerts) speak(short);
  }

  function flush() {
    timer = 0;
    const items = Array.from(pending);
    pending = new Map();
    for (const [el, added] of items) check(el, added);
  }

  function queue(node, added) {
    const el = messageRoot(node);
    if (!el) return;
    pending.set(el, pending.get(el) || added);
    if (!timer) timer = setTimeout(flush, 150);
  }

  function onPointer(e) {
    pointer = { x: e.clientX, y: e.clientY };
  }

  function onFocus(e) {
    if (e.target && e.target.nodeType === 1 && !CV.ui.isOurs(e.target)) lastFocus = { el: e.target, t: Date.now() };
  }

  function start(p) {
    stop();
    if (!p.offscreenAlerts) return;
    profile = p;
    startedAt = Date.now();
    const begin = () => {
      observer = new MutationObserver((mutations) => {
        for (const m of mutations) {
          if (m.type === "childList") {
            for (const n of m.addedNodes) if (n.nodeType === 1 || n.nodeType === 3) queue(n, true);
          } else if (m.type === "characterData") {
            queue(m.target, true);
          } else if (m.type === "attributes") {
            queue(m.target, false);
          }
        }
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["class", "style", "hidden", "aria-hidden", "open"]
      });
    };
    if (document.body) begin();
    else document.addEventListener("DOMContentLoaded", begin, { once: true });
    window.addEventListener("pointermove", onPointer, { passive: true, capture: true });
    window.addEventListener("pointerdown", onPointer, { passive: true, capture: true });
    window.addEventListener("focusin", onFocus, true);
  }

  function stop() {
    if (observer) observer.disconnect();
    observer = null;
    clearTimeout(timer);
    timer = 0;
    pending = new Map();
    window.removeEventListener("pointermove", onPointer, true);
    window.removeEventListener("pointerdown", onPointer, true);
    window.removeEventListener("focusin", onFocus, true);
    profile = null;
  }

  CV.alerts = { start, stop, speak };
})();
