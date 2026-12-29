import { Move } from "../design/design.ts";
import { anatomy, Column, Fill, Line, type Path } from "./anatomy.ts";
import type { surface } from "./cover.ts";
import { gaps } from "./gaps.ts";
import { type Needles, needles } from "./needles.ts";
import type { Places } from "./places.ts";
import type { simulate } from "./predict.ts";
import { landed, type Registration } from "./registration.ts";
import { alignment } from "./spacing.ts";

type State = ReturnType<typeof simulate>;
type End = { i: number; x: number; y: number; amount: number; limit: number; satin: boolean };
type Rail = End[];

// Alternate needle points follow opposite sides of the same satin column.
function borders(p: Path, style: Int8Array) {
  const rails: Rail[] = [];
  let current: Rail[] = [[], []];
  for (let i = 1; i + 1 < p.x.length; i++) {
    if (style[i] !== Column || style[i + 1] !== Column) {
      if (current[0].length || current[1].length) {
        rails.push(...current);
        current = [[], []];
      }
      continue;
    }
    const x = 2 * p.x[i] - p.x[i - 1] - p.x[i + 1],
      y = 2 * p.y[i] - p.y[i - 1] - p.y[i + 1],
      length = Math.hypot(x, y);
    if (length < 0.8) continue;
    const rail = current[i % 2];
    rail.push({ i, x: x / length, y: y / length, amount: 0, limit: 0.5, satin: true });
  }
  rails.push(...current);
  return rails.filter((r) => r.length >= 5);
}

function dot(a: End, b: End) {
  return a.x * b.x + a.y * b.y;
}
// Only ask for thread in front of a row end. An opening beside the row
// is reached from a facing satin edge instead.
function request(rail: Rail, p: Path, object: Int32Array, r: State) {
  for (const g of r.gaps) {
    const top = g.objects.reduce((a, b) => Math.max(a, b));
    for (const e of rail) {
      const i = e.i;
      if ((!e.satin && object[i] >= top) || !g.objects.includes(object[i])) continue;
      const x = p.x[i] + r.dx[i],
        y = p.y[i] + r.dy[i];
      for (let j = 0; j < g.cells.length; j += 2) {
        const dx = g.cells[j] - x,
          dy = g.cells[j + 1] - y;
        if (dx * dx + dy * dy > 3) continue;
        const forward = dx * e.x + dy * e.y,
          across = dx * e.y - dy * e.x;
        if (forward < -0.1 || Math.abs(across) > (e.satin ? 0.6 : 0.38)) continue;
        const allowance = e.satin ? (g.area < 0.2 ? 0.25 : 0.4) : 0.6;
        e.amount = Math.max(e.amount, Math.min(allowance, forward + 0.02));
      }
    }
  }
}

function distance(p: Path, i: number, j: number) {
  return Math.hypot(p.x[i] - p.x[j], p.y[i] - p.y[j]);
}

const taper = 16;

function ease(rail: Rail, p: Path) {
  const targets = rail.map((e) => e.amount);
  for (let j = 0; j < rail.length; j++) {
    const e = rail[j];
    for (let k = Math.max(0, j - taper); k < Math.min(j + taper + 1, rail.length); k++) {
      if (targets[k] <= 0) continue;
      const d = Math.max(Math.abs(j - k) * 0.35, distance(p, e.i, rail[k].i));
      const t = Math.max(0, Math.min(1, (3.5 - d) / 3));
      e.amount = Math.max(e.amount, targets[k] * t * t * (3 - 2 * t));
    }
    // Keep sharp corners fixed to avoid a spur on the inside of a bend.
    if (e.satin && (j === 0 || j === rail.length - 1 || dot(e, rail[j - 1]) < 0.88 || dot(e, rail[j + 1]) < 0.88))
      e.limit = 0;
    e.amount = Math.min(e.amount, e.limit);
  }
}

function readMove(e: End, p: Path, q: Path) {
  const x = q.x[e.i] - p.x[e.i],
    y = q.y[e.i] - p.y[e.i];
  e.amount = Math.hypot(x, y);
  if (!e.amount) return;
  e.x = x / e.amount;
  e.y = y / e.amount;
}

