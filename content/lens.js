/*
 * Pointer aids for central vision loss (a blind spot in the middle):
 *  - Side magnifier: the words under the pointer, very large, in a box placed
 *    ABOVE / BELOW / LEFT / RIGHT of the pointer, not under it, where the
 *    blind spot would hide them.
 *  - Crosshair: long lines across the screen through the pointer, so it can
 *    be found with side vision when the pointer itself is in the blind spot.
 *  - Read on hover: rest the pointer on a sentence and it is read aloud.
 */
(function () {
  const CV = (window.ClearView = window.ClearView || {});
  const GAP = 34; // space left around the pointer itself
  const DISTANCE = 150; // how far the magnifier sits from the pointer
  const WORDS_AROUND = 5;

  let profile = null;
  let lensOn = false;
  let tempOff = false;
  let box = null;
  let lines = null;
  let x = -1;
  let y = -1;
  let raf = 0;
  let dwellTimer = 0;
  let lastSpoken = "";

  function ensure() {
    const h = CV.ui.h;
    const root = CV.ui.root;
    if (!box) {
      box = h("div", { class: "lens", hidden: true, "aria-hidden": "true" });
      root.append(box);
    }
    if (!lines) {
      lines = ["l", "r", "t", "b"].map((s) => h("div", { class: `xh xh-${s}`, hidden: true }));
      root.append(...lines);
    }
  }

  /** Text block under the point, the word there, and some words around it. */
  function wordsAt(px, py) {
    const r = document.caretRangeFromPoint && document.caretRangeFromPoint(px, py);
    if (!r || r.startContainer.nodeType !== 3) return null;
    const node = r.startContainer;
    const el = node.parentElement;
    if (!el || CV.ui.isOurs(el) || el.closest("clearview-ui, input, textarea, [contenteditable='true']")) return null;
    const text = node.nodeValue;
    let s = r.startOffset;
    let e = r.startOffset;
    while (s > 0 && /\S/.test(text[s - 1])) s--;
    while (e < text.length && /\S/.test(text[e])) e++;
    if (s === e) return null;
    // Only when the pointer is really on the word (not in empty space nearby).
    const wr = document.createRange();
    wr.setStart(node, s);
    wr.setEnd(node, e);
    const rect = wr.getBoundingClientRect();
    if (px < rect.left - 6 || px > rect.right + 6 || py < rect.top - 6 || py > rect.bottom + 6) return null;

    const block = el.closest(CV.speech.BLOCKS + ", div, section, article, span, a, label, button") || el;
    const full = block.textContent.replace(/\s+/g, " ").trim();
    const before = text.slice(0, s).trim().split(/\s+/).filter(Boolean);
    const after = text.slice(e).trim().split(/\s+/).filter(Boolean);
    const word = text.slice(s, e);
    // The sentence the word is in (for reading aloud).
    const pos = full.indexOf((before.slice(-2).join(" ") + " " + word).trim());
    const at = pos >= 0 ? pos : full.indexOf(word);
    let sStart = full.lastIndexOf(". ", at);
    sStart = sStart < 0 ? 0 : sStart + 2;
    let sEnd = full.indexOf(". ", at);
    sEnd = sEnd < 0 ? full.length : sEnd + 1;
    return {
      before: before.slice(-WORDS_AROUND).join(" "),
      word,
      after: after.slice(0, WORDS_AROUND).join(" "),
      sentence: full.slice(sStart, sEnd).slice(0, 400)
    };
  }

  function placeBox() {
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const d = Math.min(DISTANCE, Math.max(GAP + 20, (vh - h) / 4));
    // Preferred side first; if it doesn't fit, the opposite side. Never on
    // top of the pointer, which is where the blind spot is.
    const opposite = { above: "below", below: "above", left: "right", right: "left" };
    const fits = {
      above: y - d - h >= 4,
      below: y + d + h <= vh - 4,
      left: x - d - w >= 4,
      right: x + d + w <= vw - 4
    };
    let side = profile.lensSide;
    if (!fits[side]) side = fits[opposite[side]] ? opposite[side] : ["above", "below", "left", "right"].find((s) => fits[s]) || side;
    let left = x - w / 2;
    let top = side === "above" ? y - d - h : y + d;
    if (side === "left" || side === "right") {
      left = side === "left" ? x - d - w : x + d;
      top = y - h / 2;
    }
    left = Math.max(4, Math.min(left, vw - w - 4));
    top = Math.max(4, Math.min(top, vh - h - 4));
    box.style.left = left + "px";
    box.style.top = top + "px";
  }

  function update() {
    raf = 0;
    if (!profile) return;
    if (profile.crosshair) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const [l, r, t, b] = lines;
      for (const ln of lines) ln.hidden = false;
      Object.assign(l.style, { left: "0px", top: y - 2 + "px", width: Math.max(0, x - GAP) + "px", height: "4px" });
      Object.assign(r.style, { left: x + GAP + "px", top: y - 2 + "px", width: Math.max(0, vw - x - GAP) + "px", height: "4px" });
      Object.assign(t.style, { left: x - 2 + "px", top: "0px", width: "4px", height: Math.max(0, y - GAP) + "px" });
      Object.assign(b.style, { left: x - 2 + "px", top: y + GAP + "px", width: "4px", height: Math.max(0, vh - y - GAP) + "px" });
    }
    const wantWords = (lensOn && !tempOff) || profile.hoverSpeak;
    const found = wantWords ? wordsAt(x, y) : null;
    if (lensOn && !tempOff && found) {
      box.textContent = "";
      const h = CV.ui.h;
      box.append(
        found.before ? h("span", { text: found.before + " " }) : null,
        h("mark", { text: found.word }),
        found.after ? h("span", { text: " " + found.after }) : null
      );
      // The page may already be zoomed; size in on-screen terms.
      box.style.fontSize = Math.round(Math.max(32, (profile.fontSize || 20) * 1.6) / CV.zoomFor(profile)) + "px";
      box.hidden = false;
      placeBox();
    } else if (box) {
      box.hidden = true;
    }
    if (profile.hoverSpeak) {
      clearTimeout(dwellTimer);
      if (found && found.sentence !== lastSpoken) {
        dwellTimer = setTimeout(() => {
          if (CV.speech.active) return; // don't talk over Read aloud
          lastSpoken = found.sentence;
          CV.speech.say(found.sentence);
        }, 900);
      }
    }
  }

  function onMove(e) {
    x = e.clientX;
    y = e.clientY;
    if (!raf) raf = requestAnimationFrame(update);
  }

  function onLeave() {
    if (box) box.hidden = true;
    if (lines) for (const ln of lines) ln.hidden = true;
  }

  function onScroll() {
    if (!raf && x >= 0) raf = requestAnimationFrame(update);
  }

  function onKey(e) {
    if (e.altKey && e.shiftKey && (e.code === "KeyL" || e.key === "L") && lensOn) {
      e.preventDefault();
      tempOff = !tempOff;
      if (tempOff && box) box.hidden = true;
    }
  }

  function start(p) {
    stop();
    if (!p.lens && !p.crosshair && !p.hoverSpeak) return;
    profile = p;
    lensOn = p.lens;
    tempOff = false;
    ensure();
    window.addEventListener("mousemove", onMove, { passive: true, capture: true });
    document.documentElement.addEventListener("mouseleave", onLeave);
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    window.addEventListener("keydown", onKey, true);
  }

  function stop() {
    profile = null;
    window.removeEventListener("mousemove", onMove, true);
    document.documentElement.removeEventListener("mouseleave", onLeave);
    window.removeEventListener("scroll", onScroll, true);
    window.removeEventListener("keydown", onKey, true);
    clearTimeout(dwellTimer);
    onLeave();
  }

  CV.lens = { start, stop };
})();
