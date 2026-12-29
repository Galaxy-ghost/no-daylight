import type { Cloth, Gap, Loom, Mend, Prediction } from "../cloth/index.ts";
import type { OpenedFile } from "../formats/index.ts";
import { Batch, rgb, Sampler } from "../stage/batch.ts";
import { type Point, Viewport } from "../stage/camera.ts";
import type { Dive } from "../stage/dive/index.ts";
import { type Dip, Embroidery, localMend, localPull, seamX } from "../stage/geometry.ts";
import type { Graphics } from "../stage/gl.ts";
import { type Patch, renderer, type Scene } from "../stage/renderer.ts";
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
export type Request = { kind: "predict"; cloth: number; share: number } | { kind: "mend"; share: number };
export type Depth = {
  dive: Dive;
  phase: "enter" | "inside" | "close" | "leave";
  time: number;
  look: { x: number; y: number };
};
export const scraps = [
  { dye: "#c9e000", pucker: [0.34, 0.16, 0.1] },
  { dye: "#00c7b1", pucker: [0.42, 0.3, 0.12] },
  { dye: "#ff9412", pucker: [0.62, 0.16, 0.18] },
  { dye: "#ff3b86", pucker: [0.6, 0.46, 0.14] },
];
export function dyeFor(source: Source) {
  const palette = source.design.threads.map((thread) => rgb(thread.hex));
  const distance = (hex: string) => {
    const [red, green, blue] = rgb(hex);
    return palette.reduce(
      (nearest, [r, g, b]) => Math.min(nearest, Math.hypot(red - r, green - g, blue - b)),
      Infinity,
    );
  };
  return scraps.map((scrap) => {
    if (distance(scrap.dye) > 58) return scrap;
    const choices = [scrap.dye, "#ec69ce", "#18d7e1", "#ffa64d", "#b7f346", "#85b4ff"];
    return { ...scrap, dye: choices.sort((a, b) => distance(b) - distance(a))[0] };
  });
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
  pending: Request | null = null;
  cloth = 3;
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
  inviteAt = Infinity;
  hot = "";
  now = 0;
  countAt = 0;
  counted = "";
  settle = 0;
  dynamic = true;
  dirty = true;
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
  exposure = 1;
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
  get sewn() {
    return this.want > 0.5 || this.pull > 0.5;
  }
  get matched() {
    return this.match !== null;
  }
  get gaps() {
    const before = this.prediction?.gaps ?? [];
    if (this.pull === 0) return [];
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
