/*
 * ClearView background worker.
 *  - Inserts the redesign stylesheet as a USER stylesheet (beats site CSS).
 *  - Talks to OpenAI for "Tell us what you need" and the finder fallback.
 *    The key is pasted by the user in Settings and kept in chrome.storage.local.
 *  - Keyboard shortcuts and first-run welcome page.
 */
importScripts("shared/profile.js");
const CV = self.ClearView;

// gpt-6-luna with reasoning off is OpenAI's fastest current model and the
// official replacement for gpt-4o-mini (which shuts down 14 Jan 2027).
const DEFAULT_MODEL = "gpt-6-luna";
// How much each model "thinks" before answering. Less thinking = faster.
// ClearView's request is simple (a sentence -> a few settings).
const REASONING = { "gpt-6-luna": "none", "gpt-6.2-sol": "low", "gpt-6.3-astra": "low" };
const AI_TIMEOUT_MS = 30000;

/* ---------------- Install ---------------- */

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  const { profile, disabledSites } = await chrome.storage.sync.get(["profile", "disabledSites"]);
  if (!profile) await chrome.storage.sync.set({ profile: CV.sanitizeProfile({}) });
  if (!disabledSites) await chrome.storage.sync.set({ disabledSites: [] });
  if (reason === "install") chrome.tabs.create({ url: chrome.runtime.getURL("welcome/welcome.html") });
});

/* ---------------- USER stylesheet ---------------- */

const cssChains = new Map();

function updateCss(msg, sender) {
  const tabId = sender.tab && sender.tab.id;
  if (tabId == null) return Promise.resolve({ ok: false });
  const frameId = sender.frameId || 0;
  const key = `${tabId}:${frameId}`;
  const target = { tabId, frameIds: [frameId] };
  // Run updates for one page in order, so a remove never overtakes an insert.
  const run = (cssChains.get(key) || Promise.resolve()).then(async () => {
    if (msg.prev) await chrome.scripting.removeCSS({ target, css: msg.prev, origin: "USER" }).catch(() => {});
    if (msg.css) await chrome.scripting.insertCSS({ target, css: msg.css, origin: "USER" });
    return { ok: true };
  });
  const settled = run.catch((e) => ({ ok: false, error: String(e && e.message ? e.message : e) }));
  cssChains.set(key, settled);
  return settled;
}

chrome.tabs.onRemoved.addListener((tabId) => {
  for (const key of cssChains.keys()) if (key.startsWith(tabId + ":")) cssChains.delete(key);
});

/* ---------------- Page zoom ---------------- */

async function setZoom(msg, sender) {
  const tabId = sender.tab && sender.tab.id;
  if (tabId == null || sender.frameId) return { ok: false };
  // Per-tab: never changes the user's saved zoom for the site.
  await chrome.tabs.setZoomSettings(tabId, { mode: "automatic", scope: "per-tab" });
  const factor = Number(msg.factor) || 1;
  await chrome.tabs.setZoom(tabId, factor === 1 ? 0 : Math.min(3, Math.max(0.5, factor)));
  return { ok: true };
}

/* ---------------- OpenAI ---------------- */

class UserError extends Error {}

function effortFor(model) {
  if (REASONING[model]) return REASONING[model];
  if (/^(gpt-6|gpt-5|o\d)/.test(model)) return "low"; // other reasoning models
  return null; // older models (gpt-4o, gpt-4.1) don't take the setting
}

/** Pulls a JSON object out of a reply, even if it came wrapped in text or ``` fences. */
function readJson(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    const m = String(text || "").match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw e;
  }
}

let lastAiMs = 0;

