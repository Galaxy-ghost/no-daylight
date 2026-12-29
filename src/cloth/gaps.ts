import { Move } from "../design/design.ts";
import type { Path } from "./anatomy.ts";
import type { Gap } from "./index.ts";

export const gapCell = 0.1;
const thread = 0.46;
export interface Opening extends Gap {
  objects: number[];
}

export function grid(p: Path, q: Path) {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (let i = 0; i < p.x.length; i++) {
    left = Math.min(left, p.x[i], q.x[i]);
    right = Math.max(right, p.x[i], q.x[i]);
    top = Math.min(top, p.y[i], q.y[i]);
    bottom = Math.max(bottom, p.y[i], q.y[i]);
  }
  // Two millimetres of empty cloth surround both drawings. The cells keep one fixed place on
  // the machine's 0.1 mm grid, so a slit in the file looks the same however hard the cloth pulls.
  // The quarter cell keeps needle points off the cell borders.
  const before = (v: number) => (Math.floor(v / gapCell) - 0.25) * gapCell;
  return {
    left: before(left - 2),
    top: before(top - 2),
    columns: Math.ceil((right - left + 4) / gapCell / 32) * 32,
    rows: Math.ceil((bottom - top + 4) / gapCell),
  };
}
export type Grid = ReturnType<typeof grid>;

export function paint(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  { left, top, columns }: Grid,
  visit: (index: number, x: number, y: number) => void,
) {
  const vx = bx - ax,
    vy = by - ay;
  const length = Math.hypot(vx, vy);
  if (length <= 0.05) return;
  const n = Math.ceil(length / (gapCell * 0.6));
  const slices = Math.ceil(thread / (gapCell * 0.6));
  for (let j = 0; j <= slices; j++) {
    const offset = j * (thread / slices) - thread / 2;
    const x = (-vy / length) * offset,
      y = (vx / length) * offset;
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const a = (ax + vx * t + x - left) / gapCell,
        b = (ay + vy * t + y - top) / gapCell;
      visit((b | 0) * columns + (a | 0), a, b);
    }
  }
}

function cover(p: Path, box: Grid) {
  const bits = new Uint32Array((box.columns * box.rows) / 32);
  const mark = (index: number) => {
    bits[index >>> 5] |= 1 << (index & 31);
  };
  for (let i = 1; i < p.x.length; i++) {
    if (p.move[i] === Move.Sew) paint(p.x[i - 1], p.y[i - 1], p.x[i], p.y[i], box, mark);
  }
  return bits;
}

// Grow 32 cells in parallel. The screen mask uses a diamond (four neighbours),
// the closing operation a disk of radius 0.9 mm.
function grow(bits: Uint32Array, stride: number, radius: number, diamond: boolean) {
  const result = new Uint32Array(bits.length);
  let row = bits;
  for (let w = 0; w <= radius; w++) {
    if (w > 0) {
      const next = new Uint32Array(bits.length);
      for (let i = 0; i < bits.length; i++) {
        const word = row[i];
        next[i] = word | (word << 1) | (word >>> 1) | (row[i - 1] >>> 31) | (row[i + 1] << 31);
      }
      row = next;
    }
    for (let h = 0; h <= radius; h++) {
      if ((diamond ? radius - h : Math.floor(Math.sqrt(radius * radius - h * h))) !== w) continue;
      const jump = h * stride;
      for (let i = jump; i < bits.length - jump; i++) result[i] |= row[i - jump] | row[i + jump];
    }
  }
  return result;
}

/** The cells under thread, and the bare cells that thread encloses. */
function survey(p: Path, box: Grid) {
  const ink = cover(p, box);
  const enclosed = new Uint32Array(ink.length);
  const grown = grow(ink, box.columns / 32, 9, false);
  for (let i = 0; i < ink.length; i++) grown[i] = ~grown[i];
  const outside = grow(grown, box.columns / 32, 9, false);
  for (let i = 0; i < ink.length; i++) enclosed[i] = ~(ink[i] | outside[i]);
  return { ink, enclosed };
}

function clusters(open: Uint32Array, columns: number, minCells: number) {
  const groups: number[][] = [];
  // Two components join when their four-cell dilations touch.
  const neighbours = [];
  for (let y = -9; y <= 9; y++)
    for (let x = Math.abs(y) - 9; x <= 9 - Math.abs(y); x++) neighbours.push(y * columns + x);
  for (let i = 0; i < open.length; i++) {
    while (open[i]) {
      const seed = i * 32 + 31 - Math.clz32(open[i] & -open[i]);
      const group = [seed];
      open[i] &= open[i] - 1;
      for (let j = 0; j < group.length; j++) {
        for (const delta of neighbours) {
          const k = group[j] + delta;
          if (open[k >>> 5] & (1 << (k & 31))) {
            open[k >>> 5] &= ~(1 << (k & 31));
            group.push(k);
          }
        }
      }
      if (group.length >= minCells) groups.push(group.sort((a, b) => a - b));
    }
  }
  return groups;
}

