import { lowestAt } from "./closing.ts";
import type { DiveFrame } from "./index.ts";
import type { Vantage } from "./vantage.ts";

export interface Camera {
  eye: [number, number, number];
  /** Millimetres to the clip cube and back, column by column. */
  view: Float32Array;
  unview: Float32Array;
  /** 1 when there is nothing to see but light. */
  flood: number;
}

/** How far the head turns to each side, and up and down, in radians. */
const turn = 0.5;
const nod = 0.2;
const nearest = 0.03;
const furthest = 40;

const clamp = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));

/** The camera is a function of the frame alone, so the caller may scrub, pause and reverse as it likes. */
export function aim(vantage: Vantage, lowest: Float32Array, frame: DiveFrame): Camera {
  const unlanded = (1 - clamp(frame.arrival)) ** 3;
  const closing = clamp(frame.closing);
  const leaving = ease((closing - 0.5) / 0.5);

  const heading = vantage.heading - Math.min(1, Math.max(-1, frame.look.x)) * turn;
  const down = vantage.pitch - 0.5 * unlanded - 0.42 * ease(closing * 1.1);
  const pitch = Math.max(down + Math.min(1, Math.max(-1, frame.look.y)) * nod, -1.35);
  const back = 0.7 * leaving;
  const eye: Camera["eye"] = [
    vantage.x - Math.cos(vantage.heading) * back,
    vantage.y - Math.sin(vantage.heading) * back,
    lowestAt(lowest, closing) + 1.1 * unlanded + 2.6 * leaving,
  ];

  // Landscape keeps the height of the view, portrait its width.
  const aspect = frame.width / frame.height;
  const tall = Math.max(0.6, 0.46 / aspect);
  const wide = tall * aspect;
  const [ch, sh, cp, sp] = [Math.cos(heading), Math.sin(heading), Math.cos(pitch), Math.sin(pitch)];
  const right = [sh, -ch, 0];
  const up = [-ch * sp, -sh * sp, cp];
  const ahead = [ch * cp, sh * cp, sp];
  const along = (axis: number[]) => axis[0] * eye[0] + axis[1] * eye[1] + axis[2] * eye[2];
  const depth = (furthest + nearest) / (furthest - nearest);
  const shift = (-2 * furthest * nearest) / (furthest - nearest);

  const view = new Float32Array(16);
  const unview = new Float32Array(16);
  for (let i = 0; i < 3; i++) {
    view.set([right[i] / wide, up[i] / tall, ahead[i] * depth, ahead[i]], i * 4);
    unview[i] = right[i] * wide;
    unview[4 + i] = up[i] * tall;
    unview[8 + i] = eye[i] / shift;
    unview[12 + i] = ahead[i] - (eye[i] * depth) / shift;
  }
  view.set([-along(right) / wide, -along(up) / tall, -along(ahead) * depth + shift, -along(ahead)], 12);
  unview[11] = 1 / shift;
  unview[15] = -depth / shift;

  const flood = Math.max(1 - clamp(frame.arrival / 0.5), clamp((closing - 0.9) / 0.1) ** 2);
  return { eye, view, unview, flood };
}
