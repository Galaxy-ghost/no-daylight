import type { Path } from "../../src/cloth/anatomy.ts";
import { Move } from "../../src/design/design.ts";
export function inspector(p: Path) {
  const left = Math.min(...p.x) - 3,
    top = Math.min(...p.y) - 3;
  const w = Math.ceil((Math.max(...p.x) + 3 - left) * 20),
    h = Math.ceil((Math.max(...p.y) + 3 - top) * 20);
  function cover(q: Path) {
    const map = new Uint8Array(w * h);
    let colour = 1;
    for (let i = 1; i < q.x.length; i++) {
      if (p.move[i] === Move.Colour) colour++;
      if (p.move[i] !== Move.Sew) continue;
      const x = q.x[i - 1],
        y = q.y[i - 1],
        dx = q.x[i] - x,
        dy = q.y[i] - y,
        len = Math.hypot(dx, dy);
      if (len <= 0.05) continue;
      const n = Math.ceil(len / 0.03);
      for (let j = 0; j <= 16; j++) {
        const o = j * (0.46 / 16) - 0.23,
          ox = (-dy / len) * o,
          oy = (dx / len) * o;
        for (let k = 0; k <= n; k++) {
          const t = k / n,
            ix = Math.floor((x + dx * t + ox - left) / 0.05),
            iy = Math.floor((y + dy * t + oy - top) / 0.05);
          map[ix + iy * w] = colour;
        }
      }
    }
    return map;
  }
  const base = cover(p);
  // Keep the original outline fixed. Erode by 0.5 mm to measure all interior hairlines.
  const dist = base.slice();
  for (let i = 0; i < base.length; i++) if (base[i]) dist[i] = Math.min(254, dist[i - 1], dist[i - w]) + 1;
  for (let i = base.length - 1; i >= 0; i--) if (base[i]) dist[i] = Math.min(dist[i], dist[i + 1] + 1, dist[i + w] + 1);
  function inspect(q: Path) {
    const map = cover(q);
    let bare = 0,
      lower = 0,
      wrong = 0;
    for (let j = 0; j < base.length; j++) {
      const hole = dist[j] > 10 && !map[j];
      if (hole) bare++;
      if (map[j] > 0 && base[j] > map[j]) lower++;
      if (map[j] && map[j] !== base[j]) wrong++;
    }
    return { bare: bare / 400, lower: lower / 400, wrong: wrong / 400 };
  }
  return inspect;
}
