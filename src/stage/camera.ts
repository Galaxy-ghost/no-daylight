export const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v));
export const ease = (t: number) => t * t * (3 - 2 * t);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export interface Camera {
  x: number;
  y: number;
  scale: number;
}
export type Bounds = [left: number, top: number, right: number, bottom: number];
export type Point = [number, number];
export interface Flight {
  start: Camera;
  end: Camera;
  time: number;
  duration: number;
  hop: number;
}
/** Closer than this, the loops of the cloth are too big to read words on. */
const MOST_PER_MM = 28;

export class Viewport {
  width = innerWidth;
  height = innerHeight;
  /** The upright layout, for phones and for tablets held upright. */
  small = this.width < 820 || this.height > this.width * 1.15;
  unit = clamp(Math.min(this.width / 1440, this.height / 900), 0.6, 1.5);
  home: Camera;
  camera: Camera;
  flight: Flight | null = null;
  constructor({ box, x, y, stitches }: { box: Bounds; x: Float32Array; y: Float32Array; stitches: Int32Array }) {
    const [left, top, right, bottom] = box;
    const width = Math.max(right - left, 1),
      height = Math.max(bottom - top, 1);
    const { small, unit } = this;
    const margin = small ? 148 : 34 * unit;
    const available = small
      ? Math.max(48, this.height - (this.height < 800 ? 371 : 415) - margin)
      : this.height * 0.745;
    let scale = Math.min((small ? this.width - 26 : this.width * 0.615) / width, available / height, MOST_PER_MM);
    const offset = margin + available / 2;
    // Wide lower edges must clear the lettering and the controls sewn beside them.
    const midX = (left + right) / 2,
      midY = (top + bottom) / 2;
    if (!small) {
      const clearLeft = this.width / 2 - 425 * unit,
        clearRight = this.width / 2 - 385 * unit;
      for (const i of stitches) {
        const below = offset + (y[i] - midY) * scale;
        if (below > this.height - 370 * unit && x[i] < midX) scale = Math.min(scale, clearLeft / (midX - x[i]));
        if (below > this.height * 0.425 && x[i] > midX) scale = Math.min(scale, clearRight / (x[i] - midX));
      }
    }
    this.home = { scale, x: (left + right) / 2, y: (top + bottom) / 2 + (this.height / 2 - offset) / scale };
    this.camera = { ...this.home };
  }
  screenX = (x: number) => (x - this.camera.x) * this.camera.scale + this.width / 2;
  screenY = (y: number) => (y - this.camera.y) * this.camera.scale + this.height / 2;
  world = (x: number, y: number, camera: Camera): Point => [
    (x - this.width / 2) / camera.scale + camera.x,
    (y - this.height / 2) / camera.scale + camera.y,
  ];
  get target() {
    return this.flight?.end ?? this.camera;
  }
  flyTo(end: Camera, immediate: boolean) {
    const start = this.camera;
    if (immediate) {
      this.camera = { ...end };
      this.flight = null;
      return;
    }
    const distance =
      (Math.hypot(end.x - start.x, end.y - start.y) * Math.min(end.scale, start.scale)) /
      Math.max(this.width, this.height);
    this.flight = {
      start: { ...start },
      end,
      time: 0,
      duration: clamp(0.9 + distance * 0.5, 0.9, 2),
      hop: Math.abs(Math.log(end.scale / start.scale)) < 0.2 ? Math.min(0.55, distance * 0.9) : 0,
    };
  }
  advance(seconds: number) {
    const flight = this.flight;
    if (!flight) return;
    flight.time = Math.min(1, flight.time + seconds / flight.duration);
    const { start, end, time, hop } = flight;
    const t = ease(ease(time)),
      scale = Math.exp(mix(Math.log(start.scale), Math.log(end.scale), t));
    const ratio =
      Math.abs(start.scale - end.scale) < 0.5 ? t : (1 / start.scale - 1 / scale) / (1 / start.scale - 1 / end.scale);
    this.camera = {
      scale: scale * (1 - hop * Math.sin(t * Math.PI)),
      x: mix(start.x, end.x, ratio),
      y: mix(start.y, end.y, ratio),
    };
    if (time >= 1) {
      this.camera = { ...end };
      this.flight = null;
    }
  }
}
