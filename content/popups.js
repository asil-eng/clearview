/*
 * Closes pop-ups the site throws at you: cookie banners, newsletter and
 * "sign up" boxes, "turn off your ad blocker" walls, with their dark backdrop,
 * and unfreezes scrolling.
 *
 * Pop-ups the user opened themselves (within a moment of a click or key
 * press) are left alone. It tries the pop-up's own close / reject button
 * first, and only hides it if there is none.
 */
(function () {
  const CV = (window.ClearView = window.ClearView || {});

  // Known cookie / consent banners (most sites use one of these).
  const KNOWN =
    "#onetrust-banner-sdk, #onetrust-consent-sdk, #CybotCookiebotDialog, #didomi-host, .fc-consent-root, " +
    ".qc-cmp2-container, #qc-cmp2-container, [id^='sp_message_container'], .truste_overlay, .truste_box_overlay, " +
    "#truste-consent-track, #cookie-law-info-bar, .cc-window, #cookiescript_injected, #usercentrics-root, " +
    ".osano-cm-window, #gdpr-consent, #cookie-banner, .cookie-banner, #cookie-consent, .cookie-consent, " +
    "#cookieConsent, .cookie-notice, #cookie-notice, [aria-label*='cookie' i][role='dialog'], [aria-label*='consent' i][role='dialog']";

  // Buttons that close without agreeing to anything, best first.
  const CLOSE_WORDS = [
    /^(reject all|reject|decline all|decline|only necessary|necessary only|use necessary cookies only|refuse|deny)$/i,
    /^(×|✕|✖|x|close|dismiss|no thanks|no, thanks|not now|maybe later|skip|later|continue without accepting|i'?ll pass)$/i
  ];
  const USER_GRACE_MS = 3000;
  const userOpened = new WeakSet(); // pop-ups they opened: never closed

  let on = false;
  let observer = null;
  let timer = 0;
  let lastUser = 0;
  let closed = 0;
  const timers = [];

  const isOurs = (el) => el.closest && el.closest("clearview-ui");

  function markUser() {
    lastUser = Date.now();
  }

  function visible(el) {
    if (!el || !el.isConnected) return false;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.05) return false;
    const r = el.getBoundingClientRect();
    return r.width > 20 && r.height > 20;
  }

  /** The outermost fixed box that holds this element (the whole pop-up layer). Sticky never counts. */
  function fixedRoot(el) {
    let found = null;
    for (let p = el; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      if (getComputedStyle(p).position === "fixed") found = p;
    }
    return found;
  }

  function label(el) {
    return (el.getAttribute("aria-label") || el.getAttribute("title") || el.innerText || el.value || "").replace(/\s+/g, " ").trim();
  }

  function closeButton(box) {
    const btns = Array.from(box.querySelectorAll("button, [role=button], a, input[type=button], input[type=submit], [aria-label]")).filter(
      (b) => visible(b) && !b.matches("a[href^='http']:not([role=button])")
    );
    for (const words of CLOSE_WORDS) {
      const hit = btns.find((b) => words.test(label(b)) || (words === CLOSE_WORDS[1] && /\b(close|dismiss)\b/i.test(b.getAttribute("aria-label") || "")));
      if (hit) return hit;
    }
    return null;
  }

  function hide(el) {
    el.setAttribute("data-cv-closed", "");
    el.style.setProperty("display", "none", "important");
  }

  /** Scrolling frozen by the pop-up: let the page scroll again. */
  function unfreeze() {
    for (const el of [document.documentElement, document.body]) {
      if (!el) continue;
      const cs = getComputedStyle(el);
      if (/hidden|clip/.test(cs.overflowY) || /hidden|clip/.test(cs.overflow)) {
        el.style.setProperty("overflow", "auto", "important");
        el.style.setProperty("overflow-y", "auto", "important");
      }
      if (el === document.body && cs.position === "fixed") {
        const top = parseFloat(cs.top) || 0;
        el.style.setProperty("position", "static", "important");
        if (top < 0) window.scrollTo(0, -top);
      }
    }
  }

  /** Big see-through dark layers left behind with no content of their own. */
  function removeBackdrops() {
    const vw = innerWidth;
    const vh = innerHeight;
    for (const [x, y] of [[vw / 2, vh / 2], [10, 10], [vw - 10, vh - 10]]) {
      for (const el of document.elementsFromPoint(x, y)) {
        if (el === document.body || el === document.documentElement || isOurs(el)) break;
        const cs = getComputedStyle(el);
        if (cs.position !== "fixed") continue;
        const r = el.getBoundingClientRect();
        if (r.width < vw * 0.9 || r.height < vh * 0.9) continue;
        if ((el.innerText || "").trim().length > 20) continue;
        if (el.querySelector("img, video, iframe, canvas")) continue;
        hide(el);
      }
    }
  }

  function pageTextLength() {
    return (document.body.innerText || "").length || 1;
  }

  /** Is this layer a pop-up (and not the site's own layout or something they opened)? */
  function isPopup(el) {
    if (!el || isOurs(el) || el.hasAttribute("data-cv-closed") || userOpened.has(el)) return false;
    if (/^(header|nav|footer)$/i.test(el.localName)) return false;
    if (!visible(el)) return false;
    // A fixed box holding most of the page's text is the site itself.
    if ((el.innerText || "").length > pageTextLength() * 0.5) return false;
    if (el.querySelector("video")) return false;
    return true;
  }

  function close(el, why) {
    if (Date.now() - lastUser < USER_GRACE_MS) {
      userOpened.add(el); // they just opened it: leave it alone for good
      return false;
    }
    if (el.localName === "dialog" && el.open) {
      try {
        el.close();
      } catch (e) {}
    }
    const btn = closeButton(el);
    if (btn) {
      try {
        btn.click();
      } catch (e) {}
    }
    // If it is still there (no button, or the button did nothing), hide it.
    setTimeout(() => {
      if (visible(el)) hide(el);
      removeBackdrops();
      unfreeze();
    }, btn ? 300 : 0);
    closed++;
    if (CV.popups && CV.popups.onClose) CV.popups.onClose(why);
    return true;
  }

  function check() {
    timer = 0;
    if (!on || !document.body) return;
    // 1. Known cookie banners.
    for (const el of document.querySelectorAll(KNOWN)) {
      if (isPopup(el)) close(el, "cookie");
    }
    // 2. Real modal dialogs the site opened.
    for (const el of document.querySelectorAll("dialog[open], [aria-modal='true'], [role='dialog'], [role='alertdialog']")) {
      const root = fixedRoot(el) || (el.localName === "dialog" ? el : null);
      if (root && isPopup(root)) close(root, "dialog");
    }
    // 3. Anything fixed covering the middle of the screen.
    const vw = innerWidth;
    const vh = innerHeight;
    const stack = document.elementsFromPoint(vw / 2, vh / 2);
    const centre = stack[0];
    const root = centre && !isOurs(centre) && fixedRoot(centre);
    if (root && isPopup(root)) {
      const r = root.getBoundingClientRect();
      // A smaller box counts when it sits on a full-screen backdrop.
      const backdrop = stack.some((el) => {
        if (el === root || root.contains(el) || isOurs(el)) return false;
        if (getComputedStyle(el).position !== "fixed") return false;
        const b = el.getBoundingClientRect();
        return b.width >= vw * 0.9 && b.height >= vh * 0.9;
      });
      if (r.width * r.height > vw * vh * 0.12 || backdrop) close(root, "overlay");
    }
    // 4. Floating video ads in a corner.
    floatingVideoAds();
    // 5. Bars stuck to the bottom asking about cookies or sign-ups.
    const bottom = document.elementFromPoint(vw / 2, vh - 30);
    const bar = bottom && fixedRoot(bottom);
    if (bar && isPopup(bar) && /cookie|consent|privacy|subscribe|newsletter|sign up|ad ?block/i.test(bar.innerText || "")) {
      const r = bar.getBoundingClientRect();
      if (r.width > vw * 0.5 && r.height < vh * 0.6) close(bar, "bar");
    }
  }

  /** Floating video players stuck in a corner (outstream video ads). */
  function floatingVideoAds() {
    const vw = innerWidth;
    const vh = innerHeight;
    const seen = new Set();
    for (const [x, y] of [[vw - 160, vh - 120], [vw - 160, 200], [160, vh - 120], [vw - 160, vh / 2]]) {
      const el = document.elementFromPoint(x, y);
      const root = el && !isOurs(el) && fixedRoot(el);
      if (!root || seen.has(root) || root.hasAttribute("data-cv-closed") || userOpened.has(root)) continue;
      seen.add(root);
      if (!visible(root) || !root.querySelector("video, iframe")) continue;
      const r = root.getBoundingClientRect();
      if (r.width * r.height > vw * vh * 0.45 || r.width > vw * 0.8) continue; // not a corner box
      if ((root.innerText || "").length > 300) continue;
      const adLike = /advert|sponsored|powered by|\bads?\b/i.test(root.innerText || "") || /\bad|vid|player|sticky|float/i.test(`${root.id} ${root.className}`);
      if (adLike || closeButton(root)) close(root, "video-ad");
    }
  }

  function schedule() {
    if (on && !timer) timer = setTimeout(check, 400);
  }

  function start() {
    if (on) return;
    on = true;
    addEventListener("pointerdown", markUser, true);
    addEventListener("keydown", markUser, true);
    observer = new MutationObserver(schedule);
    const go = () => {
      if (!on || !document.body) return;
      observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "open", "aria-hidden", "hidden"] });
      schedule();
      // Pop-ups shown on a timer after the page loads.
      for (const ms of [1000, 2500, 5000, 10000]) timers.push(setTimeout(schedule, ms));
    };
    if (document.body) go();
    else document.addEventListener("DOMContentLoaded", go, { once: true });
  }

  function stop() {
    on = false;
    if (observer) observer.disconnect();
    observer = null;
    clearTimeout(timer);
    timer = 0;
    timers.splice(0).forEach(clearTimeout);
    removeEventListener("pointerdown", markUser, true);
    removeEventListener("keydown", markUser, true);
    // Bring back what we hid.
    for (const el of document.querySelectorAll("[data-cv-closed]")) {
      el.removeAttribute("data-cv-closed");
      el.style.removeProperty("display");
    }
  }

  CV.popups = { start, stop, check, get closed() { return closed; }, onClose: null };
})();
