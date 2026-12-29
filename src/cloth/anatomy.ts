import { type Design, Move } from "../design/design.ts";

export const Line = 0;
export const Column = 1;
export const Fill = 2;

export interface Path {
  x: Float64Array;
  y: Float64Array;
  move: Uint8Array;
}

// Restore the machine grid before testing row directions and cell boundaries.
export function path({ x, y, move }: Design): Path {
  const mm = (v: number) => Math.round(v * 10) / 10;
  return { x: Float64Array.from(x, mm), y: Float64Array.from(y, mm), move };
}

function runs({ x, y, move }: Path) {
  const result = [];
  let section = 0;
  let ux = 0;
  let uy = 0;
  for (let i = 1; i < x.length; i++) {
    if (move[i] !== Move.Sew) {
      section++;
      ux = uy = 0;
      continue;
    }
    const dx = x[i] - x[i - 1],
      dy = y[i] - y[i - 1];
    const length = Math.hypot(dx, dy);
    if (length <= 0.05) continue;
    if (dx * ux + dy * uy < 0.8 * length) result.push({ start: i - 1, end: i, count: 0, section });
    const run = result[result.length - 1];
    run.end = i;
    run.count++;
    ux = dx / length;
    uy = dy / length;
  }
  return result.map((run) => {
    const { start, end } = run;
    const dx = x[end] - x[start],
      dy = y[end] - y[start];
    const length = Math.hypot(dx, dy);
    return {
      ...run,
      length,
      ux: dx / (length || 1),
      uy: dy / (length || 1),
      x: (x[end] + x[start]) / 2,
      y: (y[end] + y[start]) / 2,
    };
  });
}

export function anatomy(p: Path) {
  const rows = runs(p);
  const style = new Int8Array(p.x.length).fill(-1);
  for (const [i, row] of rows.entries()) {
    let kind = Line;
    // A short step can separate a row from its return pass.
    for (let j = Math.max(0, i - 2); j <= Math.min(i + 2, rows.length - 1); j++) {
      const other = rows[j];
      if (row.section !== other.section || row.length < 0.6 || other.length < 0.6) continue;
      const separation = (other.y - row.y) * row.ux - (other.x - row.x) * row.uy;
      if (Math.abs(separation) < 1 && row.ux * other.ux + row.uy * other.uy < -0.8)
        kind = Math.max(kind, row.count > 1 || other.count > 1 ? Fill : Column);
    }
    for (let j = row.start + 1; j <= row.end; j++) {
      const length = Math.hypot(p.x[j] - p.x[j - 1], p.y[j] - p.y[j - 1]);
      if (length > 0.05 && (kind !== Line || length >= 1.2)) style[j] = kind;
    }
  }
  const object = new Int32Array(style.length);
  let id = 0,
    current = -1;
  for (let i = 1; i < style.length; i++) {
    if (p.move[i] !== Move.Sew) {
      current = -1;
      continue;
    }
    if (style[i] >= 0 && current !== style[i]) {
      id++;
      current = style[i];
    }
    object[i] = id;
  }
  for (let i = style.length - 2; i >= 0; i--) {
    if (!object[i] || (p.move[i] !== Move.Sew && p.move[i + 1] === Move.Sew)) object[i] = object[i + 1];
  }
  return { style, object };
}
