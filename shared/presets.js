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
      who: "Glaucoma, losing side vision",
      built: false
    },
    {
      id: "central-loss",
      name: "Central Vision Loss",
      emoji: "⭕",
      who: "Macular degeneration, a blind spot in the middle",
      built: false
    }
  ];

  function find(id) {
    return PRESETS.find((p) => p.id === id);
  }

  /** Builds a full profile from one preset and level. Keeps self-reported info. */
  function profileFromPreset(id, level, previous) {
    const preset = find(id);
    if (!preset || !preset.built) return null;
    const lvl = preset.levels[level] ? level : preset.defaultLevel;
    const prev = previous || {};
    return CV.sanitizeProfile(
      Object.assign({}, preset.levels[lvl].settings, {
        enabled: true,
        source: "preset",
        presets: [{ id, level: lvl }],
        label: `${preset.name} · ${preset.levels[lvl].name}`,
        showLauncher: prev.showLauncher !== false,
        // A preset that is about colour sets its own type; others keep the test result.
        colorBlind: preset.levels[lvl].settings.colorBlind || prev.colorBlind || "none",
        conditions: prev.conditions || []
      })
    );
  }

  CV.PRESETS = PRESETS;
  CV.findPreset = find;
  CV.profileFromPreset = profileFromPreset;
})(typeof globalThis !== "undefined" ? globalThis : self);
