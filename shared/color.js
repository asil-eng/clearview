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

  function toHsl(c) {
    const r = c.r / 255, g = c.g / 255, b = c.b / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return { h: 0, s: 0, l };
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: h * 60, s, l };
  }

  function fromHsl({ h, s, l }, a) {
    const k = (n) => (n + h / 30) % 12;
    const f = (n) => l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
    return { r: Math.round(f(0) * 255), g: Math.round(f(8) * 255), b: Math.round(f(4) * 255), a: a === undefined ? 1 : a };
  }

  /**
   * Shifts colours a colour-blind person confuses onto ones they can tell apart.
   *  red-green:   greens become blue (red stays warm), so "good" vs "bad" differ.
   *  blue-yellow: yellows become orange-red, blues get darker than greens.
   * Greys and pale tints are left alone. Calling it twice changes nothing more.
   */
  function remapForCvd(c, type) {
    if (!c || !SIM[type]) return c;
    const hsl = toHsl(c);
    // Pale tints count too: light green "success" vs light pink "error" boxes.
    if (hsl.s < 0.18 || hsl.l < 0.08 || hsl.l > 0.97) return c;
    const pale = hsl.l > 0.82;
    if (type === "red-green" || type === "red-weak") {
      if (hsl.h >= 75 && hsl.h <= 170) {
        // Greens become blue.
        return fromHsl({ h: 212, s: Math.max(hsl.s, pale ? 0.5 : 0.55), l: pale ? hsl.l : Math.min(hsl.l, 0.62) }, c.a);
      }
      if (type === "red-weak" && (hsl.h <= 20 || hsl.h >= 340) && !pale && hsl.s >= 0.35) {
        // Reds look dark and muddy when red-weak: make them brighter and pinker.
        return fromHsl({ h: 345, s: Math.max(hsl.s, 0.7), l: Math.max(hsl.l, 0.5) }, c.a);
      }
    }
    if (type === "blue-yellow") {
      if (hsl.h >= 40 && hsl.h <= 75) return fromHsl({ h: 14, s: Math.max(hsl.s, 0.6), l: pale ? hsl.l : Math.min(hsl.l, 0.55) }, c.a);
      if (hsl.h >= 195 && hsl.h <= 260 && !pale) return fromHsl({ h: hsl.h, s: hsl.s, l: Math.min(hsl.l, 0.35) }, c.a);
    }
    return c;
  }

  /** Is this a clearly red or clearly green colour? Returns "red", "green" or "". */
  function signalHue(c) {
    if (!c || c.a < 0.5) return "";
    const { h, s, l } = toHsl(c);
    if (s < 0.35 || l < 0.15 || l > 0.85) return "";
    if (h <= 15 || h >= 345) return "red";
    if (h >= 85 && h <= 160) return "green";
    return "";
  }

  /*
   * Colour-vision model: Machado et al. 2009 simulation matrices (severity 1.0).
   * They work on LINEAR light, so the SVG filters use linearRGB.
   *   red-green = green-weak (deuteranopia, the most common)
   *   red-weak  = protanopia
   *   blue-yellow = tritanopia
   */
  const SIM = {
    "red-green": [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
    "red-weak": [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
    "blue-yellow": [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]]
  };
  // Where the lost colour difference is moved to (daltonization).
  const SHIFT_RG = [[0, 0, 0], [0.7, 1, 0], [0.7, 0, 1]];
  const SHIFT_BY = [[1, 0, 0.7], [0, 1, 0.7], [0, 0, 0]];

  function toFilter(m) {
    return m.map((row) => row.map((v) => v.toFixed(4)).join(" ") + " 0 0").join("  ") + "  0 0 0 1 0";
  }

  /** Can this type be corrected by shifting colours? */
  function isRecolorType(type) {
    return Boolean(SIM[type]);
  }

  /** feColorMatrix values that show the page as this type sees it. */
  function simulateMatrix(type) {
    if (type === "complete") return toFilter([[0.2126, 0.7152, 0.0722], [0.2126, 0.7152, 0.0722], [0.2126, 0.7152, 0.0722]]);
    return SIM[type] ? toFilter(SIM[type]) : null;
  }

  /** feColorMatrix values that correct for this type. strength 1 = standard, up to 3 = strongest. */
  function correctionMatrix(type, strength) {
    const S = SIM[type];
    if (!S) return null;
    const k = Math.max(0.5, Math.min(3, Number(strength) || 1.5));
    const shift = type === "blue-yellow" ? SHIFT_BY : SHIFT_RG;
    const out = [];
    for (let i = 0; i < 3; i++) {
      out.push([]);
      for (let j = 0; j < 3; j++) {
        let v = i === j ? 1 : 0;
        for (let n = 0; n < 3; n++) v += k * shift[i][n] * ((n === j ? 1 : 0) - S[n][j]);
        out[i].push(v);
      }
    }
    return toFilter(out);
  }

  /** Takes blue light out (warm tint). amount 0-1. */
  function warmMatrix(amount) {
    const g = (1 - 0.12 * amount).toFixed(3);
    const b = (1 - 0.45 * amount).toFixed(3);
    return `1 0 0 0 0  0 ${g} 0 0 0  0 0 ${b} 0 0  0 0 0 1 0`;
  }

  CV.color = {
    warmMatrix,
    parse, luminance, contrast, over, mix, fixContrast, toCss, greyForContrast, toHsl, fromHsl,
    remapForCvd, signalHue, isRecolorType, simulateMatrix, correctionMatrix, BLACK, WHITE
  };
})(typeof globalThis !== "undefined" ? globalThis : self);
