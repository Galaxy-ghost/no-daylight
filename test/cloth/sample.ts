import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { anatomy, path } from "../../src/cloth/anatomy.ts";
import { gaps } from "../../src/cloth/gaps.ts";
import { cloths, mend, type Prediction, predict } from "../../src/cloth/index.ts";
import { type Design, Move } from "../../src/design/design.ts";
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

function verifyRecords(repaired: Design, upper: Set<number>) {
  const original = path(moth);
  const { object } = anatomy(original);
  const seen = new Map<string, number>();
  const violations: number[] = [];
  const key = (d: Design, i: number) => `${Math.round(d.x[i] * 10)},${Math.round(d.y[i] * 10)}`;
  for (let i = 0; i < moth.x.length; i++) {
    const changed = key(moth, i) !== key(repaired, i);
    if (
      changed &&
      (moth.move[i] !== Move.Sew ||
        upper.has(object[i]) ||
        moth.move[i - 1] !== Move.Sew ||
        moth.move[i + 1] !== Move.Sew)
    )
      violations.push(i);
    if (moth.move[i] !== Move.Sew) continue;
    for (const n of [2, 3]) {
      if (i < n || key(moth, i) !== key(moth, i - n)) continue;
      if (Math.hypot(moth.x[i] - moth.x[i - 1], moth.y[i] - moth.y[i - 1]) > 1.2) continue;
      for (let j = i - n; j <= i; j++) if (key(moth, j) !== key(repaired, j)) violations.push(j);
    }
    const prior = seen.get(key(repaired, i));
    if (prior !== undefined && key(moth, prior) !== key(moth, i)) violations.push(i);
    seen.set(key(repaired, i), i);
    const length = Math.hypot(repaired.x[i] - repaired.x[i - 1], repaired.y[i] - repaired.y[i - 1]);
    if ((length < 0.29999 || length > 12.10001) && (changed || key(moth, i - 1) !== key(repaired, i - 1)))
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
    expect(before.gaps).toHaveLength(expected.length);
    for (const [x, y, width, area] of expected) {
      const hit = before.gaps.find((g) => Math.hypot(g.x - x, g.y - y) < 0.101);
      expect(hit).toBeDefined();
      expect(Math.abs(hit!.width - width)).toBeLessThan(0.101);
      expect(Math.abs(hit!.area - area)).toBeLessThan(0.1);
      expect(hit!.cells.length * 0.005).toBeCloseTo(hit!.area);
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
    const drawn = path(moth);
    const sewn = { ...drawn, x: drawn.x.map((x, i) => x + before.dx[i]), y: drawn.y.map((y, i) => y + before.dy[i]) };
    const upper = new Set(gaps(drawn, sewn, anatomy(drawn).object).map((g) => Math.max(...g.objects)));
    const unchanged = structuredClone(moth);
    const repair = mend(moth, cloth);
    expect(moth).toEqual(unchanged);
    const repaired = { ...moth, x: repair.x, y: repair.y };
    expect(repaired.x.length).toEqual(moth.x.length);
    expect(repaired.y.length).toEqual(moth.y.length);
    verifyRecords(repaired, upper);
    const shifts = moth.x.map((x, i) => Math.hypot(repaired.x[i] - x, repaired.y[i] - moth.y[i]));
    expect(shifts.filter((d) => d > 0.01).length).toBe(repair.moved);
    expect(Math.max(...shifts)).toBeCloseTo(repair.furthest, 4);
    const revised = path(repaired);
    const landed = {
      ...revised,
      x: revised.x.map((x, i) => x + repair.after.dx[i]),
      y: revised.y.map((y, i) => y + repair.after.dy[i]),
    };
    const originalMask = gaps(drawn, landed, anatomy(drawn).object);
    expect(originalMask.reduce((sum, g) => sum + g.area, 0)).toBeLessThanOrEqual(area(repair.after) + 0.011);
    expect(area(repair.after)).toBeLessThanOrEqual(area(before));
    if (!before.gaps.length) {
      expect(repair.moved).toBe(0);
      expect(repaired.x).toEqual(moth.x);
      expect(repaired.y).toEqual(moth.y);
    } else {
      expect(area(repair.after)).toBeLessThan(0.1 * area(before));
      expect(repair.moved).toBeGreaterThan(0);
      expect(repair.moved).toBeLessThan(moth.x.length * 0.04);
      expect(repair.furthest).toBeLessThanOrEqual(1.25);
    }
    const again = mend(repaired, cloth);
    expect(again.moved).toBeLessThanOrEqual(3);
    expect(area(again.after)).toBeLessThanOrEqual(area(repair.after) + 1e-6);
  });
}
