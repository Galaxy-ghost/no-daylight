import { lin } from "../stage/batch.ts";
import { type Camera, clamp, ease, mix } from "../stage/camera.ts";
import { createDive, type DiveScene } from "../stage/dive/index.ts";
import { stitchLabel } from "../stage/label.ts";
import { compare, go } from "./movement.ts";
import { calm, element, mending, type State } from "./state.ts";
import { fill } from "./words.ts";

/** How much closer the cloth comes before there is only light. */
const RUSH = 4;
/** Seconds of each part of the way: into the light, onto the cloth, up again, the mending, and out of the light. */
const INTO_LIGHT = 0.75;
const LANDING = 0.9;
const RISING = 0.65;
const MENDING = 3;
const OUT_OF_LIGHT = 0.8;

export function prepareDive(state: State) {
  try {
    state.dive = createDive(state.graphics.gl);
    state.dirty = true;
  } catch {
    // Rendering the view between threads needs floating-point colour buffers.
    state.dive = null;
  }
}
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
export function labelDive(state: State) {
  const share = mending(state),
    { text } = state;
  label("closeGap", share === null ? text.mend : fill(text.share, { p: share }), (share ?? 100) / 100);
  label("up", text.up, 1);
}
function label(id: "closeGap" | "up", text: string, share: number) {
  const button = element(id);
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const span = document.createElement("span");
  span.textContent = text;
  stitchLabel(canvas, text, id === "closeGap", share);
  button.replaceChildren(span, canvas);
}
export function descend(state: State) {
  const { dive } = state;
  if (!dive || state.depth || !state.canDive || !state.prediction) return;
  try {
    dive.enter(scene(state));
    state.viewport.flight = null;
    const above = { ...state.viewport.camera };
    state.depth = { dive, phase: "enter", time: 0, look: { x: 0, y: 0 }, home: false, above };
    document.querySelector("main")!.inert = true;
    labelDive(state);
    element("closeGap").hidden = state.stuck;
  } catch {
    dive.dispose();
    state.dive = null;
    state.dirty = true;
  }
}
export function liftOut(state: State, close: boolean) {
  if (!state.depth || state.depth.phase === "close" || state.depth.phase === "leave") return;
  if (close) state.depth.dive.enter(scene(state));
  const { phase, time } = state.depth;
  // Reverse from the same camera position if Escape interrupts the descent.
  state.depth.time =
    phase !== "enter"
      ? 0
      : time < INTO_LIGHT
        ? RISING + OUT_OF_LIGHT * (1 - time / INTO_LIGHT)
        : RISING * (1 - (time - INTO_LIGHT) / LANDING);
  state.depth.phase = close ? "close" : "leave";
  element("depth").hidden = true;
}
export function endDive(state: State) {
  if (!state.depth) return;
  state.depth = null;
  state.flood = 0;
  document.querySelector("main")!.inert = false;
  element("depth").hidden = true;
  state.dirty = state.dynamic = state.refocus = true;
}
/** The cloth rushes up as the light takes over. At `share` 1 there is only light, and the way out is the way in reversed. */
function rush(state: State, above: Camera, share: number) {
  const { viewport, activeGap } = state;
  state.flood = ease(share) ** 2;
  const { x, y } = activeGap,
    fall = share ** 1.6,
    scale = above.scale * RUSH ** fall;
  // Zoom about the gap: what is under it stays put while everything else runs out of sight.
  const drift = mix(1, 0, fall);
  viewport.camera = {
    scale,
    x: x + ((above.x - x) * above.scale * drift) / scale,
    y: y + ((above.y - y) * above.scale * drift) / scale,
  };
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
  const duration = closing ? MENDING : RISING;
  if (entering && t < INTO_LIGHT) {
    rush(state, depth.above, t / INTO_LIGHT);
    return false;
  }
  if (!entering && phase !== "inside" && t >= duration) {
    const light = 1 - clamp((t - duration) / OUT_OF_LIGHT);
    if (!closing) rush(state, depth.above, light);
    else if (state.mend !== 1) {
      state.dynamic = true;
      state.mend = state.wantMend = 1;
      rush(state, depth.above, 1);
      go(state, "home", false);
    }
    if (closing) state.flood = ease(light) ** 2;
    if (light === 0) {
      const { home } = depth;
      endDive(state);
      if (home) go(state, "home", false);
      // The mending can end while the eye is on its way up.
      if (!closing && state.result && state.mend === 0) compare(state, 1, true);
    }
    return false;
  }
  if (entering && t >= INTO_LIGHT + LANDING) {
    depth.phase = "inside";
    element("depth").hidden = false;
    element(state.stuck ? "up" : "closeGap").focus();
  }
  const arrival = entering
    ? ease(clamp((t - INTO_LIGHT) / LANDING))
    : phase === "leave"
      ? 1 - ease(clamp(t / duration))
      : 1;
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
