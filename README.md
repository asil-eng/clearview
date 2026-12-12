# ClearView

**A Chrome extension that redesigns every website around your eyes.**

🌐 **Website:** [`docs/index.html`](docs/index.html), a tour of every feature with real screenshots.
It's built for people with low vision and colour blindness.

Other tools make websites *look* different. ClearView makes them *usable*: you can read everything, find anything, and never miss a message.

## Three ways to set it up

1. **Vision test (2 minutes).** Quick on-screen questions find your comfortable text size, how much contrast you need, the colours you prefer, and possible colour blindness. ClearView builds a personal setup from the answers. It is not a medical test.
2. **Presets.** Ready-made setups for common conditions:

   | Preset | Status |
   |---|---|
   | 🔍 Low Vision (Mild / Strong) | ✅ Built |
   | 🎨 Colour Blind (Green-weak / Red-weak / Blue-Yellow / No colour) | ✅ Built |
   | 🌙 Light Sensitivity (Mild / Strong) | ✅ Built |
   | 🎯 Tunnel Vision (Mild / Strong) | ✅ Built |
   | ⭕ Central Vision Loss (Mild / Strong) | ✅ Built |

3. **Tell us what you need (AI, free mode).** Ask for anything, like "make the text bigger", "centre all the text", "make headings red" or "hide the sidebar". The AI uses ClearView's settings when they fit and writes its own page styles for everything else, using an outline of the page to target the right parts. It's the user's choice, so ClearView doesn't refuse; if a change might make reading harder it adds a short tip. Every change can be **undone** (↩ Undo) and applies to **this site or every site** (switch with one click). If a change hides the page or makes most text invisible, ClearView warns and offers Undo or Keep. All custom changes are listed in Settings, each with a Remove button.
   **Describe your eyes and it designs for you.** Say something like "I have floaters" or "I'm presbyopic" and ClearView researches the condition on the web (OpenAI web search), works out what makes it worse on a screen and what helps, then designs a fresh setup for it. The panel shows **What I learned** and **What I changed**. While the AI works, a soft light band scans the page and its parts are outlined one by one, with live steps (Researching ✔, Designing ✔, Applying ✔). It is tied to the real work: nothing shows for quick answers, it stops the moment the answer is ready, and with Reduce motion it is a still outline. Afterwards the changed parts glow for a second. After each answer the box clears, ready for the next request, and ClearView remembers the conversation on that site, so follow-ups like "a bit darker" or "that didn't help" build on what it just did. "Remove my custom changes" starts the conversation fresh. This takes about 5 to 15 seconds and uses `gpt-6.2-sol`; quick tweaks stay on the fast model.

## What it does on every page

