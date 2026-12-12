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

  let customRules = { everywhere: [], sites: {} };

  /** Free-mode CSS for this site: every-site rules first, then this site's. */
  function customCss() {
    const rules = [...(customRules.everywhere || []), ...((customRules.sites || {})[site] || [])];
    return rules.map((r) => r.css).join("\n");
  }

  function apply() {
    const on = profile.enabled && siteOn();
    if (on) CV.engine.apply(profile, customCss());
    else CV.engine.remove();
    if (on) {
      CV.alerts.start(profile);
      CV.magnifier.start(profile);
      CV.lens.start(profile);
      CV.speech.setRate(profile.speechRate || 1);
      if (profile.closePopups) CV.popups.start();
      else CV.popups.stop();
    } else {
      CV.alerts.stop();
      CV.magnifier.stop();
      CV.lens.stop();
      CV.speech.stop();
      CV.popups.stop();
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
        lensSide: profile.lens ? profile.lensSide : "",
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
    const local = await chrome.storage.local.get("customRules");
    profile = CV.sanitizeProfile(data.profile);
    disabledSites = Array.isArray(data.disabledSites) ? data.disabledSites : [];
    if (local.customRules) customRules = local.customRules;
    apply();
  }

  async function saveProfile(next) {
    await chrome.storage.sync.set({ profile: CV.sanitizeProfile(next) });
  }

  CV.main = {
    profile: () => profile,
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
    cycleLensSide() {
      const sides = ["above", "right", "below", "left"];
      const next = sides[(sides.indexOf(profile.lensSide) + 1) % sides.length];
      saveProfile(Object.assign({}, profile, { lensSide: next }));
    },
    toggleCvdType() {
      const type = profile.colorBlind === "red-weak" ? "red-green" : "red-weak";
      const name = type === "red-weak" ? "Red-weak" : "Green-weak";
      const label = profile.label.replace(/Colour Blind · (Green-weak|Red-weak)/, `Colour Blind · ${name}`);
      const presets = profile.presets.map((p) => (p.id === "colour-blind" ? { id: p.id, level: type } : p));
      saveProfile(Object.assign({}, profile, { colorBlind: type, label, presets }));
    },
    async toggleSite() {
      const list = siteOn() ? disabledSites.concat(site) : disabledSites.filter((s) => s !== site);
      await chrome.storage.sync.set({ disabledSites: list });
    }
  };

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.customRules) {
      customRules = changes.customRules.newValue || { everywhere: [], sites: {} };
      apply();
      return;
    }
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
