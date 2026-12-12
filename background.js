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
  theme: "'original' (keep website colours), 'light' (black text on cream), 'dark' (light text on dark grey), 'warm-dark' (soft beige text on warm dark grey, best for glare and light sensitivity), 'yellow-black' (yellow text on black, strongest contrast)",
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

const REMODEL_SYSTEM = `You are ClearView's accessibility designer. ClearView redesigns websites for people with low vision or colour blindness.
The user describes what they need in plain words. Turn it into changes to their display profile.

Settings you can change (only these):
${Object.entries(REMODEL_KEYS).map(([k, v]) => `- ${k}: ${v}`).join("\n")}

Rules:
- Reply with JSON only: {"changes": {...}, "message": "..."}.
- "changes" holds only the settings that should change.
- "message" is one or two short, friendly sentences in plain words telling the user what you changed. Do not mention setting names.
- "Too bright", "hurts my eyes", "glare", "migraine" usually means theme "warm-dark", dimImages about 0.2, warmth about 0.4 and reduceMotion. "Can't see the text" means bigger text and stronger contrast.
- Never make text smaller than 14px or remove contrast protection.
- "I only see straight ahead", "tunnel vision", "glaucoma" means maxLineWidth on, focusColumn about 45, unpinSticky, alertMode "outside-view", viewRadius about 300, bigCursor.
- "Blind spot in the middle", "macular degeneration", "the word I look at disappears" means very large text (fontSize 28+), lens on, crosshair on, speakAlerts on.
- "Read it to me" means hoverSpeak on and speakAlerts on (and mention Alt+Shift+S reads the whole page).
- "I can't tell red from green" means colorBlind "red-green" with recolorText, recolorImages and colorCues on. "Still can't see it" means raise cvdStrength by 0.5.
- If the request is not about how the page looks or works for their eyes, or needs something ClearView cannot do, return {"changes": {} } and explain kindly in "message".`;

async function aiRemodel({ request, page }) {
  const { profile: stored } = await chrome.storage.sync.get("profile");
  const profile = CV.sanitizeProfile(stored);
  const current = {};
  for (const k of Object.keys(REMODEL_KEYS)) current[k] = profile[k];
  const out = await callOpenAI([
    { role: "system", content: REMODEL_SYSTEM },
    {
      role: "user",
      content: JSON.stringify({ currentSettings: current, page: page || {}, request: String(request).slice(0, 1000) })
    }
  ]);
  const changes = {};
  if (out && out.changes && typeof out.changes === "object") {
    for (const k of Object.keys(REMODEL_KEYS)) if (k in out.changes) changes[k] = out.changes[k];
  }
  if (!Object.keys(changes).length) {
    return { ok: true, message: (out && out.message) || "I didn't change anything. Try describing what is hard to see." };
  }
  let next = CV.applyChanges(profile, changes);
  // Code, not the AI, has the last word on readability.
  if (next.theme === "original" && next.contrastTarget < 4.5) next.contrastTarget = 4.5;
  if (next.fontSize && next.fontSize < 14) next.fontSize = 14;
  const base = profile.source === "none" ? "" : profile.label.replace(/ \+ your changes$| \(adjusted\)$/, "");
  next.label = base ? `${base} + your changes` : "Your custom setup";
  if (profile.source === "none") next.source = "custom";
  await chrome.storage.sync.set({ profile: next });
  return { ok: true, message: `${out.message || "Done."} (${(lastAiMs / 1000).toFixed(1)} s)`, changes, ms: lastAiMs };
}

const FIND_SYSTEM = `You help a person with low vision find something on a web page.
You get what they are looking for and a numbered list of things on the page ("index | kind | label").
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
