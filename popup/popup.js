(async function () {
  const CV = window.ClearView;
  const $ = (id) => document.getElementById(id);

  let profile = CV.sanitizeProfile({});
  let disabledSites = [];
  let host = "";

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const url = tab && tab.url ? new URL(tab.url) : null;
    if (url && /^https?:$/.test(url.protocol)) host = url.hostname;
  } catch (e) {}

  async function load() {
    const data = await chrome.storage.sync.get(["profile", "disabledSites"]);
    profile = CV.sanitizeProfile(data.profile);
    disabledSites = data.disabledSites || [];
    render();
  }

  function save(next) {
    return chrome.storage.sync.set({ profile: CV.sanitizeProfile(next) });
  }

  function render() {
    document.body.classList.toggle("dark", CV.isDarkTheme(profile));
    $("master").textContent = profile.enabled ? "ClearView is ON" : "ClearView is OFF";
    $("master").setAttribute("aria-pressed", String(profile.enabled));

    $("current").textContent =
      profile.source === "none" ? "No setup chosen yet. Pick one below." : `Your setup: ${profile.label}`;

    const siteOn = !disabledSites.includes(host);
    $("site").hidden = !host;
    $("site").textContent = `On this site (${host}): ${siteOn ? "ON" : "OFF"}`;
    $("site").setAttribute("aria-pressed", String(siteOn));

    const theme = $("theme");
    if (!theme.options.length) {
      for (const [key, t] of Object.entries(CV.THEMES)) theme.append(new Option(t.name, key));
    }
    theme.value = profile.theme;

    CV.renderPresetCards($("presets"), profile, (id, level) => save(CV.profileFromPreset(id, level, profile)));
  }

  function customLabel() {
    if (profile.source === "none") return "Custom";
    return /\(adjusted\)$|\+ your changes$/.test(profile.label) ? profile.label : `${profile.label} (adjusted)`;
  }

  function change(changes) {
    save(
      Object.assign({}, profile, changes, {
        source: profile.source === "none" ? "custom" : profile.source,
        label: customLabel()
      })
    );
  }

  $("master").addEventListener("click", () => save(Object.assign({}, profile, { enabled: !profile.enabled })));

  $("site").addEventListener("click", () => {
    const list = disabledSites.includes(host) ? disabledSites.filter((s) => s !== host) : disabledSites.concat(host);
    chrome.storage.sync.set({ disabledSites: list });
  });

  $("smaller").addEventListener("click", () => change({ fontSize: Math.max(14, (profile.fontSize || 16) - 2) }));
  $("bigger").addEventListener("click", () => change({ fontSize: Math.min(48, (profile.fontSize || 16) + 2) }));
  $("theme").addEventListener("change", (e) => change({ theme: e.target.value }));

  $("test").addEventListener("click", () => {
    chrome.tabs.create({ url: chrome.runtime.getURL("test/vision-test.html") });
    window.close();
  });

  $("settings").addEventListener("click", () => chrome.runtime.openOptionsPage());

  $("reset").addEventListener("click", () => {
    save(
      Object.assign(CV.sanitizeProfile({}), {
        showLauncher: profile.showLauncher,
        colorBlind: profile.colorBlind,
        conditions: profile.conditions
      })
    );
  });

  $("ask-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const text = $("ask").value.trim();
    if (!text) return;
    const msg = $("ask-msg");
    msg.hidden = false;
    msg.className = "msg";
    msg.textContent = "Working on it…";
    $("ask-btn").disabled = true;
    chrome.runtime.sendMessage({ type: "cv-ai-remodel", request: text, page: { host } }, (res) => {
      $("ask-btn").disabled = false;
      if (chrome.runtime.lastError || !res) {
        msg.className = "msg error";
        msg.textContent = "Something went wrong. Please try again.";
      } else if (!res.ok) {
        msg.className = "msg error";
        msg.textContent = res.error;
      } else {
        msg.className = "msg ok";
        msg.textContent = res.message;
      }
    });
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync" && (changes.profile || changes.disabledSites)) load();
  });

  load();
})();
