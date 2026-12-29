import type { ProgramName } from "./programs.ts";
import type { Canvas, Exposure } from "./targets.ts";
import type { Stage } from "./view.ts";

/** Light brighter than this glares. */
const glareFrom = 1.5;

function pass({ gl, programs, meshes }: Stage, name: ProgramName, from: Canvas, to: Canvas, threshold: number) {
  const { handle, at } = programs.get(name);
  gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame);
  gl.viewport(0, 0, to.width, to.height);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, from.texture);
  gl.useProgram(handle);
  gl.uniform1i(at.uFrom, 0);
  gl.uniform2f(at.uTexel, 1 / from.width, 1 / from.height);
  gl.uniform1f(at.uThreshold, threshold);
  meshes.drawScreen();
}

/** Spreads the brightest parts of the view over its surroundings. */
export function drawGlare(stage: Stage, { scene, glare }: Exposure) {
  const { gl } = stage;
  glare.forEach((canvas, i) => {
    pass(stage, "shrink", i === 0 ? scene : glare[i - 1], canvas, i === 0 ? glareFrom : 0);
  });
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  for (let i = glare.length - 1; i > 0; i--) pass(stage, "spread", glare[i], glare[i - 1], 0);
  gl.disable(gl.BLEND);
}

/** Turns light into a picture. At `flood` 1 there is nothing but light. */
export function drawPicture(stage: Stage, from: Exposure, target: WebGLFramebuffer | null, flood: number) {
  const { gl, programs, meshes } = stage;
  const { handle, at } = programs.get("picture");
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.viewport(0, 0, from.width, from.height);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, from.glare[0].texture);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, from.scene.texture);
  gl.useProgram(handle);
  gl.uniform1i(at.uScene, 0);
  gl.uniform1i(at.uGlare, 1);
  gl.uniform1f(at.uFlood, flood);
  meshes.drawScreen();
}
