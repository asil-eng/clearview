/*
 * Colour-dot plates (Ishihara-style), drawn with code so no copyrighted
 * images are needed. Not a medical test: a quick screen check only.
 *
 * Within each plate the number and background dots have overlapping
 * brightness, so only colour (not lightness) reveals the number.
 */
(function () {
  const CV = (window.ClearView = window.ClearView || {});

  const PALETTES = {
    // Everyone should see this one (differs in brightness too).
    control: {
      fig: ["#1f3a68", "#2a4a80", "#24406f", "#1b3360"],
      bg: ["#e8d9b5", "#ddcca3", "#f0e4c4", "#e3d2aa"]
    },
    // Orange-red vs olive-green: hard for red-green colour blindness.
    "red-green": {
      fig: ["#d0633a", "#e0703f", "#e8794e", "#f39a66"],
      bg: ["#6f8f3c", "#7c9a45", "#8fb55a", "#a0b860"]
    },
    // Blue vs sea-green: hard for blue-yellow colour blindness.
    "blue-yellow": {
      fig: ["#5b8fd6", "#6a9be0", "#4f82c8", "#7aa6e6"],
      bg: ["#57a58a", "#64b096", "#4b977d", "#72ba9f"]
    }
  };

  function pick(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  function drawPlate(canvas, number, kind) {
    const size = 360;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);

    // Mask with the number.
    const mask = document.createElement("canvas");
    mask.width = mask.height = size;
    const m = mask.getContext("2d", { willReadFrequently: true });
    m.fillStyle = "#000";
    m.textAlign = "center";
    m.textBaseline = "middle";
    const digits = String(number).length;
    m.font = `bold ${digits > 1 ? 200 : 240}px Arial, Helvetica, sans-serif`;
    m.fillText(String(number), size / 2, size / 2 + 10);
    const data = m.getImageData(0, 0, size, size).data;
    const inside = (x, y) => {
      x = Math.round(x);
      y = Math.round(y);
      if (x < 0 || y < 0 || x >= size || y >= size) return false;
      return data[(y * size + x) * 4 + 3] > 128;
    };

    const pal = PALETTES[kind];
    const R = size / 2 - 4;
    const cx = size / 2;
    const cy = size / 2;
    const cell = 20;
    const grid = new Map();
    const key = (gx, gy) => gx + "," + gy;

    ctx.fillStyle = "#fbfaf6";
    ctx.beginPath();
    ctx.arc(cx, cy, R + 3, 0, Math.PI * 2);
    ctx.fill();

    let placed = 0;
    for (let tries = 0; tries < 14000 && placed < 1400; tries++) {
      const r = 3 + Math.random() * 6.5;
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * (R - r);
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d;
      const gx = Math.floor(x / cell);
      const gy = Math.floor(y / cell);
      let ok = true;
      for (let i = -1; i <= 1 && ok; i++) {
        for (let j = -1; j <= 1 && ok; j++) {
          const list = grid.get(key(gx + i, gy + j));
          if (!list) continue;
          for (const c of list) {
            if ((c.x - x) ** 2 + (c.y - y) ** 2 < (c.r + r + 1.2) ** 2) {
              ok = false;
              break;
            }
          }
        }
      }
      if (!ok) continue;
      const k = key(gx, gy);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push({ x, y, r });
      placed++;
      const s = r * 0.6;
      const fig =
        inside(x, y) || inside(x + s, y) || inside(x - s, y) || inside(x, y + s) || inside(x, y - s);
      ctx.fillStyle = pick(fig ? pal.fig : pal.bg);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  CV.plates = { drawPlate };
})();
