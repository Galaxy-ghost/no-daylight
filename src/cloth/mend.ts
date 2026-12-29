import { type Design, Move } from "../design/design.ts";
import { anatomy, type Path, path } from "./anatomy.ts";
import { grid, type Opening, paint } from "./gaps.ts";
import type { Cloth, Mend, Prediction } from "./index.ts";
import { simulate } from "./predict.ts";
import type { Cache } from "./sheet.ts";

function locked(p: Path) {
  const mask = new Uint8Array(p.x.length);
  for (let i = 0; i < p.x.length; i++) {
    if (
      p.move[i] !== Move.Sew ||
      i === 0 ||
      i === p.x.length - 1 ||
      p.move[i + 1] !== Move.Sew ||
      p.move[i - 1] !== Move.Sew
    )
      mask[i] = 1;
    // At a tie the needle returns to a nearby hole after two or three short moves.
    if (p.move[i] === Move.Sew)
      for (const n of [2, 3]) {
        if (i < n || Math.hypot(p.x[i] - p.x[i - n], p.y[i] - p.y[i - n]) > 0.21) continue;
        if (Math.hypot(p.x[i] - p.x[i - 1], p.y[i] - p.y[i - 1]) <= 1.2) mask.fill(1, i - n, i + 1);
      }
    if (i > 0 && p.move[i] === Move.Sew && Math.hypot(p.x[i] - p.x[i - 1], p.y[i] - p.y[i - 1]) < 0.3 - 1e-8)
      mask[i] = mask[i - 1] = 1;
  }
  return mask;
}

