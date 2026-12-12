/*
 * Read aloud with highlighting: reads a block of text paragraph by paragraph
 * with the browser's built-in voices, highlighting the paragraph and (when
 * the voice reports it) each word as it is spoken.
 */
(function () {
  const CV = (window.ClearView = window.ClearView || {});
  const BLOCKS = "h1, h2, h3, h4, h5, h6, p, li, blockquote, pre, td, th, figcaption, dt, dd";
  const canHighlight = typeof Highlight !== "undefined" && typeof CSS !== "undefined" && CSS.highlights;

  let queue = [];
  let index = 0;
  let active = false;
  let token = 0;
  let rate = 1;
  let current = null;
  const listeners = new Set();

  function emit() {
    for (const fn of listeners) fn({ active, paused: speechSynthesis.paused });
  }

  function blocksOf(container) {
    const list = Array.from(container.querySelectorAll(BLOCKS)).filter(
      (b) => b.textContent.trim().length > 1 && !b.querySelector(BLOCKS)
    );
    return list.length ? list : [container];
  }

  function mapText(block) {
    const nodes = [];
    let text = "";
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      nodes.push({ node: n, start: text.length });
      text += n.nodeValue;
    }
    return { text, nodes };
  }

  function rangeAt(map, start, length) {
    const end = start + length;
    let sNode = null, sOff = 0, eNode = null, eOff = 0;
    for (const { node, start: at } of map.nodes) {
      const len = node.nodeValue.length;
      if (!sNode && start < at + len) {
        sNode = node;
        sOff = start - at;
      }
      if (sNode && end <= at + len) {
        eNode = node;
        eOff = end - at;
        break;
      }
    }
    if (!sNode || !eNode) return null;
    const r = document.createRange();
    r.setStart(sNode, Math.max(0, sOff));
    r.setEnd(eNode, Math.max(0, eOff));
    return r;
  }

  function clearMarks() {
    if (canHighlight) CSS.highlights.delete("cv-word");
    if (current) current.classList.remove("cv-reading");
    current = null;
  }

  function speakNext() {
    if (!active) return;
    if (index >= queue.length) return stop();
    const block = queue[index];
    if (current) current.classList.remove("cv-reading");
    current = block;
    block.classList.add("cv-reading");
    block.scrollIntoView({ block: "center", behavior: "smooth" });
    const map = mapText(block);
    const my = ++token;
    const u = new SpeechSynthesisUtterance(map.text);
    u.rate = rate;
    u.lang = document.documentElement.lang || navigator.language || "en-US";
    u.onboundary = (e) => {
      if (my !== token || e.name !== "word" || !canHighlight) return;
      const len = e.charLength || ((map.text.slice(e.charIndex).match(/^\S+/) || [""])[0].length);
      const r = rangeAt(map, e.charIndex, len);
      if (r) CSS.highlights.set("cv-word", new Highlight(r));
    };
    const next = () => {
      if (my !== token || !active) return;
      index++;
      speakNext();
    };
    u.onend = next;
    u.onerror = (e) => {
      if (e.error !== "interrupted" && e.error !== "canceled") next();
    };
    speechSynthesis.speak(u);
  }

  /** Reads `container`, starting at `from` (a paragraph inside it) if given. */
  function start(container, from) {
    stop();
    queue = blocksOf(container);
    index = 0;
    if (from) {
      const i = queue.findIndex((b) => b === from || b.contains(from) || from.contains(b));
      if (i >= 0) index = i;
    }
    active = true;
    speechSynthesis.cancel();
    speakNext();
    emit();
  }

  function stop() {
    active = false;
    token++;
    speechSynthesis.cancel();
    clearMarks();
    emit();
  }

  function togglePause() {
    if (!active) return;
    if (speechSynthesis.paused) speechSynthesis.resume();
    else speechSynthesis.pause();
    setTimeout(emit, 50);
  }

  /** Changes the speed; the current paragraph restarts at the new speed. */
  function setRate(r) {
    rate = Math.max(0.5, Math.min(2, r));
    if (active) {
      token++;
      speechSynthesis.cancel();
      setTimeout(speakNext, 60);
    }
    return rate;
  }

  /** Speaks one short piece of text (alerts, hover reading). */
  function say(text) {
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = rate;
      u.lang = document.documentElement.lang || navigator.language || "en-US";
      speechSynthesis.speak(u);
    } catch (e) {}
  }

  CV.speech = {
    start,
    stop,
    togglePause,
    setRate,
    say,
    get rate() {
      return rate;
    },
    get active() {
      return active;
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    BLOCKS
  };
})();
