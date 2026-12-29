import type { Gap } from "../../cloth/index.ts";
import type { Zip } from "./closing.ts";
import type { Meshes } from "./meshes.ts";
import type { Programs } from "./programs.ts";
import { Canvas } from "./targets.ts";
import type { Vantage } from "./vantage.ts";

const span = 16;
const texels = 1024;
const coverTexels = 512;
const gapTexels = 160;

/** The scene from straight above: how high the threads stand, and where the window shines through bare cloth. */
export class Ground {
  readonly texelsPerMillimetre = texels / span;
  private readonly gl: WebGL2RenderingContext;
  private readonly map: Canvas;
  private readonly cover: Canvas;
  private readonly gap: WebGLTexture;
  private left = 0;
  private bottom = 0;
  private drawnAt = -1;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.map = new Canvas(gl, { width: texels, height: texels, format: "RG16F", mips: true, depth: true });
    this.cover = new Canvas(gl, { width: coverTexels, height: coverTexels, format: "R8", mips: true, depth: false });
    this.gap = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.gap);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, gapTexels, gapTexels);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  get texture(): WebGLTexture {
    return this.map.texture;
  }

  /** Left, bottom, and one over the width and the height. */
  get rect(): [number, number, number, number] {
    return [this.left, this.bottom, 1 / span, 1 / span];
  }

  /** Lays the map out ahead of the eye and marks the gap's own cells on it. */
  survey({ x, y, cells }: Gap, vantage: Vantage) {
    this.left = vantage.x + Math.cos(vantage.heading) * 4.5 - span / 2;
    this.bottom = vantage.y + Math.sin(vantage.heading) * 4.5 - span / 2;
    this.drawnAt = -1;
    const marks = new Uint8Array(gapTexels * gapTexels);
    const perMillimetre = gapTexels / span;
    for (let i = 0; i < cells.length; i += 2) {
      const column = Math.floor((cells[i] - x - this.left) * perMillimetre);
      const row = Math.floor((y - cells[i + 1] - this.bottom) * perMillimetre);
      if (column < 2 || row < 2 || column >= gapTexels - 2 || row >= gapTexels - 2) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const k = (row + dy) * gapTexels + column + dx;
          marks[k] = Math.max(marks[k], 255 * Math.max(0, 1 - Math.hypot(dx, dy) / 3));
        }
      }
    }
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.gap);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gapTexels, gapTexels, gl.RED, gl.UNSIGNED_BYTE, marks);
  }

  /** Draws the map again if the threads have moved since. */
  draw(programs: Programs, meshes: Meshes, closing: number, zip: Zip) {
    if (closing === this.drawnAt) return;
    this.drawnAt = closing;
    const { gl, map, cover } = this;

    const ribbon = programs.get("ribbon");
    gl.bindFramebuffer(gl.FRAMEBUFFER, cover.frame);
    gl.viewport(0, 0, coverTexels, coverTexels);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(ribbon.handle);
    gl.uniform4f(ribbon.at.uRect, this.left, this.bottom, span, span);
    gl.uniform1f(ribbon.at.uClosing, closing);
    gl.uniform4fv(ribbon.at.uZip, zip);
    meshes.drawRibbons();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.gap);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, cover.texture);
    gl.generateMipmap(gl.TEXTURE_2D);

    const daylight = programs.get("daylight");
    gl.bindFramebuffer(gl.FRAMEBUFFER, map.frame);
    gl.viewport(0, 0, texels, texels);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(daylight.handle);
    gl.uniform1i(daylight.at.uCover, 0);
    gl.uniform1i(daylight.at.uGap, 1);
    gl.uniform1f(daylight.at.uCoverTexels, coverTexels / span);
    gl.colorMask(false, true, false, false);
    meshes.drawScreen();

    const height = programs.get("stitchHeight");
    const fromAbove = new Float32Array(16);
    fromAbove[0] = fromAbove[5] = 2 / span;
    fromAbove[10] = -0.2;
    fromAbove[12] = (-2 * this.left) / span - 1;
    fromAbove[13] = (-2 * this.bottom) / span - 1;
    fromAbove[15] = 1;
    gl.useProgram(height.handle);
    gl.uniformMatrix4fv(height.at.uView, false, fromAbove);
    gl.uniform1f(height.at.uClosing, closing);
    gl.uniform4fv(height.at.uZip, zip);
    gl.uniform1f(height.at.uRope, 0);
    gl.colorMask(true, false, false, false);
    gl.enable(gl.DEPTH_TEST);
    meshes.drawShadows();
    gl.disable(gl.DEPTH_TEST);
    gl.colorMask(true, true, true, true);
    gl.bindTexture(gl.TEXTURE_2D, map.texture);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  dispose() {
    this.map.dispose();
    this.cover.dispose();
    this.gl.deleteTexture(this.gap);
  }
}
