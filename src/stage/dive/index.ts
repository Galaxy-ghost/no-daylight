import type { Gap } from "../../cloth/index.ts";
import type { Design } from "../../design/design.ts";

/** What stands around one gap. The dive copies what it needs, so the caller may change its arrays afterwards. */
export interface DiveScene {
  design: Design;
  /** Where the needle holes lie on the sewn cloth, before and after mending. `mended` equals `sewn` until there is a mend. */
  sewn: { x: Float32Array; y: Float32Array };
  mended: { x: Float32Array; y: Float32Array };
  gap: Gap;
  /** Linear RGB of the cloth's dye. */
  dye: [number, number, number];
}

export interface DiveFrame {
  /** Drawing size in device pixels. */
  width: number;
  height: number;
  /** 0: nothing but light, the moment of passing through. 1: standing on the cloth between the threads. */
  arrival: number;
  /** 0: the gap as sewn. 1: the walls have closed and pushed the eye up and out, into light again. */
  closing: number;
  /** Where the person looks, as a share of the free range, each from -1 to 1. */
  look: { x: number; y: number };
  /** Seconds, for drifting fibres and dust. */
  time: number;
  /** False when the person asked for less motion: no drift, no sway. */
  drift: boolean;
}

/** Draws the view from the bottom of a gap into the framebuffer bound as `target`, in the caller's WebGL2 context. */
export interface Dive {
  enter(scene: DiveScene): void;
  draw(target: WebGLFramebuffer | null, frame: DiveFrame): void;
  dispose(): void;
}

export type CreateDive = (gl: WebGL2RenderingContext) => Dive;

export { createDive } from "./dive.ts";
