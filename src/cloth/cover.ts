import { Move } from "../design/design.ts";
import type { Path } from "./anatomy.ts";

export function surface(p: Path) {
  const left = p.x.reduce((a, b) => Math.min(a, b), Infinity) - 3,
    top = p.y.reduce((a, b) => Math.min(a, b), Infinity) - 3;
  const w = Math.ceil((p.x.reduce((a, b) => Math.max(a, b), -Infinity) + 3 - left) * 20),
    h = Math.ceil((p.y.reduce((a, b) => Math.max(a, b), -Infinity) + 3 - top) * 20);
  const cell = (x: number, y: number) => Math.floor((x - left) / 0.05) + Math.floor((y - top) / 0.05) * w;
  const colours = new Int32Array(p.x.length);
  let colour = 1;
  for (let i = 0; i < p.x.length; i++) {
    if (p.move[i] === Move.Colour) colour++;
    colours[i] = colour;
  }
  function draw(q: Path, owner: Uint16Array | Uint32Array) {
    owner.fill(0);
    const ox = new Float64Array(17),
      oy = new Float64Array(17);
    for (let i = 1; i < p.x.length; i++) {
      if (p.move[i] !== Move.Sew) continue;
      const x = q.x[i - 1],
        y = q.y[i - 1],
        dx = q.x[i] - x,
        dy = q.y[i] - y,
        len = Math.hypot(dx, dy);
      if (len <= 0.05) continue;
      const n = Math.ceil(len / 0.03);
      for (let j = 0; j <= 16; j++) {
        const o = j * (0.46 / 16) - 0.23;
        ox[j] = (-dy / len) * o;
        oy[j] = (dx / len) * o;
      }
      for (let k = 0; k <= n; k++) {
        const t = k / n,
          a = x + dx * t,
          b = y + dy * t;
        for (let j = 0; j <= 16; j++) owner[cell(a + ox[j], b + oy[j])] = i;
      }
    }
  }
  // The fine grid has four times as many cells as the gap map.
  // Each owner only needs to hold a record index.
  const Owner = p.x.length <= 65536 ? Uint16Array : Uint32Array;
  const before = new Owner(w * h),
    after = new Owner(w * h);
  draw(p, before);
  const owner = (x: number, y: number) => before[cell(x, y)];
  const neighbours = [-1, 1, w, -w, w + 1, w - 1, -w + 1, -w - 1];
  function inspect(q: Path) {
    draw(q, after);
    const bad = new Set<number>();
    for (let j = 0; j < before.length; j++) {
      if (!before[j] || before[j] === after[j]) continue;
      const old = colours[before[j]],
        now = after[j] ? colours[after[j]] : 0;
      if (now >= old) continue;
      // At the outside contour, a one-sample shift is not an interior hole.
      if (!now && neighbours.some((d) => !before[j + d])) continue;
      for (const k of [before[j] - 1, before[j], after[j] - 1, after[j]])
        if (k >= 0 && (q.x[k] !== p.x[k] || q.y[k] !== p.y[k])) bad.add(k);
    }
    return bad;
  }
  function wrong(q: Path) {
    draw(q, after);
    let cells = 0;
    for (let j = 0; j < before.length; j++)
      if (after[j] && (!before[j] || colours[after[j]] !== colours[before[j]])) cells++;
    return cells / 400;
  }
  return { owner, inspect, wrong };
}
