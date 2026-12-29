import type { Design } from "../design/design.ts";
import { anatomy, type Path, path } from "./anatomy.ts";
import { gapCell, gaps } from "./gaps.ts";
import type { Cloth, Gap, Mend, Prediction } from "./index.ts";
import { places } from "./places.ts";
import { plan } from "./plan.ts";
import { simulate } from "./predict.ts";
import { landed, registration } from "./registration.ts";
import type { Cache } from "./sheet.ts";

interface Coverage {
  area: number;
  count: number;
  wrong: number;
}

function allowance(before: Coverage, after: Coverage) {
  return 0.02 * (before.area - after.area) + 0.1 * Math.max(0, before.count - after.count) + 1e-8;
}

function loses(before: Coverage, after: Coverage, nominal: boolean) {
  const closed = before.area - after.area;
  return closed < (nominal ? 1e-8 : -1e-8) || after.wrong - before.wrong > allowance(before, after);
}

// A changed stitch angle can split or merge objects. Keep openings visible
// against the original outlines without counting overlapping cells twice.
function includeOriginal(current: Gap[], original: Gap[]) {
  const recorded = new Map<number, Gap>();
  const key = (x: number, y: number) => Math.round(x / gapCell) * 1e6 + Math.round(y / gapCell);
  for (const g of current) for (let j = 0; j < g.cells.length; j += 2) recorded.set(key(g.cells[j], g.cells[j + 1]), g);
  for (const g of original) {
    let match: Gap | undefined;
    const extra: number[] = [];
    for (let j = 0; j < g.cells.length; j += 2) {
      const x = g.cells[j],
        y = g.cells[j + 1],
        owner = recorded.get(key(x, y));
      if (owner) match = owner;
      else extra.push(x, y);
    }
    if (!match) {
      current.push(g);
      continue;
    }
    if (!extra.length) continue;
    const cells = new Float32Array(match.cells.length + extra.length);
    cells.set(match.cells);
    cells.set(extra, match.cells.length);
    match.cells = cells;
    match.area = (cells.length / 2) * gapCell * gapCell;
  }
}

function changes(p: Path, q: Path) {
  let moved = 0,
    furthest = 0;
  for (let i = 0; i < p.x.length; i++) {
    const d = Math.hypot(p.x[i] - q.x[i], p.y[i] - q.y[i]);
    if (d > 0) moved++;
    furthest = Math.max(furthest, d);
  }
  return { moved, furthest };
}

function load(cloth: Cloth, factor: number) {
  return { ...cloth, column: cloth.column * factor, block: cloth.block * factor };
}

export function mend(design: Design, cloth: Cloth, moments = 0, onProgress: (share: number) => void = () => {}): Mend {
  const p = path(design);
  const cache: Cache = new Map();
  const attempts = 3;
  const loads = 3;
  const progress = (round: number) => (f: number) => onProgress((round + f) / (loads * (1 + attempts)));
  const before = simulate(p, cloth, moments, progress(0), 48, cache);
  function unchanged() {
    onProgress(1);
    return { x: design.x.slice(), y: design.y.slice(), after: before, moved: 0, furthest: 0 };
  }
  if (!before.gaps.length) return unchanged();
  const firm = load(cloth, 1.15);
  const strong = simulate(p, firm, 0, progress(1), 48);
  const drawing = registration(p);
  const soft = load(cloth, 0.85);
  const light = simulate(p, soft, 0, progress(2), 48);
  const zones = places(p, before);
  const { q, reduce } = plan(p, light, before, strong, drawing, zones);
  const { object } = anatomy(p);
  const inputs = [before, light, strong];
  const fabrics = [cloth, soft, firm];
  function measure(path: Path, prediction: Prediction) {
    const local = before.gaps.map(() => ({ area: 0, count: 0, wrong: 0 }));
    const sewn = landed(path, prediction);
    if (path !== p) includeOriginal(prediction.gaps, gaps(p, sewn, object));
    for (const g of prediction.gaps) {
      const place = local[zones.opening(g)];
      place.area += g.area;
      place.count++;
    }
    const wrong = drawing.wrong(sewn, (x, y) => local[zones.at(x, y)].wrong++);
    for (const place of local) place.wrong *= gapCell * gapCell;
    const area = prediction.gaps.reduce((sum, g) => sum + g.area, 0);
    return { local, wrong, sewn, area, count: prediction.gaps.length };
  }
  const original = inputs.map((r) => measure(p, r));
  for (let attempt = 0; attempt < attempts; attempt++) {
    const { moved, furthest } = changes(p, q);
    if (!moved) return unchanged();
    const reject = new Set<number>();
    const results = fabrics.map((fabric, j) => {
      const step = progress((attempt + 1) * loads + j);
      const prediction = simulate(q, fabric, j === 0 ? moments : 0, step, 48, j === 0 ? cache : undefined);
      const current = measure(q, prediction);
      for (const [i, was] of original[j].local.entries()) {
        if (loses(was, current.local[i], j === 0)) reject.add(i);
      }
      return { prediction, current };
    });
    if (reduce(reject, attempt === 0)) continue;

    // Check the whole design after the remaining stitches have pulled
    // together. Raster rounding can hide a colour change on the coarser grid.
    for (const [j, { current }] of results.entries()) {
      const was = original[j];
      if (loses(was, current, j === 0)) return unchanged();
      const fine = drawing.contour();
      if (fine.wrong(current.sewn) - fine.wrong(was.sewn) > allowance(was, current)) return unchanged();
    }
    onProgress(1);
    return { x: new Float32Array(q.x), y: new Float32Array(q.y), after: results[0].prediction, moved, furthest };
  }
  return unchanged();
}
