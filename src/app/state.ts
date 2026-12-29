import type { Cloth, Gap, Loom, Mend, Prediction } from "../cloth/index.ts";
import type { OpenedFile } from "../formats/index.ts";
import { Batch, rgb, Sampler } from "../stage/batch.ts";
import { type Camera, type Point, Viewport } from "../stage/camera.ts";
import type { Dive } from "../stage/dive/index.ts";
import { type Dip, Embroidery, localMend, localPull, seamX } from "../stage/geometry.ts";
import type { Graphics } from "../stage/gl.ts";
import { type Dye, type Patch, renderer, type Scene } from "../stage/renderer.ts";
import { Rope, Sheet } from "../stage/sheet.ts";
import { language, WORDS } from "./words.ts";

export const element = (id: string) => document.getElementById(id)!;
export const input = (id: string) => document.querySelector<HTMLInputElement>(`#${id}`)!;
export const highContrast = matchMedia("(forced-colors: active)");
export const calm = matchMedia("(prefers-reduced-motion: reduce)");
export type View = "home" | "gap" | "sew" | "match";
export type Source = OpenedFile & { name: string };
interface Tween {
  start: number;
  duration: number;
  time: number;
}
export interface Drag {
  x: number;
  y: number;
  x0: number;
  y0: number;
  time: number;
  moved: number;
  kind: "cloth" | "thread" | "seam" | "zoom" | "spent";
  offset: number;
  span: number;
}
export type Request =
  | { kind: "predict"; source: Source; cloth: number; match: number | null; share: number }
  | { kind: "mend"; share: number };
