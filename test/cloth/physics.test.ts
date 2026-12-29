import { expect, it } from "vitest";
import { anatomy, path } from "../../src/cloth/anatomy.ts";
import { gaps } from "../../src/cloth/gaps.ts";
import { type Cloth, cloths, mend, predict } from "../../src/cloth/index.ts";
import { type Design, Move } from "../../src/design/design.ts";
import { moth } from "./sample.ts";

function design(x: number[], y: number[], move: Move = Move.Sew): Design {
  return {
    x: new Float32Array(x),
    y: new Float32Array(y),
    move: new Uint8Array(x.length).fill(move),
    threads: [{ name: "", hex: "#000000" }],
    label: "",
  };
}

function strip(width: number) {
  const x: number[] = [],
    y: number[] = [];
  const satin = width === 7;
  for (let i = 0; i < (satin ? 120 : 60); i++) {
    const row = [-width / 2];
    if (satin && i % 2) row[0] = width / 2;
    if (!satin) {
      for (let a = -12.5 + ((i * 0.37) % 1) * 3.4; a < 11.9; a += 3.4) if (a > -11.9) row.push(a);
      row.push(12.5);
      if (i % 2) row.reverse();
    }
    for (const a of row) {
      x.push(a);
      y.push(-12 + i * (satin ? 0.2 : 0.4));
    }
  }
  return design(x, y);
}

function shrinkage(p: Design, cloth: Cloth, width: number, step: number) {
  const { dx } = predict(p, cloth, 0, () => {}, step);
  const [left, right] = [-1, 1].map((side) => {
    const edge = dx.filter((_, i) => side * p.x[i] > width / 2 - 0.01 && Math.abs(p.y[i]) < 5);
    return edge.reduce((sum, v) => sum + v, 0) / edge.length;
  });
  return left - right;
}

it.each(Object.values(cloths))("matches the compensation table and converges on halving the step for %j", (cloth) => {
  for (const width of [7, 25]) {
    const p = strip(width);
    const standard = shrinkage(p, cloth, width, 48);
    const fine = shrinkage(p, cloth, width, 24);
    const target = width === 7 ? cloth.column : cloth.block;
    expect(Math.abs(standard - target) / target).toBeLessThan(0.05);
    expect(Math.abs(fine - standard) / standard).toBeLessThan(0.05);
  }
});

it("ignores rigid translations of the whole design", () => {
  const p = path(moth);
  const shifted = { ...p, x: p.x.map((x) => x + 0.3), y: p.y.map((y) => y + 0.2) };
  expect(gaps(p, shifted, anatomy(p).object)).toEqual([]);
});

it("handles short files, empty batches and widely offset lines", () => {
  for (const p of [
    design([], []),
    design([2], [3]),
    design([0, 1, 2, 3, 4], [1, 0, 1, 0, 1]),
    design([0, 1, 2], [0, 4, 3], Move.Jump),
    design([100, 280], [60, 60]),
  ]) {
    const r = predict(p, cloths.twill, 2);
    for (const values of [r.dx, r.dy, r.field.dx, r.field.dy]) expect(values.every(Number.isFinite)).toBe(true);
    expect(r.dx).toHaveLength(p.x.length);
    expect(Number.isFinite(r.field.left + r.field.top)).toBe(true);
    expect(r.gaps).toEqual([]);
    expect(mend(p, cloths.tearaway).moved).toBe(0);
  }
});

it("carries only existing holes and returns the full cloth field", () => {
  const p = strip(7);
  const result = predict(p, cloths.twill, 3);
  expect(result.field.dx).toHaveLength(result.field.rows * result.field.columns);
  expect(result.field.dx.some((d) => Math.abs(d) > 0.1)).toBe(true);
  expect(result.dx.at(-1)).toBe(0);
  expect(result.dx.some((d) => d > 0)).toBe(true);
  expect(result.dx.some((d) => d < 0)).toBe(true);
});
