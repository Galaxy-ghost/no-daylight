import type { Surroundings } from "./surroundings.ts";
import type { Vantage } from "./vantage.ts";

/** Which way the gap zips shut: unit heading, how far along it closes last, and one over its length. */
export type Zip = [number, number, number, number];

const steps = 16;
/** How near the eye a thread counts, and how much air stays under the eye. */
const near = 0.34;
const air = 0.13;

const ease = (t: number) => t * t * (3 - 2 * t);
const clamp = (t: number) => Math.min(1, Math.max(0, t));

export function zipFor({ x, y, heading }: Vantage): Zip {
  const [dx, dy] = [Math.cos(heading), Math.sin(heading)];
  return [dx, dy, x * dx + y * dy + 1.3, 1 / 5];
}

/** How far a needle hole has travelled from sewn to mended. The vertex shaders hold the same formula. */
function travelled(x: number, y: number, closing: number, [zx, zy, last, share]: Zip): number {
  const late = clamp(1 - Math.abs(x * zx + y * zy - last) * share);
  return ease(clamp(closing * 1.5 - late * 0.5));
}

/** The lowest the eye may be at each step of the closing, so that no wall passes through it. */
export function clearance({ count, sewn, mended, bed }: Surroundings, { x, y, z }: Vantage, zip: Zip): Float32Array {
  const lowest = new Float32Array(steps + 1).fill(z);
  for (let s = 0; s < count; s++) {
    const o = s * 4;
    const middle = [0, 1].map((axis) => (sewn[o + axis] + sewn[o + 2 + axis]) / 2);
    const half = Math.hypot(sewn[o + 2] - sewn[o], sewn[o + 3] - sewn[o + 1]) / 2;
    if (Math.hypot(middle[0] - x, middle[1] - y) > half + 2) continue;
    for (let step = 0; step <= steps; step++) {
      const at = [0, 2].flatMap((end) => {
        const [hx, hy] = [sewn[o + end], sewn[o + end + 1]];
        const t = travelled(hx, hy, step / steps, zip);
        return [hx + (mended[o + end] - hx) * t, hy + (mended[o + end + 1] - hy) * t];
      });
      const [dx, dy] = [at[2] - at[0], at[3] - at[1]];
      const along = clamp(((x - at[0]) * dx + (y - at[1]) * dy) / Math.max(dx * dx + dy * dy, 1e-6));
      const away = Math.hypot(at[0] + dx * along - x, at[1] + dy * along - y);
      if (away > near) continue;
      const top = Math.max(bed[o], bed[o + 1], bed[o + 2]) + 0.4 + bed[o + 3] * 4 * along * (1 - along);
      lowest[step] = Math.max(lowest[step], top + air);
    }
  }
  for (let step = 1; step <= steps; step++) lowest[step] = Math.max(lowest[step], lowest[step - 1]);
  // The eye starts to rise before the wall arrives, and never jumps.
  const smooth = lowest.slice();
  for (let step = steps - 1; step > 0; step--) smooth[step] = Math.max(smooth[step], smooth[step + 1] - 0.14);
  smooth[0] = z;
  return smooth;
}

export function lowestAt(lowest: Float32Array, closing: number): number {
  const place = clamp(closing) * steps;
  const step = Math.min(Math.floor(place), steps - 1);
  return lowest[step] + (lowest[step + 1] - lowest[step]) * ease(place - step);
}
