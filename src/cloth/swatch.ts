import { type Design, Move } from "../design/design.ts";
import type { Cloth, Prediction } from "./index.ts";
import { predict } from "./predict.ts";

/** Where the numbered patches lie, in millimetres. */
export const patches = Array.from({ length: 7 }, (_, i) => ({
  x: 24 * (i < 4 ? i - 1.5 : i - 5),
  y: i < 4 ? -13 : 9,
  overlap: i * 0.15,
}));

export function swatch(): Design {
  const x: number[] = [],
    y: number[] = [],
    move: Move[] = [];
  function put(a: number, b: number, m: Move) {
    x.push(Math.round(a * 10) / 10);
    y.push(Math.round(b * 10) / 10);
    move.push(m);
  }
  function start(a: number, b: number, patch = false) {
    const last = x.length - 1;
    const u = x[last] ?? 0,
      v = y[last] ?? 0;
    if (last >= 0) put(u, v, Move.Trim);
    // Match the sewing phase of consecutive patches, splitting long jumps for the hoop.
    const steps = Math.max(patch ? (last < 0 ? 4 : 3) : 1, Math.ceil(Math.hypot(a - u, b - v) / 12));
    for (let i = 1; i <= steps; i++) put(u + ((a - u) * i) / steps, v + ((b - v) * i) / steps, Move.Jump);
  }
  for (const patch of patches) {
    const { x: cx, y: cy, overlap } = patch;
    start(cx - 6, cy - 6, true);
    for (let r = 0; r <= 30; r++) {
      const side = r % 2 ? -1 : 1;
      const py = cy - 6 + r * 0.4;
      if (r) put(cx - side * 6, py, Move.Sew);
      for (let a = 2 + ((r * 0.9) % 2); a < 11; a += 3) put(cx + side * (a - 6), py, Move.Sew);
      put(cx + side * 6, py, Move.Sew);
    }
    for (const side of [-1, 1]) {
      const outer = cx + side * 8.4;
      start(outer, cy - 6.2);
      for (let j = 1; j <= 62; j++) {
        // Split half-grid overlaps between the two sides so their mean is exact.
        const offset = (side === 1 ? Math.floor(overlap * 10) : Math.ceil(overlap * 10)) / 10;
        put(j % 2 ? cx + side * (6 - offset) : outer, cy - 6.2 + j * 0.2, Move.Sew);
      }
    }
  }
  for (const [i, { x: cx, y: cy }] of patches.entries()) {
    for (let j = 0; j <= i; j++) {
      const a = cx + (j - i / 2) * 1.8;
      start(a - 0.5, cy + 8);
      for (let k = 1; k <= 10; k++) put(a + (k % 2 ? 0.5 : -0.5), cy + 8 + k * 0.2, Move.Sew);
    }
  }
  return {
    label: "No Daylight",
    x: new Float32Array(x),
    y: new Float32Array(y),
    move: new Uint8Array(move),
    threads: [{ hex: "#182438", name: "Navy" }],
  };
}

export function firstClosedPatch({ gaps }: Prediction) {
  const index = patches.findIndex(
    ({ x, y }) => !gaps.some((gap) => Math.abs(gap.x - x) < 9 && Math.abs(gap.y - y) < 7),
  );
  return index < 0 ? 7 : index;
}
export function clothFromSwatch(base: Cloth, firstClosed: number) {
  if (!Number.isInteger(firstClosed) || firstClosed < 0 || firstClosed > 7)
    throw new RangeError("Invalid patch number.");
  const sample = swatch();
  function trial(scale: number) {
    const cloth = { ...base, column: base.column * scale, block: base.block * scale };
    return { cloth, found: firstClosedPatch(predict(sample, cloth)) };
  }
  let lo = 0,
    hi = Infinity;
  for (let i = 0; i < 12; i++) {
    const scale = i === 0 ? 1 : hi === Infinity ? lo * 2 : (lo + hi) / 2;
    const { cloth, found } = trial(scale);
    if (found === firstClosed) return cloth;
    if (found > firstClosed) hi = scale;
    else lo = scale;
    if ((hi - lo) * base.column < 0.005) break;
  }
  // Raster rounding can flip two neighbouring patches out of order.
  for (let j = 1; j <= 20; j++)
    for (const sign of [-1, 1]) {
      const scale = lo + (sign * j * 0.01) / base.column;
      if (scale <= 0) continue;
      const { cloth, found } = trial(scale);
      if (found === firstClosed) return cloth;
    }
  throw new RangeError("Could not match the closed patch on this cloth.");
}
