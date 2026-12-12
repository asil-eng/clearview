/*
 * ClearView profile: the single description of how pages should be redesigned.
 * The vision test, the presets and the AI "tell us what you need" box all
 * produce one of these. The engine only ever reads a profile.
 *
 * Loaded in content scripts, extension pages and the service worker, so it
 * must not touch window or the DOM.
 */
(function (root) {
  const CV = (root.ClearView = root.ClearView || {});

  const DEFAULT_PROFILE = Object.freeze({
    version: 1,
    enabled: true,
    source: "none", // none | preset | test | custom
    presets: [], // [{ id: "low-vision", level: "mild" }]
    label: "", // human-readable name of the current setup

    // Text
    fontSize: 0, // minimum body text size in px; 0 = leave the site alone
    lineHeight: 0, // 0 = leave alone
    letterSpacing: 0, // em
    wordSpacing: 0, // em
    readableFont: false,
    boldText: false,
    maxLineWidth: false,
    focusColumn: 0, // width in characters for short lines and Focus view (0 = 70 / 60)

    // Colour and contrast
    theme: "original", // original | light | dark | warm-dark | yellow-black | black-yellow | custom
    customBg: "", // page colour for theme "custom" (#rrggbb)
    customFg: "", // text colour for theme "custom" (#rrggbb)
    contrastTarget: 0, // 0 = off, 4.5 or 7 (WCAG ratios)

    // Light sensitivity
    dimImages: 0, // 0-0.6: how much darker pictures and videos get
    warmth: 0, // 0-1: how much blue light is taken out (warm tint)

    // Easier to use
    underlineLinks: false,
    focusRing: false,
    bigTargets: false,
    bigCursor: false,
    hideClutter: false,
    blockAds: true, // block ad networks and hide ad boxes whenever ClearView is on
    closePopups: true, // close cookie banners, sign-up boxes and other pop-ups
    unpinSticky: false,
    reduceMotion: false,
    enlargeImages: false,

    // Never miss a message
    offscreenAlerts: false,
    alertMode: "offscreen", // offscreen | outside-view | all
    viewRadius: 0, // px around the pointer counted as "in view" (outside-view mode)
    speakAlerts: false,

    // Central vision loss
    lens: false, // side magnifier next to the pointer
    lensSide: "above", // above | below | left | right
    crosshair: false, // long lines through the pointer
    hoverSpeak: false, // rest the pointer on a sentence to hear it
    speechRate: 1, // 0.5-2 for Read aloud

    // Panel
    showLauncher: true,

    // Colour blindness
    colorBlind: "none", // none | red-green (green-weak) | red-weak | blue-yellow | complete
    cvdStrength: 1.5, // 0.5-3: how strongly pictures are colour-corrected
    recolorText: false, // shift confusable colours in text, buttons, borders
    recolorImages: false, // colour-correction filter on pictures and charts
    colorCues: false, // add ✔ ✖ ▲ ▼ where colour alone carries meaning

    conditions: [] // self-reported, e.g. ["glaucoma", "glare"]
  });

  const THEMES = Object.freeze({
    original: { name: "Website colours" },
    light: {
      name: "Black on cream",
      bg: "#fffdf5",
      fg: "#000000",
      link: "#0034c4",
      visited: "#5a1a8f",
      border: "#1a1a1a",
      inputBg: "#ffffff",
      mark: "#ffe08a"
    },
    dark: {
      name: "Light on dark",
      bg: "#121212",
      fg: "#f2f2f2",
      link: "#9cc4ff",
      visited: "#d6a8ff",
      border: "#c8c8c8",
      inputBg: "#1e1e1e",
      mark: "#5c4a00"
    },
    "warm-dark": {
      name: "Soft dark (warm)",
      bg: "#1d1b18",
      fg: "#e9dfcf",
      link: "#f2bd6b",
      visited: "#d9a3e0",
      border: "#8a7f70",
      inputBg: "#2a2723",
      mark: "#5a4410"
    },
    "yellow-black": {
      name: "Yellow on black",
      bg: "#000000",
      fg: "#ffe94d",
      link: "#7fd8ff",
      visited: "#e3b0ff",
      border: "#ffe94d",
      inputBg: "#111111",
      mark: "#3d3d00"
    },
    "black-yellow": {
      name: "Black on yellow",
      bg: "#ffeb3b",
      fg: "#000000",
      link: "#002a9e",
      visited: "#5a1a8f",
      border: "#000000",
      inputBg: "#fff59d",
      mark: "#ffffff"
    },
    custom: { name: "My own colours" }
  });

  const HEX = /^#[0-9a-f]{6}$/i;
  function hexLum(h) {
    const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function hexMix(a, b, t) {
    const out = [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t));
    return "#" + out.map((v) => v.toString(16).padStart(2, "0")).join("");
  }
  /** The colours a profile's theme uses (builds "custom" from the user's two colours). */
  function themeOf(p) {
    if (!p || p.theme !== "custom") return THEMES[p && p.theme] || THEMES.original;
    const bg = HEX.test(p.customBg) ? p.customBg : "#ffffff";
    const fg = HEX.test(p.customFg) ? p.customFg : hexLum(bg) > 0.4 ? "#000000" : "#ffffff";
    const dark = hexLum(bg) < 0.25;
    return {
      name: THEMES.custom.name,
      bg,
      fg,
      link: dark ? "#9cd8ff" : hexLum(bg) > 0.5 ? "#0029a3" : fg,
      visited: dark ? "#e3b0ff" : "#5a1a8f",
      border: fg,
      inputBg: hexMix(bg, dark ? "#ffffff" : "#000000", 0.08),
      mark: hexMix(bg, fg, 0.25),
      dark
    };
  }

  const ENUMS = {
    source: ["none", "preset", "test", "custom"],
    theme: Object.keys(THEMES),
    alertMode: ["offscreen", "outside-view", "all"],
    lensSide: ["above", "below", "left", "right"],
    colorBlind: ["none", "red-green", "red-weak", "blue-yellow", "complete"]
  };

  const RANGES = {
    fontSize: [0, 0, 14, 48], // [off value, unused, min, max]
    lineHeight: [0, 0, 1.2, 2.4],
    letterSpacing: [0, 0, 0, 0.15],
    wordSpacing: [0, 0, 0, 0.4],
    dimImages: [0, 0, 0, 0.6],
    warmth: [0, 0, 0, 1],
    cvdStrength: [1.5, 0, 0.5, 3],
    focusColumn: [0, 0, 30, 90],
    viewRadius: [0, 0, 120, 800],
    speechRate: [1, 0, 0.5, 2]
  };

  const CONDITIONS = [
    "glaucoma", // tunnel vision
    "macular", // central blind spot
    "cataract", // blur, glare
    "glare", // light sensitivity
    "zoom", // uses screen zoom or a magnifier
    "diabetic"
  ];

  function clampNumber(value, key) {
    const n = Number(value);
    const [off, , min, max] = RANGES[key];
    if (!Number.isFinite(n) || n <= 0) return off;
    const v = Math.min(max, Math.max(min, Math.round(n * 100) / 100));
    return key === "focusColumn" || key === "viewRadius" ? Math.round(v) : v;
  }

  /** Returns a complete, safe profile. Unknown keys are dropped. */
  function sanitize(input) {
    const src = input && typeof input === "object" ? input : {};
    const out = {};
    for (const key of Object.keys(DEFAULT_PROFILE)) {
      const def = DEFAULT_PROFILE[key];
      const val = src[key];
      if (val === undefined) {
        out[key] = Array.isArray(def) ? def.slice() : def;
      } else if (key in RANGES) {
        out[key] = clampNumber(val, key);
      } else if (key in ENUMS) {
        out[key] = ENUMS[key].includes(val) ? val : def;
      } else if (key === "contrastTarget") {
        const n = Number(val);
        out[key] = n >= 6 ? 7 : n > 0 ? 4.5 : 0;
      } else if (key === "presets") {
        out[key] = Array.isArray(val)
          ? val
              .filter((p) => p && typeof p.id === "string")
              .map((p) => ({ id: p.id, level: typeof p.level === "string" ? p.level : "" }))
          : [];
      } else if (key === "conditions") {
        out[key] = Array.isArray(val) ? val.filter((c) => CONDITIONS.includes(c)) : [];
      } else if (key === "customBg" || key === "customFg") {
        const v = String(val).trim().toLowerCase();
        out[key] = HEX.test(v) ? v : /^#[0-9a-f]{3}$/.test(v) ? "#" + v.slice(1).replace(/./g, "$&$&") : "";
      } else if (key === "label") {
        out[key] = String(val).slice(0, 80);
      } else if (key === "version") {
        out[key] = 1;
      } else if (typeof def === "boolean") {
        out[key] = Boolean(val);
      } else {
        out[key] = def;
      }
    }
    return out;
  }

  /** Applies a partial change (e.g. from the AI or a button) to a profile. */
  function applyChanges(profile, changes) {
    return sanitize(Object.assign({}, profile, changes || {}));
  }

  /** Does this profile change anything on the page? */
  function isActive(p) {
    return (
      p.enabled &&
      (p.fontSize > 0 ||
        p.lineHeight > 0 ||
        p.letterSpacing > 0 ||
        p.wordSpacing > 0 ||
        p.readableFont ||
        p.boldText ||
        p.maxLineWidth ||
        p.theme !== "original" ||
        p.contrastTarget > 0 ||
        p.underlineLinks ||
        p.focusRing ||
        p.bigTargets ||
        p.bigCursor ||
        p.hideClutter ||
        p.blockAds ||
        p.closePopups ||
        p.unpinSticky ||
        p.reduceMotion ||
        p.enlargeImages ||
        p.offscreenAlerts ||
        p.colorCues ||
        p.dimImages > 0 ||
        p.lens ||
        p.crosshair ||
        p.hoverSpeak ||
        p.warmth > 0 ||
        (p.colorBlind !== "none" && p.colorBlind !== "complete" && (p.recolorText || p.recolorImages)))
    );
  }

  CV.DEFAULT_PROFILE = DEFAULT_PROFILE;
  CV.THEMES = THEMES;
  CV.CONDITIONS = CONDITIONS;
  CV.sanitizeProfile = sanitize;
  CV.applyChanges = applyChanges;
  CV.isProfileActive = isActive;
  /** Dark themes: ClearView's own panel and pages go dark too. */
  CV.themeOf = themeOf;
  CV.isDarkTheme = (p) =>
    Boolean(p && p.enabled && (["dark", "warm-dark", "yellow-black"].includes(p.theme) || (p.theme === "custom" && themeOf(p).dark)));
  /** How much to zoom the page for a profile's text size (16px = no zoom). */
  CV.zoomFor = (p) => (p && p.enabled && p.fontSize ? Math.min(1.75, Math.max(1, Math.round((p.fontSize / 16) * 100) / 100)) : 1);
})(typeof globalThis !== "undefined" ? globalThis : self);
