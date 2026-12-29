import type { Camera } from "./camera.ts";
import type { Graphics } from "./gl.ts";
import { INK, PALE } from "./lettering.ts";
export class Batch {
  gl;
  capacity;
  count;
  positions;
  attributes;
  bytes;
  vao;
  positionBuffer;
  attributeBuffer;
  quad;
  constructor(G: Graphics, cap: number) {
    const { gl } = G;
    this.gl = gl;
    this.capacity = cap;
    this.count = 0;
    this.positions = new Float32Array(cap * 5);
    this.attributes = new Float32Array(cap * 7);
    this.bytes = new Uint8Array(this.attributes.buffer);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const q = gl.createBuffer();
    this.quad = q;
    gl.bindBuffer(gl.ARRAY_BUFFER, q);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const at = (l: number, n: number, t: number, norm: boolean, st: number, off: number) => {
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, n, t, norm, st, off);
      gl.vertexAttribDivisor(l, 1);
    };
    this.positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.positions.byteLength, gl.DYNAMIC_DRAW);
    at(1, 4, gl.FLOAT, false, 20, 0);
    at(2, 1, gl.FLOAT, false, 20, 16);
    this.attributeBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.attributeBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.attributes.byteLength, gl.DYNAMIC_DRAW);
    at(3, 4, gl.UNSIGNED_BYTE, true, 28, 0);
    at(4, 3, gl.FLOAT, false, 28, 4);
    at(5, 2, gl.FLOAT, false, 28, 16);
    at(6, 4, gl.UNSIGNED_BYTE, true, 28, 24);
    gl.bindVertexArray(null);
  }
  put(i: number, x0: number, y0: number, x1: number, y1: number, lift: number) {
    const d = this.positions,
      o = i * 5;
    d[o] = x0;
    d[o + 1] = y0;
    d[o + 2] = x1;
    d[o + 3] = y1;
    d[o + 4] = lift;
  }
  /** `night` is the colour the thread takes once the cloth around it is dark. */
  look(i: number, rgb: number[], night: number[], width: number, seed: number, mat: number, t0 = -9, t1 = 1e9) {
    const o = i * 28;
    this.bytes[o] = rgb[0];
    this.bytes[o + 1] = rgb[1];
    this.bytes[o + 2] = rgb[2];
    this.bytes.set(night, o + 24);
    const f = i * 7;
    this.attributes[f + 1] = width;
    this.attributes[f + 2] = seed;
    this.attributes[f + 3] = mat;
    this.attributes[f + 4] = t0;
    this.attributes[f + 5] = t1;
  }
  sendDyn() {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.positions, 0, this.count * 5);
  }
  sendStat() {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.attributeBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.attributes, 0, this.count * 7);
  }
  dispose() {
    for (const buffer of [this.quad, this.positionBuffer, this.attributeBuffer]) this.gl.deleteBuffer(buffer);
    this.gl.deleteVertexArray(this.vao);
  }
  draw() {
    const n = this.count;
    if (n < 1) return;
    this.gl.bindVertexArray(this.vao);
    this.gl.drawArraysInstanced(this.gl.TRIANGLE_STRIP, 0, 4, n);
  }
}
export const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const lin = (h: string) =>
  rgb(h).map((v) => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });

// everything sewn into the cloth besides the design. A change is unpicked and sewn again.
export interface StitchRun {
  key: string;
  snap?: boolean | undefined;
  col?: string | undefined;
  /** What the thread turns to in the dark. Left out, ink on the cloth turns pale and the rest stays. */
  night?: string | undefined;
  satin?: boolean | undefined;
  mat?: number;
  thread: number;
  delay?: number | undefined;
  dur?: number | undefined;
  hash: unknown[];
  make: (out: number[]) => void;
}
interface Run {
  key: string;
  hash: string;
  seg: Float32Array;
  count: number;
  col: number[];
  night: number[];
  width: number;
  mat: number;
  t0: number;
  dur: number;
  end: number;
  udur: number;
}
export class Sampler {
  batch;
  top;
  runs = new Map<string, Run>();
  old: Run[] = [];
  dirty = true;
  calm = false;
  constructor(G: Graphics) {
    this.batch = new Batch(G, 34000);
    this.top = new Batch(G, 16000);
  }
  set(view: string, items: StitchRun[], cam: Camera, W: number, H: number, now: number, quick: boolean) {
    const keep = new Set();
    for (const it of items) {
      const key = `${view}:${it.key}`;
      keep.add(key);
      const hash = JSON.stringify([it.hash, cam.x.toFixed(2), cam.y.toFixed(2), cam.scale.toFixed(3), W, H]);
      const had = this.runs.get(key);
      if (had && had.hash === hash) continue;
      const px: number[] = [];
      it.make(px);
      const seg = new Float32Array(px.length);
      for (let i = 0; i < px.length; i += 2) {
        seg[i] = (px[i] - W / 2) / cam.scale + cam.x;
        seg[i + 1] = (px[i + 1] - H / 2) / cam.scale + cam.y;
      }
      const n = seg.length / 4,
        still = quick || this.calm || (!!it.snap && !!had);
      if (had) this.unpick(had, now, still || !!it.snap);
      const wait = still ? 0 : (it.delay || 0) + (had ? 0.16 : 0),
        dur = still ? 0 : (it.dur ?? Math.min(0.9, n * 0.0045));
      this.runs.set(key, {
        key,
        hash,
        seg,
        count: n,
        col: rgb(it.col ?? INK),
        night: rgb(it.night ?? (it.col ? it.col : PALE)),
        width: it.thread / cam.scale,
        mat: it.mat ?? (it.satin ? 0 : 1),
        t0: still ? now - 1 : now + wait,
        dur,
        end: 1e9,
        udur: 0,
      });
      this.dirty = true;
    }
    for (const [k, r] of this.runs)
      if (k.startsWith(`${view}:`) && !keep.has(k)) {
        this.unpick(r, now, quick || this.calm);
        this.runs.delete(k);
      }
  }
  clear(view: string, now: number) {
    for (const [k, r] of this.runs)
      if (k.startsWith(`${view}:`)) {
        this.unpick(r, now, true);
        this.runs.delete(k);
      }
  }
  unpick(r: Run, now: number, still: boolean) {
    if (!still) {
      r.end = now;
      r.udur = Math.min(0.35, r.dur * 0.5 + 0.05);
      this.old.push(r);
    }
    this.dirty = true;
  }
  send(now: number) {
    const live = this.old.filter((r) => now < r.end + r.udur + 0.2);
    if (live.length !== this.old.length) {
      this.old = live;
      this.dirty = true;
    }
    if (!this.dirty) return;
    this.dirty = false;
    for (const B of [this.batch, this.top]) {
      let i = 0;
      for (const r of [...this.old, ...this.runs.values()])
        if (r.key.startsWith("home:") === (B === this.batch))
          for (let k = 0; k < r.count && i < B.capacity; k++, i++) {
            const s = r.seg,
              o = k * 4,
              f = r.count > 1 ? k / (r.count - 1) : 0;
            B.put(i, s[o], s[o + 1], s[o + 2], s[o + 3], 0);
            B.look(
              i,
              r.col,
              r.night,
              r.width,
              (k * 0.618) % 1,
              r.mat,
              r.t0 + f * r.dur,
              r.end < 1e8 ? r.end + (1 - f) * r.udur : 1e9,
            );
          }
      B.count = i;
      B.sendDyn();
      B.sendStat();
    }
  }
}
