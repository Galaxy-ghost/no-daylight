import { Move } from "../design/design.ts";
import { Fill, type Path } from "./anatomy.ts";
import { realFFT } from "./fft.ts";
import type { Cloth, ClothField, SewingMoment } from "./index.ts";

const cell = 0.4;
function size(length: number) {
  return 2 ** Math.ceil(Math.log2(length / cell));
}
function bounds(p: Path, start: number, end: number) {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (let i = start; i <= end; i++) {
    left = Math.min(left, p.x[i]);
    top = Math.min(top, p.y[i]);
    right = Math.max(right, p.x[i]);
    bottom = Math.max(bottom, p.y[i]);
  }
  return { left, top, right, bottom };
}

function fieldFor(p: Path, margin: number): ClothField {
  const { left, top, right, bottom } = bounds(p, 0, p.x.length - 1);
  const columns = p.x.length ? size(right - left + 2 * margin) : 0,
    rows = p.x.length ? size(bottom - top + 2 * margin) : 0;
  return {
    left: columns ? (left + right - columns * cell) / 2 : 0,
    top: rows ? (top + bottom - rows * cell) / 2 : 0,
    cell,
    columns,
    rows,
    dx: new Float32Array(columns * rows),
    dy: new Float32Array(columns * rows),
  };
}

// The stabiliser resists translation. The sheet resists shear and compression.
// For each wavelength invert the 2x2 stiffness matrix just once.
function response(columns: number, rows: number, reach: number) {
  const fft = realFFT(columns, rows);
  const count = rows * (columns + 2);
  const xx = new Float64Array(count),
    xy = new Float64Array(count),
    yy = new Float64Array(count);
  const weights = new Float64Array(count * 3);
  for (let x = 0, i = 0; x <= columns / 2; x++)
    for (let y = 0; y < rows; y++) {
      const kx = (2 * Math.PI * x) / (columns * cell),
        ky = (2 * Math.PI * (y < rows / 2 ? y : y - rows)) / (rows * cell);
      const stiffness = kx * kx + ky * ky + 1 / (reach * reach);
      const a = stiffness + 1.6 * kx * kx,
        b = 1.6 * kx * ky,
        d = stiffness + 1.6 * ky * ky;
      const det = a * d - b * b;
      weights[i++] = (d * kx) / det;
      weights[i++] = (d * ky - b * kx) / det;
      weights[i++] = (-b * ky) / det;
      weights[i++] = (-b * kx) / det;
      weights[i++] = (a * kx - b * ky) / det;
      weights[i++] = (a * ky) / det;
    }
  const dx = new Float64Array(rows * columns),
    dy = new Float64Array(rows * columns),
    cross = new Float64Array(rows * columns);
  function solve() {
    fft.forward(dx, xx);
    fft.forward(cross, xy);
    fft.forward(dy, yy);
    // Differentiating stress multiplies by i, swapping real and imaginary.
    for (let i = 0, j = 0; i < count; i += 2, j += 6) {
      const r = xx[i],
        s = xy[i],
        t = yy[i],
        u = xx[i + 1],
        v = xy[i + 1],
        w = yy[i + 1];
      xx[i] = -weights[j] * u - weights[j + 1] * v - weights[j + 2] * w;
      xx[i + 1] = weights[j] * r + weights[j + 1] * s + weights[j + 2] * t;
      yy[i] = -weights[j + 3] * u - weights[j + 4] * v - weights[j + 5] * w;
      yy[i + 1] = weights[j + 3] * r + weights[j + 4] * s + weights[j + 5] * t;
    }
    fft.inverse(xx, dx);
    fft.inverse(yy, dy);
  }
  return { columns, rows, dx, dy, cross, solve, weights, fft };
}
export type Sheet = ReturnType<typeof response>;

function deposit(sheet: Sheet, ax: number, ay: number, bx: number, by: number, pull: number, push: number) {
  const vx = bx - ax,
    vy = by - ay;
  const length = Math.sqrt(vx * vx + vy * vy);
  if (length <= 0.05) return;
  const count = Math.ceil(length / (cell * 0.5));
  const weight = pull / (count * length * cell * cell);
  const xx = weight * (vx * vx - push * vy * vy),
    xy = weight * (1 + push) * vx * vy,
    yy = weight * (vy * vy - push * vx * vx);
  const { columns, dx, dy, cross } = sheet;
  for (let k = 0; k < count; k++) {
    const f = (k + 0.5) / count;
    const x = (ax + f * vx) / cell,
      y = (ay + f * vy) / cell;
    const i = Math.floor(x),
      j = Math.floor(y),
      u = x - i,
      v = y - j;
    for (let q = 0; q < 4; q++) {
      const index = (j + (q >> 1)) * columns + i + (q & 1);
      const w = (q & 1 ? u : 1 - u) * (q & 2 ? v : 1 - v);
      dx[index] += w * xx;
      cross[index] += w * xy;
      dy[index] += w * yy;
    }
  }
}

