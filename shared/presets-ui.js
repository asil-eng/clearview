/*
 * Renders the preset cards. Used by the popup and the welcome page.
 */
(function (root) {
  const CV = (root.ClearView = root.ClearView || {});

  function el(tag, attrs, children) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const c of [].concat(children || [])) if (c) n.append(c);
    return n;
  }

  /**
   * @param {HTMLElement} container
   * @param {object} profile current profile
   * @param {(id: string, level: string|null) => void} onPick level null = turn off
   */
  function renderPresetCards(container, profile, onPick) {
    container.textContent = "";
    const active = profile && profile.source === "preset" ? profile.presets : [];
    for (const p of CV.PRESETS) {
      const current = active.find((a) => a.id === p.id);
      const isCurrent = Boolean(current);
      const card = el("div", { class: `preset${p.built ? "" : " soon"}${isCurrent ? " current" : ""}` });
      card.append(
        el("div", { class: "head" }, [
          el("span", { class: "emoji", text: p.emoji, "aria-hidden": "true" }),
          el("h3", { text: p.name }),
          p.built ? null : el("span", { class: "badge", text: "Coming soon" }),
          isCurrent ? el("span", { class: "badge on", text: "ON" }) : null
        ]),
        el("p", { class: "who", text: p.who })
      );
      if (p.built) {
        const row = el("div", { class: "row", role: "group", "aria-label": `${p.name} strength` });
        let about = null;
        for (const [key, lvl] of Object.entries(p.levels)) {
          const on = isCurrent && current.level === key;
          row.append(
            el("button", {
              class: "btn",
              type: "button",
              "aria-pressed": on ? "true" : "false",
              text: lvl.name,
              "aria-label": on ? `${p.name}: ${lvl.name} is on. Press to turn it off.` : `${p.name}: ${lvl.name}. ${lvl.about}`,
              title: on ? "Tap again to turn off" : "",
              onclick: () => onPick(p.id, key)
            })
          );
          if (on) about = lvl.about;
        }
        card.append(row);
        card.append(el("p", { class: "about", text: about || p.levels[p.defaultLevel].about }));
        if (isCurrent) {
          card.append(
            el("button", {
              class: "btn off",
              type: "button",
              text: `Turn off ${p.name}`,
              onclick: () => onPick(p.id, null)
            })
          );
        }
      }
      container.append(card);
    }
  }

  CV.renderPresetCards = renderPresetCards;
  CV.el = el;
})(typeof globalThis !== "undefined" ? globalThis : self);
