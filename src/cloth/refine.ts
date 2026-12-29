import { Move } from "../design/design.ts";
import type { Path } from "./anatomy.ts";
import { grid, type Opening, paint } from "./gaps.ts";
import { type Sheet, sample, type sew } from "./sheet.ts";

// A sub-micron difference at a raster boundary can add the tenth cell that
// makes a gap visible. Replay those few stitches with the full sheet response.
function sensitive(p: Path, q: Path, open: Opening[]) {
  const focus = new Set<number>();
  const box = grid(p, q);
  const near = new Uint8Array(box.columns * box.rows);
  for (const { cells } of open) {
    if (cells.length > 32) continue;
    for (let j = 0; j < cells.length; j += 2) {
      const k = Math.floor((cells[j + 1] - box.top) * 10) * box.columns + Math.floor((cells[j] - box.left) * 10);
      near[k] = near[k - 1] = near[k + 1] = near[k - box.columns] = near[k + box.columns] = 1;
    }
  }
  let ix = 0,
    iy = 0;
  for (let i = 1; i < p.x.length; i++) {
    if (q.x[i] < q.x[ix]) ix = i;
    if (q.y[i] < q.y[iy]) iy = i;
    if (p.move[i] !== Move.Sew) continue;
    paint(q.x[i - 1], q.y[i - 1], q.x[i], q.y[i], box, (id, x, y) => {
      if (near[id] && (Math.abs(x - Math.round(x)) < 0.006 || Math.abs(y - Math.round(y)) < 0.006)) {
        focus.add(i - 1);
        focus.add(i);
      }
    });
  }
  // These two points set the origin of the raster.
  focus.add(ix);
  focus.add(iy);
  return focus;
}

function impulse(source: Sheet) {
  const { columns, rows } = source;
  const spectrum = new Float64Array(rows * (columns + 2));
  const kernel = new Float64Array(columns * rows * 6);
  const values = new Float64Array(columns * rows);
  for (let k = 0; k < 6; k++) {
    spectrum.fill(0);
    for (let i = 0; i < spectrum.length; i += 2) spectrum[i + 1] = source.weights[3 * i + k];
    source.fft.inverse(spectrum, values);
    for (let i = 0; i < values.length; i++) kernel[i * 6 + k] = values[i];
  }
  return kernel;
}

export function refine(p: Path, q: Path, result: ReturnType<typeof sew>, open: Opening[]) {
  const { field, dx, dy, batches, full } = result;
  const { columns, rows, cell } = field;
  // Full-domain replay is optional. Bound its memory and work on dense or large designs.
  if (columns * rows * 6 * 8 > 16 * 1024 * 1024) return false;
  const focus = sensitive(p, q, open);
  const sources = batches.reduce((n, b) => n + b.data.length / 5, 0);
  if (focus.size * sources > 10_000_000) return false;
  const kernel = impulse(full);
  const shift = new Float64Array(8);
  for (const i of focus) {
    let a = 0,
      b = 0;
    for (const tile of batches) {
      if (i >= tile.end) continue;
      const x = (p.x[i] + a - field.left) / cell,
        y = (p.y[i] + b - field.top) / cell;
      const col = x | 0,
        row = y | 0,
        u = x - col,
        v = y - row;
      for (let k = 0; k < 4; k++) {
        const cx = col + (k & 1),
          cy = row + (k >> 1);
        let sx = 0,
          sy = 0;
        const s = tile.data;
        for (let j = 0; j < s.length; j += 5) {
          const index = 6 * (((cy - s[j + 1]) & (rows - 1)) * columns + ((cx - s[j]) & (columns - 1)));
          const xx = s[j + 2],
            xy = s[j + 3],
            yy = s[j + 4];
          sx += xx * kernel[index] + xy * kernel[index + 1] + yy * kernel[index + 2];
          sy += xx * kernel[index + 3] + xy * kernel[index + 4] + yy * kernel[index + 5];
        }
        shift[k] = sx;
        shift[k + 4] = sy;
      }
      const share = i <= tile.start ? 1 : (tile.end - i) / (tile.end - tile.start);
      a += share * sample(shift, 0, 2, u, v);
      b += share * sample(shift, 4, 2, u, v);
    }
    dx[i] = a;
    dy[i] = b;
  }
  return true;
}
