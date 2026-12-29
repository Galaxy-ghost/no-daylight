import { Move } from "../../design/design.ts";
import type { DiveScene } from "./index.ts";

/** How far around the gap stitches are taken. Beyond this the air has swallowed them. */
const reach = 11;
/** The most stitches drawn, the nearest first. */
const most = 7000;
const halfWidth = 0.25;
const threadHeight = 0.38;
/** A satin column longer than this lies flat; a mountain of later stitches is pressed down to this. */
const highestBed = 1.5;

/** Heights over the cloth on a square grid, y up, the gap's widest point in the middle. */
export interface Relief {
  corner: number;
  cell: number;
  size: number;
  height: Float32Array;
}

/** The stitches around one gap, in sewing order, relative to the gap, y up. */
export interface Surroundings {
  count: number;
  /** x and y of both ends, four numbers a stitch. */
  sewn: Float32Array;
  mended: Float32Array;
  /** Height under the start, the middle and the end, and how far the stitch arches. */
  bed: Float32Array;
  /** Linear red, green, blue, and a seed. */
  colour: Float32Array;
  relief: Relief;
}

function linear(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [16, 8, 0].map((shift) => {
    const c = ((value >> shift) & 255) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
}

interface Found {
  /** The record that ends each stitch, and the colour block it belongs to. */
  record: number[];
  block: number[];
}

function findStitches({ design, sewn, gap }: DiveScene): Found {
  const record: number[] = [];
  const block: number[] = [];
  const far: number[] = [];
  let colour = 0;
  for (let i = 1; i < design.move.length; i++) {
    const move = design.move[i];
    if (move === Move.Colour) colour++;
    if (move !== Move.Sew || design.move[i - 1] === Move.Trim) continue;
    const x = (sewn.x[i - 1] + sewn.x[i]) / 2 - gap.x;
    const y = (sewn.y[i - 1] + sewn.y[i]) / 2 - gap.y;
    const span = Math.hypot(sewn.x[i] - sewn.x[i - 1], sewn.y[i] - sewn.y[i - 1]);
    const distance = Math.hypot(x, y) - span / 2;
    if (span < 0.06 || span > 25 || distance > reach) continue;
    record.push(i);
    block.push(colour);
    far.push(distance);
  }
  if (record.length <= most) return { record, block };
  const limit = far.slice().sort((a, b) => a - b)[most];
  const near = (_: number, i: number) => far[i] < limit;
  return { record: record.filter(near), block: block.filter(near) };
}

/** A satin stitch turns back on itself at both ends, and so stands up as a ridge. */
function isSatin({ move, x, y }: DiveScene["design"], i: number): boolean {
  const turnsBack = (a: number, b: number, c: number) => {
    if (a < 0 || c >= move.length || move[b] !== Move.Sew || move[c] !== Move.Sew) return false;
    const [ux, uy, vx, vy] = [x[b] - x[a], y[b] - y[a], x[c] - x[b], y[c] - y[b]];
    const lengths = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    return lengths > 0.3 && ux * vx + uy * vy < -0.8 * lengths;
  };
  return turnsBack(i - 1, i, i + 1) || turnsBack(i - 2, i - 1, i);
}

const ease = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** Lays the stitches down in sewing order. Each one rests on what is already there. */
export function gather(scene: DiveScene): Surroundings {
  const { design, sewn, mended, gap } = scene;
  const { record, block } = findStitches(scene);
  const count = record.length;
  const cell = 0.08;
  const size = Math.ceil((2 * (reach + 1)) / cell);
  const corner = (-size * cell) / 2;
  const height = new Float32Array(size * size);
  const threads = design.threads.map(({ hex }) => linear(hex));
  const out: Surroundings = {
    count,
    sewn: new Float32Array(count * 4),
    mended: new Float32Array(count * 4),
    bed: new Float32Array(count * 4),
    colour: new Float32Array(count * 4),
    relief: { corner, cell, size, height },
  };
  const under = (x: number, y: number) => {
    const column = Math.floor((x - corner) / cell);
    const row = Math.floor((y - corner) / cell);
    return column < 0 || row < 0 || column >= size || row >= size ? 0 : height[row * size + column];
  };
  const samples = new Float32Array(7);

  for (let s = 0; s < count; s++) {
    const i = record[s];
    const ends = [sewn.x[i - 1] - gap.x, gap.y - sewn.y[i - 1], sewn.x[i] - gap.x, gap.y - sewn.y[i]];
    out.sewn.set(ends, s * 4);
    out.mended.set([mended.x[i - 1] - gap.x, gap.y - mended.y[i - 1], mended.x[i] - gap.x, gap.y - mended.y[i]], s * 4);
    const [ax, ay, bx, by] = ends;
    const span = Math.hypot(bx - ax, by - ay);
    const at = (t: number) => under(ax + (bx - ax) * t, ay + (by - ay) * t);
    const highest = (from: number, to: number) => {
      let top = 0;
      for (let q = 0; q < 4; q++) top = Math.max(top, at(from + ((to - from) * q) / 3));
      return top;
    };
    for (let q = 0; q < 7; q++) samples[q] = at(0.2 + q / 10);
    samples.sort();
    const satin = isSatin(design, i);
    const middle = Math.min(samples[satin ? 4 : 6], highestBed);
    const end = (from: number, to: number) => {
      const top = Math.min(satin ? at(from) : highest(from, to), middle + 0.25, highestBed);
      return satin ? top : Math.max(top, middle);
    };
    const start = end(0.05, 0.3);
    const finish = end(0.95, 0.7);
    const arch = satin ? Math.min(0.13 * span, 0.55) : Math.min(0.02 * span, 0.06);
    out.bed.set([start, middle, finish, arch], s * 4);
    const seed = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
    out.colour.set([...(threads[Math.min(block[s], threads.length - 1)] ?? [0.5, 0.5, 0.5]), seed], s * 4);

    const steps = Math.ceil(span / (cell * 0.8));
    for (let q = 0; q <= steps; q++) {
      const t = q / steps;
      const dive = Math.min(1, (Math.min(t, 1 - t) * span) / 0.3);
      const bed =
        t < 0.5 ? start + (middle - start) * ease(t / 0.42) : finish + (middle - finish) * ease((1 - t) / 0.42);
      const top = (bed + threadHeight + arch * 4 * t * (1 - t)) * Math.sqrt(1 - (1 - dive) ** 2);
      for (let o = -3; o <= 3; o++) {
        const off = (o / 3) * halfWidth * 0.94;
        const column = Math.floor((ax + (bx - ax) * t - ((by - ay) / span) * off - corner) / cell);
        const row = Math.floor((ay + (by - ay) * t + ((bx - ax) / span) * off - corner) / cell);
        if (column < 0 || row < 0 || column >= size || row >= size) continue;
        const k = row * size + column;
        height[k] = Math.max(height[k], top - (o * o) / 90, 0.02);
      }
    }
  }
  return out;
}
