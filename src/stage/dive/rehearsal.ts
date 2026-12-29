import type { DiveFrame, DiveScene } from "./index.ts";

/** Two small fills with a gap between them: enough to draw everything once. */
export function rehearsal(): { scene: DiveScene; frame: DiveFrame } {
  const x: number[] = [];
  const y: number[] = [];
  for (const left of [-3.5, 0.5]) {
    for (let row = 0; row < 12; row++) {
      x.push(...(row % 2 ? [left + 3, left] : [left, left + 3]));
      y.push(row * 0.4 - 2.4, row * 0.4 - 2.4);
    }
  }
  const points = { x: Float32Array.from(x), y: Float32Array.from(y) };
  const cells = Float32Array.from({ length: 80 }, (_, i) => (i % 2 ? (i - 40) * 0.05 : 0));
  return {
    scene: {
      design: { label: "", ...points, move: new Uint8Array(x.length), threads: [{ hex: "#808080", name: "" }] },
      sewn: points,
      mended: points,
      gap: { x: 0, y: 0, width: 0.8, area: 3, cells },
      dye: [0.5, 0.5, 0.5],
    },
    frame: { width: 64, height: 64, arrival: 1, closing: 0, look: { x: 0, y: 0 }, time: 0, drift: false },
  };
}
