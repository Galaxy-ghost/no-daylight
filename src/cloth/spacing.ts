import { Fill, type Path } from "./anatomy.ts";
import type { Prediction } from "./index.ts";
import type { Needles } from "./needles.ts";

// Spacing from needle i to the perpendicular foot on the next row's stitch j.
interface Spacing {
  i: number;
  j: number;
  t: number;
  nx: number;
  ny: number;
  drawn: number;
  sewn: number;
}

function neighbourhood(p: Path, style: Int8Array) {
  const bins = new Map<number, number[]>();
  const key = (x: number, y: number) => Math.floor(x / 4) * 1e6 + Math.floor(y / 4);
  for (let j = 1; j < p.x.length; j++) {
    if (style[j] !== Fill) continue;
    const left = Math.min(p.x[j], p.x[j - 1]) - 0.6,
      right = Math.max(p.x[j], p.x[j - 1]) + 0.6;
    const top = Math.min(p.y[j], p.y[j - 1]) - 0.6,
      bottom = Math.max(p.y[j], p.y[j - 1]) + 0.6;
    for (let y = top; y < bottom + 4; y += 4)
      for (let x = left; x < right + 4; x += 4) {
        const bin = key(x, y);
        const row = bins.get(bin);
        if (row) row.push(j);
        else bins.set(bin, [j]);
      }
  }
  return (i: number) => bins.get(key(p.x[i], p.y[i])) ?? [];
}

function pairs(p: Path, r: Prediction, style: Int8Array) {
  const nearby = neighbourhood(p, style);
  const pairs: Spacing[][] = Array.from(p.x, () => []);
  for (let i = 1; i < p.x.length; i++) {
    if (style[i] !== Fill && style[i + 1] !== Fill) continue;
    const k = style[i] === Fill ? i : i + 1;
    const dx = p.x[k] - p.x[k - 1],
      dy = p.y[k] - p.y[k - 1],
      d = Math.hypot(dx, dy);
    if (d < 0.5) continue;
    const x = dx / d,
      y = dy / d;
    for (const j of nearby(i)) {
      if (j === i || j === i + 1) continue;
      const u = p.x[j] - p.x[j - 1],
        v = p.y[j] - p.y[j - 1],
        len = u * x + v * y;
      if (Math.abs(len) < 0.94 * Math.hypot(u, v) || !len) continue;
      const a = p.x[i] - p.x[j - 1],
        b = p.y[i] - p.y[j - 1],
        t = (a * x + b * y) / len;
      if (t < 0 || t > 1) continue;
      const z = (b - t * v) * x - (a - t * u) * y;
      if (Math.abs(z) < 0.21 || Math.abs(z) > 0.59) continue;
      const nx = -y * Math.sign(z),
        ny = x * Math.sign(z);
      const relative = (arr: Float32Array) => arr[i] - (1 - t) * arr[j - 1] - t * arr[j];
      const drawn = Math.abs(z),
        sewn = drawn + nx * relative(r.dx) + ny * relative(r.dy);
      const pair = { i, j, t, nx, ny, drawn, sewn };
      for (const ref of [i, j - 1, j]) pairs[ref].push(pair);
    }
  }
  return pairs;
}

function interior(p: Path, r: Prediction, style: Int8Array) {
  const choices: number[] = [];
  for (let i = 1; i < p.x.length - 1; i++) {
    if (style[i] !== Fill || style[i + 1] !== Fill) continue;
    const a = p.x[i] - p.x[i - 1],
      b = p.y[i] - p.y[i - 1],
      c = p.x[i + 1] - p.x[i],
      d = p.y[i + 1] - p.y[i];
    if (
      a * c + b * d < 0.98 * Math.hypot(a, b) * Math.hypot(c, d) ||
      Math.min(Math.hypot(a, b), Math.hypot(c, d)) < 0.5
    )
      continue;
    const x = p.x[i] + r.dx[i],
      y = p.y[i] + r.dy[i];
    if (
      r.gaps.some(({ cells }) => {
        for (let j = 0; j < cells.length; j += 6) if ((cells[j] - x) ** 2 + (cells[j + 1] - y) ** 2 < 10) return true;
        return false;
      })
    )
      choices.push(i);
  }
  return choices;
}

// A diagonal row has several equivalent ways to round onto the machine grid.
// Choose among them by thread overlap on both sides of the row, before and after pull.
export function alignment(p: Path, r: Prediction, style: Int8Array) {
  const constraints = pairs(p, r, style);
  const choices = interior(p, r, style);
  const ox = new Float64Array(p.x.length),
    oy = new Float64Array(p.x.length);
  function cost(i: number) {
    let sum = 0.03 * (ox[i] * ox[i] + oy[i] * oy[i]);
    for (const { i: k, j, t, nx, ny, drawn, sewn } of constraints[i]) {
      const x = ox[k] - ox[j - 1] * (1 - t) - ox[j] * t,
        y = oy[k] - oy[j - 1] * (1 - t) - oy[j] * t;
      const delta = x * nx + y * ny;
      // Allow 15 microns of overlap in the file. A crack here would survive even without pull.
      sum +=
        Math.max(0, sewn + delta - 0.46) ** 2 + 10 * Math.max(0, drawn + delta - 0.445) ** 2 + 0.02 * delta * delta;
    }
    return sum;
  }
  function round(i: number) {
    const u = p.x[i + 1] - p.x[i - 1],
      v = p.y[i + 1] - p.y[i - 1];
    let best = cost(i),
      bx = ox[i],
      by = oy[i];
    for (const x of [-0.1, 0, 0.1])
      for (const y of [-0.1, 0, 0.1]) {
        if (Math.abs(v * x - u * y) > 0.065 * Math.hypot(u, v)) continue;
        ox[i] = x;
        oy[i] = y;
        const c = cost(i);
        if (c < best) {
          bx = x;
          by = y;
          best = c;
        }
      }
    ox[i] = bx;
    oy[i] = by;
  }
  return (work: Needles) => {
    ox.fill(0);
    oy.fill(0);
    const eligible = choices.filter((i) => !work.fixed[i] && work.q.x[i] === p.x[i] && work.q.y[i] === p.y[i]);
    for (let iter = 0; iter < 4; iter++) for (const i of eligible) round(i);
    for (const i of eligible) {
      const a = Math.round((p.x[i] + ox[i]) * 10) / 10,
        b = Math.round((p.y[i] + oy[i]) * 10) / 10;
      if (work.legal(i, a, b)) work.place(i, a, b);
    }
  };
}
