import { type Gap, gapCell, type Mend, type Prediction } from "../cloth/index.ts";
import { type Design, Move, sewnBox } from "../design/design.ts";
import { Batch, rgb } from "./batch.ts";
import { type Bounds, clamp, ease, mix, type Point } from "./camera.ts";
import type { Graphics } from "./gl.ts";
import { firstCover, type Grid, puckerField } from "./relief.ts";

export const THREAD_MM = 0.46,
  PULL_WIDTH = 0.9,
  SEAM_WIDTH = 3.2;
export interface Geometry extends Design {
  stitches: Int32Array;
  box: Bounds;
}
export function geometry(design: Design) {
  const { x, y, move, threads } = design;
  const { left, top, right, bottom } = sewnBox(design);
  const box: Bounds = [left, top, right, bottom];
  let tail = 0,
    best = -Infinity,
    colour = 0;
  const stitches: number[] = [],
    colours: number[][] = [],
    palette = threads.map((t) => rgb(t.hex));
  const bins = 64,
    upper = new Float32Array(bins).fill(Infinity),
    lower = new Float32Array(bins).fill(-Infinity);
  const bin = (px: number) => clamp(Math.floor(((px - left) / (right - left || 1)) * bins), 0, bins - 1);
  for (let i = 0; i < move.length; i++) {
    if (move[i] === Move.Colour) colour++;
    if (move[i] !== Move.Sew) continue;
    stitches.push(i);
    colours.push(palette[colour]);
    const score = y[i] - Math.abs(x[i] - (left + (right - left) * 0.62)) * 0.25;
    if (score > best) {
      tail = i;
      best = score;
    }
    const j = bin(x[i]);
    upper[j] = Math.min(upper[j], y[i]);
    lower[j] = Math.max(lower[j], y[i]);
  }
  const silhouette = (px: number): Point => {
    const j = bin(px);
    return Number.isFinite(upper[j]) ? [upper[j], lower[j]] : [top, bottom];
  };
  const reach = Math.hypot(Math.max(right - x[tail], x[tail] - left), Math.max(bottom - y[tail], y[tail] - top)) || 1;
  return { ...design, box, stitches: Int32Array.from(stitches), colours, tail, reach, silhouette };
}
export function pinDirection({ x, y, cells }: Gap): Point {
  let xx = 0,
    xy = 0,
    yy = 0;
  for (let i = 0; i < cells.length; i += 2) {
    const dx = cells[i] - x,
      dy = cells[i + 1] - y;
    if (dx * dx + dy * dy > 3.24) continue;
    xx += dx * dx;
    xy += dx * dy;
    yy += dy * dy;
  }
  const theta = 0.5 * Math.atan2(2 * xy, xx - yy) + Math.PI / 2;
  return [Math.cos(theta), Math.sin(theta)];
}
export function seamX(box: Bounds, share: number) {
  return mix(box[0] - 4, box[2] + 4, share);
}
export function localMend(x: number, seam: number) {
  return 1 - ease(clamp((x - seam + SEAM_WIDTH) / SEAM_WIDTH));
}
export function localPull(design: ReturnType<typeof geometry>, pull: number, x: number, y: number) {
  if (pull === 0 || pull === 1) return pull;
  const radius = Math.hypot(x - design.x[design.tail], y - design.y[design.tail]) / design.reach;
  return ease(clamp((pull * (1 + PULL_WIDTH) - radius) / PULL_WIDTH));
}