export function sample(a: Float64Array, i: number, n: number, u: number, v: number) {
  return (1 - v) * ((1 - u) * a[i] + u * a[i + 1]) + v * ((1 - u) * a[i + n] + u * a[i + n + 1]);
}

function apply(
  sheet: Motion,
  left: number,
  top: number,
  p: Path,
  start: number,
  end: number,
  dx: Float64Array,
  dy: Float64Array,
) {
  const { columns, rows } = sheet;
  for (let i = 0; i < end; i++) {
    const x = (p.x[i] + dx[i] - left) / cell,
      y = (p.y[i] + dy[i] - top) / cell;
    if (x < 0 || y < 0 || x >= columns - 1 || y >= rows - 1) continue;
    const a = x | 0,
      b = y | 0,
      j = b * columns + a;
    const share = i <= start ? 1 : (end - i) / (end - start);
    dx[i] += share * sample(sheet.dx, j, columns, x - a, y - b);
    dy[i] += share * sample(sheet.dy, j, columns, x - a, y - b);
  }
}

type Motion = Pick<Sheet, "dx" | "dy" | "rows" | "columns">;
type Batch = { start: number; end: number; data: Float64Array };
type Window = { x0: number; y0: number; columns: number; rows: number; left: number; top: number };
export type Cache = Map<number, Motion & { data: Float64Array; left: number; top: number }>;

function windowFor(p: Path, field: ClothField, start: number, end: number, margin: number): Window {
  const box = bounds(p, start, end);
  const columns = Math.min(field.columns, size(box.right - box.left + 2 * margin));
  const rows = Math.min(field.rows, size(box.bottom - box.top + 2 * margin));
  const x0 = columns === field.columns ? 0 : Math.round(((box.left + box.right) / 2 - field.left) / cell - columns / 2);
  const y0 = rows === field.rows ? 0 : Math.round(((box.top + box.bottom) / 2 - field.top) / cell - rows / 2);
  return { columns, rows, x0, y0, left: field.left + cell * x0, top: field.top + cell * y0 };
}

function solver(sheets: Map<number, Sheet>, window: Window, reach: number) {
  const { columns, rows } = window;
  const id = columns * 65536 + rows;
  let sheet = sheets.get(id);
  if (!sheet) {
    sheet = response(columns, rows, reach);
    sheets.set(id, sheet);
  }
  sheet.dx.fill(0);
  sheet.dy.fill(0);
  sheet.cross.fill(0);
  return sheet;
}

// Save just the loaded cells. Their coordinates refer to the full domain.
function load(sheet: Sheet, window: Window, full: Sheet) {
  const data: number[] = [];
  for (let k = 0; k < sheet.dx.length; k++) {
    const xx = sheet.dx[k],
      xy = sheet.cross[k],
      yy = sheet.dy[k];
    if (!xx && !xy && !yy) continue;
    const x = (k % sheet.columns) + window.x0,
      y = Math.floor(k / sheet.columns) + window.y0;
    const index = y * full.columns + x;
    full.dx[index] += xx;
    full.cross[index] += xy;
    full.dy[index] += yy;
    data.push(x, y, xx, xy, yy);
  }
  return new Float64Array(data);
}

// A repair only changes a few batches. Reuse a solution only for the exact same stress grid.
function solve(sheet: Sheet, batch: Batch, { left, top }: Window, cache: Cache | undefined) {
  const { columns, rows } = sheet;
  const previous = cache?.get(batch.start);
  if (
    previous &&
    previous.left === left &&
    previous.top === top &&
    previous.columns === columns &&
    previous.rows === rows &&
    previous.data.length === batch.data.length &&
    previous.data.every((v, i) => v === batch.data[i])
  )
    return previous;
  sheet.solve();
  // Keep at most 128 MiB of motion grids even on very large files.
  if (cache && columns * rows <= 32768 && (previous || cache.size < 256))
    cache.set(batch.start, { left, top, columns, rows, data: batch.data, dx: sheet.dx.slice(), dy: sheet.dy.slice() });
  return sheet;
}

