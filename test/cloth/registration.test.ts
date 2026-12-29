import { expect, it } from "vitest";
import { path } from "../../src/cloth/anatomy.ts";
import { cloths, mend, type Prediction, predict } from "../../src/cloth/index.ts";
import { type Design, Move } from "../../src/design/design.ts";
import { inspector } from "./coverage.ts";

function outlinedFill(halfWidth: number, offset: number): Design {
  const points: number[][] = [];
  for (let i = 0; i < 50; i++) {
    const row = [];
    for (let x = -halfWidth; x <= halfWidth; x += 3) row.push(x);
    if (i % 2) row.reverse();
    for (const x of row) points.push([x, i * 0.4, points.length ? Move.Sew : Move.Jump]);
  }
  points.push([-halfWidth, 19.6, Move.Colour]);
  for (let y = 0; y <= 20; y += 2) points.push([halfWidth + offset, y, y ? Move.Sew : Move.Jump]);
  return {
    label: "Running outline",
    threads: [
      { hex: "#cc4400", name: "Fill" },
      { hex: "#000000", name: "Edge" },
    ],
    x: Float32Array.from(points, (p) => p[0]),
    y: Float32Array.from(points, (p) => p[1]),
    move: Uint8Array.from(points, (p) => p[2]),
  };
}

it("closes a fill up to one run without sewing past it", () => {
  const design = outlinedFill(12, 0.2);
  const cloth = cloths.fleece;
  const repair = mend(design, cloth);
  const revised = { ...design, x: repair.x, y: repair.y };
  expect(predict(design, cloth).gaps.length).toBeGreaterThan(0);
  expect(repair.after.gaps).toHaveLength(0);
  expect(mend(revised, cloth).moved).toBe(0);

  const inspect = inspector(path(design));
  function sewn(d: Design, r: Prediction) {
    const p = path(d);
    return inspect({ ...p, x: p.x.map((x, i) => x + r.dx[i]), y: p.y.map((y, i) => y + r.dy[i]) });
  }
  const area = (r: Prediction) => r.gaps.reduce((sum, g) => sum + g.area, 0);
  for (const load of [0.85, 1, 1.15]) {
    const fabric = { ...cloth, block: cloth.block * load, column: cloth.column * load };
    const before = predict(design, fabric),
      after = predict(revised, fabric);
    const closed = area(before) - area(after);
    expect(closed).toBeGreaterThanOrEqual(0);
    const limit = 0.02 * closed + 0.1 * Math.max(0, before.gaps.length - after.gaps.length);
    expect(sewn(revised, after).wrong - sewn(design, before).wrong).toBeLessThanOrEqual(limit);
  }
});

it("keeps the first seam when the second outline would show the wrong colour", () => {
  const first = outlinedFill(9, 0.2),
    second = outlinedFill(15, 0.3);
  // The first outline and second fill use the same thread.
  const design: Design = {
    label: "Separate patches",
    threads: [...first.threads, first.threads[0]],
    x: Float32Array.from([...first.x, ...second.x]),
    y: Float32Array.from([...first.y, ...second.y.map((y) => y + 60)]),
    move: Uint8Array.from([...first.move, ...second.move]),
  };
  const cloth = cloths.fleece;
  const before = predict(design, cloth);
  expect(before.gaps.some((g) => g.y < 20)).toBe(true);
  expect(before.gaps.some((g) => g.y > 60)).toBe(true);
  const repair = mend(design, cloth);
  expect(repair.after.gaps.some((g) => g.y < 20)).toBe(false);
  expect(repair.x.slice(first.x.length)).toEqual(second.x);
  expect(repair.y.slice(first.y.length)).toEqual(design.y.slice(first.y.length));
});
