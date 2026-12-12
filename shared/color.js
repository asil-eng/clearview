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
    if (!c || (type !== "red-green" && type !== "blue-yellow")) return c;
    const hsl = toHsl(c);
    if (hsl.s < 0.25 || hsl.l < 0.08 || hsl.l > 0.94) return c;
    if (type === "red-green" && hsl.h >= 75 && hsl.h <= 170) {
      return fromHsl({ h: 212, s: Math.max(hsl.s, 0.55), l: Math.min(hsl.l, 0.62) }, c.a);
    }
    if (type === "blue-yellow") {
      if (hsl.h >= 40 && hsl.h <= 75) return fromHsl({ h: 14, s: Math.max(hsl.s, 0.6), l: Math.min(hsl.l, 0.55) }, c.a);
      if (hsl.h >= 195 && hsl.h <= 260) return fromHsl({ h: hsl.h, s: hsl.s, l: Math.min(hsl.l, 0.35) }, c.a);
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
   * SVG feColorMatrix values (Machado et al. 2009 simulation, severity 1.0;
   * correction = daltonization: I + shift * (I - simulation)).
   */
  const CVD_MATRIX = {
    simulate: {
      "red-green": "0.3673 0.8606 -0.2280 0 0  0.2801 0.6725 0.0474 0 0  -0.0118 0.0429 0.9689 0 0  0 0 0 1 0",
      "blue-yellow": "1.2555 -0.0767 -0.1788 0 0  -0.0784 0.9308 0.1476 0 0  0.0047 0.6914 0.3039 0 0  0 0 0 1 0",
      complete: "0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  0 0 0 1 0"
    },
    correct: {
      "red-green": "1 0 0 0 0  0.1628 0.7250 0.1122 0 0  0.4547 -0.6454 1.1907 0 0  0 0 0 1 0",
      "blue-yellow": "0.7412 -0.4072 0.6660 0 0  0.0751 0.5852 0.3397 0 0  0 0 1 0 0  0 0 0 1 0"
    }
  };

  /** Takes blue light out (warm tint). amount 0-1. */
  function warmMatrix(amount) {
    const g = (1 - 0.12 * amount).toFixed(3);
    const b = (1 - 0.45 * amount).toFixed(3);
    return `1 0 0 0 0  0 ${g} 0 0 0  0 0 ${b} 0 0  0 0 0 1 0`;
  }

  CV.color = {
    warmMatrix,
    parse, luminance, contrast, over, mix, fixContrast, toCss, greyForContrast, toHsl, fromHsl,
    remapForCvd, signalHue, CVD_MATRIX, BLACK, WHITE
  };
})(typeof globalThis !== "undefined" ? globalThis : self);
