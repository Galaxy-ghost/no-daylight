import { expect, it } from "vitest";
import { clothFromSwatch, cloths, predict, swatch } from "../../src/cloth/index.ts";
import { firstClosedPatch } from "../../src/cloth/swatch.ts";
import { Move, sewnBox } from "../../src/design/design.ts";

it("fits a 100 mm hoop with seven numbered patches", () => {
  const p = swatch();
  const box = sewnBox(p);
  expect(box.left).toBeGreaterThan(-50);
  expect(box.right).toBeLessThan(50);
  expect(box.top).toBeGreaterThan(-50);
  expect(box.bottom).toBeLessThan(50);
  const runs: number[][] = [];
  for (let i = 0; i < p.move.length; i++) {
    if (p.move[i] !== Move.Sew) continue;
    if (p.move[i - 1] === Move.Jump) runs.push([i - 1]);
    runs[runs.length - 1].push(i);
  }
  const bars = runs.slice(21);
  for (let i = 0; i < 7; i++) {
    const [fill, left, right] = runs.slice(3 * i, 3 * i + 3);
    const x = fill.map((j) => p.x[j]),
      y = fill.map((j) => p.y[j]);
    const low = Math.min(...x),
      high = Math.max(...x),
      bottom = Math.max(...y);
    expect(high - low).toBeCloseTo(12);
    expect(bottom - Math.min(...y)).toBeCloseTo(12);
    const overlapLeft = Math.max(...left.map((j) => p.x[j])) - low;
    const overlapRight = high - Math.min(...right.map((j) => p.x[j]));
    expect((overlapLeft + overlapRight) / 2).toBeCloseTo(i * 0.15);
    expect(
      bars.filter(([j]) => p.x[j] >= low - 0.5 && p.x[j] <= high && p.y[j] > bottom && p.y[j] < bottom + 5),
    ).toHaveLength(i + 1);
  }
});

it.each(Object.values(cloths))("reproduces the observed closure on %j", { timeout: 20000 }, (cloth) => {
  const p = swatch();
  const observed = firstClosedPatch(predict(p, cloth));
  const base = cloths.jersey;
  const calibrated = clothFromSwatch(base, observed);
  expect(firstClosedPatch(predict(p, calibrated))).toBe(observed);
  expect(calibrated.reach).toBe(base.reach);
  expect(calibrated.push).toBe(base.push);
  expect(calibrated.column / calibrated.block).toBeCloseTo(base.column / base.block);
});

it("can match every patch including no closure", { timeout: 30000 }, () => {
  const p = swatch();
  for (let i = 0; i <= 7; i++) {
    const measured = clothFromSwatch(cloths.jersey, i);
    expect(firstClosedPatch(predict(p, measured))).toBe(i);
  }
});
