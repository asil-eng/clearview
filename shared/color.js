/*
 * Colour helpers: parsing CSS colours and WCAG contrast maths.
 */
(function (root) {
  const CV = (root.ClearView = root.ClearView || {});

  let probeCtx = null;

  /** Parses any CSS colour string into {r, g, b, a} (0-255, alpha 0-1), or null. */
  function parse(str) {
    if (!str) return null;
    str = String(str).trim();
    if (str === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
    let m = str.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i);
    if (m) {
      let a = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      return { r: +m[1], g: +m[2], b: +m[3], a };
    }
    m = str.match(/^#([0-9a-f]{3,8})$/i);
    if (m) {
      let h = m[1];
      if (h.length === 3 || h.length === 4) h = h.split("").map((c) => c + c).join("");
      const n = parseInt(h.slice(0, 6), 16);
      const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
      return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a };
    }
    // Anything else (oklch, color(), named colours): let the browser convert it.
    if (typeof OffscreenCanvas === "undefined" && typeof document === "undefined") return null;
    try {
      if (!probeCtx) {
        const canvas =
          typeof OffscreenCanvas !== "undefined"
            ? new OffscreenCanvas(1, 1)
            : Object.assign(document.createElement("canvas"), { width: 1, height: 1 });
        probeCtx = canvas.getContext("2d", { willReadFrequently: true });
      }
      probeCtx.clearRect(0, 0, 1, 1);
      probeCtx.fillStyle = "#000";
      probeCtx.fillStyle = str;
      probeCtx.fillRect(0, 0, 1, 1);
      const d = probeCtx.getImageData(0, 0, 1, 1).data;
      return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
    } catch (e) {
      return null;
    }
  }

  function channel(c) {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function luminance(c) {
    return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
  }

  function contrast(a, b) {
    const la = luminance(a);
    const lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  /** Paints colour `top` (with alpha) over opaque colour `bottom`. */
  function over(top, bottom) {
    const a = top.a;
    return {
      r: Math.round(top.r * a + bottom.r * (1 - a)),
      g: Math.round(top.g * a + bottom.g * (1 - a)),
      b: Math.round(top.b * a + bottom.b * (1 - a)),
      a: 1
    };
  }

  function mix(a, b, t) {
    return {
      r: Math.round(a.r + (b.r - a.r) * t),
      g: Math.round(a.g + (b.g - a.g) * t),
      b: Math.round(a.b + (b.b - a.b) * t),
      a: 1
    };
  }

  const BLACK = { r: 0, g: 0, b: 0, a: 1 };
  const WHITE = { r: 255, g: 255, b: 255, a: 1 };

  /**
   * Returns the closest colour to `fg` that reaches `target` contrast on `bg`.
   * Moves toward black on light backgrounds and toward white on dark ones.
   */
  function fixContrast(fg, bg, target) {
    if (contrast(fg, bg) >= target) return fg;
    const toward = contrast(BLACK, bg) >= contrast(WHITE, bg) ? BLACK : WHITE;
    for (let t = 0.1; t <= 1.0001; t += 0.1) {
      const c = mix(fg, toward, t);
      if (contrast(c, bg) >= target) return c;
    }
    return toward;
  }

  function toCss(c) {
    return c.a === undefined || c.a >= 1
      ? `rgb(${c.r}, ${c.g}, ${c.b})`
      : `rgba(${c.r}, ${c.g}, ${c.b}, ${c.a})`;
  }

  /** A grey on white that has exactly (about) the given contrast ratio. */
  function greyForContrast(ratio) {
    // L(white)=1 -> (1.05)/(L+0.05) = ratio -> L = 1.05/ratio - 0.05
    const L = Math.max(0, 1.05 / ratio - 0.05);
    const c = L <= 0.03928 / 12.92 ? L * 12.92 : 1.055 * Math.pow(L, 1 / 2.4) - 0.055;
    const v = Math.round(Math.min(1, Math.max(0, c)) * 255);
    return { r: v, g: v, b: v, a: 1 };
  }

  CV.color = { parse, luminance, contrast, over, mix, fixContrast, toCss, greyForContrast, BLACK, WHITE };
})(typeof globalThis !== "undefined" ? globalThis : self);
