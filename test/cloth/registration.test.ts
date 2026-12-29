import { expect, it } from "vitest";
import { path } from "../../src/cloth/anatomy.ts";
import { cloths, mend, type Prediction, predict } from "../../src/cloth/index.ts";
import { type Design, Move } from "../../src/design/design.ts";
import { inspector } from "./coverage.ts";

function outlinedFill(): Design {
  const points: number[][] = [];
  for (let i = 0; i < 50; i++) {
    const row = [-12, -9, -6, -3, 0, 3, 6, 9, 12];
    if (i % 2) row.reverse();
    for (const x of row) points.push([x, i * 0.4, points.length ? Move.Sew : Move.Jump]);
  }
  points.push([-12, 19.6, Move.Colour]);
  for (let y = 0; y <= 20; y += 2) points.push([12.2, y, y ? Move.Sew : Move.Jump]);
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
  const design = outlinedFill();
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
