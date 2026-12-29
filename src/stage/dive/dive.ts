import { borrow } from "./borrow.ts";
import { aim } from "./camera.ts";
import { clearance, zipFor } from "./closing.ts";
import { Ground } from "./ground.ts";
import type { CreateDive, DiveFrame, DiveScene } from "./index.ts";
import { Meshes } from "./meshes.ts";
import { drawGlare, drawPicture } from "./picture.ts";
import { Programs } from "./programs.ts";
import { rehearsal } from "./rehearsal.ts";
import { gather } from "./surroundings.ts";
import { allowBrightPictures, Canvas, Exposure } from "./targets.ts";
import { findVantage } from "./vantage.ts";
import { drawView, layers, type Place, type Shot, type Stage } from "./view.ts";

/** A narrow gap lets in little light, and the eye opens wider for it. */
const daylightFor = (lit: number) => Math.min(3.8, Math.max(2.4, 2.9 * Math.sqrt(0.14 / Math.max(lit, 0.01))));

/** Finds the place to stand, and hands the stitches around it to the graphics card. */
function settle({ meshes, ground }: Stage, scene: DiveScene): Place {
  const around = gather(scene);
  const vantage = findVantage(scene.gap, around);
  const zip = zipFor(vantage);
  meshes.pour(around, vantage);
  ground.survey(scene.gap, vantage);
  return {
    vantage,
    zip,
    lowest: clearance(around, vantage, zip),
    dye: [...scene.dye],
    origin: [scene.gap.x, scene.gap.y],
    daylight: daylightFor(vantage.lit),
  };
}

/** Drivers finish a program only when it first draws. These steps draw with each once, long before anyone dives. */
function* rehearse(stage: Stage) {
  const { gl, programs, meshes, ground } = stage;
  const { scene, frame } = rehearsal();
  const { width, height } = frame;
  const place = settle(stage, scene);
  yield;
  ground.draw(programs, meshes, frame.closing, place.zip);
  yield;
  const shot: Shot = { place, frame, camera: aim(place.vantage, place.lowest, frame) };
  const exposure = new Exposure(gl, width, height);
  const nowhere = new Canvas(gl, { width, height, format: "RGBA8", mips: false, depth: false });
  try {
    for (const layer of layers) {
      drawView(stage, exposure, shot, [layer]);
      yield;
    }
    drawGlare(stage, exposure);
    yield;
    drawPicture(stage, exposure, nowhere.frame, shot.camera.flood);
  } finally {
    nowhere.dispose();
    exposure.dispose();
  }
}

export const createDive: CreateDive = (gl) => {
  allowBrightPictures(gl);
  const { meshes, ground } = borrow(gl, () => ({ meshes: new Meshes(gl), ground: new Ground(gl) }));
  // Last, because every question to the driver after this would wait for the compiler.
  const programs = new Programs(gl);
  const stage: Stage = { gl, programs, meshes, ground };
  let exposure: Exposure | null = null;
  let place: Place | null = null;

  // Asking the driver anything while it is still busy would hold up the page, so each step waits for a fence first.
  const steps = rehearse(stage);
  let busy = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  let rehearsing = setTimeout(nextStep, 0);
  function nextStep() {
    if (gl.isContextLost()) return;
    const ready = programs.settled() && (!busy || gl.getSyncParameter(busy, gl.SYNC_STATUS) === gl.SIGNALED);
    if (ready) {
      gl.deleteSync(busy);
      busy = null;
      if (borrow(gl, () => steps.next().done)) return;
      busy = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
    }
    rehearsing = setTimeout(nextStep, 30);
  }
  const stopRehearsing = () => {
    clearTimeout(rehearsing);
    gl.deleteSync(busy);
    busy = null;
    borrow(gl, () => steps.return());
  };

  const drawFrom = (here: Place, target: WebGLFramebuffer | null, frame: DiveFrame) => {
    ground.draw(programs, meshes, frame.closing, here.zip);
    if (exposure?.width !== frame.width || exposure.height !== frame.height) {
      exposure?.dispose();
      exposure = new Exposure(gl, frame.width, frame.height);
    }
    const camera = aim(here.vantage, here.lowest, frame);
    drawView(stage, exposure, { place: here, camera, frame }, layers);
    drawGlare(stage, exposure);
    drawPicture(stage, exposure, target, camera.flood);
  };

  return {
    enter(scene) {
      stopRehearsing();
      place = borrow(gl, () => settle(stage, scene));
    },
    draw(target, frame) {
      const here = place;
      if (!here) throw new Error("Enter a gap before drawing the dive.");
      borrow(gl, () => drawFrom(here, target, frame));
    },
    dispose() {
      stopRehearsing();
      exposure?.dispose();
      ground.dispose();
      meshes.dispose();
      programs.dispose();
    },
  };
};