function accumulate(window: Window, motion: Motion, combined: Motion) {
  const { columns, rows, x0, y0 } = window;
  for (let y = Math.max(0, -y0); y < Math.min(rows, combined.rows - y0); y++) {
    const offset = (y + y0) * combined.columns + x0;
    for (let x = Math.max(0, -x0); x < Math.min(columns, combined.columns - x0); x++) {
      combined.dx[offset + x] += motion.dx[y * columns + x];
      combined.dy[offset + x] += motion.dy[y * columns + x];
    }
  }
}

// Sum the distant response less often. Subtract the motion already applied locally.
// Only holes present before the group started can receive this entire correction.
function corrections(p: Path, field: ClothField, full: Sheet, dx: Float64Array, dy: Float64Array) {
  const { columns, rows } = field;
  const local = { columns, rows, dx: new Float64Array(columns * rows), dy: new Float64Array(columns * rows) };
  const px = dx.slice(),
    py = dy.slice();
  let first = 0;
  function flush(end: number) {
    full.solve();
    for (let j = 0; j < local.dx.length; j++) {
      field.dx[j] += full.dx[j];
      field.dy[j] += full.dy[j];
      full.dx[j] -= local.dx[j];
      full.dy[j] -= local.dy[j];
    }
    for (let i = 0; i < first; i++) {
      const x = (p.x[i] + (px[i] + dx[i]) * 0.5 - field.left) / cell,
        y = (p.y[i] + (py[i] + dy[i]) * 0.5 - field.top) / cell;
      if (x < 0 || y < 0 || x >= columns - 1 || y >= rows - 1) continue;
      const a = x | 0,
        b = y | 0,
        j = b * columns + a;
      dx[i] += sample(full.dx, j, columns, x - a, y - b);
      dy[i] += sample(full.dy, j, columns, x - a, y - b);
    }
    px.set(dx);
    py.set(dy);
    first = end;
    full.dx.fill(0);
    full.dy.fill(0);
    full.cross.fill(0);
    local.dx.fill(0);
    local.dy.fill(0);
  }
  return { local, flush };
}

export function sew(
  p: Path,
  style: Int8Array,
  cloth: Cloth,
  steps: number,
  frames: number,
  progress: (fraction: number) => void,
  cache?: Cache,
) {
  const n = p.x.length,
    dx = new Float64Array(n),
    dy = new Float64Array(n);
  const field = fieldFor(p, Math.max(8, 4 * cloth.reach));
  const moments: SewingMoment[] = [],
    batches: Batch[] = [];
  const sheets = new Map<number, Sheet>();
  const full = response(field.columns, field.rows, cloth.reach);
  const correction = corrections(p, field, full, dx, dy);
  const large = field.dx.length > 512 * 256;
  const interval = large ? Math.ceil(field.dx.length / 4096) : 20;
  const margin = large ? Math.max(7, 2.25 * cloth.reach) : Math.max(12, 4 * cloth.reach);
  for (let start = 0; start < n - 1; start += steps) {
    const end = Math.min(start + steps, n - 1);
    const window = windowFor(p, field, start, end, margin);
    const { left, top } = window;
    const sheet = solver(sheets, window, cloth.reach);
    for (let i = start + 1; i <= end; i++) {
      if (p.move[i] !== Move.Sew) continue;
      deposit(
        sheet,
        p.x[i - 1] + dx[i - 1] - left,
        p.y[i - 1] + dy[i - 1] - top,
        p.x[i] - left,
        p.y[i] - top,
        style[i] === Fill ? cloth.block : cloth.column,
        cloth.push,
      );
    }
    const batch = { start, end, data: load(sheet, window, full) };
    batches.push(batch);
    const motion = solve(sheet, batch, window, cache);
    apply(motion, left, top, p, start, end, dx, dy);
    accumulate(window, motion, correction.local);
    if ((end / steps) % interval === 0 || end === n - 1) correction.flush(end);
    const share = end / (n - 1);
    if (moments.length < Math.floor(frames * share))
      moments.push({ record: end, dx: new Float32Array(dx), dy: new Float32Array(dy) });
    progress(share * 0.9);
  }
  return { dx, dy, field, moments, batches, full };
}