export type Depth = {
  dive: Dive;
  phase: "enter" | "inside" | "close" | "leave";
  time: number;
  look: { x: number; y: number };
  /** Up to the whole design, not only to the cloth above the gap. */
  home: boolean;
  /** Where the eye was over the cloth, to come back to. */
  above: Camera;
};
export const scraps: Dye[] = [
  { dye: "#c9e000", deep: "#4c5e00", pucker: [0.34, 0.16, 0.1] },
  { dye: "#ff3b86", deep: "#8a0a50", pucker: [0.42, 0.3, 0.12] },
  { dye: "#ff9412", deep: "#9c3204", pucker: [0.62, 0.16, 0.18] },
  { dye: "#00c7b1", deep: "#005a5e", pucker: [0.6, 0.46, 0.14] },
];
/** Dyes to change to when the threads would vanish against a cloth's own. */
const spares = [
  { dye: "#ec69ce", deep: "#6f1a72" },
  { dye: "#18d7e1", deep: "#045872" },
  { dye: "#ffa64d", deep: "#963c08" },
  { dye: "#b7f346", deep: "#3c6404" },
  { dye: "#85b4ff", deep: "#24408f" },
];
export function dyeFor(source: Source): Dye[] {
  const apart = (one: string, other: string) => {
    const [a, b] = [rgb(one), rgb(other)];
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  };
  const fromThreads = (dye: string) => Math.min(...source.design.threads.map(({ hex }) => apart(dye, hex)));
  const dyes = [...scraps];
  dyes.forEach((scrap, i) => {
    if (fromThreads(scrap.dye) > 58) return;
    // A spare has to stand off from the threads first, and then from the other cloths.
    const others = dyes.filter((_, j) => j !== i);
    const room = (dye: string) => Math.min(fromThreads(dye), ...others.map((other) => 1.4 * apart(dye, other.dye)));
    const [{ dye, deep }] = [scrap, ...spares].sort((one, two) => room(two.dye) - room(one.dye));
    dyes[i] = { ...scrap, dye, deep };
  });
  return dyes;
}
/** How far the mending is, in per cent, or null when none runs. */
/** The file on its way in, or else the one on screen. */
export function latestSource({ pending, source }: State) {
  return pending?.kind === "predict" ? pending.source : source;
}
export function mending({ pending }: State) {
  return pending?.kind === "mend" ? Math.floor(pending.share * 100) : null;
}
export class State implements Scene {
  source;
  art;
  viewport;
  sampler;
  misc;
  dyes;
  graphics;
  loom;
  renderer;
  lang = language();
  view: View = "home";
  prediction: Prediction | null = null;
  result: Mend | null = null;
  /** Moving stitches did not help, so there is no result to show or save. */
  stuck = false;
  pending: Request | null = null;
  cloth = 1;
  match: number | null = null;
  fabric: Cloth | null = null;
  reading = 0;
  gap = -1;
  tour: Gap[] = [];
  depth: Depth | null = null;
  dive: Dive | null = null;
  flood = 0;
  pull = 0;
  want = 0;
  goal = 0;
  slip = false;
  auto: Tween | null = null;
  mend = 0;
  wantMend = 0;
  firstMend = false;
  mendRun: Tween | null = null;
  dip: Dip | null = null;
  record: number | null = null;
  playing = false;
  sewShown = 0;
  finishAt = 0;
  note = "";
  clearAt = 0;
  armed = false;
  /** When the needle began to wait for a hand. */
  waitingSince = Infinity;
  hot = "";
  now = 0;
  countAt = 0;
  counted = "";
  settle = 0;
  dynamic = true;
  dirty = true;
  /** The dive took its controls with it, and one of them had the focus. */
  refocus = false;
  track = { x0: 0, y0: 0, x1: 0, y1: 0 };
  needle = { x0: 0, y0: 0, x1: 0, y1: 0 };
  patches: Patch[] = [];
  drags = new Map<number, Drag>();
  hand = { x: 0, y: 0, over: false };
  grab = { x: 0, y: 0, dx: 0, dy: 0, on: false, tx: 0, ty: 0 };
  tug = [0, 0, 0, 0];
  key = [-0.42, -0.5, 0.76];
  sun = [0, 0];
  night = 0;
  nightReach = 1;
  adapted = 0;
  dawn = { x: 0, width: 1, left: 0 };
  checked = 0;
  looking = false;
  exposure = 1;
  spill = 0;
  glow = 1;
  holding = false;
  lift = 0;
  sheet = new Sheet();
  rope = new Rope(40);
  simDebt = 0;
  needlePoint: Point | null = null;
  seamHead: Point | null = null;
  seamY: Point | null = null;
  constructor(source: Source, graphics: Graphics, canvas: HTMLCanvasElement, loom: Loom) {
    this.source = source;
    this.graphics = graphics;
    this.loom = loom;
    this.renderer = renderer(graphics, canvas);
    this.art = new Embroidery(graphics, source.design);
    this.viewport = new Viewport(this.design);
    this.sampler = new Sampler(graphics);
    this.misc = new Batch(graphics, 800);
    this.dyes = dyeFor(source);
  }
  get design() {
    return this.art.design;
  }
  get text() {
    return WORDS[this.lang];
  }
  get mended() {
    return this.result !== null;
  }
  get activeGap() {
    return this.tour[this.gap];
  }
  get canDive() {
    return !!this.dive && !!this.activeGap && this.activeGap.width >= 0.3 && !this.mended && !this.pending;
  }
  /** The needle tugs at its own thread until someone takes it. That opens nothing worth counting. */
  get beckoning() {
    return !this.armed && this.want === 0;
  }
  get sewn() {
    return this.want > 0.5 || this.pull > 0.5;
  }
  get matched() {
    return this.match !== null;
  }
  get gaps() {
    const before = this.prediction?.gaps ?? [];
    if (this.pull === 0 || this.beckoning) return [];
    if (this.pull === 1 && this.mend === 0) return before;
    const after = this.result?.after.gaps ?? [];
    if (this.pull === 1 && this.mend === 1) return after;
    const seam = seamX(this.design.box, this.mend);
    const open = (gap: Gap) => localPull(this.design, this.pull, gap.x, gap.y) > 0.5;
    return [
      ...before.filter((g) => open(g) && localMend(g.x, seam) < 0.5),
      ...after.filter((g) => open(g) && localMend(g.x, seam) >= 0.5),
    ].sort((a, b) => b.width - a.width);
  }
}
