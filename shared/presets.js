/*
 * Preset setups for common vision conditions.
 * Each preset is a ready-made profile. Presets are built and checked one at
 * a time; `built: false` ones show as "Coming soon".
 */
(function (root) {
  const CV = (root.ClearView = root.ClearView || {});

  const PRESETS = [
    {
      id: "low-vision",
      name: "Low Vision",
      emoji: "🔍",
      who: "Blurry or weak eyesight, cataracts, needing reading glasses",
      built: true,
      defaultLevel: "mild",
      levels: {
        mild: {
          name: "Mild",
          about: "Bigger, clearer text with stronger contrast. Website colours are kept.",
          settings: {
            fontSize: 20,
            lineHeight: 1.5,
            letterSpacing: 0.02,
            wordSpacing: 0.05,
            readableFont: true,
            boldText: false,
            maxLineWidth: true,
            theme: "original",
            contrastTarget: 7,
            underlineLinks: true,
            focusRing: true,
            bigTargets: true,
            bigCursor: false,
            hideClutter: true,
            unpinSticky: false,
            reduceMotion: true,
            enlargeImages: true,
            offscreenAlerts: true,
            alertMode: "offscreen",
            speakAlerts: false
          }
        },
        strong: {
          name: "Strong",
          about: "Large bold text, black on cream, big pointer, and headers that don't block the screen.",
          settings: {
            fontSize: 26,
            lineHeight: 1.6,
            letterSpacing: 0.03,
            wordSpacing: 0.08,
            readableFont: true,
            boldText: true,
            maxLineWidth: true,
            theme: "light",
            contrastTarget: 7,
            underlineLinks: true,
            focusRing: true,
            bigTargets: true,
            bigCursor: true,
            hideClutter: true,
            unpinSticky: true,
            reduceMotion: true,
            enlargeImages: true,
            offscreenAlerts: true,
            alertMode: "offscreen",
            speakAlerts: false
          }
        }
      }
    },
    {
      id: "colour-blind",
      name: "Colour Blind",
      emoji: "🎨",
      who: "Red-green (green-weak or red-weak) or blue-yellow colour blindness",
      built: true,
      defaultLevel: "red-green",
      levels: {
        "red-green": {
          name: "Green-weak",
          about: "Red-green colour blindness, the most common kind (not sure which you have? start here). Greens turn blue so they stand apart from reds, pictures are colour-corrected, and ✔ ✖ symbols are added where colour carries meaning. Use Colour boost in the panel to make the correction stronger.",
          settings: {
            fontSize: 0,
            readableFont: false,
            theme: "original",
            contrastTarget: 4.5,
            underlineLinks: true,
            focusRing: true,
            colorCues: true,
            colorBlind: "red-green",
            cvdStrength: 1.5,
            recolorText: true,
            recolorImages: true
          }
        },
        "red-weak": {
          name: "Red-weak",
          about: "Red-green colour blindness where reds look dark or muddy. Reds are made brighter, greens turn blue, pictures are colour-corrected, and ✔ ✖ symbols are added.",
          settings: {
            fontSize: 0,
            readableFont: false,
            theme: "original",
            contrastTarget: 4.5,
            underlineLinks: true,
            focusRing: true,
            colorCues: true,
            colorBlind: "red-weak",
            cvdStrength: 1.5,
            recolorText: true,
            recolorImages: true
          }
        },
        "blue-yellow": {
          name: "Blue-Yellow",
          about: "Yellows turn orange-red and blues get deeper, pictures and charts are colour-corrected, and ✔ ✖ symbols are added where colour carries meaning.",
          settings: {
            fontSize: 0,
            readableFont: false,
            theme: "original",
            contrastTarget: 4.5,
            underlineLinks: true,
            focusRing: true,
            colorCues: true,
            colorBlind: "blue-yellow",
            recolorText: true,
            recolorImages: true
          }
        },
        complete: {
          name: "No colour",
          about: "For seeing little or no colour. Stronger contrast, underlined links, and symbols wherever colour carries meaning.",
          settings: {
            fontSize: 0,
            readableFont: false,
            theme: "original",
            contrastTarget: 7,
            underlineLinks: true,
            focusRing: true,
            colorCues: true,
            colorBlind: "complete",
            recolorText: false,
            recolorImages: false
          }
        }
      }
    },
    {
      id: "light-sensitivity",
      name: "Light Sensitivity",
      emoji: "🌙",
      who: "Glare, migraines, eye strain, bright screens hurt",
      built: true,
      defaultLevel: "mild",
      levels: {
        mild: {
          name: "Mild",
          about: "Soft warm dark mode, slightly dimmer pictures, less blue light, and no flashing animations.",
          settings: {
            theme: "warm-dark",
            dimImages: 0.15,
            warmth: 0.3,
            reduceMotion: true,
            hideClutter: true,
            focusRing: true,
            underlineLinks: false,
            contrastTarget: 0
          }
        },
        strong: {
          name: "Strong",
          about: "Darker and warmer: pictures dimmed more, much less blue light, no animations or autoplaying video, ads hidden.",
          settings: {
            theme: "warm-dark",
            dimImages: 0.3,
            warmth: 0.6,
            reduceMotion: true,
            hideClutter: true,
            focusRing: true,
            underlineLinks: true,
            contrastTarget: 0
          }
        }
      }
    },
    {
      id: "tunnel-vision",
      name: "Tunnel Vision",
      emoji: "🎯",
      who: "Glaucoma, retinitis pigmentosa, losing side vision",
      built: true,
      defaultLevel: "mild",
      levels: {
        mild: {
          name: "Mild",
          about: "Shorter lines, nothing sticking to the edges, a big pointer, and messages that pop up away from where you're looking are brought to you. Use 📖 Focus view (Alt+Shift+R) to read any article in one narrow centre column.",
          settings: {
            maxLineWidth: true,
            focusColumn: 50,
            unpinSticky: true,
            hideClutter: true,
            reduceMotion: true,
            bigCursor: true,
            focusRing: true,
            underlineLinks: true,
            offscreenAlerts: true,
            alertMode: "outside-view",
            viewRadius: 350,
            speakAlerts: false
          }
        },
        strong: {
          name: "Strong",
          about: "For a very small field of view: very short lines, a narrower Focus view column, alerts for anything outside a small circle around your pointer, read aloud.",
          settings: {
            maxLineWidth: true,
            focusColumn: 38,
            unpinSticky: true,
            hideClutter: true,
            reduceMotion: true,
            bigCursor: true,
            focusRing: true,
            underlineLinks: true,
            offscreenAlerts: true,
            alertMode: "outside-view",
            viewRadius: 220,
            speakAlerts: true
          }
        }
      }
    },
    {
      id: "central-loss",
      name: "Central Vision Loss",
      emoji: "⭕",
      who: "Macular degeneration, a blind spot in the middle",
      built: true,
      defaultLevel: "mild",
      levels: {
        mild: {
          name: "Mild",
          about: "Large clear text, a magnifier that shows the words under your pointer above it (not under it, where the blind spot is), crosshair lines to find the pointer, and messages read aloud. 🔊 Read this page: Alt+Shift+S.",
          settings: {
            fontSize: 28,
            lineHeight: 1.6,
            letterSpacing: 0.04,
            wordSpacing: 0.1,
            readableFont: true,
            theme: "light",
            contrastTarget: 7,
            underlineLinks: true,
            focusRing: true,
            bigTargets: true,
            bigCursor: true,
            hideClutter: true,
            unpinSticky: true,
            reduceMotion: true,
            enlargeImages: true,
            offscreenAlerts: true,
            alertMode: "all",
            speakAlerts: true,
            lens: true,
            lensSide: "above",
            crosshair: true,
            hoverSpeak: false,
            focusColumn: 40,
            speechRate: 1
          }
        },
        strong: {
          name: "Strong",
          about: "Very large bold text, yellow on black, the side magnifier and crosshair, and rest your pointer on any sentence to hear it. Read aloud and one-word-at-a-time reading in Focus view.",
          settings: {
            fontSize: 36,
            lineHeight: 1.5,
            letterSpacing: 0.04,
            wordSpacing: 0.1,
            readableFont: true,
            boldText: true,
            theme: "yellow-black",
            contrastTarget: 7,
            underlineLinks: true,
            focusRing: true,
            bigTargets: true,
            bigCursor: true,
            hideClutter: true,
            unpinSticky: true,
            reduceMotion: true,
            enlargeImages: true,
            offscreenAlerts: true,
            alertMode: "all",
            speakAlerts: true,
            lens: true,
            lensSide: "above",
            crosshair: true,
            hoverSpeak: true,
            focusColumn: 32,
            speechRate: 0.9
          }
        }
      }
    }
  ];

  function find(id) {
    return PRESETS.find((p) => p.id === id);
  }

  // When two setups disagree, the gentler-on-the-eyes theme wins.
  const THEME_RANK = { original: 0, light: 1, "black-yellow": 2, "yellow-black": 2, dark: 3, "warm-dark": 4, custom: 5 };
  const TAKE_MAX = ["fontSize", "lineHeight", "letterSpacing", "wordSpacing", "contrastTarget", "dimImages", "warmth"];

  function mergeSettings(list) {
    const out = {};
    for (const s of list) {
      for (const [k, v] of Object.entries(s)) {
        if (TAKE_MAX.includes(k)) out[k] = Math.max(out[k] || 0, v || 0);
        else if (typeof v === "boolean") out[k] = Boolean(out[k]) || v;
        else if (k === "theme") out[k] = (THEME_RANK[v] || 0) >= (THEME_RANK[out[k]] || 0) ? v : out[k];
        else if (k === "focusColumn" || k === "viewRadius") out[k] = out[k] ? Math.min(out[k], v) : v;
        else if (k === "alertMode") out[k] = out[k] === "outside-view" || out[k] === "all" ? out[k] : v;
        else if (v !== "none" && v !== undefined) out[k] = v;
      }
    }
    return out;
  }

  /**
   * Builds a full profile from one or more presets, e.g.
   * [{ id: "low-vision", level: "mild" }, { id: "colour-blind", level: "red-green" }].
   * Keeps self-reported info. Returns a profile with no setup when the list is empty.
   */
  function profileFromPresets(selection, previous) {
    const prev = previous || {};
    const keep = {
      enabled: true,
      showLauncher: prev.showLauncher !== false,
      colorBlind: prev.colorBlind || "none",
      blockAds: prev.blockAds !== false,
      closePopups: prev.closePopups !== false,
      conditions: prev.conditions || []
    };
    // Same order every time, whatever order they were picked in.
    const chosen = PRESETS.map((p) => {
      const pick = (selection || []).find((s) => s.id === p.id);
      if (!pick || !p.built) return null;
      const level = p.levels[pick.level] ? pick.level : p.defaultLevel;
      return { preset: p, level };
    }).filter(Boolean);
    if (!chosen.length) return CV.sanitizeProfile(keep);
    const settings = mergeSettings(chosen.map((c) => c.preset.levels[c.level].settings));
    // Keep the user's own Colour boost while Colour Blind stays on.
    const hadColour = prev.source === "preset" && (prev.presets || []).some((p) => p.id === "colour-blind");
    if (hadColour && settings.cvdStrength && prev.cvdStrength) settings.cvdStrength = prev.cvdStrength;
    return CV.sanitizeProfile(
      Object.assign({}, keep, settings, {
        source: "preset",
        presets: chosen.map((c) => ({ id: c.preset.id, level: c.level })),
        label: chosen.map((c) => `${c.preset.name} · ${c.preset.levels[c.level].name}`).join(" + ")
      })
    );
  }

  /** Builds a profile from a single preset (replacing anything else). */
  function profileFromPreset(id, level, previous) {
    return find(id) && find(id).built ? profileFromPresets([{ id, level }], previous) : null;
  }

  /**
   * What tapping a level does: switches that setup on (or to that level),
   * or off if it was already on. Other setups stay on.
   */
  function togglePreset(profile, id, level) {
    const current = profile && profile.source === "preset" ? profile.presets.slice() : [];
    const i = current.findIndex((p) => p.id === id);
    if (i >= 0 && (level === null || current[i].level === level)) current.splice(i, 1);
    else if (i >= 0) current[i] = { id, level };
    else if (level !== null) current.push({ id, level });
    return profileFromPresets(current, profile);
  }

  CV.PRESETS = PRESETS;
  CV.findPreset = find;
  CV.profileFromPreset = profileFromPreset;
  CV.profileFromPresets = profileFromPresets;
  CV.togglePreset = togglePreset;
})(typeof globalThis !== "undefined" ? globalThis : self);
