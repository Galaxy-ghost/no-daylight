import { type Geometry, THREAD_MM } from "./geometry.ts";
export interface Grid {
  x: number;
  y: number;
  r: number;
  w: number;
  h: number;
}
// index of the nearest set pixel, for every pixel
function nearest(mask: Uint8Array, w: number, h: number) {
  const idx = new Int32Array(w * h).fill(-1),
    D = new Float32Array(w * h).fill(1e12);
  for (let i = 0; i < idx.length; i++)
    if (mask[i]) {
      idx[i] = i;
      D[i] = 0;
    }
  const tryAt = (k: number, x: number, y: number, j: number) => {
    const s = idx[j];
    if (s < 0) return;
    const dx = x - (s % w),
      dy = y - ((s / w) | 0),
      d = dx * dx + dy * dy;
    if (d < D[k]) {
      D[k] = d;
      idx[k] = s;
    }
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      if (!D[k]) continue;
      if (x) tryAt(k, x, y, k - 1);
      if (y) {
        tryAt(k, x, y, k - w);
        if (x) tryAt(k, x, y, k - w - 1);
        if (x < w - 1) tryAt(k, x, y, k - w + 1);
      }
    }
    for (let x = w - 2; x >= 0; x--) {
      const k = y * w + x;
      if (D[k]) tryAt(k, x, y, k + 1);
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const k = y * w + x;
      if (!D[k]) continue;
      if (x < w - 1) tryAt(k, x, y, k + 1);
      if (y < h - 1) {
        tryAt(k, x, y, k + w);
        if (x) tryAt(k, x, y, k + w - 1);
        if (x < w - 1) tryAt(k, x, y, k + w + 1);
      }
    }
    for (let x = 1; x < w; x++) {
      const k = y * w + x;
      if (D[k]) tryAt(k, x, y, k - 1);
    }
  }
  return { idx, D };
}
function coverage(design: Geometry, g: Grid) {
  const c = document.createElement("canvas");
  c.width = g.w;
  c.height = g.h;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.setTransform(g.r, 0, 0, g.r, -g.x * g.r, -g.y * g.r);
  x.lineWidth = THREAD_MM;
  x.lineCap = "butt";
  for (const i of design.stitches) {
    x.beginPath();
    x.moveTo(design.x[i - 1] ?? 0, design.y[i - 1] ?? 0);
    x.lineTo(design.x[i], design.y[i]);
    x.stroke();
  }
  const d = x.getImageData(0, 0, g.w, g.h).data,
    o = new Uint8Array(g.w * g.h);
  for (let i = 0; i < o.length; i++) o[i] = d[4 * i + 3] > 110 ? 1 : 0;
  return o;
}
// when each spot is first covered, 1..255 through the sewing order; playback lights a gap only after its fill is down
export function firstCover(design: Geometry, g: Grid) {
  const c = document.createElement("canvas");
  c.width = g.w;
  c.height = g.h;
  const x = c.getContext("2d", { willReadFrequently: true })!,
    n = design.move.length;
  x.setTransform(g.r, 0, 0, g.r, -g.x * g.r, -g.y * g.r);
  x.lineWidth = THREAD_MM + 0.15;
  for (let k = design.stitches.length - 1; k >= 0; k--) {
    const i = design.stitches[k];
    x.strokeStyle = `rgb(${1 + Math.floor((i / n) * 254)},0,0)`;
    x.beginPath();
    x.moveTo(design.x[i - 1] ?? 0, design.y[i - 1] ?? 0);
    x.lineTo(design.x[i], design.y[i]);
    x.stroke();
  }
  const d = x.getImageData(0, 0, g.w, g.h).data,
    o = new Uint8Array(g.w * g.h);
  for (let i = 0; i < o.length; i++) o[i] = d[4 * i + 3] > 200 ? d[4 * i] : 255;
  return o;
}
// ridges run straight out from the edge of the work, the way cloth really puckers
export function puckerField(design: Geometry) {
  const [x0, y0, x1, y1] = design.box,
    pad = 46,
    w = Math.ceil(512 * Math.min(1, (x1 - x0 + 2 * pad) / (y1 - y0 + 2 * pad))),
    h = Math.round((w * (y1 - y0 + 2 * pad)) / (x1 - x0 + 2 * pad)),
    mm = (x1 - x0 + 2 * pad) / w;
  const g = { x: x0 - pad, y: y0 - pad, r: 1 / mm, w, h },
    cov = coverage(design, g),
    { idx, D } = nearest(cov, w, h);
  const inv = cov.map((v) => 1 - v),
    inn = nearest(inv, w, h).D,
    o = new Float32Array(w * h * 4);
  const N = (x: number, y: number) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      f = x - i,
      k = y - j,
      a = f * f * (3 - 2 * f),
      b = k * k * (3 - 2 * k),
      H = (p: number, q: number) => {
        const s = Math.sin(p * 127.1 + q * 311.7) * 43758.5453;
        return s - Math.floor(s);
      };
    return (H(i, j) * (1 - a) + H(i + 1, j) * a) * (1 - b) + (H(i, j + 1) * (1 - a) + H(i + 1, j + 1) * a) * b;
  };
  for (let k = 0; k < w * h; k++) {
    const x = k % w,
      y = (k / w) | 0,
      d = Math.sqrt(D[k]) * mm,
      s = idx[k],
      bx = (s % w) * mm,
      by = ((s / w) | 0) * mm;
    const fade = Math.min(1, x / 24, y / 24, (w - 1 - x) / 24, (h - 1 - y) / 24);
    const rise = Math.min(1, d / 2.2);
    o[4 * k] =
      (1 - 2.4 * Math.abs(N(bx * 0.15 + 3, by * 0.15) - 0.5) - 0.45) *
      3.4 *
      (0.25 + 0.75 * rise) *
      Math.exp(-d / 26) *
      fade;
    o[4 * k + 1] = (N(bx * 0.42, by * 0.42 + 9) - 0.5) * 2.6 * (0.25 + 0.75 * rise) * Math.exp(-d / 9) * fade;
    o[4 * k + 2] = cov[k] ? Math.min(1, (Math.sqrt(inn[k]) * mm) / 2.2) * 2.4 : -0.6 * Math.exp(-d / 1.4);
  }
  for (let c = 0; c < 3; c++)
    for (let pass = 0; pass < 3; pass++)
      for (const st of [1, w]) {
        // soften the joins
        const t = new Float32Array(w * h);
        for (let k = 0; k < w * h; k++) t[k] = o[4 * k + c];
        for (let k = w; k < w * h - w; k++) o[4 * k + c] = (t[k - st] + 2 * t[k] + t[k + st]) / 4;
      }
  return { data: o, w, h, rect: [g.x, g.y, w * mm, h * mm] };
}
