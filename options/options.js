(async function () {
  const CV = window.ClearView;
  const $ = (id) => document.getElementById(id);

  const SELECTS = [
    { key: "fontSize", label: "Smallest text size", options: [[0, "Website default"], ...[16, 18, 20, 22, 24, 26, 28, 32, 36, 40, 48].map((n) => [n, `${n} px`])] },
    { key: "theme", label: "Colours", options: Object.entries(CV.THEMES).map(([k, t]) => [k, t.name]) },
    { key: "contrastTarget", label: "Text contrast (website colours)", options: [[0, "Leave as is"], [4.5, "Good (4.5 : 1)"], [7, "Strongest (7 : 1)"]] },
    { key: "lineHeight", label: "Space between lines", options: [[0, "Website default"], [1.4, "A little"], [1.6, "More"], [1.8, "Lots"], [2.1, "Very large"]] },
    { key: "letterSpacing", label: "Space between letters", options: [[0, "Website default"], [0.02, "A little"], [0.05, "More"], [0.08, "Lots"], [0.12, "Very large"]] },
    { key: "wordSpacing", label: "Space between words", options: [[0, "Website default"], [0.06, "A little"], [0.12, "More"], [0.2, "Lots"], [0.3, "Very large"]] },
    { key: "alertMode", label: "Message alerts", options: [["offscreen", "Only when off screen"], ["outside-view", "When away from where I'm looking"], ["all", "Every new message"]] },
    { key: "viewRadius", label: "How far I can see around the pointer", options: [[0, "Normal"], [450, "Large circle"], [350, "Medium circle"], [220, "Small circle"], [150, "Very small circle"]] },
    { key: "focusColumn", label: "Line length / Focus view width", options: [[0, "Normal"], [60, "60 letters"], [50, "50 letters"], [42, "42 letters"], [35, "35 letters"]] },
    { key: "dimImages", label: "Dim pictures and videos", options: [[0, "No"], [0.15, "A little"], [0.3, "More"], [0.45, "A lot"]] },
    { key: "warmth", label: "Less blue light (warm tint)", options: [[0, "No"], [0.3, "A little"], [0.6, "More"], [0.9, "A lot"]] },
    { key: "lensSide", label: "Side magnifier shows the words", options: [["above", "Above the pointer"], ["below", "Below the pointer"], ["left", "Left of the pointer"], ["right", "Right of the pointer"]] },
    { key: "speechRate", label: "Reading-aloud speed", options: [[0.7, "Slow"], [0.85, "A bit slow"], [1, "Normal"], [1.2, "A bit fast"], [1.5, "Fast"]] },
    { key: "colorBlind", label: "Colour blindness", options: [["none", "None"], ["red-green", "Red-green: green-weak"], ["red-weak", "Red-green: red-weak"], ["blue-yellow", "Blue-yellow"], ["complete", "Little or no colour"]] },
    { key: "cvdStrength", label: "Colour correction strength", options: [[0.75, "Light (75%)"], [1, "Standard (100%)"], [1.5, "Medium (150%)"], [2, "Strong (200%)"], [2.5, "Stronger (250%)"], [3, "Strongest (300%)"]] }
  ];

  const CHECKS = [
    ["readableFont", "Easy-to-read font", "Switches text to Atkinson Hyperlegible, designed for low vision."],
    ["boldText", "Bold text", "Makes normal text thicker."],
    ["maxLineWidth", "Shorter lines", "Long lines are hard to follow. Keeps them to about 70 letters."],
    ["underlineLinks", "Underline all links", "So links never depend on colour alone."],
    ["focusRing", "Big keyboard outline", "A thick yellow and black outline around what the keyboard is on."],
    ["bigTargets", "Bigger buttons and boxes", "Buttons, fields and checkboxes become easier to hit."],
    ["bigCursor", "Big mouse pointer", "Easier to find on the screen."],
    ["blockAds", "Block ads", "Stops ads from loading and hides ad boxes. On whenever ClearView is on."],
    ["closePopups", "Close pop-ups", "Closes cookie banners, sign-up boxes and other pop-ups the site throws at you (choosing \"Reject\" for cookies when it can). Pop-ups you open yourself stay open."],
    ["unpinSticky", "Stop sticky headers", "Headers and banners stop covering the screen while you scroll."],
    ["reduceMotion", "Stop animations", "Also pauses video that starts by itself."],
    ["enlargeImages", "Enlarge pictures", "Shows an Enlarge button when you point at a picture."],
    ["recolorText", "Fix confusing colours", "Shifts colours you can't tell apart (needs a colour blindness type above)."],
    ["recolorImages", "Colour-correct pictures and charts", "So red and green lines, bars and photos can be told apart."],
    ["colorCues", "Symbols where colour carries meaning", "Adds ✔ ✖ ▲ ▼ to things like \"In stock\", \"Error\" or \"+2.4%\"."],
    ["lens", "Side magnifier", "Shows the words under the pointer, very large, beside the pointer instead of under it. Alt+Shift+L hides it for a moment."],
    ["crosshair", "Crosshair pointer", "Long lines across the screen through the pointer, so you can find it with side vision."],
    ["hoverSpeak", "Read on hover", "Rest the pointer on a sentence and it is read aloud."],
    ["offscreenAlerts", "Never miss a message", "Brings error messages and notifications that appear off screen to where you are looking."],
    ["speakAlerts", "Read messages aloud", "Speaks those messages automatically."],
    ["showLauncher", "Show the ClearView button on pages", "The round button in the corner. Alt+Shift+M also opens the panel."]
  ];

  let profile = CV.sanitizeProfile({});

  function save(changes) {
    const label =
      profile.source === "none"
        ? "Custom"
        : /\(adjusted\)$|\+ your changes$/.test(profile.label)
          ? profile.label
          : `${profile.label} (adjusted)`;
    const visualOnly = Object.keys(changes).every((k) => k === "showLauncher" || k === "speakAlerts" || k === "alertMode");
    if (changes.colorBlind && changes.colorBlind !== "none" && !profile.recolorText && !profile.colorCues) {
      // Picking a type turns the colour fixes on.
      Object.assign(changes, { recolorText: changes.colorBlind !== "complete", recolorImages: changes.colorBlind !== "complete", colorCues: true });
    }
    const next = Object.assign({}, profile, changes);
    if (!visualOnly) {
      next.label = label;
      if (profile.source === "none") next.source = "custom";
    }
    return chrome.storage.sync.set({ profile: CV.sanitizeProfile(next) });
  }

  function buildControls() {
    for (const s of SELECTS) {
      const id = `sel-${s.key}`;
      const select = document.createElement("select");
      select.id = id;
      for (const [v, text] of s.options) select.append(new Option(text, String(v)));
      select.addEventListener("change", () => {
        const raw = select.value;
        save({ [s.key]: isNaN(Number(raw)) ? raw : Number(raw) });
      });
      const wrap = document.createElement("div");
      wrap.className = "ctl";
      const label = document.createElement("label");
      label.htmlFor = id;
      label.textContent = s.label;
      wrap.append(label, select);
      $("selects").append(wrap);
    }
    for (const [key, title, help] of CHECKS) {
      const id = `chk-${key}`;
      const row = document.createElement("div");
      row.className = "check";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.id = id;
      input.addEventListener("change", () => save({ [key]: input.checked }));
      const label = document.createElement("label");
      label.htmlFor = id;
      label.innerHTML = `<strong></strong><small></small>`;
      label.querySelector("strong").textContent = title;
      label.querySelector("small").textContent = help;
      row.append(input, label);
      $("checks").append(row);
    }
  }

  function render(disabledSites) {
    document.body.classList.toggle("dark", CV.isDarkTheme(profile));
    $("current").textContent = profile.source === "none" ? "No setup chosen yet." : `Your setup: ${profile.label}`;
    for (const s of SELECTS) {
      const select = $(`sel-${s.key}`);
      const v = String(profile[s.key]);
      if (![...select.options].some((o) => o.value === v)) select.append(new Option(v, v));
      select.value = v;
    }
    for (const [key] of CHECKS) $(`chk-${key}`).checked = Boolean(profile[key]);

    const list = $("sites");
    list.textContent = "";
    for (const site of disabledSites) {
      const li = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = site;
      const btn = document.createElement("button");
      btn.className = "btn";
      btn.type = "button";
      btn.textContent = "Turn back on";
      btn.setAttribute("aria-label", `Turn ClearView back on for ${site}`);
      btn.addEventListener("click", () => chrome.storage.sync.set({ disabledSites: disabledSites.filter((s) => s !== site) }));
      li.append(name, btn);
      list.append(li);
    }
    $("no-sites").hidden = disabledSites.length > 0;
  }

  async function load() {
    const data = await chrome.storage.sync.get(["profile", "disabledSites"]);
    profile = CV.sanitizeProfile(data.profile);
    render(data.disabledSites || []);
  }

  /* ---- API key ---- */

  function keyMsg(text, kind) {
    const m = $("key-msg");
    m.hidden = !text;
    m.textContent = text;
    m.className = `msg${kind ? " " + kind : ""}`;
  }

  async function loadKey() {
    const { apiKey, model } = await chrome.storage.local.get(["apiKey", "model"]);
    $("key").value = apiKey || "";
    const known = ["gpt-6-luna", "gpt-6.2-sol", "gpt-6.3-astra"];
    const current = !model || model === "gpt-4o-mini" ? "gpt-6-luna" : model;
    $("model-pick").value = known.includes(current) ? current : "custom";
    $("model").value = known.includes(current) ? "" : current;
    $("model").hidden = known.includes(current);
    if (apiKey) keyMsg("A key is saved.", "ok");
  }

  $("model-pick").addEventListener("change", async () => {
    const pick = $("model-pick").value;
    $("model").hidden = pick !== "custom";
    if (pick !== "custom") {
      await chrome.storage.local.set({ model: pick });
      keyMsg(`Model set to ${pick}.`, "ok");
    } else {
      $("model").focus();
    }
  });
  $("model").addEventListener("change", async () => {
    const v = $("model").value.trim();
    if (v) {
      await chrome.storage.local.set({ model: v });
      keyMsg(`Model set to ${v}.`, "ok");
    }
  });

  $("show-key").addEventListener("click", () => {
    const show = $("key").type === "password";
    $("key").type = show ? "text" : "password";
    $("show-key").textContent = show ? "Hide" : "Show";
    $("show-key").setAttribute("aria-pressed", String(show));
  });

  $("save-key").addEventListener("click", async () => {
    const apiKey = $("key").value.trim();
    const pick = $("model-pick").value;
    const model = pick === "custom" ? $("model").value.trim() || "gpt-6-luna" : pick;
    if (!apiKey) return keyMsg("Paste a key first.", "error");
    await chrome.storage.local.set({ apiKey, model });
    keyMsg("Saved. Press Test key to check it works.", "ok");
  });

  $("test-key").addEventListener("click", () => {
    const apiKey = $("key").value.trim();
    if (!apiKey) return keyMsg("Paste a key first.", "error");
    keyMsg("Checking…");
    chrome.runtime.sendMessage({ type: "cv-test-key", apiKey }, (res) => {
      if (res && res.ok) keyMsg("The key works.", "ok");
      else keyMsg((res && res.error) || "Could not check the key.", "error");
    });
  });

  $("remove-key").addEventListener("click", async () => {
    await chrome.storage.local.remove(["apiKey"]);
    $("key").value = "";
    keyMsg("Key removed from this browser.", "ok");
  });

  /* ---- Custom changes (free mode) ---- */

  async function renderCustom() {
    const { customRules } = await chrome.storage.local.get("customRules");
    const rules = customRules || { everywhere: [], sites: {} };
    const items = [
      ...(rules.everywhere || []).map((r) => ({ r, where: "Every website" })),
      ...Object.entries(rules.sites || {}).flatMap(([site, list]) => list.map((r) => ({ r, where: site })))
    ];
    const list = $("custom");
    list.textContent = "";
    for (const { r, where } of items) {
      const li = document.createElement("li");
      const text = document.createElement("span");
      text.textContent = `"${r.request}" · ${where}`;
      const btn = document.createElement("button");
      btn.className = "btn";
      btn.type = "button";
      btn.textContent = "Remove";
      btn.setAttribute("aria-label", `Remove the change "${r.request}"`);
      btn.addEventListener("click", async () => {
        const { customRules: cur } = await chrome.storage.local.get("customRules");
        const next = { everywhere: (cur.everywhere || []).filter((x) => x.id !== r.id), sites: {} };
        for (const [site, l] of Object.entries(cur.sites || {})) {
          const kept = l.filter((x) => x.id !== r.id);
          if (kept.length) next.sites[site] = kept;
        }
        await chrome.storage.local.set({ customRules: next });
      });
      li.append(text, btn);
      list.append(li);
    }
    $("no-custom").hidden = items.length > 0;
    $("clear-all-custom").hidden = items.length === 0;
  }

  $("clear-all-custom").addEventListener("click", () =>
    chrome.storage.local.set({ customRules: { everywhere: [], sites: {} }, remodelHistory: [] })
  );

  /* ---- More ---- */

  $("test").addEventListener("click", () => (location.href = chrome.runtime.getURL("test/vision-test.html")));
  $("welcome").addEventListener("click", () => (location.href = chrome.runtime.getURL("welcome/welcome.html")));
  $("reset").addEventListener("click", () =>
    chrome.storage.sync.set({
      profile: Object.assign(CV.sanitizeProfile({}), {
        showLauncher: profile.showLauncher,
        colorBlind: profile.colorBlind,
        conditions: profile.conditions
      })
    })
  );

  chrome.storage.onChanged.addListener((c, area) => {
    if (area === "sync" && (c.profile || c.disabledSites)) load();
    if (area === "local" && c.customRules) renderCustom();
  });

  buildControls();
  load();
  loadKey();
  renderCustom();
})();
