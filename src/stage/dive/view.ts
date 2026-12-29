import type { Camera } from "./camera.ts";
import type { Zip } from "./closing.ts";
import type { Ground } from "./ground.ts";
import type { DiveFrame } from "./index.ts";
import type { Meshes } from "./meshes.ts";
import type { Program, ProgramName, Programs } from "./programs.ts";
import type { Exposure } from "./targets.ts";
import type { Vantage } from "./vantage.ts";

/** Towards the lamp over the cloth: over the left shoulder of someone reading the design. */
const key = [-0.4224, 0.5028, 0.7542] as const;
/** How far one can see, and how far the floor goes, in millimetres. */
const sight = 13;
const floor = 13;

/** One gap, and where to stand in it. */
export interface Place {
  vantage: Vantage;
  zip: Zip;
  lowest: Float32Array;
  dye: [number, number, number];
  /** The design's millimetres at the gap, so the knit runs on from the big cloth. */
  origin: [number, number];
  daylight: number;
}

export interface Stage {
  gl: WebGL2RenderingContext;
  programs: Programs;
  meshes: Meshes;
  ground: Ground;
}

export interface Shot {
  place: Place;
  camera: Camera;
  frame: DiveFrame;
}

export type Layer = (stage: Stage, shot: Shot) => void;

function use({ gl, programs, ground }: Stage, name: ProgramName, { place, camera, frame }: Shot): Program {
  const program = programs.get(name);
  const { at } = program;
  gl.useProgram(program.handle);
  gl.uniform1i(at.uGround, 0);
  gl.uniform4fv(at.uGroundRect, ground.rect);
  gl.uniform1f(at.uGroundTexels, ground.texelsPerMillimetre);
  gl.uniform3fv(at.uEye, camera.eye);
  gl.uniform3fv(at.uKey, key);
  gl.uniform3fv(at.uDye, place.dye);
  gl.uniform1f(at.uDaylight, place.daylight);
  gl.uniform1f(at.uMist, sight);
  gl.uniformMatrix4fv(at.uView, false, camera.view);
  gl.uniform4fv(at.uZip, place.zip);
  gl.uniform1f(at.uClosing, frame.closing);
  gl.uniform1f(at.uSway, frame.drift ? frame.time : 0);
  return program;
}

const threads =
  (name: "stitchDepth" | "stitch"): Layer =>
  (stage, shot) => {
    const { at } = use(stage, name, shot);
    stage.meshes.drawRopes((relief) => stage.gl.uniform1f(at.uRope, relief));
  };

// The walls hide most of the threads behind them, and shading those would cost far more than finding out.
const threadDepth: Layer = (stage, shot) => {
  stage.gl.colorMask(false, false, false, false);
  threads("stitchDepth")(stage, shot);
  stage.gl.colorMask(true, true, true, true);
};

const cloth: Layer = (stage, shot) => {
  const { gl, meshes } = stage;
  const { at } = use(stage, "cloth", shot);
  const { vantage, zip, origin } = shot.place;
  gl.uniform2fv(at.uKnitOrigin, origin);
  gl.uniform2f(at.uStand, vantage.x, vantage.y);
  gl.uniform2f(at.uAhead, zip[0], zip[1]);
  gl.uniform1f(at.uReach, floor);
  meshes.drawCloth();
};

const fibres: Layer = (stage, shot) => {
  use(stage, "fibre", shot);
  stage.meshes.drawFibres();
};

const room: Layer = (stage, shot) => {
  const { at } = use(stage, "room", shot);
  stage.gl.uniformMatrix4fv(at.uUnview, false, shot.camera.unview);
  stage.meshes.drawScreen();
};

const dust: Layer = (stage, shot) => {
  const { gl, meshes } = stage;
  const { at } = use(stage, "mote", shot);
  const { vantage, zip } = shot.place;
  gl.uniform4f(at.uAir, vantage.x, vantage.y, zip[0], zip[1]);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  gl.depthMask(false);
  meshes.drawDust();
  gl.depthMask(true);
  gl.disable(gl.BLEND);
};

/** Everything in sight, in the order it is drawn. */
export const layers: readonly Layer[] = [threadDepth, threads("stitch"), cloth, fibres, room, dust];

/** Draws the given layers and leaves the smoothed result in `into.scene`. */
export function drawView(stage: Stage, into: Exposure, shot: Shot, shown: readonly Layer[]) {
  const { gl, ground } = stage;
  const { width, height } = into;
  gl.bindFramebuffer(gl.FRAMEBUFFER, into.frame);
  gl.viewport(0, 0, width, height);
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, ground.texture);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  for (const layer of shown) layer(stage, shot);
  gl.disable(gl.DEPTH_TEST);

  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, into.frame);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, into.scene.frame);
  gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
}
