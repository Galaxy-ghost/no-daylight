import type { Design } from "../design/design.ts";
import { anatomy, type Path, path } from "./anatomy.ts";
import { surface } from "./cover.ts";
import { gapCell, gaps } from "./gaps.ts";
import type { Cloth, Gap, Mend, Prediction } from "./index.ts";
import { plan } from "./plan.ts";
import { simulate } from "./predict.ts";
import { landed, registration } from "./registration.ts";
import type { Cache } from "./sheet.ts";

function area(prediction: Prediction) {
  return prediction.gaps.reduce((sum, gap) => sum + gap.area, 0);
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
  const progress = (round: number) => (f: number) => onProgress((round + f) / 6);
  const before = simulate(p, cloth, moments, progress(0), 48, cache);
  function unchanged() {
    onProgress(1);
    return { x: design.x.slice(), y: design.y.slice(), after: before, moved: 0, furthest: 0 };
  }
  if (!before.gaps.length) return unchanged();
  const firm = load(cloth, 1.15);
  const strong = simulate(p, firm, 0, progress(1), 48);
  const drawing = registration(p);
  let fine: ReturnType<typeof surface> | undefined;
  const soft = load(cloth, 0.85);
  const light = simulate(p, soft, 0, progress(2), 48);
  const q = plan(p, light, before, strong, drawing);
  const { moved, furthest } = changes(p, q);
  if (!moved) return unchanged();
  const { object } = anatomy(p);
  function safe(old: Prediction, now: Prediction) {
    const sewn = landed(q, now);
    includeOriginal(now.gaps, gaps(p, sewn, object));
    const closed = area(old) - area(now);
    if (closed < -1e-8) return false;
    const count = Math.max(0, old.gaps.length - now.gaps.length);
    const limit = 0.02 * closed + 0.1 * count + 1e-8;
    const previous = landed(p, old);
    const excess = drawing.wrong(sewn) - drawing.wrong(previous);
    if (excess > limit) return false;
    if (excess <= 0) return true;
    // Resolve marginal colour increases on the finer contour grid as well.
    fine ??= surface(p);
    return fine.wrong(sewn) - fine.wrong(previous) <= limit;
  }
  const after = simulate(q, cloth, moments, progress(3), 48, cache);
  if (area(before) - area(after) < (moved * gapCell * gapCell) / 10 || !safe(before, after)) return unchanged();
  const stretched = simulate(q, firm, 0, progress(4), 48);
  // Guard against repeatedly extending the same rows. Even at the
  // strongest pull the repair should close more than it leaves open
  // and leave no more than was open at nominal pull.
  if (!safe(strong, stretched) || area(stretched) > Math.min(area(before), area(strong) * 0.5) + 1e-8)
    return unchanged();

  if (!safe(light, simulate(q, soft, 0, progress(5), 48))) return unchanged();
  return { x: new Float32Array(q.x), y: new Float32Array(q.y), after, moved, furthest };
}
