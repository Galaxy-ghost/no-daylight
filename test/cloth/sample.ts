import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { anatomy, path } from "../../src/cloth/anatomy.ts";
import { gaps } from "../../src/cloth/gaps.ts";
import { type Cloth, cloths, mend, type Prediction, predict } from "../../src/cloth/index.ts";
import { seams } from "../../src/cloth/plan.ts";
import { type Design, Move } from "../../src/design/design.ts";
import { inspector } from "./coverage.ts";
import reference from "./reference.json";

const sample = JSON.parse(readFileSync(new URL("./moth.fixture", import.meta.url), "utf8")) as {
  threads: string[];
  stitches: number[][];
};
export const moth: Design = {
  label: "Moth",
  threads: sample.threads.map((hex) => ({ hex, name: "" })),
  x: Float32Array.from(sample.stitches, (s) => s[0]),
  y: Float32Array.from(sample.stitches, (s) => s[1]),
  move: Uint8Array.from(sample.stitches, (s) => (s[2] === 2 ? Move.Colour : s[2])),
};
function area(prediction: Prediction) {
  return prediction.gaps.reduce((sum, g) => sum + g.area, 0);
}

function verifyRecords(design: Design, repaired: Design) {
  const seen = new Map<string, number>();
  const violations: number[] = [];
  const key = (d: Design, i: number) => `${Math.round(d.x[i] * 10)},${Math.round(d.y[i] * 10)}`;
  for (let i = 0; i < design.x.length; i++) {
    const changed = key(design, i) !== key(repaired, i);
    if (changed && (design.move[i] !== Move.Sew || design.move[i + 1] !== Move.Sew)) violations.push(i);
    if (design.move[i] !== Move.Sew) continue;
    for (const n of [2, 3]) {
      if (i < n || Math.hypot(design.x[i] - design.x[i - n], design.y[i] - design.y[i - n]) > 0.21) continue;
      if (Math.hypot(design.x[i] - design.x[i - 1], design.y[i] - design.y[i - 1]) > 1.2) continue;
      for (let j = i - n; j <= i; j++) if (key(design, j) !== key(repaired, j)) violations.push(j);
    }
    const prior = seen.get(key(repaired, i));
    if (prior !== undefined && key(design, prior) !== key(design, i)) violations.push(i);
    seen.set(key(repaired, i), i);
    const length = Math.hypot(repaired.x[i] - repaired.x[i - 1], repaired.y[i] - repaired.y[i - 1]);
    if ((length < 0.29999 || length > 12.10001) && (changed || key(design, i - 1) !== key(repaired, i - 1)))
      violations.push(i);
    if (
      Math.abs(repaired.x[i] * 10 - Math.round(repaired.x[i] * 10)) > 0.0001 ||
      Math.abs(repaired.y[i] * 10 - Math.round(repaired.y[i] * 10)) > 0.0001
    )
      violations.push(i);
  }
  expect(violations).toEqual([]);
}

export function checkSample(name: keyof typeof cloths) {
  it(`predicts and repairs the moth on ${name}`, { timeout: 30000 }, () => {
    const cloth = cloths[name];
    const before = predict(moth, cloth, 6);
    // Each row from the independent NumPy run is x, y, width, area in mm and mm².
    const expected = reference[name];
    // The reference also counts slits thinner than 0.2 mm. The page leaves those out.
    expect(before.gaps.length).toBeLessThanOrEqual(expected.length);
    for (const gap of before.gaps) {
      const near = expected.filter(([x, y]) =>
        gap.cells.some((_, i) => i % 2 === 0 && Math.hypot(gap.cells[i] - x, gap.cells[i + 1] - y) < 0.21),
      );
      if (!near.length) console.log(name, "new", gap.x, gap.y, gap.width, gap.area);
      else console.log(name, "same", gap.width, near[0][2], gap.area.toFixed(2), near[0][3]);
      expect(gap.cells.length * 0.005).toBeCloseTo(gap.area);
    }
    expect(before.moments).toHaveLength(6);
    const last = before.moments.at(-1)!;
    expect(last.record).toBe(moth.x.length - 1);
    expect(last.dx).toEqual(before.dx);
    expect(last.dy).toEqual(before.dy);
    for (const frame of before.moments) {
      expect(frame.dx.subarray(frame.record).every((d) => d === 0)).toBe(true);
      expect(frame.dy.subarray(frame.record).every((d) => d === 0)).toBe(true);
    }
    checkMend(moth, cloth, before);
  });
}

