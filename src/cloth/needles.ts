import { Move } from "../design/design.ts";
import type { Path } from "./anatomy.ts";

function key(x: number, y: number) {
  return Math.round(10 * x) * 1e6 + Math.round(10 * y);
}

function locked(p: Path) {
  const mask = new Uint8Array(p.x.length);
  for (let i = 0; i < p.x.length; i++) {
    if (p.move[i] !== Move.Sew || !i || p.move[i + 1] !== Move.Sew) mask[i] = 1;
    if (!i || p.move[i] !== Move.Sew) continue;
    const len = Math.hypot(p.x[i] - p.x[i - 1], p.y[i] - p.y[i - 1]);
    if (len < 0.3 - 1e-8 || len > 12.1 + 1e-8) mask[i] = mask[i - 1] = 1;
    // A tie returns to a nearby hole after two or three short moves.
    if (len <= 1.2 + 1e-8)
      for (const n of [2, 3]) {
        if (i >= n && Math.hypot(p.x[i] - p.x[i - n], p.y[i] - p.y[i - n]) <= 0.21) mask.fill(1, i - n, i + 1);
      }
  }
  return mask;
}

export function needles(p: Path) {
  const fixed = locked(p);
  const x = p.x.slice(),
    y = p.y.slice();
  const q = { x, y, move: p.move };
  const original = new Set<number>(),
    occupied = new Set<number>();
  for (let i = 0; i < x.length; i++) if (p.move[i] === Move.Sew) original.add(key(x[i], y[i]));
  function legal(i: number, a: number, b: number) {
    if (a === p.x[i] && b === p.y[i]) return true;
    if (fixed[i] || original.has(key(a, b)) || occupied.has(key(a, b))) return false;
    // Even after either neighbour is restored, both stitches must still be legal.
    for (const k of [i - 1, i + 1]) {
      for (const point of [p, q]) {
        const u = a - point.x[k],
          v = b - point.y[k];
        if (u * (p.x[i] - p.x[k]) + v * (p.y[i] - p.y[k]) <= 1e-8) return false;
        const l = Math.hypot(u, v);
        if (l < 0.3 - 1e-8 || l > 12.1 + 1e-8) return false;
      }
    }
    return true;
  }
  function place(i: number, a: number, b: number) {
    occupied.delete(key(x[i], y[i]));
    x[i] = a;
    y[i] = b;
    if (a !== p.x[i] || b !== p.y[i]) occupied.add(key(a, b));
  }
  return { q, fixed, legal, place };
}
export type Needles = ReturnType<typeof needles>;
