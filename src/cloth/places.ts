import type { Path } from "./anatomy.ts";
import { grid } from "./gaps.ts";
import type { Gap, Prediction } from "./index.ts";
import type { seams } from "./plan.ts";

// Grow the openings towards one another on a half-millimetre grid. Where
// two repairs meet within 3 mm they share the same pull and the same vote.
export function places(p: Path, before: Prediction) {
  const box = grid(p, p);
  const width = Math.ceil(box.columns / 5),
    height = Math.ceil(box.rows / 5);
  const tile = (x: number, y: number) =>
    Math.min(width - 1, Math.max(0, Math.floor((x - box.left) * 2))) +
    Math.min(height - 1, Math.max(0, Math.floor((y - box.top) * 2))) * width;
  const owner = new Int32Array(width * height).fill(-1);
  const queue = new Int32Array(owner.length);
  const ids = before.gaps.map((_, i) => i);
  function root(i: number): number {
    if (ids[i] !== i) ids[i] = root(ids[i]);
    return ids[i];
  }
  function join(a: number, b: number) {
    ids[root(b)] = root(a);
  }
  let end = 0;
  function seed(t: number, i: number) {
    if (owner[t] >= 0) join(i, owner[t]);
    else {
      queue[end++] = t;
      owner[t] = i;
    }
  }
  function openings() {
    for (const [i, g] of before.gaps.entries()) {
      for (let k = 0; k < g.cells.length; k += 2) seed(tile(g.cells[k], g.cells[k + 1]), i);
    }
  }
  function grow() {
    let head = 0;
    for (let round = 0; head < end; round++) {
      const stop = end;
      for (; head < stop; head++) {
        const t = queue[head],
          col = t % width;
        for (const u of [t - width, t + width, col ? t - 1 : t, col + 1 < width ? t + 1 : t]) {
          if (u < 0 || u >= owner.length) continue;
          if (owner[u] < 0) seed(u, owner[t]);
          else if (round < 3) join(owner[t], owner[u]);
        }
      }
    }
  }
  openings();
  grow();
  const at = (x: number, y: number) => root(owner[tile(x, y)]);
  const holes = Int32Array.from(p.x, (x, i) => at(x + before.dx[i], p.y[i] + before.dy[i]));
  const needle = (i: number) => root(holes[i]);
  const opening = (g: Gap) => at(g.x, g.y);
  function connect(q: Path, rails: ReturnType<typeof seams>) {
    const shift = (i: number) => Math.hypot(q.x[i] - p.x[i], q.y[i] - p.y[i]);
    // Two adjacent row ends must be safe even if only one side survives.
    for (const rail of rails)
      for (let j = 1; j < rail.length; j++) {
        const i = rail[j - 1].i,
          k = rail[j].i;
        if (Math.max(shift(i), shift(k)) > 0.2 + 1e-8) join(needle(i), needle(k));
      }
    owner.fill(-1);
    end = 0;
    openings();
    for (let i = 0; i < p.x.length; i++)
      if (shift(i)) seed(tile(p.x[i] + before.dx[i], p.y[i] + before.dy[i]), needle(i));
    grow();
  }
  return { at, needle, opening, connect };
}
export type Places = ReturnType<typeof places>;
