import type { Gap } from "../../cloth/index.ts";
import type { Relief, Surroundings } from "./surroundings.ts";

/** Where to stand and which way to face. Millimetres from the gap's widest point, y up, angles in radians. */
export interface Vantage {
  x: number;
  y: number;
  z: number;
  /** Anticlockwise from the x axis. */
  heading: number;
  /** Up is positive. */
  pitch: number;
  /** How much of the first view is lit floor, 0 to 1. */
  lit: number;
}

/** The gap's open cells on the relief's grid. */
export function openCells(gap: Gap, { corner, cell, size }: Relief): Uint8Array {
  const open = new Uint8Array(size * size);
  for (let i = 0; i < gap.cells.length; i += 2) {
    const column = Math.floor((gap.cells[i] - gap.x - corner) / cell);
    const row = Math.floor((gap.y - gap.cells[i + 1] - corner) / cell);
    if (column > 0 && row > 0 && column < size - 1 && row < size - 1) {
      const k = row * size + column;
      for (const j of [k, k - 1, k + 1, k - size, k + size]) open[j] = 1;
    }
  }
  return open;
}

/** Distance from every bare cell to the nearest thread, up to a few millimetres. */
function roomAround({ size, cell, height }: Relief): Float32Array {
  const far = new Float32Array(size * size);
  for (let k = 0; k < far.length; k++) far[k] = height[k] > 0 ? 0 : 50;
  const slant = Math.SQRT2;
  for (let k = size + 1; k < far.length; k++)
    far[k] = Math.min(far[k], far[k - 1] + 1, far[k - size] + 1, far[k - size - 1] + slant, far[k - size + 1] + slant);
  for (let k = far.length - size - 2; k >= 0; k--)
    far[k] = Math.min(far[k], far[k + 1] + 1, far[k + size] + 1, far[k + size + 1] + slant, far[k + size - 1] + slant);
  for (let k = 0; k < far.length; k++) far[k] *= cell;
  return far;
}

/** Which cell of the relief a point lies in, or -1. */
function cellAt({ corner, cell, size }: Relief, x: number, y: number): number {
  const column = Math.floor((x - corner) / cell);
  const row = Math.floor((y - corner) / cell);
  return column < 0 || row < 0 || column >= size || row >= size ? -1 : row * size + column;
}

const rows = 9;
const columns = 13;
const furthest = 9;

/**
 * Casts a grid of rays from one eye and says how good the picture is: thread on both sides, light on the floor in the
 * middle, a little room above, a long way to look, and nothing in one's face. `skip` 2 casts every other ray.
 */
function judge(relief: Relief, open: Uint8Array, eye: Omit<Vantage, "lit">, skip: 1 | 2) {
  const { height } = relief;
  const [ch, sh] = [Math.cos(eye.heading), Math.sin(eye.heading)];
  const [cp, sp] = [Math.cos(eye.pitch), Math.sin(eye.pitch)];
  let [rays, left, right, sides] = [0, 0, 0, 0];
  let [thread, light, lightLow, floor, sky, inFace] = [0, 0, 0, 0, 0, 0];
  let [depth, central] = [0, 0];
  for (let row = 0; row < rows; row += skip) {
    const v = (row / (rows - 1)) * 2 - 1;
    for (let column = 0; column < columns; column += skip) {
      const u = (column / (columns - 1)) * 2 - 1;
      const ahead = cp - v * 0.6 * sp;
      const dx = ch * ahead + sh * u * 0.95;
      const dy = sh * ahead - ch * u * 0.95;
      const flat = Math.hypot(dx, dy);
      const climb = (sp + v * 0.6 * cp) / flat;
      let far = 0.05;
      let k = -1;
      let z = eye.z;
      while (far < furthest) {
        z = eye.z + climb * far;
        k = z > 2.4 ? -1 : cellAt(relief, eye.x + (dx / flat) * far, eye.y + (dy / flat) * far);
        if (k < 0 || z <= Math.max(height[k], 0)) break;
        far += 0.05 + far * 0.05;
      }
      rays++;
      if (Math.abs(u) > 0.4) sides++;
      if (Math.abs(u) < 0.35 && Math.abs(v) < 0.6) {
        central++;
        depth += Math.log(Math.min(k < 0 ? furthest : far, furthest) + 0.2);
      }
      if (k < 0 || far >= furthest) {
        sky++;
      } else if (height[k] > 0) {
        thread++;
        if (u < -0.4) left++;
        if (u > 0.4) right++;
        if (far < 0.45 && v > -0.75) inFace++;
      } else if (open[k]) {
        light++;
        if (Math.abs(u) < 0.62 && v < 0.35) lightLow++;
      } else {
        floor++;
      }
    }
  }
  const lit = light / rays;
  const score =
    4.5 * Math.sqrt(Math.min(lit / 0.09, 1)) -
    2.5 * Math.max(0, lit - 0.3) +
    1.2 * (light > 0 ? lightLow / light : 0) +
    2.6 * Math.min((2 * Math.min(left, right)) / sides / 0.7, 1) +
    1.6 * Math.min(thread / rays / 0.4, 1) +
    0.8 * Math.min(sky / rays / 0.1, 1) -
    7 * Math.max(0, sky / rays - 0.13) -
    1.6 * (floor / rays) -
    9 * (inFace / rays) +
    1.4 * (depth / central) -
    0.35 * eye.z;
  return { score, lit };
}

