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

    $("ads").textContent = `🚫 Block ads: ${profile.blockAds ? "ON" : "OFF"}`;
    $("ads").setAttribute("aria-pressed", String(profile.blockAds));
    $("popups").textContent = `🪟 Close pop-ups: ${profile.closePopups ? "ON" : "OFF"}`;
    $("popups").setAttribute("aria-pressed", String(profile.closePopups));

    const theme = $("theme");
    if (!theme.options.length) {
      for (const [key, t] of Object.entries(CV.THEMES)) theme.append(new Option(t.name, key));
    }
    theme.value = profile.theme;

    CV.renderPresetCards($("presets"), profile, (id, level) => save(CV.togglePreset(profile, id, level)));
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

  $("ads").addEventListener("click", () => save(Object.assign({}, profile, { blockAds: !profile.blockAds })));
  $("popups").addEventListener("click", () => save(Object.assign({}, profile, { closePopups: !profile.closePopups })));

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

  let tabId = null;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = tab ? tab.id : null;
  } catch (e) {}

  function showResult(res) {
    const msg = $("ask-msg");
    msg.hidden = false;
    msg.textContent = "";
    if (!res || !res.ok) {
      msg.className = "msg error";
      msg.textContent = (res && res.error) || "Something went wrong. Please try again.";
      return;
    }
    msg.className = res.warning ? "msg error" : "msg ok";
    const add = (text, bold) => {
      const p = document.createElement("p");
      p.textContent = text;
      p.style.margin = "0 0 6px";
      if (bold) p.style.fontWeight = "700";
      msg.append(p);
    };
    add(res.message || "Done.");
    const section = (title, items) => {
      if (!items || !items.length) return;
      add(title, true);
      const ul = document.createElement("ul");
      ul.style.margin = "0 0 8px";
      ul.style.paddingLeft = "20px";
      for (const t of items) {
        const li = document.createElement("li");
        li.textContent = t;
        ul.append(li);
      }
      msg.append(ul);
    };
    section(res.researched ? "🔎 What I learned (from the web)" : "🔎 What I learned", res.learned);
    section("🎨 What I changed", res.did);
    if (res.tip) add(`💡 ${res.tip}`);
    if (res.warning) add(`⚠️ ${res.warning}`, true);
    if (res.ruleId) add(res.scope === "everywhere" ? "Applies on every website." : `Applies on ${host} only.`);
  }

  /** Ask through the page (so the AI sees its outline); fall back to settings only. */
  function remodel(request) {
    return new Promise((resolve) => {
      const viaBackground = () =>
        chrome.runtime.sendMessage({ type: "cv-ai-remodel", request, page: { host } }, (res) =>
          resolve(chrome.runtime.lastError ? null : res)
        );
      if (tabId == null || !host) return viaBackground();
      chrome.tabs.sendMessage(tabId, { type: "cv-remodel", request }, (res) => {
        if (chrome.runtime.lastError || !res) viaBackground();
        else resolve(res);
      });
    });
  }

  $("ask-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = $("ask").value.trim();
    if (!text) return;
    const msg = $("ask-msg");
    msg.hidden = false;
    msg.className = "msg";
    msg.textContent = "Working on it…";
    $("ask-btn").disabled = true;
    const onProgress = (m) => {
      if (m && m.type === "cv-remodel-progress") msg.textContent = m.text;
    };
    chrome.runtime.onMessage.addListener(onProgress);
    const res = await remodel(text);
    chrome.runtime.onMessage.removeListener(onProgress);
    $("ask-btn").disabled = false;
    showResult(res);
    if (res && res.ok) {
      // Ready for the next request; ClearView remembers this one.
      $("ask").value = "";
      $("ask").placeholder = "Anything else? e.g. a bit darker";
      $("ask").focus();
    }
  });

  $("undo-btn").addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "cv-undo", host }, (res) => showResult(res && res.ok ? { ok: true, message: res.message } : res));
  });

  $("clear-custom").addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "cv-clear-custom", host }, (res) => showResult(res && res.ok ? { ok: true, message: res.message } : res));
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync" && (changes.profile || changes.disabledSites)) load();
  });

  load();
})();
