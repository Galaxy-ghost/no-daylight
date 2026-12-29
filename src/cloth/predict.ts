import type { Design } from "../design/design.ts";
import { anatomy, type Path, path } from "./anatomy.ts";
import { gaps } from "./gaps.ts";
import type { Cloth, Prediction } from "./index.ts";
import { refine } from "./refine.ts";
import { type Cache, sew } from "./sheet.ts";

// Twice the middle of Stitch Tuner's per-side compensation ranges
// (stitchtuner.com/digitizing/pull-compensation, updated October 6, 2026).
export const cloths = {
  twill: { column: 0.3, block: 0.3, reach: 2.2, push: 0.4 },
  jersey: { column: 0.65, block: 0.6, reach: 2.6, push: 0.4 },
  fleece: { column: 0.8, block: 0.7, reach: 2.6, push: 0.4 },
  tearaway: { column: 0.95, block: 0.95, reach: 3.2, push: 0.4 },
} satisfies Record<string, Cloth>;

// Use the spacing represented at the first point, as in the calibration
// strips' NumPy arange. Rounding here changes which edge stitches get averaged.
function representedStep(origin: number, pitch: number) {
  return origin + pitch - origin;
}

function testStrip(fill: boolean): Path {
  const x: number[] = [],
    y: number[] = [];
  const spacing = fill ? 0.4 : 0.2;
  const step = representedStep(-12, spacing);

  for (let i = 0; i < 24 / spacing; i++) {
    const row = [fill ? -12.5 : -3.5];
    if (fill) {
      const first = -12.5 + ((i * 0.37) % 1) * 3.4;
      for (let j = 0; j < 8; j++) {
        const point = first + j * representedStep(first, 3.4);
        if (Math.abs(point) < 11.9) row.push(point);
      }
      row.push(12.5);
    }
    if (i % 2) {
      if (fill) row.reverse();
      else row[0] = 3.5;
    }
    for (const point of row) {
      x.push(point);
      y.push(i * step - 12);
    }
  }
  return { x: new Float64Array(x), y: new Float64Array(y), move: new Uint8Array(x.length) };
}

function narrowing(fill: boolean, cloth: Cloth) {
  const p = testStrip(fill);
  const { dx } = sew(p, new Int8Array(p.x.length), { ...cloth, column: 1 }, 48, 0, () => {});
  const edge = fill ? 12.49 : 3.49;
  let left = 0,
    right = 0,
    nl = 0,
    nr = 0;
  for (let i = 0; i < dx.length; i++) {
    if (Math.abs(p.y[i]) >= 5) continue;
    if (p.x[i] < -edge) {
      left += dx[i];
      nl++;
    }
    if (p.x[i] > edge) {
      right += dx[i];
      nr++;
    }
  }
  return left / nl - right / nr;
}
const measured = new Map<string, { column: number; block: number }>();
function gains(cloth: Cloth) {
  const key = `${cloth.reach},${cloth.push}`;
  let strip = measured.get(key);
  if (!strip) {
    strip = { column: narrowing(false, cloth), block: narrowing(true, cloth) };
    measured.set(key, strip);
  }
  return { ...cloth, column: cloth.column / strip.column, block: cloth.block / strip.block };
}
export function simulate(
  p: Path,
  cloth: Cloth,
  frames: number,
  progress: (share: number) => void,
  step: number,
  cache?: Cache,
  original?: Path,
) {
  const { style, object } = anatomy(p);
  const result = sew(p, style, gains(cloth), step, frames, progress, cache);
  const { dx, dy, field, moments } = result;
  function displaced() {
    return { x: p.x.map((x, i) => x + dx[i]), y: p.y.map((y, i) => y + dy[i]), move: p.move };
  }
  const sewn = displaced();
  const openings = gaps(p, sewn, object, 7, original);
  const replay = openings.some((g) => g.cells.length <= 32) && refine(p, sewn, result, openings);
  const visible = replay ? gaps(p, displaced(), object, 10, original) : openings.filter((g) => g.area >= 0.1);
  const final = { dx: new Float32Array(dx), dy: new Float32Array(dy) };
  if (moments.length)
    moments[moments.length - 1] = { ...moments[moments.length - 1], dx: final.dx.slice(), dy: final.dy.slice() };
  progress(1);
  return { ...final, field, moments, gaps: visible };
}
export function predict(
  design: Design,
  cloth: Cloth,
  moments = 0,
  onProgress: (share: number) => void = () => {},
  step = 48,
): Prediction {
  if (!Number.isInteger(step) || step < 1) throw new RangeError("Step must be a positive integer.");
  return simulate(path(design), cloth, moments, onProgress, step);
}