interface Stand {
  x: number;
  y: number;
  heading: number;
}

/** Places along the gap and ways to face from them, the longest open lanes first. */
function findStands(gap: Gap, relief: Relief, open: Uint8Array): Stand[] {
  const room = roomAround(relief);
  const cells: { x: number; y: number; room: number }[] = [];
  for (let i = 0; i < gap.cells.length; i += 2) {
    const x = gap.cells[i] - gap.x;
    const y = gap.y - gap.cells[i + 1];
    const k = cellAt(relief, x, y);
    if (k >= 0 && Math.hypot(x, y) < 5) cells.push({ x, y, room: room[k] });
  }
  cells.sort((a, b) => b.room - a.room);
  const places = [{ x: 0, y: 0 }];
  for (const { x, y } of cells) {
    if (places.length > 11) break;
    if (places.every((p) => Math.hypot(p.x - x, p.y - y) > 0.4)) places.push({ x, y });
  }

  const stands: (Stand & { lane: number })[] = [];
  for (const { x, y } of places) {
    for (let h = 0; h < 32; h++) {
      const heading = (h / 32) * Math.PI * 2;
      let lane = 0;
      for (let s = -0.4; s < 4.5; s += 0.1) {
        const k = cellAt(relief, x + Math.cos(heading) * s, y + Math.sin(heading) * s);
        if (k >= 0 && open[k]) lane += 0.04 + Math.min(room[k], 0.35);
      }
      stands.push({ x, y, heading, lane });
    }
  }
  // A notch has no lane to look along, so the widest point also gets a look all the way round.
  const round = stands.slice(0, 32).filter((_, h) => h % 3 === 0);
  stands.sort((a, b) => b.lane - a.lane);
  return [...new Set([...stands.slice(0, 18), ...round])];
}

/** Looks through many pairs of eyes, first roughly and then closely, and keeps the best view. */
export function findVantage(gap: Gap, { relief }: Surroundings): Vantage {
  const open = openCells(gap, relief);
  const threadNear = (x: number, y: number) => {
    let top = 0;
    for (let a = 0; a < 9; a++) {
      const reach = a < 8 ? 0.2 : 0;
      const k = cellAt(relief, x + Math.cos(a * 0.7854) * reach, y + Math.sin(a * 0.7854) * reach);
      if (k >= 0) top = Math.max(top, relief.height[k]);
    }
    return top;
  };

  const tried: { eye: Omit<Vantage, "lit">; score: number }[] = [];
  for (const { x: px, y: py, heading } of findStands(gap, relief, open)) {
    for (const back of [0, 0.55, 1.1]) {
      const x = px - Math.cos(heading) * back;
      const y = py - Math.sin(heading) * back;
      const lowest = threadNear(x, y) + 0.16;
      const heights = [0.42, 0.75, 1.15].filter((z) => z >= lowest);
      if (heights.length === 0 && lowest < 2.3) heights.push(lowest);
      for (const z of heights) {
        for (const pitch of [-0.2, -0.42, -0.66, -0.9]) {
          const eye = { x, y, z, heading, pitch };
          tried.push({ eye, score: judge(relief, open, eye, 2).score - back * 0.1 });
        }
      }
    }
  }
  tried.sort((a, b) => b.score - a.score);

  let best: Vantage = { x: 0, y: 0, z: 2.4, heading: 0, pitch: -0.9, lit: 0.1 };
  let highest = Number.NEGATIVE_INFINITY;
  for (const { eye } of tried.slice(0, 32)) {
    const { score, lit } = judge(relief, open, eye, 1);
    if (score > highest) {
      highest = score;
      best = { ...eye, lit };
    }
  }
  return best;
}
