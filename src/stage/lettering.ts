import source from "./glyphs.json?raw";

const GLYPHS: Record<string, [number, number[][]]> = JSON.parse(source);
GLYPHS["\u00a0"] = GLYPHS[" "];
// ---------- sewing words and shapes ----------
export const INK = "#11131f",
  CREAM = "#fff1cf",
  NAVY = "#1d2a4d",
  SUN = "#ffd21f",
  PALE = "#ffe9d6";
const glyph = (ch: string) => GLYPHS[ch] || GLYPHS["?"];
const isWide = (ch: string) => ch.charCodeAt(0) > 0x2e80;
export const textWidth = (s: string, size: number, track: number) =>
  [...s].reduce((w, c) => w + (glyph(c)[0] * size) / 1000 + track * size, 0);
export function wrap(s: string, size: number, max: number | undefined, track: number) {
  if (!max || textWidth(s, size, track) <= max) return [s];
  // A measure stays whole: a hard space holds the number to its unit.
  const parts = [...s].some(isWide) ? s.match(/[\d.,]+\u00a0[^\s，。]+|./gu)! : s.split(/(?<= )/),
    out = [""];
  for (const p of parts) {
    const cur = out[out.length - 1];
    if (cur && textWidth((cur + p).trimEnd(), size, track) > max && !"，。、？".includes(p)) out.push(p);
    else out[out.length - 1] += p;
  }
  return out.map((l) => l.trim());
}
// one thread following the pen: a stitch ends where the line bends or gets long
function backstitch(pts: number[][], long: number, out: number[]) {
  let a = 0,
    turned = 0;
  for (let i = 1; i < pts.length; i++) {
    const last = i === pts.length - 1;
    let t = 0;
    if (!last) {
      const u = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]),
        v = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]);
      t = Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u)));
    }
    turned += t;
    if (last || turned > 0.24) {
      const [x0, y0] = pts[a],
        [x1, y1] = pts[i],
        n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / long));
      for (let k = 0; k < n; k++)
        out.push(
          x0 + ((x1 - x0) * k) / n,
          y0 + ((y1 - y0) * k) / n,
          x0 + ((x1 - x0) * (k + 1)) / n,
          y0 + ((y1 - y0) * (k + 1)) / n,
        );
      a = i;
      turned = 0;
    }
  }
}
// a satin column: thread laid across the pen line from side to side
function satin(pts: number[][], half: number, gap: number, out: number[]) {
  const L = [0];
  for (let i = 1; i < pts.length; i++)
    L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = L[L.length - 1],
    closed =
      total > half * 4 &&
      Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < half * 0.4;
  const at = (s: number) => {
    if (closed) s = ((s % total) + total) % total;
    const c = Math.max(0, Math.min(total, s));
    let i = 1;
    while (i < L.length - 1 && L[i] < c) i++;
    const f = (c - L[i - 1]) / (L[i] - L[i - 1] || 1),
      a = pts[i - 1],
      b = pts[i],
      d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      over = s - c;
    return [
      a[0] + (b[0] - a[0]) * f + ((b[0] - a[0]) / d) * over,
      a[1] + (b[1] - a[1]) * f + ((b[1] - a[1]) / d) * over,
    ];
  };
  const ext = closed ? 0 : half * 0.9,
    n = Math.max(2, Math.round((total + 2 * ext) / gap));
  let flip = 1;
  for (let k = 0; k <= n; k++) {
    const s = -ext + ((total + 2 * ext) * k) / n,
      c = at(s),
      a = at(s - half * 0.8),
      b = at(s + half * 0.8),
      d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      nx = (-(b[1] - a[1]) / d) * half * flip,
      ny = ((b[0] - a[0]) / d) * half * flip;
    const j = Math.sin(k * 12.9 + c[0]) * 0.5 * half * 0.1,
      e = 1 + j / half;
    out.push(c[0] - nx * e, c[1] - ny * e, c[0] + nx * e, c[1] + ny * e);
    flip = -flip;
  }
}
export function sewLine(
  s: string,
  x: number,
  y: number,
  size: number,
  o: { half?: number; thread: number; track: number },
  out: number[],
) {
  for (const ch of s) {
    const [adv, strokes] = glyph(ch);
    for (const st of strokes) {
      const p = [];
      for (let i = 0; i < st.length; i += 2) p.push([x + (st[i] * size) / 1000, y + (st[i + 1] * size) / 1000]);
      if (o.half) satin(p, o.half, o.thread * 0.74, out);
      else backstitch(p, Math.max(5.5, size * 0.3), out);
    }
    x += (adv * size) / 1000 + o.track * size;
  }
}
export function sewPatch(x: number, y: number, w: number, h: number, thread: number, out: number[]) {
  // satin block with soft shoulders, sewn in two overlapping rows so no stitch is too long
  const r = h * 0.34,
    n = Math.round(w / (thread * 0.7));
  for (let k = 0; k <= n; k++) {
    const t = (k / n) * w,
      e = Math.min(t, w - t),
      cut = e < r ? r - Math.sqrt(r * r - (r - e) ** 2) : 0,
      wob = Math.sin(k * 7.7) * 1.1;
    const a = y + cut * 0.9 + wob,
      b = y + h - cut * 0.9 + Math.sin(k * 5.1) * 1.1,
      sl = h * 0.1;
    if (k & 1) out.push(x + t - sl, b, x + t + sl, a);
    else out.push(x + t + sl, a, x + t - sl, b);
  }
}
export function running(x0: number, y0: number, x1: number, y1: number, dash: number, gap: number, out: number[]) {
  const L = Math.hypot(x1 - x0, y1 - y0),
    n = Math.max(1, Math.round((L + gap) / (dash + gap))),
    s = (L + gap) / n,
    d = s - gap;
  for (let k = 0; k < n; k++) {
    const a = (k * s) / L,
      b = (k * s + d) / L;
    out.push(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a, x0 + (x1 - x0) * b, y0 + (y1 - y0) * b);
  }
}