function shapeRail(p: Path, rail: Rail, work: Needles, mode: "extend" | "trim") {
  const { q, legal, place } = work;
  const moved = (i: number) => Math.hypot(q.x[i] - p.x[i], q.y[i] - p.y[i]);
  // A stitch can land between machine units. Limit the actual move after rounding.
  for (let pass = mode === "extend" ? 0 : 1; ; pass++) {
    let changed = false;
    for (let j = 0; j < rail.length; j++) {
      const e = rail[j],
        i = e.i;
      if (mode === "trim" && pass === 1) {
        readMove(e, p, q);
        e.limit = e.amount;
      }
      if (!e.amount) continue;
      let limit = e.limit;
      for (const k of [j - 1, j + 1]) {
        if (!rail[k]) continue;
        const other = rail[k];
        limit = Math.min(limit, pass ? moved(other.i) + 0.2 : other.amount + 0.14);
      }
      if (pass && moved(i) <= limit + 1e-8) continue;
      place(i, p.x[i], p.y[i]);
      for (; e.amount > 0; e.amount -= 0.02) {
        const a = Math.round((p.x[i] + e.x * e.amount) * 10) / 10,
          b = Math.round((p.y[i] + e.y * e.amount) * 10) / 10;
        if (Math.hypot(a - p.x[i], b - p.y[i]) <= limit + 1e-8 && legal(i, a, b)) {
          place(i, a, b);
          break;
        }
      }
      e.amount = Math.max(0, e.amount);
      changed = true;
    }
    if (!changed) return;
  }
}

function constrain(e: End, p: Path, owner: ReturnType<typeof surface>["owner"]) {
  const i = e.i;
  // A row already well buried can poke out on the other side of a narrow border.
  if (!e.satin && owner(p.x[i] - e.x * 0.35, p.y[i] - e.y * 0.35) > i + 10) e.limit = 0;
  for (let d = 0.3; d <= e.limit + 0.01; d += 0.05) {
    const x = p.x[i] + e.x * d,
      y = p.y[i] + e.y * d;
    let ok = true;
    for (const o of [-0.15, 0, 0.15]) {
      const j = owner(x - e.y * o, y + e.x * o);
      if (!j || (!e.satin && j < i + 10 && Math.abs(j - i) > 1)) {
        ok = false;
        break;
      }
    }
    if (!ok) {
      e.limit = Math.max(0, d <= 0.3 ? 0 : d - 0.1);
      break;
    }
  }
}

// Double the stitch angle so outgoing and returning rows vote for the same axis.
function fillAxis(p: Path, style: Int8Array, start: number, end: number) {
  let a = 0,
    b = 0,
    count = 0;
  for (let i = start; i < end; i++) {
    if (style[i] !== Fill) continue;
    const x = p.x[i] - p.x[i - 1],
      y = p.y[i] - p.y[i - 1];
    a += x * x - y * y;
    b += 2 * x * y;
    count++;
  }
  return count >= 3 ? Math.atan2(b, a) / 2 : undefined;
}

function rowEnds(p: Path, start: number, end: number, angle: number) {
  const x = Math.cos(angle),
    y = Math.sin(angle);
  const pair: Rail[] = [[], []];
  let prev = 0;
  function add(i: number, sign: number) {
    pair[sign > 0 ? 1 : 0].push({ i, x: x * sign, y: y * sign, amount: 0, limit: 0.7, satin: false });
  }
  for (let j = start; j < end; j++) {
    const u = p.x[j] - p.x[j - 1],
      v = p.y[j] - p.y[j - 1],
      len = Math.hypot(u, v);
    const along = x * u + y * v;
    const sign = len > 0.45 && Math.abs(along) > 0.986 * len ? Math.sign(along) : 0;
    if (sign !== prev) {
      if (prev) add(j - 1, prev);
      if (sign && !prev) add(j - 1, -sign);
    }
    prev = sign;
  }
  if (prev) add(end - 1, prev);
  return pair.filter((rail) => rail.length >= 2);
}

// When a jump divides two adjacent groups of rows the taper must cross the jump too.
function append(p: Path, rails: Rail[], rail: Rail) {
  const first = rail[0];
  const prev = rails.findLast((r) => {
    const last = r[r.length - 1];
    return (
      first.i - last.i <= 80 &&
      distance(p, first.i, last.i) < 1.2 &&
      dot(first, last) > 0.95 &&
      !p.move.subarray(last.i, first.i).includes(Move.Colour)
    );
  });
  if (prev) for (const e of rail) prev.push(e);
  else rails.push(rail);
}

