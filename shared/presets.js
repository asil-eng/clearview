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
            lineHeight: 1.6,
            letterSpacing: 0.02,
            wordSpacing: 0.06,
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
            lineHeight: 1.8,
            letterSpacing: 0.05,
            wordSpacing: 0.12,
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
      who: "Red-green or blue-yellow colour blindness",
      built: false
    },
    {
      id: "light-sensitivity",
      name: "Light Sensitivity",
      emoji: "🌙",
      who: "Glare, migraines, eye strain, bright screens hurt",
      built: false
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
        colorBlind: prev.colorBlind || "none",
        conditions: prev.conditions || []
      })
    );
  }

  CV.PRESETS = PRESETS;
  CV.findPreset = find;
  CV.profileFromPreset = profileFromPreset;
})(typeof globalThis !== "undefined" ? globalThis : self);
