import type { Design } from "../design/design.ts";
import { anatomy, type Path, path } from "./anatomy.ts";
import { gapCell, gaps } from "./gaps.ts";
import type { Cloth, Mend, Prediction } from "./index.ts";
import { plan } from "./plan.ts";
import { simulate } from "./predict.ts";
import type { Cache } from "./sheet.ts";

function area(prediction: Prediction) {
  return prediction.gaps.reduce((sum, gap) => sum + gap.area, 0);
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
  const progress = (round: number) => (f: number) => onProgress((round + f) / 7);
  const before = simulate(p, cloth, moments, progress(0), 48, cache);
  function unchanged() {
    onProgress(1);
    return { x: design.x.slice(), y: design.y.slice(), after: before, moved: 0, furthest: 0 };
  }
  if (!before.gaps.length) return unchanged();
  const firm = load(cloth, 1.15);
  const strong = simulate(p, firm, 0, progress(1), 48);
  const q = plan(p, before, strong);
  const { moved, furthest } = changes(p, q);
  if (!moved) return unchanged();
  const after = simulate(q, cloth, moments, progress(3), 48, cache, p);
  // A changed stitch angle can split or merge objects. Keep any openings that
  // are still visible using the original outlines and object identities.
  const sewn = { ...q, x: q.x.map((x, i) => x + after.dx[i]), y: q.y.map((y, i) => y + after.dy[i]) };
  for (const gap of gaps(p, sewn, anatomy(p).object)) {
    if (!after.gaps.some((g) => Math.hypot(g.x - gap.x, g.y - gap.y) < 0.1)) after.gaps.push(gap);
  }
  // Require at least one open cell saved per ten changed needles. This avoids
  // extending hundreds more stitches for a single marginal raster change.
  if (area(before) - area(after) < (moved * gapCell * gapCell) / 10) return unchanged();
  if (area(simulate(q, firm, 0, progress(4), 48, undefined, p)) > area(strong)) return unchanged();
  const soft = load(cloth, 0.85);
  const light = simulate(p, soft, 0, progress(5), 48);
  if (area(simulate(q, soft, 0, progress(6), 48, undefined, p)) > area(light)) return unchanged();
  return { x: new Float32Array(q.x), y: new Float32Array(q.y), after, moved, furthest };
}