function edges(p: Path, style: Int8Array) {
  const rails: Rail[] = [];
  for (let i = 1; i < p.x.length; ) {
    if (p.move[i] !== Move.Sew) {
      i++;
      continue;
    }
    let end = i + 1;
    while (end < p.x.length && p.move[end] === Move.Sew) end++;
    const angle = fillAxis(p, style, i, end);
    if (angle !== undefined) for (const rail of rowEnds(p, i, end, angle)) append(p, rails, rail);
    i = end;
  }
  return rails;
}

export function seams(p: Path, style: Int8Array) {
  const satin = borders(p, style);
  const seen = new Set(satin.flat().map((e) => e.i));
  const fill = edges(p, style).map((rail) => rail.filter((e) => !seen.has(e.i)));
  return [...fill, ...satin];
}

function bordered(
  p: Path,
  r: State,
  strong: State,
  registration: Registration,
  edges: Map<number, End>,
  border: (i: number) => boolean,
) {
  const { style, object } = anatomy(p);
  const align = alignment(p, strong, style);
  const { owner, inspect } = registration.contour();
  // Small openings that exist only at the stronger pull need no extra border width.
  const margin = { ...strong, gaps: strong.gaps.filter((g) => g.area >= 0.15) };
  const blocked = new Uint8Array(p.x.length);
  for (let pass = 0; pass < 10; pass++) {
    const work = needles(p);
    for (let i = 0; i < blocked.length; i++) if (!border(i) || blocked[i] >= 2) work.fixed[i] = 1;
    for (const rail of seams(p, style)) {
      if (!rail.length) continue;
      request(rail, p, object, r);
      request(rail, p, object, margin);
      if (!rail.some((e) => e.amount)) continue;
      for (const e of rail) {
        if (work.fixed[e.i]) e.limit = 0;
        else {
          constrain(e, p, owner);
          if (blocked[e.i]) e.limit = Math.min(0.18, e.limit);
        }
      }
      ease(rail, p);
      shapeRail(p, rail, work, "extend");
    }
    align(work);
    const bad = inspect(work.q);
    if (bad.size) {
      // Rebuild both tapers around any stitch needed to preserve the original cover.
      for (const k of bad) blocked[k]++;
      continue;
    }
    const original = { ...work.q, x: work.q.x.slice(), y: work.q.y.slice() };
    const touching = new Set(r.gaps.flatMap((g) => g.objects));
    // A continuous border can drift off its fill even away from the slit.
    // Bring the exposed undercolour back under the same column.
    const { advance, choose } = registration.sweep(work, r, [...r.gaps, ...strong.gaps], 20, 1.5);
    for (let i = 1; i < p.x.length - 1; i++) {
      if (advance(i) || work.fixed[i] || !touching.has(object[i]) || p.x[i] !== work.q.x[i] || p.y[i] !== work.q.y[i])
        continue;
      const e = edges.get(i);
      if (e?.satin) choose(i, 0.2, e, true);
    }
    for (let attempt = 0; attempt < 10; attempt++) {
      const exposed = inspect(work.q);
      if (!exposed.size) return work;
      for (const i of exposed) work.place(i, original.x[i], original.y[i]);
    }
    for (let i = 0; i < p.x.length; i++) work.place(i, original.x[i], original.y[i]);
    return work;
  }
  return needles(p);
}