- **No ads, no pop-ups (on whenever ClearView is on):** ad networks are blocked before they load (Chrome's declarativeNetRequest, about 95 ad domains, including video ad networks) and leftover ad boxes are hidden. Cookie banners, newsletter and sign-up boxes, floating corner video ads and other pop-ups the site shows by itself are closed with their own Reject or Close button (or hidden if they have none), their dark backdrop goes, and scrolling works again. Pop-ups you open yourself stay open. Both can be switched off in the popup or Settings, and both stop on sites where ClearView is off.
- **Bigger, clearer text:** raises small text to your minimum size, switches to the readable Atkinson Hyperlegible font, and adds more space between lines, letters and words.
- **Contrast:** measures each piece of text against its real background and darkens or lightens it to WCAG 4.5:1 or 7:1. Or it switches the page to black on cream, light on dark, or yellow on black.
- **Easier to use:** underlined links, bigger buttons and checkboxes, a big mouse pointer, a strong keyboard focus outline, no ads, no sticky headers, no animations.
- **Off-screen alerts:** when an error, "added to cart" or warning message appears somewhere you're not looking, ClearView brings it to you. It offers **Take me there** and **Read aloud**.
- **Where is it?:** type or say "checkout", "login" or "price", and ClearView highlights the match and scrolls to it. It understands synonyms (for example, "sign in" finds "Log in"). If nothing matches and an API key is set, it asks the AI.
- **Colour blindness:** colours the person confuses are shifted (for red-green, greens become blue). Charts drawn in SVG are recoloured the same way, so they still match their legends. Photos, image files and embedded frames get a colour-correction filter (daltonization on linear light, based on Machado et al. 2009). **Colour boost** in the panel sets how strong it is (50–300%), live. Red-weak users also get brighter reds. Pale tints, like light green "success" and light pink "error" boxes, are separated too. Wherever colour alone carries meaning, a symbol is added: "In stock" becomes **✔ In stock**, "Payment failed" becomes **✖ Payment failed**, and price changes get **▲ / ▼**. Fields marked as errors get a dashed outline.
- **Light sensitivity:** a soft, warm dark mode (beige on warm dark grey, never pure white on black). Pictures and videos are dimmed, blue light is reduced with a warm tint, and animations and autoplaying video stop. Coloured buttons become dark tiles with a bright edge instead of bright blocks, and ClearView's own panel and pages go dark too.
- **See it colour blind:** a button in the panel shows the page the way a colour-blind person sees it, so others can see the problem and the fix.
- **📖 Focus view (Alt+Shift+R):** pulls the main text out of any article and shows it as one narrow column in the middle of the screen, without menus, sidebars or ads. You can make the text bigger or smaller and the column narrower or wider. It's built for tunnel vision but useful for everyone.
- **Tunnel vision:** shorter lines, headers and banners that stop sticking to the screen edges, and a big pointer. Messages that pop up **on screen but away from where you're looking** (a toast in the corner, for example) are brought to the pointer and can be read aloud.
- **Central vision loss (a blind spot in the middle):** a **side magnifier** shows the words under the pointer, very large, *above, below, left or right* of the pointer rather than under it. You choose the side, and it flips automatically near the screen edges. **Crosshair lines** through the pointer reach into side vision. You can **rest the pointer on a sentence to hear it**, and alerts are read aloud.
- **🔊 Read aloud (Alt+Shift+S):** opens Focus view and reads the page paragraph by paragraph, highlighting each word when the voice supports it. It has pause and speed controls, and you can click a paragraph to jump there. **👁 One word at a time** shows words one by one, very large, where you see best.
- **Enlarge pictures:** point at a picture, then press **Enlarge** to see it full screen with zoom.

The panel opens from the round button on every page or with **Alt+Shift+M**.

## Install (developer mode)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose this folder.
3. A welcome page opens. Take the vision test or pick a preset.

## AI setup (for the demo)

Open **Settings** and paste your OpenAI API key. The key:

- is stored only in this browser (`chrome.storage.local`), never in the code or this repo;
- is sent only to `api.openai.com`.

The default model is `gpt-6-luna` with reasoning off, the fastest current OpenAI model and the official replacement for `gpt-4o-mini` (which shuts down 14 Jan 2027). In Settings you can pick `gpt-6.2-sol` or `gpt-6.3-astra` instead; they are smarter but slower. Each answer shows how long the AI took. Set a small spending limit in your OpenAI account. Everything except "Tell us what you need" and the finder's fallback works without AI.

> Before sharing with real users, move the key to a small server so users never need one.

## Keyboard shortcuts

| Keys | Action |
|---|---|
| Alt+Shift+V | Open the ClearView popup |
| Alt+Shift+M | Open the panel on the page |
| Alt+Shift+F | Where is it? |
| Alt+Shift+C | Turn ClearView on or off for this site |
| Alt+Shift+R | Focus view on or off |
| Alt+Shift+S | Read this page aloud / stop |
| Alt+Shift+L | Hide the side magnifier for a moment |

## Testing with the demo page

`demo/index.html` is a shop page that is hard to read on purpose: tiny grey text, a sticky header, ads, and a login error that appears at the top while you're at the bottom.

```bash
cd demo && python3 -m http.server 8765
# open http://localhost:8765            (shop page)
# open http://localhost:8765/plates.html (colour plate test)
```

Things to try:

1. Pick **Low Vision → Mild**, then **Strong**, and compare.
2. Scroll down to **Sign in** and press **Sign in**. An alert should bring you the "Wrong password" message from the top of the page.
3. Open the panel, then search for "price" or "cart".
4. Pick **Colour Blind → Green-weak**. Then use **👁 See it colour blind** in the panel to compare the chart and order statuses before and after.

## How it works

```
manifest.json          MV3 manifest
background.js          USER stylesheet insertion, OpenAI calls, shortcuts
shared/profile.js      the profile: one description of the redesign
shared/presets.js      preset definitions
shared/color.js        colour parsing and WCAG contrast maths
content/engine.js      builds the stylesheet + the JS pass (text size, contrast, sticky)
content/alerts.js      off-screen alerts
content/finder.js      "Where is it?"
content/magnifier.js   enlarge pictures
content/ui.js          on-page panel (shadow DOM)
popup/ options/ welcome/ test/   extension pages
```

The vision test, the presets and the AI all produce the same thing: a **profile**. One engine applies it.

Text is made bigger in two steps. First, **page zoom** for that tab only: the site lays itself out again, so menus and sidebars adapt instead of cutting words off. Then any text that is still small is raised to the minimum.

The colour themes recolour **only what the site actually painted**. Backgrounds the site set become the theme colour, borders it drew become strong, coloured buttons become solid, and pale buttons get an outline. Invisible layers stay invisible, so nothing gets covered.

The stylesheet is inserted as a **user stylesheet**, so its rules win over the site's own CSS. A JavaScript pass handles text size, contrast fixes, colour marks and sticky headers, and it also runs on content added later.

Fonts: Atkinson Hyperlegible by the Braille Institute, under the SIL Open Font License (`fonts/OFL.txt`).
