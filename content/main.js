/*
 * Content entry point: loads the profile, applies it, and keeps it in step
 * with changes made in the popup, settings page or panel.
 */
(function () {
  const CV = (window.ClearView = window.ClearView || {});
  if (CV.mainLoaded) return;
  CV.mainLoaded = true;

  const site = location.hostname;
  let profile = CV.sanitizeProfile({});
  let disabledSites = [];

  function siteOn() {
    return !disabledSites.includes(site);
  }

  function apply() {
    const on = profile.enabled && siteOn();
    if (on) CV.engine.apply(profile);
    else CV.engine.remove();
    if (on) {
      CV.alerts.start(profile);
      CV.magnifier.start(profile);
    } else {
      CV.alerts.stop();
      CV.magnifier.stop();
    }
    const showUi = profile.enabled;
    const mountUi = () => {
      if (!showUi) return CV.ui.unmount();
      CV.ui.setState({
        label: profile.source === "none" ? "" : profile.label,
        siteOn: siteOn(),
        host: site,
        showLauncher: profile.showLauncher,
        dark: CV.isDarkTheme(profile),
        cvd:
          profile.recolorImages && (profile.colorBlind === "red-green" || profile.colorBlind === "red-weak")
            ? { type: profile.colorBlind, strength: profile.cvdStrength }
            : null
      });
    };
    if (document.body) mountUi();
    else document.addEventListener("DOMContentLoaded", mountUi, { once: true });
  }

  async function load() {
    const data = await chrome.storage.sync.get(["profile", "disabledSites"]);
    profile = CV.sanitizeProfile(data.profile);
    disabledSites = Array.isArray(data.disabledSites) ? data.disabledSites : [];
    apply();
  }

  async function saveProfile(next) {
    await chrome.storage.sync.set({ profile: CV.sanitizeProfile(next) });
  }

  CV.main = {
    adjustFont(delta) {
      const current = profile.fontSize || 16;
      const label = profile.label && !/ \(adjusted\)$/.test(profile.label) ? profile.label + " (adjusted)" : profile.label || "Custom";
      saveProfile(
        Object.assign({}, profile, {
          fontSize: Math.max(14, Math.min(48, current + delta)),
          source: profile.source === "none" ? "custom" : profile.source,
          label
        })
      );
    },
    adjustCvd(delta) {
      saveProfile(Object.assign({}, profile, { cvdStrength: Math.max(0.5, Math.min(3, (profile.cvdStrength || 1.5) + delta)) }));
    },
    toggleCvdType() {
      const type = profile.colorBlind === "red-weak" ? "red-green" : "red-weak";
      const label = profile.source === "preset" && /^Colour Blind/.test(profile.label)
        ? `Colour Blind · ${type === "red-weak" ? "Red-weak" : "Green-weak"}`
        : profile.label;
      const presets = profile.source === "preset" && profile.presets[0] && profile.presets[0].id === "colour-blind"
        ? [{ id: "colour-blind", level: type }]
        : profile.presets;
      saveProfile(Object.assign({}, profile, { colorBlind: type, label, presets }));
    },
    async toggleSite() {
      const list = siteOn() ? disabledSites.concat(site) : disabledSites.filter((s) => s !== site);
      await chrome.storage.sync.set({ disabledSites: list });
    }
  };

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    if (changes.profile) profile = CV.sanitizeProfile(changes.profile.newValue);
    if (changes.disabledSites) disabledSites = changes.disabledSites.newValue || [];
    if (changes.profile || changes.disabledSites) apply();
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || !msg.type) return;
    if (msg.type === "cv-command") {
      if (msg.command === "toggle-site") CV.main.toggleSite();
      if (msg.command === "open-finder") CV.ui.openPanel("find");
      if (msg.command === "open-panel") CV.ui.togglePanel();
    }
  });

  load();
})();
