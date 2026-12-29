import { lin } from "../stage/batch.ts";
import { clamp, ease } from "../stage/camera.ts";
import type { CreateDive, DiveScene } from "../stage/dive/index.ts";
import * as module from "../stage/dive/index.ts";
import { go } from "./movement.ts";
import { calm, element, type State } from "./state.ts";

const factory: CreateDive | undefined = Object.values(module).find(
  (value): value is CreateDive => typeof value === "function",
);
export const hasDive = !!factory;
function scene(state: State): DiveScene {
  const { design, prediction, result, activeGap, dyes, cloth } = state;
  const mended = result?.after ?? prediction!;
  const [r, g, b] = lin(dyes[cloth].dye);
  return {
    gap: activeGap,
    design: state.source.design,
    dye: [r, g, b],
    sewn: { x: design.x.map((x, i) => x + prediction!.dx[i]), y: design.y.map((y, i) => y + prediction!.dy[i]) },
    mended: {
      x: (result ?? design).x.map((x, i) => x + mended.dx[i]),
      y: (result ?? design).y.map((y, i) => y + mended.dy[i]),
    },
  };
}
export function descend(state: State) {
  if (!factory || state.depth || !state.canDive || !state.activeGap || state.mended || !state.prediction) return;
  try {
    const dive = factory(state.graphics.gl);
    dive.enter(scene(state));
    state.depth = { dive, phase: "enter", time: 0, look: { x: 0, y: 0 } };
    document.querySelector("main")!.inert = true;
    element("closeGap").textContent = state.text.mend;
    element("up").textContent = state.text.up;
  } catch {
    state.canDive = false;
    state.dirty = true;
  }
}
export function liftOut(state: State, close: boolean) {
  if (!state.depth) return;
  if (close) state.depth.dive.enter(scene(state));
  state.depth.phase = close ? "close" : "leave";
  state.depth.time = 0;
  element("depth").hidden = true;
}
export function endDive(state: State) {
  if (!state.depth) return;
  state.depth.dive.dispose();
  state.depth = null;
  state.flood = 0;
  document.querySelector("main")!.inert = false;
  element("depth").hidden = true;
  state.dirty = state.dynamic = true;
}
export function drawDepth(state: State, dt: number) {
  const {
    depth,
    graphics: { gl },
  } = state;
  if (!depth) return false;
  const { phase } = depth;
  depth.time += calm.matches ? 5 : dt;
  const t = depth.time;
  const entering = phase === "enter";
  const closing = phase === "close";
  const duration = closing ? 2.25 : 0.65;
  if (entering && t < 0.55) {
    state.flood = ease(t / 0.55);
    return false;
  }
  if (!entering && phase !== "inside" && t >= duration) {
    if (closing) {
      state.mend = state.wantMend = 1;
      state.dynamic = true;
    }
    state.flood = 1 - ease(clamp((t - duration) / 0.7));
    if (state.flood === 0) {
      endDive(state);
      if (closing) go(state, "home", false);
      else element("down").focus();
    }
    return false;
  }
  if (entering && t >= 1.45) {
    depth.phase = "inside";
    element("depth").hidden = false;
    element("closeGap").focus();
  }
  const arrival = entering ? ease(clamp((t - 0.55) / 0.9)) : phase === "leave" ? 1 - ease(clamp(t / duration)) : 1;
  depth.dive.draw(null, {
    width: gl.drawingBufferWidth,
    height: gl.drawingBufferHeight,
    arrival,
    closing: closing ? ease(clamp(t / duration)) : 0,
    look: depth.look,
    time: state.now,
    drift: !calm.matches,
  });
  return true;
}