async function callOpenAI(messages) {
  const { apiKey, model: saved } = await chrome.storage.local.get(["apiKey", "model"]);
  if (!apiKey) {
    const e = new UserError("Add your OpenAI API key in ClearView settings first.");
    e.code = "NO_KEY";
    throw e;
  }
  const model = !saved || saved === "gpt-4o-mini" ? DEFAULT_MODEL : saved;
  const body = { model, messages, response_format: { type: "json_object" } };
  const effort = effortFor(model);
  if (effort) body.reasoning_effort = effort;

  const started = Date.now();
  let data = null;
  // Up to 3 tries: if the model rejects a setting, drop it and ask again.
  for (let attempt = 0; attempt < 3 && !data; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), AI_TIMEOUT_MS);
    let res;
    try {
      res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(body),
        signal: ctrl.signal
      });
    } catch (e) {
      throw new UserError(
        e.name === "AbortError"
          ? `OpenAI took more than ${AI_TIMEOUT_MS / 1000} seconds. Try again, or pick a faster model in Settings.`
          : "Couldn't reach OpenAI. Check your internet connection."
      );
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 401) throw new UserError("OpenAI did not accept your API key. Check it in ClearView settings.");
    if (res.status === 429) throw new UserError("OpenAI says you are over your limit or out of credit.");
    if (res.ok) {
      data = await res.json();
      break;
    }
    const text = await res.text().catch(() => "");
    let detail = "";
    try {
      detail = JSON.parse(text).error.message || "";
    } catch (e) {}
    if (res.status === 400 && /reasoning/i.test(detail) && body.reasoning_effort) {
      delete body.reasoning_effort;
      continue;
    }
    if (res.status === 400 && /response_format|json/i.test(detail) && body.response_format) {
      delete body.response_format;
      continue;
    }
    if (res.status === 404 || /model/i.test(detail)) {
      throw new UserError(`OpenAI doesn't offer the model "${model}" to your key. Pick another one in ClearView settings.`);
    }
    throw new UserError(`OpenAI error ${res.status}${detail ? ": " + detail : ""}`);
  }
  lastAiMs = Date.now() - started;
  try {
    return readJson(data.choices[0].message.content);
  } catch (e) {
    throw new UserError("The AI gave an answer ClearView could not read. Please try again.");
  }
}

const REMODEL_KEYS = {
  fontSize: "integer 14-48: smallest body text size in px. 'Bigger' means about +4 from current; 'much bigger' +8. Use 0 only to stop resizing text.",
  lineHeight: "number 1.2-2.4: space between lines (0 = website default)",
  letterSpacing: "number 0-0.15: extra space between letters in em",
  wordSpacing: "number 0-0.4: extra space between words in em",
  readableFont: "boolean: switch to a very readable font (Atkinson Hyperlegible)",
  boldText: "boolean: make body text bold",
  maxLineWidth: "boolean: keep lines short (about 70 characters) so they are easier to follow",
  theme: "'original' (keep website colours), 'light' (black text on cream background), 'dark' (light grey text on dark grey background), 'warm-dark' (beige text on warm dark background, for glare), 'yellow-black' (YELLOW TEXT on a BLACK BACKGROUND), 'black-yellow' (BLACK TEXT on a YELLOW BACKGROUND), 'custom' (any page background + text colour: set customBg and customFg too)",
  customBg: "'#rrggbb': page background colour, used when theme is 'custom'",
  customFg: "'#rrggbb': text colour, used when theme is 'custom'",
  dimImages: "number 0-0.6: make pictures and videos darker (0.15 a little, 0.3 more)",
  warmth: "number 0-1: take out blue light with a warm tint (0.3 a little, 0.6 more)",
  contrastTarget: "4.5 or 7: minimum contrast for text when theme is 'original'. 7 is stronger.",
  underlineLinks: "boolean: always underline links",
  focusRing: "boolean: big bright outline around whatever the keyboard is on",
  bigTargets: "boolean: make buttons, fields and checkboxes bigger and easier to click",
  bigCursor: "boolean: large mouse pointer",
  hideClutter: "boolean: hide ads",
  unpinSticky: "boolean: stop headers/banners from sticking to the screen while scrolling",
  reduceMotion: "boolean: stop animations and autoplaying video",
  enlargeImages: "boolean: show an Enlarge button on pictures",
  offscreenAlerts: "boolean: bring error messages and notifications that appear off-screen to where the user is looking",
  alertMode: "'offscreen' (only messages off the screen), 'outside-view' (also messages on screen but far from the pointer: for tunnel vision) or 'all' (every new message)",
  viewRadius: "integer 120-800: px around the pointer the user can see (outside-view mode). Smaller = narrower vision",
  lens: "boolean: side magnifier showing the words under the pointer, large, beside the pointer (for a blind spot in the middle)",
  lensSide: "'above', 'below', 'left' or 'right': where the side magnifier appears relative to the pointer",
  crosshair: "boolean: long lines across the screen through the pointer so it can be found with side vision",
  hoverSpeak: "boolean: read the sentence under the pointer aloud when it rests there",
  speechRate: "number 0.5-2: reading-aloud speed (1 normal)",
  focusColumn: "integer 30-90: line length in letters for short lines and Focus view (smaller = narrower column)",
  speakAlerts: "boolean: read those alerts aloud automatically",
  showLauncher: "boolean: show the round ClearView button on pages",
  colorBlind: "'none', 'red-green' (green-weak, the most common: reds and greens look alike), 'red-weak' (reds also look dark or muddy), 'blue-yellow', or 'complete' (little or no colour)",
  cvdStrength: "number 0.5-3: how strongly pictures are colour-corrected (1.5 default; raise it if they still can't see differences)",
  recolorText: "boolean: shift colours the user can't tell apart in text, buttons and borders (needs colorBlind red-green or blue-yellow)",
  recolorImages: "boolean: colour-correct pictures and charts (needs colorBlind red-green or blue-yellow)",
  colorCues: "boolean: add ✔ ✖ ▲ ▼ symbols wherever colour alone carries meaning"
};