export interface Dip {
  origin: Point;
  radius: number;
  extent: number;
  previous: Prediction;
  from: number;
}
export class Embroidery {
  design;
  batch;
  positions;
  relief;
  grid;
  first;
  texture;
  prior;
  graphics;
  visible;
  constructor(graphics: Graphics, source: Design) {
    const { gl, tex } = graphics;
    this.graphics = graphics;
    const design = geometry(source);
    this.design = design;
    const { stitches, box, colours } = design;
    this.positions = new Float32Array(source.x.length * 3);
    this.visible = stitches.length;
    const batch = new Batch(graphics, this.visible);
    batch.count = this.visible;
    for (let i = 0; i < batch.count; i++) batch.look(i, colours[i], colours[i], THREAD_MM, (i * 0.618) % 1, 0);
    batch.sendStat();
    this.batch = batch;
    const { data, w, h, rect } = puckerField(design);
    this.relief = { texture: tex(gl.RGBA16F, w, h, gl.RGBA, gl.FLOAT, data), rect };
    const width = box[2] - box[0] + 6,
      height = box[3] - box[1] + 6;
    const density = Math.min(14, 2048 / Math.max(width, height));
    this.grid = {
      x: box[0] - 3,
      y: box[1] - 3,
      w: Math.ceil(width * density),
      h: Math.ceil(height * density),
      r: density,
    };
    this.first = firstCover(design, this.grid);
    this.texture = tex(gl.RGB8, 1, 1, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array(3));
    this.prior = this.texture;
  }
  illuminate(prediction: Prediction, mend: Mend | null) {
    const { gl, tex } = this.graphics;
    const { grid, first } = this;
    const pixels = new Uint8Array(first.length * 3);
    for (let i = 0; i < first.length; i++) pixels[i * 3 + 2] = first[i];
    transmit(grid, pixels, prediction.gaps, 0);
    if (mend) transmit(grid, pixels, mend.after.gaps, 1);
    if (this.prior !== this.texture) gl.deleteTexture(this.prior);
    this.prior = this.texture;
    this.texture = tex(gl.RGB8, grid.w, grid.h, gl.RGB, gl.UNSIGNED_BYTE, pixels);
  }
  dispose() {
    const { gl } = this.graphics;
    gl.deleteTexture(this.texture);
    gl.deleteTexture(this.prior);
    gl.deleteTexture(this.relief.texture);
    this.batch.dispose();
  }
  place(
    prediction: Prediction | null,
    mend: Mend | null,
    pull: number,
    seam: number,
    dip: Dip | null,
    record: number | null,
  ) {
    const { design, positions, batch } = this;
    const { x, y, stitches } = design;
    const moments = prediction?.moments;
    const index = record !== null && moments ? moments.findIndex((moment) => moment.record >= record) : -1;
    const earlier = moments?.[index - 1],
      later = moments?.[index];
    const fraction =
      record !== null && later
        ? clamp((record - (earlier?.record ?? 0)) / (later.record - (earlier?.record ?? 0) || 1))
        : 1;
    const count = x.length;
    for (let i = 0; i < count; i++) {
      let dx = prediction?.dx[i] ?? 0,
        dy = prediction?.dy[i] ?? 0;
      if (dip) {
        const share = ease(clamp((dip.radius - Math.hypot(x[i] - dip.origin[0], y[i] - dip.origin[1])) / 5));
        dx = mix(dip.previous.dx[i], dx, share);
        dy = mix(dip.previous.dy[i], dy, share);
      }
      const amount = record === null ? localPull(design, pull, x[i], y[i]) : 0;
      let px = x[i] + dx * amount,
        py = y[i] + dy * amount;
      let repaired = 0;
      if (record !== null) {
        px = x[i] + mix(earlier?.dx[i] ?? 0, later?.dx[i] ?? dx, fraction);
        py = y[i] + mix(earlier?.dy[i] ?? 0, later?.dy[i] ?? dy, fraction);
      } else if (mend) {
        repaired = localMend(x[i], seam);
        px = mix(px, mend.x[i] + mend.after.dx[i] * amount, repaired);
        py = mix(py, mend.y[i] + mend.after.dy[i] * amount, repaired);
      }
      positions[2 * i] = px;
      positions[2 * i + 1] = py;
      positions[count * 2 + i] = repaired * (1 - repaired) * 3.6;
    }
    let visible = 0;
    for (const i of stitches) {
      if (record !== null && i >= record) break;
      const lift = positions[count * 2 + i];
      batch.put(
        visible++,
        positions[2 * i - 2] ?? 0,
        (positions[2 * i - 1] ?? 0) - lift * 0.25,
        positions[2 * i],
        positions[2 * i + 1] - lift * 0.25,
        lift,
      );
    }
    this.visible = visible;
    batch.count = visible;
    batch.sendDyn();
  }
}

// The window is behind each opening. The moving thread itself cuts the light off.
function transmit(grid: Grid, pixels: Uint8Array, gaps: Gap[], channel: number) {
  // Each cell spreads over its neighbours so that together they have a smooth edge, and add up to 1 inside.
  const radius = Math.max(1.6 * gapCell * grid.r, 1),
    share = (3 * (gapCell * grid.r) ** 2) / (Math.PI * radius ** 2);
  for (const { cells } of gaps) {
    for (let i = 0; i < cells.length; i += 2) {
      const x = (cells[i] - grid.x) * grid.r - 0.5,
        y = (cells[i + 1] - grid.y) * grid.r - 0.5;
      for (let row = Math.max(0, Math.ceil(y - radius)); row <= Math.min(grid.h - 1, y + radius); row++) {
        for (let col = Math.max(0, Math.ceil(x - radius)); col <= Math.min(grid.w - 1, x + radius); col++) {
          const near = Math.max(0, 1 - ((col - x) ** 2 + (row - y) ** 2) / radius ** 2),
            at = (row * grid.w + col) * 3 + channel;
          pixels[at] = Math.min(255, pixels[at] + Math.round(255 * share * near * near));
        }
      }
    }
  }
}
