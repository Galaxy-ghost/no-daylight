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

/** The part of the screen kept for the whole design, in pixels. */
export interface Room {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/** Too few lines for the upright layout: a phone on its side, or a zoomed desktop. */
const SHORT = 600;

export class Viewport {
  width = innerWidth;
  height = innerHeight;
  /** The upright layout, for phones and for tablets held upright. */
  small = this.height > this.width * 1.15 || (this.width < 820 && this.height >= SHORT);
  /** The wide layout for short screens, with one column on each side of the design. */
  short = !this.small && (this.width < 820 || this.height < SHORT);
  unit = clamp(Math.min(this.width / 1440, this.height / 900), 0.6, 1.5);
  room = this.keepRoom();
  home: Camera;
  camera: Camera;
  flight: Flight | null = null;
  constructor({ box, x, y, stitches }: { box: Bounds; x: Float32Array; y: Float32Array; stitches: Int32Array }) {
    const [left, top, right, bottom] = box;
    const { room, unit } = this;
    let scale = Math.min(
      (room.right - room.left) / Math.max(right - left, 1),
      (room.bottom - room.top) / Math.max(bottom - top, 1),
      MOST_PER_MM,
    );
    // Wide lower edges must clear the lettering and the controls sewn beside them.
    const midX = (left + right) / 2,
      midY = (top + bottom) / 2,
      across = (room.left + room.right) / 2,
      down = (room.top + room.bottom) / 2;
    if (!this.small && !this.short) {
      const clearLeft = this.width / 2 - 425 * unit,
        clearRight = this.width / 2 - 385 * unit;
      for (const i of stitches) {
        const below = down + (y[i] - midY) * scale;
        if (below > this.height - 370 * unit && x[i] < midX) scale = Math.min(scale, clearLeft / (midX - x[i]));
        if (below > this.height * 0.425 && x[i] > midX) scale = Math.min(scale, clearRight / (x[i] - midX));
      }
    }
    this.home = { scale, x: midX + (this.width / 2 - across) / scale, y: midY + (this.height / 2 - down) / scale };
    this.camera = { ...this.home };
  }
  private keepRoom(): Room {
    const { width, height, small, short, unit } = this;
    if (small) {
      const bottom = height - (height < 800 ? 371 : 415);
      return { left: 13, top: 148, right: width - 13, bottom: Math.max(196, bottom) };
    }
    if (short) {
      const cloths = clamp(width * 0.21, 140, 190),
        controls = clamp(width * 0.26, 176, 240);
      return { left: cloths + 30, top: 56, right: width - controls - 42, bottom: height - 66 };
    }
    const side = width * 0.1925,
      top = 34 * unit;
    return { left: side, top, right: width - side, bottom: top + height * 0.745 };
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