const REMODEL_SYSTEM = `You are ClearView's designer. ClearView changes how websites look for people with low vision, colour blindness and other needs.
The user asks for a change in plain words. Do what they ask: it is their browser and their choice. Never refuse a request about how pages look or behave.

Your ONLY job is changing how web pages look or behave. If the request is anything else (general questions, facts, chit-chat, homework, "who is...", "what is..."), do NOT answer it. Return {"changes": {}, "css": "", "scope": "site", "tip": "", "message": "I can only change how pages look, like \"make the text bigger\" or \"centre the text\". For questions, try a search engine."}

You have two tools:
1. "changes": ClearView settings. Use these when the request matches one:
${Object.entries(REMODEL_KEYS).map(([k, v]) => `   - ${k}: ${v}`).join("\n")}
2. "css": CSS added to the page, for anything the settings can't do (centring text, colours of specific parts, hiding things, fonts, borders, layout...).
   - End EVERY declaration with !important.
   - Prefer robust selectors: element names, semantic tags (header, nav, main, article, aside, footer, h1-h6, p, a, button, img), [role=...], and ids/classes from the page outline.
   - Never hide the whole page (html, body, main). No @import. No url() except data: URLs. Under 3000 characters.

Colour rules:
- To change the colour of the whole page or all text ("yellow background", "black text", "white on blue"...), set theme. Use 'black-yellow' or 'yellow-black' when they match exactly, otherwise theme 'custom' with customBg and customFg (if only one colour is named, pick a readable partner for the other). Theme recolours every part of the page properly; plain CSS does not.
- Colours of specific parts (headings, links, buttons...) go in "css".
- "page.colours" shows the colours actually on screen now. Never say the page already looks that way unless page.colours really matches. When in doubt, apply the change anyway.
- Always make a real change for any request about looks. Never reply with no changes and no css unless the request is off-topic.

Reply with JSON only:
{"mode": "adjust" or "new", "label": "...", "changes": {...}, "css": "...", "scope": "site" or "everywhere", "message": "...", "tip": "..."}
- "mode": "new" when the user describes themselves, their eyes or a condition ("I am presbyopic", "I have glaucoma", "I'm 70 and small text is blurry", "I have cataracts"). Then ClearView throws away the current setup and uses ONLY your "changes" on a clean page, so include EVERY setting they need, chosen for THEIR condition, not copied from currentSettings. "adjust" for a tweak to what is on now ("bigger", "make it yellow", "hide ads").
- "label": with mode "new", a short name for the setup, like "Presbyopia" or "Cataract". Otherwise "".
- "changes": with mode "adjust", only settings that should change ({} if none); with mode "new", the complete setup.
- "css": "" if not needed.
- "scope": "everywhere" when the CSS is a general preference that makes sense on every site (e.g. "centre all text", "make links red", "hide images"); "site" when it targets this website's own parts (its ids/classes).
- "message": one or two short, friendly sentences in plain words saying what you changed. Don't mention setting names or CSS.
- "tip": only if the change may make reading harder for someone with low vision (centred or justified text, thin or decorative fonts, low contrast, tiny text, all caps, hiding labels): one short gentle sentence ending with "Say undo if it doesn't help." Otherwise "".

Condition guide (mode "new"; pick what fits, adjust to details they give):
- Presbyopia / reading glasses / "small text is blurry" / older age: fontSize 22, lineHeight 1.5, readableFont, contrastTarget 4.5, bigTargets, enlargeImages, underlineLinks. Keep theme "original" or "light" (dim pages make it worse). No lens, no colour-blind settings.
- Cataract / cloudy or hazy vision: fontSize 22, boldText, contrastTarget 7, theme "light", dimImages 0.15, warmth 0.2, readableFont, bigTargets, focusRing.
- Floaters (spots or cobwebs drifting across vision): they show most against big bright, plain backgrounds, so soften the page: theme "warm-dark" (or "dark"), dimImages 0.1, warmth 0.2, fontSize 20, lineHeight 1.5, readableFont, reduceMotion. Never "light" and no extra-strong contrast.
- Dry eye / eye strain / tired eyes: theme "warm-dark", warmth 0.3, fontSize 20, lineHeight 1.6, reduceMotion.
- Myopia (short-sighted) at screen distance: fontSize 22, lineHeight 1.5, readableFont. Astigmatism (letters smear or have halos): fontSize 20, readableFont, letterSpacing 0.03, contrastTarget 4.5, theme "original" (light text on black makes halos worse).
- Glare / light sensitivity / migraine / photophobia: theme "warm-dark", dimImages 0.25, warmth 0.4, reduceMotion, hideClutter.
- Glaucoma / tunnel vision: maxLineWidth, focusColumn 45, unpinSticky, bigCursor, offscreenAlerts, alertMode "outside-view", viewRadius 300.
- Macular degeneration / blind spot in the middle: fontSize 28, theme "light", lens, crosshair, offscreenAlerts, alertMode "all", speakAlerts, focusColumn 40.
- Diabetic retinopathy / patchy vision: fontSize 22, contrastTarget 7, readableFont, lens, offscreenAlerts, speakAlerts.
- Colour blindness: colorBlind (type they say, else "red-green"), recolorText, recolorImages, colorCues.
- Dyslexia: readableFont, lineHeight 1.8, letterSpacing 0.05, wordSpacing 0.15, maxLineWidth, theme "light".
- Low vision (general): fontSize 24, lineHeight 1.5, readableFont, contrastTarget 7, underlineLinks, focusRing, bigTargets, enlargeImages, offscreenAlerts.
Anything not listed: think about what the person actually sees (what makes it worse: brightness, small text, motion, clutter, colour) and choose settings that help THAT symptom. Don't default to the general low-vision setup.
Small tweaks: "bigger" text -> fontSize +4; "too bright" -> theme "warm-dark".
In "message" for mode "new", say in plain words what you set up and why it helps their condition.
If something truly can't be done in a browser page (for example changing what the website's server sends), say so kindly in "message".`;

