/*
 * Click-to-enlarge pictures: hovering a picture shows an "Enlarge" button;
 * the viewer shows it full-screen with zoom in/out.
 */
(function () {
  const CV = (window.ClearView = window.ClearView || {});
  const MIN_SIZE = 60;

  let active = false;
  let btn = null;
  let viewer = null;
  let current = null;
  let hideTimer = 0;
  let zoom = 1;
  let lastFocus = null;

  function sourceOf(img) {
    return img.currentSrc || img.src;
  }

  function ensure() {
    if (btn) return;
    const h = CV.ui.h;
    btn = h("button", { class: "zoom-btn", type: "button", hidden: true, text: "🔍 Enlarge", "aria-label": "Enlarge this picture" });
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (current) open(current);
    });
    btn.addEventListener("mouseenter", () => clearTimeout(hideTimer));
    btn.addEventListener("mouseleave", scheduleHide);

    const img = h("img", { alt: "" });
    const stage = h("div", { class: "stage" }, [img]);
    const zoomText = h("span", { class: "btn", "aria-live": "polite", text: "100%" });
    const setZoom = (z) => {
      zoom = Math.max(0.25, Math.min(8, z));
      img.style.width = Math.round(img.naturalWidth * zoom) + "px";
      zoomText.textContent = Math.round(zoom * 100) + "%";
    };
    viewer = h("div", { class: "viewer", role: "dialog", "aria-modal": "true", "aria-label": "Enlarged picture", hidden: true }, [
      h("div", { class: "bar" }, [
        h("button", { class: "btn", type: "button", text: "− Zoom out", onclick: () => setZoom(zoom / 1.25) }),
        zoomText,
        h("button", { class: "btn", type: "button", text: "+ Zoom in", onclick: () => setZoom(zoom * 1.25) }),
        h("button", { class: "btn", type: "button", text: "Fit to screen", onclick: () => fit() }),
        h("button", { class: "btn primary", type: "button", text: "✕ Close", onclick: close })
      ]),
      stage
    ]);
    const fit = () => {
      const w = window.innerWidth - 40;
      const hgt = window.innerHeight - 110;
      setZoom(Math.min(w / (img.naturalWidth || 1), hgt / (img.naturalHeight || 1)));
    };
    viewer._img = img;
    viewer._fit = fit;
    viewer._setZoom = setZoom;
    viewer.addEventListener("keydown", (e) => {
      if (e.key === "Escape") close();
      if (e.key === "+" || e.key === "=") setZoom(zoom * 1.25);
      if (e.key === "-") setZoom(zoom / 1.25);
    });
    stage.addEventListener(
      "wheel",
      (e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        setZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
      },
      { passive: false }
    );
    CV.ui.root.append(btn, viewer);
  }

  function open(img) {
    ensure();
    lastFocus = document.activeElement;
    btn.hidden = true;
    viewer._img.alt = img.alt || "";
    viewer._img.onload = () => viewer._fit();
    viewer._img.src = sourceOf(img);
    viewer.hidden = false;
    if (viewer._img.complete) viewer._fit();
    viewer.querySelector(".btn.primary").focus();
  }

  function close() {
    if (!viewer) return;
    viewer.hidden = true;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (btn) btn.hidden = true;
      current = null;
    }, 600);
  }

  function onOver(e) {
    const img = e.target;
    if (!img || img.localName !== "img") return;
    const r = img.getBoundingClientRect();
    if (r.width < MIN_SIZE || r.height < MIN_SIZE || !sourceOf(img)) return;
    ensure();
    clearTimeout(hideTimer);
    current = img;
    btn.hidden = false;
    btn.style.left = Math.max(8, Math.min(r.right - 140, window.innerWidth - 150)) + "px";
    btn.style.top = Math.max(8, r.top + 8) + "px";
  }

  function onOut(e) {
    if (e.target && e.target.localName === "img") scheduleHide();
  }

  function start(p) {
    stop();
    if (!p.enlargeImages) return;
    active = true;
    document.addEventListener("mouseover", onOver, true);
    document.addEventListener("mouseout", onOut, true);
    window.addEventListener("scroll", scheduleHide, { passive: true, capture: true });
  }

  function stop() {
    if (!active) return;
    active = false;
    document.removeEventListener("mouseover", onOver, true);
    document.removeEventListener("mouseout", onOut, true);
    window.removeEventListener("scroll", scheduleHide, true);
    if (btn) btn.hidden = true;
    close();
  }

  CV.magnifier = { start, stop };
})();