export function plan(p: Path, light: State, r: State, strong: State, registration: Registration, places: Places) {
  const { object, style } = anatomy(p);
  const rails = seams(p, style);
  const ends = new Map(rails.flat().map((e) => [e.i, e]));
  // A continuous satin edge has room to ease both sides of the repair.
  // Short, broken outlines need the same two-sided search as running stitches.
  const columns = new Set<number>(),
    fills = new Set<number>();
  for (const rail of rails) {
    if (rail.length < 2 * taper) continue;
    const long = rail[0].satin ? columns : fills;
    for (const e of rail) long.add(object[e.i]);
  }
  const running = new Set(object.filter((_, i) => style[i] === Line));
  const plain = new Set(
    r.gaps
      .filter(
        (g) =>
          g.objects.some((id) => running.has(id)) ||
          !g.objects.some((id) => columns.has(id)) ||
          !g.objects.some((id) => fills.has(id)),
      )
      .map(places.opening),
  );
  const border = (i: number) => !plain.has(places.needle(i));
  const borderedGaps = r.gaps.filter((g) => !plain.has(places.opening(g)));
  const work = borderedGaps.length
    ? bordered(
        p,
        { ...r, gaps: borderedGaps },
        { ...strong, gaps: strong.gaps.filter((g) => !plain.has(places.opening(g))) },
        registration,
        ends,
        border,
      )
    : needles(p);
  const { q } = work;
  if (borderedGaps.length) {
    // The edge taper needs enough overlap to hide the fill. If the
    // proposed landing still leaves a visible seam, search from both sides.
    const missing = gaps(p, landed(q, r), object);
    const area = (list: State["gaps"]) => {
      const totals = r.gaps.map(() => 0);
      for (const g of list) totals[places.opening(g)] += g.area;
      return totals;
    };
    const before = area(r.gaps);
    for (const [i, left] of area(missing).entries()) if (left > 0.3 * before[i]) plain.add(i);
    const { fixed } = needles(p);
    for (let i = 0; i < p.x.length; i++) {
      if (border(i)) work.fixed[i] = 1;
      else {
        work.place(i, p.x[i], p.y[i]);
        work.fixed[i] = fixed[i];
      }
    }
  }
  if (plain.size) {
    // Check the first landing under light pull, before a row can
    // disappear behind the next colour. Revisit just the exposed seams.
    function sweep(state: State, exposed: boolean, select: (i: number) => boolean) {
      const { advance, choose } = exposed
        ? registration.sweep(work, state, [...state.gaps, ...r.gaps], 24, 3)
        : registration.sweep(work, state, state.gaps, 15, 1.5);
      for (let i = 1; i < p.x.length - 1; i++) {
        const e = ends.get(i);
        const column = e?.satin || style[i] === Column || style[i + 1] === Column;
        const fill = style[i] === Fill || style[i + 1] === Fill;
        const limit = column ? 0.5 : fill ? 0.8 : 0.3;
        if (e) e.limit = work.fixed[i] ? 0 : limit;
        if (advance(i) && !work.fixed[i] && select(i)) choose(i, limit, e, false);
      }
    }
    function smooth() {
      for (const rail of rails) {
        for (const e of rail) if (!border(e.i)) readMove(e, p, q);
        for (let j = 0; j < rail.length; j++) {
          const e = rail[j];
          if (border(e.i)) continue;
          for (let k = Math.max(0, j - 4); k <= Math.min(rail.length - 1, j + 4); k++)
            e.amount = Math.min(e.limit, Math.max(e.amount, rail[k].amount - 0.14 * Math.abs(k - j)));
        }
        shapeRail(p, rail, work, "extend");
      }
    }
    sweep(r, false, () => true);
    smooth();
    const risk = r.gaps.map(() => 0);
    registration.wrong(landed(p, light), (x, y) => risk[places.at(x, y)]--);
    registration.wrong(landed(q, light), (x, y) => risk[places.at(x, y)]++);
    const exposed = (i: number) => risk[places.needle(i)] > 0;
    sweep(r, false, (i) => !exposed(i));
    if (risk.some((v) => v > 0)) sweep(light, true, exposed);
    smooth();
  }
  // A restored seam can cut off the taper of an adjoining satin edge.
  // Trim only where the final rounded positions exceed one step.
  for (const rail of rails) shapeRail(p, rail, work, "trim");
  places.connect(q, rails);
  function reduce(reject: Set<number>, retry: boolean) {
    // Try a smaller correction only if none of the repairs survived.
    const halve = retry && q.x.every((x, i) => (x === p.x[i] && q.y[i] === p.y[i]) || reject.has(places.needle(i)));
    let changed = false;
    // Recheck each rounded hole against the retained stitches. Limiting
    // the retry to one step also makes it safe beside a fixed row.
    for (let i = 0; i < p.x.length; i++) {
      if (!reject.has(places.needle(i)) || (q.x[i] === p.x[i] && q.y[i] === p.y[i])) continue;
      const dx = q.x[i] - p.x[i],
        dy = q.y[i] - p.y[i];
      work.place(i, p.x[i], p.y[i]);
      changed = true;
      if (!halve) continue;
      const scale = Math.min(0.5, 0.2 / Math.hypot(dx, dy));
      const x = Math.round(10 * dx * scale) / 10,
        y = Math.round(10 * dy * scale) / 10;
      const a = Math.round((p.x[i] + x) * 10) / 10,
        b = Math.round((p.y[i] + y) * 10) / 10;
      if (Math.hypot(x, y) <= 0.2 && work.legal(i, a, b)) work.place(i, a, b);
    }
    return changed;
  }
  return { q, reduce };
}
