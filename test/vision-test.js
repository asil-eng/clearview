/*
 * The 2-minute vision test. It does not diagnose anything: it finds what is
 * comfortable for this person, on this screen, from where they sit, and turns
 * that into a ClearView profile.
 */
(function () {
  const CV = window.ClearView;
  const C = CV.color;
  const stepEl = document.getElementById("step");
  const progressEl = document.getElementById("progress");

  const WORDS = [
    "apple", "house", "train", "chair", "river", "plant", "bread", "cloud", "horse", "smile", "stone", "light",
    "water", "green", "table", "music", "phone", "sweet", "beach", "clock", "dream", "fruit", "glass", "heart",
    "juice", "lemon", "money", "ocean", "paper", "queen", "radio", "sheep", "tiger", "watch", "zebra", "candy"
  ];
  const SIZES = [8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 22, 24, 28, 32, 36, 40, 48, 56, 64, 72];
  const RATIOS = [12, 7, 4.5, 3, 2, 1.6, 1.3];
  const NUMBERS = [12, 15, 16, 26, 29, 35, 42, 45, 57, 73, 74, 97, 3, 5, 6, 8];
  const CONDITIONS = [
    ["glaucoma", "I have glaucoma or tunnel vision (I lose the sides of what I see)"],
    ["macular", "I have macular degeneration or a blind spot in the middle"],
    ["cataract", "I have cataracts (cloudy or blurry vision)"],
    ["glare", "Bright screens hurt my eyes or cause glare"],
    ["zoom", "I zoom in a lot or use a screen magnifier"],
    ["diabetic", "I have diabetic eye disease (patchy vision)"]
  ];
  const TOTAL = 6;

  const state = {
    minReadable: null,
    sizeMaxFailed: false,
    faintest: null,
    theme: null,
    colour: null,
    conditions: [],
    fontAdjust: 0,
    previous: CV.sanitizeProfile({})
  };

  chrome.storage.sync.get("profile").then(({ profile }) => (state.previous = CV.sanitizeProfile(profile)));

  /* ---------------- helpers ---------------- */

  function h(tag, attrs, children) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k === "style") Object.assign(n.style, v);
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const c of [].concat(children || [])) if (c != null && c !== false) n.append(c);
    return n;
  }

  function shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  let lastWord = "";
  function randomWord() {
    let w;
    do w = WORDS[Math.floor(Math.random() * WORDS.length)];
    while (w === lastWord);
    lastWord = w;
    return w;
  }

  function show(stepNo, nodes, focusSel) {
    progressEl.textContent = stepNo ? `Step ${stepNo} of ${TOTAL}` : "";
    stepEl.textContent = "";
    for (const n of [].concat(nodes)) if (n) stepEl.append(n);
    const f = stepEl.querySelector(focusSel || "h1");
    if (f) {
      if (f.localName === "h1") f.tabIndex = -1;
      f.focus();
    }
    window.scrollTo(0, 0);
  }

  function nav(onBack, nextBtn) {
    return h("div", { class: "nav" }, [
      onBack ? h("button", { class: "btn", type: "button", text: "◀ Back", onclick: onBack }) : h("span"),
      nextBtn || null
    ]);
  }

  /** Shows a word and asks which word it was. Calls done(true/false). */
  function wordQuestion({ stepNo, title, lead, wordStyle, onBack, done }) {
    const word = randomWord();
    const others = shuffle(WORDS.filter((w) => w !== word)).slice(0, 3);
    const options = shuffle([word, ...others]);
    show(stepNo, [
      h("h1", { text: title }),
      h("p", { class: "lead", text: lead }),
      h("div", { class: "stage", "aria-hidden": "true" }, [h("span", { class: "word", text: word, style: wordStyle })]),
      h("p", { text: "Which word do you see in the box?" }),
      h("div", { class: "choices" }, [
        ...options.map((o) => h("button", { class: "btn", type: "button", text: o, onclick: () => done(o === word) })),
        h("button", { class: "btn wide", type: "button", text: "I can't read it", onclick: () => done(false) })
      ]),
      nav(onBack)
    ]);
  }

  /* ---------------- 0. intro ---------------- */

  function intro() {
    CV.engine.remove();
    show(0, [
      h("h1", { text: "Your 2-minute vision test" }),
      h("p", { class: "lead", text: "A few quick questions. ClearView uses your answers to set up every website for your eyes." }),
      h("ul", {}, [
        h("li", { text: "Sit the way you normally sit at this screen." }),
        h("li", { text: "If you wear glasses for the computer, keep them on." }),
        h("li", { text: "Don't lean closer or squint. We want what is comfortable." })
      ]),
      h("p", { class: "note", text: "This is not a medical test. If your eyesight has changed, please see an eye doctor." }),
      h("div", { class: "nav" }, [h("span"), h("button", { class: "btn primary big", type: "button", text: "Start ▶", onclick: sizeStep })])
    ]);
  }

  /* ---------------- 1. text size ---------------- */

  function sizeStep() {
    let lo = 0;
    let hi = SIZES.length - 1;
    const ask = (i, cb) =>
      wordQuestion({
        stepNo: 1,
        title: "Text size",
        lead: "Read the word in the box without leaning in.",
        wordStyle: { fontSize: SIZES[i] + "px" },
        onBack: intro,
        done: cb
      });
    const confirm = (i) =>
      ask(i, (ok) => {
        if (ok || i >= SIZES.length - 1) {
          state.minReadable = SIZES[i];
          state.sizeMaxFailed = !ok;
          contrastStep();
        } else {
          confirm(i + 1);
        }
      });
    const next = () => {
      if (lo >= hi) return confirm(lo);
      const mid = Math.floor((lo + hi) / 2);
      ask(mid, (ok) => {
        if (ok) hi = mid;
        else lo = mid + 1;
        next();
      });
    };
    next();
  }

  /* ---------------- 2. contrast ---------------- */

  function testFontSize() {
    return Math.min(72, Math.max(22, Math.round((state.minReadable || 16) * 1.5)));
  }

  function contrastStep() {
    let i = 0;
    const ask = () =>
      wordQuestion({
        stepNo: 2,
        title: "Faint text",
        lead: "Now the words get lighter. Tell us the word while you can still read it.",
        wordStyle: { fontSize: testFontSize() + "px", color: C.toCss(C.greyForContrast(RATIOS[i])) },
        onBack: sizeStep,
        done: (ok) => {
          if (ok) {
            state.faintest = RATIOS[i];
            i++;
            if (i < RATIOS.length) ask();
            else themeStep();
          } else {
            if (i === 0) state.faintest = 21;
            themeStep();
          }
        }
      });
    ask();
  }

  /* ---------------- 3. colours ---------------- */

  function themeStep() {
    const choices = [
      ["original", "Keep website colours", { background: "#ffffff", color: "#222222" }],
      ["light", "Black on cream", { background: CV.THEMES.light.bg, color: CV.THEMES.light.fg }],
      ["dark", "Light on dark", { background: CV.THEMES.dark.bg, color: CV.THEMES.dark.fg }],
      ["warm-dark", "Soft dark (warm)", { background: CV.THEMES["warm-dark"].bg, color: CV.THEMES["warm-dark"].fg }],
      ["yellow-black", "Yellow on black", { background: CV.THEMES["yellow-black"].bg, color: CV.THEMES["yellow-black"].fg }]
    ];
    const nextBtn = h("button", { class: "btn primary big", type: "button", text: "Next ▶", disabled: !state.theme, onclick: colourStep });
    const buttons = choices.map(([key, name, style]) =>
      h(
        "button",
        {
          class: "sample",
          type: "button",
          "aria-pressed": String(state.theme === key),
          style: Object.assign({ fontSize: Math.min(36, testFontSize()) + "px" }, style),
          onclick: (e) => {
            state.theme = key;
            for (const b of buttons) b.setAttribute("aria-pressed", String(b === e.currentTarget));
            nextBtn.disabled = false;
          }
        },
        [h("strong", { text: name }), h("span", { text: "The quick brown fox jumps over the lazy dog." })]
      )
    );
    show(3, [
      h("h1", { text: "Which is easiest to read?" }),
      h("p", { class: "lead", text: "Pick the one that feels most comfortable. If bright white hurts, try a dark one." }),
      h("div", { class: "samples" }, buttons),
      nav(contrastStep, nextBtn)
    ]);
  }

  /* ---------------- 4. colour vision ---------------- */

  function colourStep() {
    const plates = ["control", "red-green", "red-green", "blue-yellow"];
    const pool = shuffle(NUMBERS);
    const answers = [];
    let i = 0;
    const ask = () => {
      const number = pool[i];
      const others = shuffle(NUMBERS.filter((n) => n !== number)).slice(0, 3);
      const options = shuffle([number, ...others]);
      const canvas = h("canvas", { class: "plate", role: "img", "aria-label": "A circle of coloured dots" });
      const answer = (ok) => {
        answers.push({ kind: plates[i], ok });
        i++;
        if (i < plates.length) ask();
        else finishColour(answers);
      };
      show(4, [
        h("h1", { text: `Colour check (${i + 1} of ${plates.length})` }),
        h("p", { class: "lead", text: "Is there a number hidden in the dots?" }),
        h("div", { class: "stage" }, [canvas]),
        h("div", { class: "choices" }, [
          ...options.map((n) => h("button", { class: "btn", type: "button", text: String(n), onclick: () => answer(n === number) })),
          h("button", { class: "btn wide", type: "button", text: "I don't see a number", onclick: () => answer(false) })
        ]),
        nav(themeStep)
      ]);
      CV.plates.drawPlate(canvas, number, plates[i]);
    };
    ask();
  }

  function finishColour(answers) {
    const control = answers.find((a) => a.kind === "control");
    const rgMissed = answers.filter((a) => a.kind === "red-green" && !a.ok).length;
    const byMissed = answers.some((a) => a.kind === "blue-yellow" && !a.ok);
    let type = "none";
    if (control && control.ok) {
      if (rgMissed >= 2 && byMissed) type = "complete";
      else if (rgMissed >= 1) type = "red-green";
      else if (byMissed) type = "blue-yellow";
    }
    state.colour = { type, reliable: Boolean(control && control.ok), rgMissed, byMissed };
    conditionsStep();
  }

  /* ---------------- 5. what we can't test ---------------- */

  function conditionsStep() {
    const boxes = CONDITIONS.map(([key, text]) =>
      h("label", {}, [h("input", { type: "checkbox", value: key, checked: state.conditions.includes(key) }), h("span", { text })])
    );
    const next = () => {
      state.conditions = boxes.map((l) => l.querySelector("input")).filter((i) => i.checked).map((i) => i.value);
      previewStep();
    };
    show(5, [
      h("h1", { text: "Anything else we should know?" }),
      h("p", { class: "lead", text: "Tick any that apply. If none do, or you're not sure, just press Next." }),
      h("div", { class: "checks" }, boxes),
      nav(colourStep, h("button", { class: "btn primary big", type: "button", text: "Next ▶", onclick: next }))
    ]);
  }

  /* ---------------- 6. preview ---------------- */

  function buildProfile() {
    const min = state.minReadable || 16;
    const fontSize = Math.max(16, Math.min(48, Math.round(min * 1.5) + state.fontAdjust));
    const faint = state.faintest || 21;
    const cond = state.conditions;
    const big = fontSize >= 24;
    const zoom = cond.includes("zoom");
    const tunnel = cond.includes("glaucoma");
    const central = cond.includes("macular");
    let theme = state.theme || "original";
    if (faint > 4.5 && theme === "original") theme = "light";
    return CV.sanitizeProfile({
      enabled: true,
      source: "test",
      presets: [],
      label: "Your vision test result",
      fontSize,
      lineHeight: big ? 1.6 : 1.5,
      letterSpacing: big ? 0.03 : 0.02,
      wordSpacing: big ? 0.08 : 0.05,
      readableFont: true,
      boldText: faint > 4.5 || fontSize >= 30,
      maxLineWidth: true,
      theme,
      contrastTarget: faint <= 2 ? 4.5 : 7,
      underlineLinks: true,
      focusRing: true,
      bigTargets: true,
      bigCursor: big || zoom,
      hideClutter: true,
      unpinSticky: zoom || tunnel || fontSize >= 28,
      reduceMotion: true,
      enlargeImages: true,
      offscreenAlerts: zoom || tunnel || central || big,
      showLauncher: state.previous.showLauncher,
      colorBlind: (state.colour && state.colour.type) || "none",
      recolorText: Boolean(state.colour && /^(red-green|blue-yellow)$/.test(state.colour.type)),
      recolorImages: Boolean(state.colour && /^(red-green|blue-yellow)$/.test(state.colour.type)),
      colorCues: Boolean(state.colour && state.colour.type !== "none"),
      lens: central,
      crosshair: central,
      speakAlerts: central,
      focusColumn: tunnel ? 45 : central ? 40 : 0,
      alertMode: tunnel ? "outside-view" : "offscreen",
      viewRadius: tunnel ? 300 : 0,
      dimImages: cond.includes("glare") || cond.includes("cataract") ? 0.15 : 0,
      warmth: cond.includes("glare") ? 0.3 : 0,
      conditions: cond
    });
  }

  function previewStep() {
    const profile = buildProfile();
    CV.engine.apply(profile);
    const adjust = (d) => {
      const next = Math.max(16, Math.min(48, profile.fontSize + d));
      state.fontAdjust += next - profile.fontSize;
      previewStep();
    };
    show(
      6,
      [
        h("h1", { text: "This is how websites will look" }),
        h("p", { class: "lead", text: "Is this comfortable? Make the text bigger or smaller until it feels right." }),
        h("div", { class: "row" }, [
          h("button", { class: "btn big", type: "button", text: "A− Smaller", onclick: () => adjust(-2) }),
          h("button", { class: "btn big", type: "button", text: "A+ Bigger", onclick: () => adjust(2) })
        ]),
        h("article", { class: "preview" }, [
          h("h2", { text: "Train times change this weekend" }),
          h("p", { text: "Trains between the city centre and the airport will run every 20 minutes on Saturday and Sunday because of track work." }),
          h("p", { class: "grey", text: "Faint grey text like this is made easier to read." }),
          h("p", { class: "small", text: "Small print like this is made bigger." }),
          h("p", {}, [h("a", { href: "#", text: "See the new timetable" }), " or ", h("button", { class: "btn", type: "button", text: "Plan a journey" })])
        ]),
        nav(conditionsStep, h("button", { class: "btn primary big", type: "button", text: "Looks good, save it ✓", onclick: () => save(buildProfile()) }))
      ],
      ".lead"
    );
  }

  /* ---------------- done ---------------- */

  async function save(profile) {
    await chrome.storage.sync.set({ profile });
    const colourText = !state.colour.reliable
      ? "Colour check: we couldn't tell (the first plate was missed). You can take the test again later."
      : state.colour.type === "none"
        ? "Colour check: no colour problems found."
        : `Colour check: possible ${state.colour.type === "complete" ? "difficulty with most colours" : state.colour.type + " colour blindness"}. ` +
          "ClearView will also fix colours and add ✔ ✖ symbols where colour carries meaning.";
    const items = [
      state.sizeMaxFailed
        ? "Text size: even the largest test text was hard to read. Websites will use the largest size. A screen magnifier may help too."
        : `Text size: the smallest you could read was ${state.minReadable}px. Websites will use at least ${profile.fontSize}px.`,
      (state.faintest || 21) > 4.5
        ? "Contrast: you need strong contrast, so pages use high-contrast colours."
        : (state.faintest || 21) > 2
          ? "Contrast: faint text will be made darker."
          : "Contrast: you read faint text well. Only very faint text will be fixed.",
      `Colours: ${CV.THEMES[profile.theme].name}.`,
      colourText,
      profile.offscreenAlerts ? "Messages that pop up off screen will be brought to you." : null
    ].filter(Boolean);
    show(0, [
      h("h1", { text: "All set!" }),
      h("p", { class: "lead", text: "Your setup is saved. Every website you open will now use it." }),
      h("ul", { class: "summary" }, items.map((t) => h("li", { text: t }))),
      h("p", { class: "note", text: "Change it any time with the ClearView button in your toolbar." }),
      h("div", { class: "nav" }, [
        h("button", { class: "btn", type: "button", text: "Take the test again", onclick: () => { state.fontAdjust = 0; intro(); } }),
        h("button", {
          class: "btn primary big",
          type: "button",
          text: "Close this tab",
          onclick: async () => {
            const tab = await chrome.tabs.getCurrent();
            if (tab) chrome.tabs.remove(tab.id);
            else window.close();
          }
        })
      ])
    ]);
  }

  intro();
})();
