import type { Design } from "../design/design.ts";

/** How one cloth, hooped with its stabiliser, answers the thread. Lengths in millimetres. */
export interface Cloth {
  /** How much narrower a 7 mm satin column comes out, both sides together. */
  column: number;
  /** How much narrower a 25 mm fill comes out, both sides together. */
  block: number;
  /** How far a tug travels before the stabiliser takes it up. */
  reach: number;
  /** How much the stitching swells across the thread, as a share of how much it pulls along it. */
  push: number;
}

/** A place where bare cloth shows between two parts of the design that touch on screen. */
export interface Gap {
  /** The widest point, on the sewn cloth. */
  x: number;
  y: number;
  width: number;
  area: number;
  /** The centres of the open cells, x and y in turn, on a `gapCell` grid. */
  cells: Float32Array;
}

/** The displacement of the whole cloth when the last stitch is in. Row by row from the top left. */
export interface ClothField {
  left: number;
  top: number;
  cell: number;
  columns: number;
  rows: number;
  dx: Float32Array;
  dy: Float32Array;
}

/** The state of the cloth at one moment of the sewing. Holes the needle has not made yet hold 0. */
export interface SewingMoment {
  /** The record the machine has reached. */
  record: number;
  dx: Float32Array;
  dy: Float32Array;
}

export interface Prediction {
  /** How far the cloth carries each needle hole after the needle made it. */
  dx: Float32Array;
  dy: Float32Array;
  gaps: Gap[];
  field: ClothField;
  moments: SewingMoment[];
}

export interface Mend {
  /** The new needle points, on the 0.1 mm grid. */
  x: Float32Array;
  y: Float32Array;
  /** How many needle points moved, and how far the furthest went. */
  moved: number;
  furthest: number;
  /** What the cloth does with the new points. */
  after: Prediction;
}

/** Runs in a worker. A new call of the same kind replaces the one before it, which then rejects with `Superseded`. */
export interface Loom {
  predict(design: Design, cloth: Cloth, moments: number, onProgress: (share: number) => void): Promise<Prediction>;
  mend(design: Design, cloth: Cloth, moments: number, onProgress: (share: number) => void): Promise<Mend>;
  dispose(): void;
}

export class Superseded extends Error {}

export { gapCell } from "./gaps.ts";
export { openLoom } from "./loom.ts";
export { mend } from "./mend.ts";
export { cloths, predict } from "./predict.ts";
export { clothFromSwatch, patches, swatch } from "./swatch.ts";