function distance(x: number, y: number, cells: Float32Array) {
  let best = Infinity;
  for (let i = 0; i < cells.length; i += 2) {
    const d = (cells[i] - x) ** 2 + (cells[i + 1] - y) ** 2;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

function nearby(p: Path, object: Int32Array, current: Prediction, open: Opening[], fixed: Uint8Array, radius: number) {
  const strength = new Float64Array(p.x.length),
    target = new Int32Array(p.x.length);
  for (const { objects, cells } of open) {
    const top = Math.max(...objects);
    let l = Infinity,
      r = -Infinity,
      t = Infinity,
      b = -Infinity;
    for (let j = 0; j < cells.length; j += 2) {
      l = Math.min(l, cells[j]);
      r = Math.max(r, cells[j]);
      t = Math.min(t, cells[j + 1]);
      b = Math.max(b, cells[j + 1]);
    }
    for (let i = 0; i < p.x.length; i++) {
      if (fixed[i] || object[i] >= top || !objects.includes(object[i])) continue;
      const x = p.x[i] + current.dx[i],
        y = p.y[i] + current.dy[i];
      if (x < l - radius || x > r + radius || y < t - radius || y > b + radius) continue;
      // Treat directly adjacent points equally and work outwards from there.
      const weight = radius - Math.max(0.65, distance(x, y, cells));
      if (weight > strength[i]) {
        strength[i] = weight;
        target[i] = top;
      }
    }
  }
  return { strength, target };
}

function coverage(p: Path, current: Prediction, open: Opening[]) {
  const { x } = p;
  const sx = p.x.map((a, i) => a + current.dx[i]),
    sy = p.y.map((a, i) => a + current.dy[i]);
  const box = grid(p, { x: sx, y: sy, move: p.move });
  const count = new Int32Array(box.columns * box.rows),
    goal = new Uint8Array(count.length);
  const add = (i: number) => {
    count[i]++;
  };
  const remove = (i: number) => {
    count[i]--;
  };
  for (let i = 1; i < x.length; i++) if (p.move[i] === Move.Sew) paint(sx[i - 1], sy[i - 1], sx[i], sy[i], box, add);
  for (const { cells } of open)
    for (let i = 0; i < cells.length; i += 2) {
      const k = Math.floor((cells[i + 1] - box.top) * 10) * box.columns + Math.floor((cells[i] - box.left) * 10);
      goal[k] = 1;
    }
  const touched = new Int32Array(count.length);
  return { sx, sy, box, count, goal, touched, add, remove, pass: 0 };
}
type Coverage = ReturnType<typeof coverage>;

function landingAngle(p: Path, object: Int32Array, current: Prediction, i: number, top: number) {
  let dx = 0,
    dy = 0,
    total = 0;
  for (let j = i + 1; j < p.x.length; j++) {
    if (object[j] !== top || p.move[j] !== Move.Sew) continue;
    const d2 = (p.x[j] - p.x[i]) ** 2 + (p.y[j] - p.y[i]) ** 2;
    if (d2 > 16) continue;
    const w = 1 / (d2 + 0.2);
    dx += current.dx[j] * w;
    dy += current.dy[j] * w;
    total += w;
  }
  if (!total) return undefined;
  const tx = dx / total - current.dx[i],
    ty = dy / total - current.dy[i];
  return Math.atan2(ty, tx);
}

function key(x: number, y: number) {
  return Math.round(10 * x) * 1e6 + Math.round(10 * y);
}

function legal(path: Path, original: Path, holes: Set<number>, i: number, a: number, b: number) {
  if (holes.has(key(a, b))) return false;
  if (Math.hypot(a - original.x[i], b - original.y[i]) > 1.25) return false;
  for (const j of [i - 1, i + 1]) {
    const len = Math.hypot(a - path.x[j], b - path.y[j]);
    if (len < 0.3 - 1e-8 || len > 12.1 + 1e-8) return false;
  }
  return true;
}

// Temporarily lift both threads at a point. Reward newly closed cells and
// charge for each previously covered cell left bare between neighbouring rows.
function lift(map: Coverage, i: number) {
  const { sx, sy, box, count, touched, goal, add, remove } = map;
  function draw(a: number, b: number, visit: (j: number) => void) {
    paint(sx[i - 1], sy[i - 1], a, b, box, visit);
    paint(a, b, sx[i + 1], sy[i + 1], box, visit);
  }
  draw(sx[i], sy[i], remove);
  let score = 0;

  const rate = (j: number) => {
    if (count[j] || touched[j] === map.pass) return;
    if (goal[j]) score += 1;
    if (touched[j] === -1) score += 1;
    touched[j] = map.pass;
  };
  const baseCells: number[] = [];
  draw(sx[i], sy[i], (j) => {
    if (!count[j] && touched[j] !== -1) {
      baseCells.push(j);
      touched[j] = -1;
    }
  });
  return {
    score(a: number, b: number) {
      map.pass++;
      score = -baseCells.length;
      for (const j of baseCells) touched[j] = -1;
      draw(a, b, rate);
      return score;
    },
    place(a: number, b: number) {
      for (const j of baseCells) touched[j] = 0;
      sx[i] = a;
      sy[i] = b;
      draw(a, b, add);
    },
  };
}

function slide(p: Path, object: Int32Array, current: Prediction, open: Opening[], fixed: Uint8Array, original: Path) {
  const { strength, target } = nearby(p, object, current, open, fixed, 1.7);
  const x = p.x.slice(),
    y = p.y.slice();
  const candidate = { x, y, move: p.move };
  const map = coverage(p, current, open);
  const candidates = Array.from(strength.keys())
    .filter((i) => strength[i] > 0)
    .sort((a, b) => strength[b] - strength[a]);
  const holes = new Set<number>();
  for (let i = 0; i < x.length; i++) if (p.move[i] === Move.Sew) holes.add(key(x[i], y[i]));
  for (const i of candidates) {
    const angle = landingAngle(p, object, current, i, target[i]);
    if (angle === undefined) continue;
    const thread = lift(map, i);
    let best = 0,
      bx = x[i],
      by = y[i];
    for (const delta of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) {
      for (const length of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1, 1.2]) {
        const a = Math.round(10 * (x[i] + length * Math.cos(angle + delta))) / 10;
        const b = Math.round(10 * (y[i] + length * Math.sin(angle + delta))) / 10;
        if (!legal(candidate, original, holes, i, a, b)) continue;
        const score = thread.score(a + current.dx[i], b + current.dy[i]) - 2 * Math.hypot(a - x[i], b - y[i]);
        if (score > best) {
          best = score;
          bx = a;
          by = b;
        }
      }
    }
    holes.add(key(bx, by));
    x[i] = bx;
    y[i] = by;
    thread.place(bx + current.dx[i], by + current.dy[i]);
  }
  return candidate;
}
function area(prediction: Prediction) {
  return prediction.gaps.reduce((sum, gap) => sum + gap.area, 0);
}

export function mend(design: Design, cloth: Cloth, moments = 0, onProgress: (share: number) => void = () => {}): Mend {
  const original = path(design),
    fixed = locked(original);
  let p = original;
  const cache: Cache = new Map();
  let after = simulate(p, cloth, moments, (f) => onProgress(f / 6), 48, cache, original);
  let best = { p, after };
  for (let round = 0; round < 5 && after.gaps.length; round++) {
    const { object } = anatomy(p);
    const upper = new Set(after.gaps.map((gap) => Math.max(...gap.objects)));
    for (let j = 0; j < object.length; j++) if (upper.has(object[j])) fixed[j] = 1;
    const candidate = slide(p, object, after, after.gaps, fixed, original);

    if (candidate.x.every((x, i) => x === p.x[i] && candidate.y[i] === p.y[i])) break;
    const result = simulate(candidate, cloth, moments, (f) => onProgress((1 + round + f) / 6), 48, cache, original);

    if (area(result) < area(best.after)) best = { p: candidate, after: result };
    p = candidate;
    after = result;
  }
  ({ p, after } = best);
  let moved = 0,
    furthest = 0;
  for (let i = 0; i < p.x.length; i++) {
    const d = Math.hypot(p.x[i] - original.x[i], p.y[i] - original.y[i]);
    if (d > 0) moved++;
    furthest = Math.max(furthest, d);
  }
  onProgress(1);
  return { x: new Float32Array(p.x), y: new Float32Array(p.y), moved, furthest, after };
}
