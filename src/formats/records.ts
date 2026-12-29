import { type Design, Move, type Thread } from "../design/design.ts";
import { OpenError } from "./index.ts";

export const maxRecords = 2_000_000;

export function check(condition: boolean): asserts condition {
  if (!condition) throw new OpenError("damaged");
}

// All four stitch streams start at the machine origin and use tenths of a millimetre.
// Accumulate integers, never the rounded floats in Design.
export function records() {
  const x: number[] = [],
    y: number[] = [],
    move: Move[] = [];
  let px = 0,
    py = 0,
    blocks = 1,
    hasSew = false;
  function add(kind: Move, dx: number, dy: number) {
    px += dx;
    py += dy;
    // Bound expansion of untrusted streams and stay within Float32's 0.1 mm precision.
    check(move.length < maxRecords && Math.abs(px) < 10_000_000 && Math.abs(py) < 10_000_000);
    if (kind === Move.Colour) blocks++;
    if (kind === Move.Sew) hasSew = true;
    move.push(kind);
    x.push(px / 10);
    y.push(py / 10);
  }
  function finish(label: string, chart: Thread[] | null): Design {
    if (!hasSew) throw new OpenError("empty");
    check(chart === null || chart.length >= blocks);
    const colours = ["#213553", "#cb563e", "#e6aa45", "#428274", "#855a84", "#4984ad", "#422e29", "#d97b8d"];
    const threads = Array.from({ length: blocks }, (_, i) =>
      chart ? { ...chart[i] } : { hex: colours[i % colours.length], name: "" },
    );
    return { label, x: Float32Array.from(x), y: Float32Array.from(y), move: Uint8Array.from(move), threads };
  }
  return { add, finish };
}

// Round absolute targets first so subdivision never shifts subsequent needle points.
export function* deltas(design: Design, limit: { positiveX: number; positiveY: number; negative: number }) {
  let x = 0,
    y = 0;
  for (let i = 0; i < design.move.length; i++) {
    const kind = design.move[i];
    if (kind === Move.Trim || kind === Move.Colour) {
      yield { kind, dx: 0, dy: 0 };
      continue;
    }
    const tx = Math.round(design.x[i] * 10),
      ty = Math.round(design.y[i] * 10);
    const dx = tx - x,
      dy = ty - y;
    const count = Math.max(
      1,
      Math.ceil(Math.max(dx / limit.positiveX, dy / limit.positiveY, -dx / limit.negative, -dy / limit.negative)),
    );
    check(Number.isFinite(count) && count <= maxRecords);
    const startX = x,
      startY = y;
    for (let part = 1; part <= count; part++) {
      const nx = startX + Math.round((dx * part) / count),
        ny = startY + Math.round((dy * part) / count);
      yield { kind, dx: nx - x, dy: ny - y };
      x = nx;
      y = ny;
    }
  }
}

export function bounds(design: Design) {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  let x = 0,
    y = 0;
  for (let i = 0; i < design.move.length; i++) {
    if (design.move[i] === Move.Sew || design.move[i] === Move.Jump) {
      x = Math.round(design.x[i] * 10);
      y = Math.round(design.y[i] * 10);
    }
    left = Math.min(x, left);
    right = Math.max(x, right);
    top = Math.min(y, top);
    bottom = Math.max(y, bottom);
  }
  return { left, top, right, bottom, width: right - left, height: bottom - top, x, y };
}

export function labelField(label: string) {
  return `LA:${label
    .replace(/[^ -~]/gu, "_")
    .slice(0, 16)
    .padEnd(16)}\r`;
}

// EXP and JEF reserve X=-128 for commands. Y=-128 on disk is legal.
export const byteLimits = { positiveX: 127, positiveY: 128, negative: 127 };

export function signedByte(value: number) {
  return (value << 24) >> 24;
}