function displaced(p: ReturnType<typeof path>, r: Prediction) {
  return { ...p, x: p.x.map((x, i) => x + r.dx[i]), y: p.y.map((y, i) => y + r.dy[i]) };
}

export function checkMend(design: Design, cloth: Cloth, before: Prediction) {
  const drawn = path(design);
  const { style, object } = anatomy(drawn);
  const unchanged = structuredClone(design);
  const repair = mend(design, cloth);
  expect(design).toEqual(unchanged);
  const repaired = { ...design, x: repair.x, y: repair.y };
  expect(repaired.x.length).toEqual(design.x.length);
  expect(repaired.y.length).toEqual(design.y.length);
  verifyRecords(design, repaired);
  const shifts = design.x.map((x, i) => Math.hypot(repaired.x[i] - x, repaired.y[i] - design.y[i]));
  expect(shifts.filter((d) => d > 0.01).length).toBe(repair.moved);
  expect(Math.max(...shifts)).toBeCloseTo(repair.furthest, 4);
  const revised = path(repaired);
  const landed = displaced(revised, repair.after);
  const originalMask = gaps(drawn, landed, object);
  expect(originalMask.reduce((sum, g) => sum + g.area, 0)).toBeLessThanOrEqual(area(repair.after) + 0.011);
  expect(area(repair.after)).toBeLessThanOrEqual(area(before));
  if (!before.gaps.length) {
    expect(repair.moved).toBe(0);
    expect(repaired.x).toEqual(design.x);
    expect(repaired.y).toEqual(design.y);
    return repaired;
  }
  expect(area(repair.after)).toBeLessThanOrEqual(0.1 * area(before));
  expect(repair.moved).toBeGreaterThan(0);
  expect(repair.furthest).toBeLessThanOrEqual(1.25);
  let step = 0,
    border = 0;
  for (const rail of seams(drawn, style)) {
    for (const [j, end] of rail.entries()) {
      if (end.satin) border = Math.max(border, shifts[end.i]);
      if (j) step = Math.max(step, Math.abs(shifts[end.i] - shifts[rail[j - 1].i]));
    }
  }
  expect(step).toBeLessThanOrEqual(0.20001);
  expect(border).toBeLessThanOrEqual(0.50001);
  const inspect = inspector(drawn);
  const screen = inspect(revised);
  expect(screen.bare).toBeLessThanOrEqual(0.1);
  expect(screen.lower).toBe(0);
  expect(inspect(landed).bare).toBeLessThanOrEqual(inspect(displaced(drawn, before)).bare);
  for (const scale of [0.85, 1.15]) {
    const other = { ...cloth, block: cloth.block * scale, column: cloth.column * scale };
    const old = predict(design, other),
      sewn = predict(repaired, other);
    const open = gaps(drawn, displaced(revised, sewn), object).reduce((s, g) => s + g.area, 0);
    const limit = area(old) * (scale > 1 ? 0.35 : 1);
    expect(area(sewn)).toBeLessThanOrEqual(limit);
    expect(open).toBeLessThanOrEqual(limit);
  }
  const again = mend(repaired, cloth);
  expect(again.moved).toBeLessThanOrEqual(3);
  expect(area(again.after)).toBeLessThanOrEqual(area(repair.after) + 1e-6);
  return repaired;
}
