import { Move } from "../design/design.ts";
import type { Path } from "./anatomy.ts";
import { surface } from "./cover.ts";
import { gapCell, grid, paint } from "./gaps.ts";
import type { Gap, Prediction } from "./index.ts";
import type { Needles } from "./needles.ts";

export function landed(path: Path, r: Prediction) {
  return { ...path, x: path.x.map((x, i) => x + r.dx[i]), y: path.y.map((y, i) => y + r.dy[i]) };
}

export function registration(p: Path) {
  const box = grid(p, p);
  const size = box.columns * box.rows;
  const screen = new Uint16Array(size);
  const colours = new Uint16Array(p.x.length);
  let colour = 1;
  for (let i = 0; i < p.x.length; i++) {
    if (p.move[i] === Move.Colour) colour++;
    colours[i] = colour;
  }
  function draw(q: Path, mark: (k: number, i: number) => void) {
    let i = 1;
    const visit = (k: number) => mark(k, i);
    for (; i < p.x.length; i++) if (p.move[i] === Move.Sew) paint(q.x[i - 1], q.y[i - 1], q.x[i], q.y[i], box, visit);
  }
  draw(p, (k, i) => {
    screen[k] = colours[i];
  });
  const thread = new Uint16Array(size);
  function wrong(q: Path, mark?: (x: number, y: number) => void) {
    thread.fill(0);
    draw(q, (k, i) => {
      thread[k] = colours[i];
    });
    let count = 0;
    for (let k = 0; k < size; k++)
      if (thread[k] && thread[k] !== screen[k]) {
        count++;
        mark?.(box.left + ((k % box.columns) + 0.5) * gapCell, box.top + (Math.floor(k / box.columns) + 0.5) * gapCell);
      }
    return count * gapCell * gapCell;
  }

  const top = new Int32Array(size),
    seen = new Uint32Array(size),
    near = new Uint8Array(size),
    target = new Uint8Array(size);
  let id = 0;
  function sweep(work: Needles, r: Prediction, gaps: Gap[], radius: number, penalty: number) {
    const { q } = work;
    const x = (i: number) => q.x[i] + r.dx[i],
      y = (i: number) => q.y[i] + r.dy[i];
    top.fill(0);
    near.fill(0);
    target.fill(0);
    const cell = (a: number, b: number) =>
      Math.floor((a - box.left) / gapCell) + box.columns * Math.floor((b - box.top) / gapCell);
    for (const { cells } of gaps)
      for (let j = 0; j < cells.length; j += 2) {
        const k = cell(cells[j], cells[j + 1]);
        target[k] = 1;
        for (let h = -radius; h <= radius; h++) {
          const centre = k + h * box.columns;
          near.fill(1, Math.max(0, centre - radius), Math.max(0, centre + radius + 1));
        }
      }
    thread.fill(0);
    for (let i = 1; i < p.x.length; i++)
      if (p.move[i] === Move.Sew)
        paint(x(i - 1), y(i - 1), x(i), y(i), box, (k) => {
          top[k] = i;
        });

    // Moving one hole repaints two stitches. Earlier stitches have their revised
    // positions, and any later stitches still hide precisely the same cells.
    function advance(i: number) {
      if (i > 1 && p.move[i - 1] === Move.Sew)
        paint(x(i - 2), y(i - 2), x(i - 1), y(i - 1), box, (k) => {
          thread[k] = colours[i - 1];
        });
      return near[cell(x(i), y(i))] !== 0;
    }
    // Row direction, turn and inverse pull often round to the same machine hole.
    const tried = new Set<number>();
    function choose(i: number, limit: number, axis: { x: number; y: number } | undefined, border: boolean) {
      tried.clear();
      let value = 0;
      const colour = colours[i];
      function mark(k: number) {
        if (top[k] > i + 1 || seen[k] === id) return;
        seen[k] = id;
        const expected = screen[k],
          previous = thread[k];
        if (previous === colour) return;
        // Filling a gap matters more than filling a stray empty cell. A
        // colour change costs only the difference from the thread underneath.
        if (!previous && !border) value += target[k] ? 5 : expected ? 1.6 : 0;
        if (previous && expected !== previous) value += penalty;
        if (expected !== colour) value -= penalty;
      }
      function score(a: number, b: number) {
        value = 0;
        id++;
        paint(x(i - 1), y(i - 1), a + r.dx[i], b + r.dy[i], box, mark);
        paint(a + r.dx[i], b + r.dy[i], x(i + 1), y(i + 1), box, mark);
        return value;
      }
      let bx = q.x[i],
        by = q.y[i],
        best = score(bx, by);
      function test(u: number, v: number) {
        const a = Math.round((p.x[i] + u) * 10) / 10,
          b = Math.round((p.y[i] + v) * 10) / 10;
        const key = Math.round(a * 10) * 1e6 + Math.round(b * 10);
        if (tried.has(key)) return;
        tried.add(key);
        const distance = Math.hypot(a - p.x[i], b - p.y[i]);
        if (distance > limit + 1e-8 || !work.legal(i, a, b)) return;
        const gain = score(a, b) - (border ? 4 : 2) - 6 * distance * distance;
        if (gain > best) {
          bx = a;
          by = b;
          best = gain;
        }
      }
      function ray(u: number, v: number) {
        const length = Math.hypot(u, v);
        if (length < 0.01) return;
        for (let a = 0.1; a <= limit + 0.01; a += 0.1) test((u * a) / length, (v * a) / length);
      }
      if (axis) ray(axis.x, axis.y);
      if (!border) {
        ray(-r.dx[i], -r.dy[i]);
        ray(2 * p.x[i] - p.x[i - 1] - p.x[i + 1], 2 * p.y[i] - p.y[i - 1] - p.y[i + 1]);
        for (let h = -1; h <= 1; h++) for (let j = -1; j <= 1; j++) if (h || j) test(h * 0.1, j * 0.1);
      }
      work.place(i, bx, by);
    }
    return { advance, choose };
  }
  let fine: ReturnType<typeof surface> | undefined;
  function contour() {
    fine ??= surface(p);
    return fine;
  }
  return { wrong, sweep, contour };
}
export type Registration = ReturnType<typeof registration>;