// One open cell can be a slit of 0.12 mm or of 0.2 mm, depending on where it falls. Two side by
// side in both directions are at least 0.2 mm of cloth.
function hairline(group: number[], columns: number) {
  const inside = new Set(group);
  return !group.some((k) => inside.has(k + 1) && inside.has(k + columns) && inside.has(k + columns + 1));
}

function widest(group: number[], columns: number) {
  const inside = new Set(group);
  let at = group[0],
    squared = 0;
  for (const index of group) {
    let closest = Infinity;
    for (let r = 1; r * r < closest; r++) {
      for (let j = -r; j <= r; j++) {
        if (
          !inside.has(index + j * columns + r) ||
          !inside.has(index + j * columns - r) ||
          !inside.has(index + r * columns + j) ||
          !inside.has(index - r * columns + j)
        )
          closest = Math.min(closest, r * r + j * j);
      }
    }
    if (closest > squared) {
      squared = closest;
      at = index;
    }
  }
  return { at, width: 2 * gapCell * Math.sqrt(squared) };
}

function borders(q: Path, object: Int32Array, cells: Float32Array) {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (let i = 0; i < cells.length; i += 2) {
    left = Math.min(left, cells[i]);
    right = Math.max(right, cells[i]);
    top = Math.min(top, cells[i + 1]);
    bottom = Math.max(bottom, cells[i + 1]);
  }
  const hits = new Map<number, number>();
  for (let i = 0; i < q.x.length; i++) {
    const x = q.x[i],
      y = q.y[i];
    if (q.move[i] !== Move.Sew || x < left - 1.2 || x > right + 1.2 || y < top - 1.2 || y > bottom + 1.2) continue;
    for (let j = 0; j < cells.length; j += 6) {
      if ((x - cells[j]) ** 2 + (y - cells[j + 1]) ** 2 > 1.44) continue;
      const id = object[i];
      hits.set(id, (hits.get(id) ?? 0) + 1);
      break;
    }
  }
  return [...hits].filter(([, count]) => count >= 3).map(([id]) => id);
}

// The share of a gap with thread from two objects on opposite sides. An underlay that shows
// past the frayed edge of its own fill has both on one side, and it is not a gap.
function facing(q: Path, object: Int32Array, cells: Float32Array) {
  let faced = 0,
    seen = 0;
  for (let j = 0; j < cells.length; j += 6) {
    const sides = new Map<number, [number, number]>();
    for (let i = 0; i < q.x.length; i++) {
      const dx = q.x[i] - cells[j],
        dy = q.y[i] - cells[j + 1];
      if (q.move[i] !== Move.Sew || dx * dx + dy * dy > 1.44) continue;
      const [x, y] = sides.get(object[i]) ?? [0, 0];
      sides.set(object[i], [x + dx, y + dy]);
    }
    const directions = [...sides.values()];
    if (directions.some(([ax, ay]) => directions.some(([bx, by]) => ax * bx + ay * by < 0))) faced++;
    seen++;
  }
  return faced / seen;
}

export function gaps(p: Path, q: Path, object: Int32Array, minCells = 10, original?: Path): Opening[] {
  if (p.x.length < 6) return [];
  // A translation cannot separate two objects, even when it moves an existing
  // hole farther than the screen mask allows for raster alignment.
  const tx = q.x[0] - p.x[0],
    ty = q.y[0] - p.y[0];
  if (q.x.every((x, i) => Math.abs(x - p.x[i] - tx) < 1e-6 && Math.abs(q.y[i] - p.y[i] - ty) < 1e-6)) return [];
  const box = grid(p, q);
  const { left, top, columns } = box;
  const { ink, enclosed } = survey(p, box);
  const was = grow(enclosed, columns / 32, 5, true);
  if (original && original !== p) {
    // A newly opened hole in the machine file must not conceal a sewing defect.
    const first = survey(original, box);
    const before = grow(first.enclosed, columns / 32, 5, true);
    for (let i = 0; i < was.length; i++) {
      was[i] &= before[i];
      ink[i] |= first.ink[i];
    }
  }
  const now = survey(q, box).enclosed;
  for (let i = 0; i < now.length; i++) now[i] &= ~was[i];
  const out: Opening[] = [];
  for (const group of clusters(now, columns, minCells)) {
    if (hairline(group, columns)) continue;
    // Two parts that lean together can enclose cloth that was meant to show between them.
    const meant = group.filter((k) => !(ink[k >>> 5] & (1 << (k & 31)))).length;
    if (meant > group.length / 2) continue;
    const cells = new Float32Array(group.length * 2);
    for (const [i, k] of group.entries()) {
      cells[2 * i] = left + ((k % columns) + 0.5) * gapCell;
      cells[2 * i + 1] = top + (Math.floor(k / columns) + 0.5) * gapCell;
    }
    const objects = borders(q, object, cells);
    if (objects.length < 2 || facing(q, object, cells) < 0.2) continue;
    const { at, width } = widest(group, columns);
    out.push({
      x: left + ((at % columns) + 0.5) * gapCell,
      y: top + (Math.floor(at / columns) + 0.5) * gapCell,
      width,
      area: group.length * gapCell * gapCell,
      cells,
      objects,
    });
  }
  return out;
}
