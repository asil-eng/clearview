(async function () {
  const CV = window.ClearView;
  const $ = (id) => document.getElementById(id);

  async function render() {
    const { profile } = await chrome.storage.sync.get("profile");
    const p = CV.sanitizeProfile(profile);
    document.body.classList.toggle("dark", CV.isDarkTheme(p));
    CV.renderPresetCards($("presets"), p, async (id, level) => {
      const next = CV.togglePreset(p, id, level);
      await chrome.storage.sync.set({ profile: next });
      $("picked").hidden = false;
      $("picked").textContent =
        next.source === "preset" ? `Done! "${next.label}" is on. Open any website to see it.` : "All setups are off.";
      $("picked").focus();
    });
  }

  $("picked").tabIndex = -1;
  $("test").addEventListener("click", () => (location.href = chrome.runtime.getURL("test/vision-test.html")));
  $("settings").addEventListener("click", () => chrome.runtime.openOptionsPage());
  chrome.storage.onChanged.addListener((c, area) => area === "sync" && c.profile && render());
  render();
})();
