import { expect, it } from "vitest";
import { cloths, predict } from "../../src/cloth/index.ts";
import { type Design, Move } from "../../src/design/design.ts";
import { checkMend } from "./sample.ts";

function patch(disc: boolean): Design {
  const points: number[][] = [];
  for (let i = 0; i < 75; i++) {
    const y = -14.8 + i * 0.4,
      h = disc ? Math.sqrt(225 - y * y) : 15;
    const row = [-h];
    for (let x = -h + ((i * 0.37) % 1) * 3.4; x < h; x += 3.4) if (Math.abs(x) < h - 0.6) row.push(x);
    row.push(h);
    if (i % 2) row.reverse();
    for (const x of row) points.push([x, y, points.length ? Move.Sew : Move.Jump]);
  }
  if (disc) {
    const n = 2 * Math.floor((2 * Math.PI * 15) / 0.4);
    for (let i = 0; i < n; i++) {
      const theta = (2 * Math.PI * i) / (n - 1),
        r = i % 2 ? 16.6 : 15;
      points.push([r * Math.cos(theta), r * Math.sin(theta), i ? Move.Sew : Move.Jump]);
    }
  } else {
    // A dense stripe pulls the last horizontal fill row away from the parallel border.
    for (let i = 0; i < 100; i++) points.push([-10 + (0.4 * i) / 2, i % 2 ? -9 : -14.7, i ? Move.Sew : Move.Jump]);
    for (let i = 0; i < 130; i++) points.push([-13 + (0.4 * i) / 2, i % 2 ? -16.8 : -15, i ? Move.Sew : Move.Jump]);
  }
  return {
    label: "",
    threads: [{ hex: "#123456", name: "" }],
    x: Float32Array.from(points, (t) => Math.round(t[0] * 10) / 10),
    y: Float32Array.from(points, (t) => Math.round(t[1] * 10) / 10),
    move: Uint8Array.from(points, (t) => t[2]),
  };
}

it.each(["disc", "parallel border"])("mends a %s and tolerates variation in pull", { timeout: 30000 }, (shape) => {
  const design = patch(shape === "disc");
  const before = predict(design, cloths.tearaway);
  expect(before.gaps.length).toBeGreaterThan(0);
  const repaired = checkMend(design, cloths.tearaway, before);
  if (shape === "parallel border") {
    const first = design.move.lastIndexOf(Move.Jump);
    const steps = [];
    for (let i = first; i < design.x.length; i += 2) {
      expect(repaired.x[i]).toBe(design.x[i]);
      steps.push(repaired.y[i] - design.y[i]);
    }
    expect(Math.max(...steps)).toBeGreaterThan(0.2);
    expect(Math.min(...steps)).toBe(0);
    for (let j = 1; j < steps.length; j++) expect(Math.abs(steps[j] - steps[j - 1])).toBeLessThanOrEqual(0.20001);
  }
});