/* ---- Custom CSS from free mode: stored per site or everywhere, with undo ---- */

const HISTORY_MAX = 30;

async function getCustom() {
  const { customRules, remodelHistory } = await chrome.storage.local.get(["customRules", "remodelHistory"]);
  return {
    rules: customRules && typeof customRules === "object" ? { everywhere: customRules.everywhere || [], sites: customRules.sites || {} } : { everywhere: [], sites: {} },
    history: Array.isArray(remodelHistory) ? remodelHistory : []
  };
}

function saveCustom(rules, history) {
  return chrome.storage.local.set({ customRules: rules, remodelHistory: history.slice(-HISTORY_MAX) });
}

/** Makes AI-written CSS safe to insert and makes every rule win. */
function cleanCss(css) {
  let c = String(css || "").slice(0, 6000);
  c = c
    .replace(/<\/?style[^>]*>/gi, "")
    .replace(/@import[^;]*;?/gi, "")
    .replace(/url\(\s*(['"]?)(?!data:)[^)]*\)/gi, "none")
    .replace(/expression\s*\(/gi, "")
    .replace(/javascript:/gi, "");
  // Never touch ClearView's own panel.
  c = c.replace(/[^{}]*clearview[^{}]*\{[^}]*\}/gi, "");
  if ((c.match(/\{/g) || []).length !== (c.match(/\}/g) || []).length) return "";
  // Add !important where the AI forgot it.
  c = c.replace(/([^;{}]+:[^;{}]+?)(\s*)(;|\})/g, (m, decl, sp, end) =>
    /!important/i.test(decl) || /^\s*@/.test(decl) ? m : `${decl.trimEnd()} !important${end}`
  );
  return c.trim();
}

function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

async function aiRemodel({ request, page }) {
  const { profile: stored } = await chrome.storage.sync.get("profile");
  const profile = CV.sanitizeProfile(stored);
  const host = (page && page.host) || "";
  const current = {};
  for (const k of Object.keys(REMODEL_KEYS)) current[k] = profile[k];
  const messages = [
    { role: "system", content: REMODEL_SYSTEM },
    {
      role: "user",
      content: JSON.stringify({
        request: String(request).slice(0, 1000),
        currentSettings: current,
        page: {
          host,
          title: (page && page.title) || "",
          colours: (page && page.colours) || {},
          outline: String((page && page.outline) || "").slice(0, 3000)
        }
      })
    }
  ];
  const started = Date.now();
  const read = (o) => {
    const ch = {};
    if (o && o.changes && typeof o.changes === "object") {
      for (const k of Object.keys(REMODEL_KEYS)) if (k in o.changes) ch[k] = o.changes[k];
    }
    if ((ch.customBg || ch.customFg) && !ch.theme) ch.theme = "custom";
    return { ch, css: cleanCss(o && o.css) };
  };
  let out = await callOpenAI(messages);
  let { ch: changes, css } = read(out);
  // It did nothing for what looks like a real request: ask once more, firmly.
  if (!Object.keys(changes).length && !css && !/I can only change how pages look/i.test((out && out.message) || "")) {
    const again = await callOpenAI([
      ...messages,
      { role: "assistant", content: JSON.stringify(out || {}) },
      { role: "user", content: "You changed nothing. The user can see it hasn't happened. Make the change they asked for now, using changes and/or css." }
    ]).catch(() => null);
    const r = read(again);
    if (Object.keys(r.ch).length || r.css) ({ ch: changes, css } = r), (out = again);
  }
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  if (!Object.keys(changes).length && !css) {
    return { ok: true, message: `${(out && out.message) || "I didn't change anything. Try saying it another way."} (${seconds} s)` };
  }

  const entry = { request: String(request).slice(0, 200), at: Date.now() };
  if (Object.keys(changes).length) {
    // The user's choice wins; the ranges in sanitizeProfile only stop broken values.
    let next;
    if (out && out.mode === "new") {
      // A fresh setup made for the condition they described: nothing kept from presets.
      next = CV.applyChanges(
        { ...CV.DEFAULT_PROFILE, enabled: true, showLauncher: profile.showLauncher, speechRate: profile.speechRate },
        changes
      );
      next.source = "custom";
      next.presets = [];
      next.label = `Made for you: ${String((out && out.label) || "your needs").slice(0, 40)}`;
    } else {
      next = CV.applyChanges(profile, changes);
      const base = profile.source === "none" ? "" : profile.label.replace(/ \+ your changes$| \(adjusted\)$/, "");
      next.label = base ? `${base} + your changes` : "Your custom setup";
      if (profile.source === "none") next.source = "custom";
    }
    entry.profileBefore = profile;
    await chrome.storage.sync.set({ profile: next });
  }
  const { rules, history } = await getCustom();
  let scope = null;
  if (css) {
    scope = out.scope === "everywhere" || !host ? "everywhere" : "site";
    const rule = { id: newId(), request: entry.request, css, at: entry.at };
    if (scope === "everywhere") rules.everywhere.push(rule);
    else (rules.sites[host] = rules.sites[host] || []).push(rule);
    entry.rule = { id: rule.id, scope, host };
  }
  history.push(entry);
  await saveCustom(rules, history);
  return {
    ok: true,
    message: `${out.message || "Done."} (${seconds} s)`,
    tip: (out && typeof out.tip === "string" && out.tip) || "",
    css: Boolean(css),
    ruleId: entry.rule ? entry.rule.id : null,
    scope,
    changes
  };
}

function removeRule(rules, id) {
  rules.everywhere = rules.everywhere.filter((r) => r.id !== id);
  for (const h of Object.keys(rules.sites)) {
    rules.sites[h] = rules.sites[h].filter((r) => r.id !== id);
    if (!rules.sites[h].length) delete rules.sites[h];
  }
}

async function undoRemodel() {
  const { rules, history } = await getCustom();
  const last = history.pop();
  if (!last) return { ok: true, message: "Nothing to undo." };
  if (last.rule) removeRule(rules, last.rule.id);
  if (last.profileBefore) await chrome.storage.sync.set({ profile: CV.sanitizeProfile(last.profileBefore) });
  await saveCustom(rules, history);
  return { ok: true, message: `Undone: "${last.request}".` };
}

async function clearCustom({ host }) {
  const { rules, history } = await getCustom();
  const count = rules.everywhere.length + (host && rules.sites[host] ? rules.sites[host].length : 0);
  rules.everywhere = [];
  if (host) delete rules.sites[host];
  await saveCustom(rules, history.filter((h) => !h.rule || (h.rule.scope === "site" && h.rule.host !== host)));
  return { ok: true, message: count ? `Removed ${count} custom change${count === 1 ? "" : "s"}.` : "There were no custom changes here." };
}

async function setRuleScope({ id, scope, host }) {
  const { rules, history } = await getCustom();
  const all = [...rules.everywhere, ...Object.values(rules.sites).flat()];
  const rule = all.find((r) => r.id === id);
  if (!rule) return { ok: false, error: "That change no longer exists." };
  removeRule(rules, id);
  if (scope === "everywhere" || !host) rules.everywhere.push(rule);
  else (rules.sites[host] = rules.sites[host] || []).push(rule);
  for (const h of history) if (h.rule && h.rule.id === id) h.rule = { id, scope: scope === "everywhere" || !host ? "everywhere" : "site", host };
  await saveCustom(rules, history);
  return { ok: true, scope: scope === "everywhere" || !host ? "everywhere" : "site" };
}

const FIND_SYSTEM = `You help a person with low vision find something on a web page.
You get what they are looking for and a numbered list of things on the page ("index | kind | label").
Colour rules:
- To change the colour of the whole page or all text ("yellow background", "black text", "white on blue"...), set theme. Use 'black-yellow' or 'yellow-black' when they match exactly, otherwise theme 'custom' with customBg and customFg (if only one colour is named, pick a readable partner for the other). Theme recolours every part of the page properly; plain CSS does not.
- Colours of specific parts (headings, links, buttons...) go in "css".
- "page.colours" shows the colours actually on screen now. Never say the page already looks that way unless page.colours really matches. When in doubt, apply the change anyway.
- Always make a real change for any request about looks. Never reply with no changes and no css unless the request is off-topic.

Reply with JSON only: {"index": <number>} for the single best match, or {"index": -1} if nothing fits.`;

async function aiFind({ query, items }) {
  if (!Array.isArray(items) || !items.length) return { ok: true, index: -1 };
  const list = items
    .slice(0, 250)
    .map((it) => `${it.i} | ${it.kind} | ${String(it.label).slice(0, 80)}`)
    .join("\n");
  const out = await callOpenAI([
    { role: "system", content: FIND_SYSTEM },
    { role: "user", content: `Looking for: ${String(query).slice(0, 200)}\n\nOn the page:\n${list}` }
  ]);
  const index = Number(out && out.index);
  return { ok: true, index: Number.isInteger(index) ? index : -1 };
}

async function testKey(apiKey) {
  try {
    const res = await fetch("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${apiKey}` } });
    if (res.ok) return { ok: true };
    if (res.status === 401) return { ok: false, error: "That key was not accepted by OpenAI." };
    return { ok: false, error: `OpenAI answered with error ${res.status}.` };
  } catch (e) {
    return { ok: false, error: "Couldn't reach OpenAI. Check your internet connection." };
  }
}

/* ---------------- Messages ---------------- */

function respond(promise, sendResponse) {
  promise.then(sendResponse).catch((e) =>
    sendResponse({
      ok: false,
      code: e.code || "",
      error: e instanceof UserError ? e.message : "Something went wrong. Please try again."
    })
  );
  return true;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return;
  switch (msg.type) {
    case "cv-css":
      return respond(updateCss(msg, sender), sendResponse);
    case "cv-zoom":
      return respond(setZoom(msg, sender), sendResponse);
    case "cv-ai-remodel":
      return respond(aiRemodel(msg), sendResponse);
    case "cv-undo":
      return respond(undoRemodel(), sendResponse);
    case "cv-clear-custom":
      return respond(clearCustom(msg), sendResponse);
    case "cv-rule-scope":
      return respond(setRuleScope(msg), sendResponse);
    case "cv-ai-find":
      return respond(aiFind(msg), sendResponse);
    case "cv-test-key":
      return respond(testKey(msg.apiKey), sendResponse);
    case "cv-open-options":
      chrome.runtime.openOptionsPage();
      return;
    case "cv-open-test":
      chrome.tabs.create({ url: chrome.runtime.getURL("test/vision-test.html") });
      return;
  }
});

/* ---------------- Keyboard shortcuts ---------------- */

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (!tab) [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id == null) return;
  chrome.tabs.sendMessage(tab.id, { type: "cv-command", command }).catch(() => {});
});
