import { clamp, mix } from "../stage/camera.ts";
import { calm, type State } from "./state.ts";

/** How long the light stays down over a cloth that shows none, so one can see that it was looked for. */
const CHECKING = 1.5;
/** How much dark stays while the mended design still lets light through. */
const STILL_OPEN = 0.72;

/** Pulling the thread turns the light round: the room goes down, and the window behind the cloth is left. */
export function daylight(state: State, dt: number) {
  const { viewport, hand, sun, design } = state;
  const { width, height, home } = viewport;
  const settle = (rate: number) => (calm.matches ? 1 : 1 - Math.exp(-dt * rate));

  const leaks = !!state.prediction?.gaps.length;
  if (state.pull < 1 || leaks || state.record !== null) state.checked = state.now + CHECKING;
  const looking = !leaks && !calm.matches && state.now < state.checked;
  if (state.looking !== looking) {
    state.looking = looking;
    state.dirty = true;
  }
  const dark = state.view !== "match" && (leaks || looking) ? state.pull : 0;
  state.night = mix(state.night, dark, settle(dark > state.night ? 5 : 2.6));
  if (Math.abs(dark - state.night) < 0.001) state.night = dark;
  // Eyes take half a second longer than the light.
  state.adapted = mix(state.adapted, state.night, settle(2.8));

  const tailX = design.x[design.tail],
    tailY = design.y[design.tail];
  const halfWidth = width / 2 / home.scale,
    halfHeight = height / 2 / home.scale;
  state.nightReach = Math.hypot(
    halfWidth + Math.abs(tailX - home.x),
    Math.max(halfHeight + Math.abs(tailY - home.y), 1),
  );
  const band = halfWidth * 0.35;
  const left = state.result?.after.gaps.length ? STILL_OPEN : 0;
  state.dawn = {
    x: mix(home.x - halfWidth - band, home.x + halfWidth + band, state.mend),
    width: band,
    left: mix(state.dawn.left, left, settle(3)),
  };
  // Until day has crossed the cloth, the eye is still set for the dark and the morning dazzles a little.
  const open = state.adapted * mix(1, state.dawn.left, clamp(state.mend * 1.2 - 0.2));
  // Close to a gap its light fills the eye, which shuts down until the loops of the cloth show in it.
  const close = clamp(Math.log(viewport.camera.scale / 10) / Math.log(3.5));
  state.exposure = 1 + 0.35 * open * (1 - close);
  // A design drawn small has gaps a pixel or two wide, which would hardly spill.
  const small = clamp((9 - viewport.camera.scale) / 5);
  state.spill = 1.7 * open * (1 - 0.72 * close) * (1 + 0.6 * small);
  state.glow = 1 - 0.55 * close;

  // the window behind the cloth drifts, and leans toward the hand
  const restX = width * (0.52 + 0.17 * Math.sin(state.now * 0.13 + 0.6)),
    restY = height * (0.42 + 0.12 * Math.sin(state.now * 0.17));
  const x = hand.over ? mix(restX, hand.x, 0.55) : restX,
    y = hand.over ? mix(restY, hand.y, 0.55) : restY;
  if (!sun[0]) {
    sun[0] = x;
    sun[1] = y;
  }
  if (!calm.matches) {
    sun[0] += (x - sun[0]) * Math.min(1, dt * 2.2);
    sun[1] += (y - sun[1]) * Math.min(1, dt * 2.2);
  }
  const angle = -2.27 + (sun[0] / width - 0.5) * 0.9,
    lean = 0.82 * 0.8;
  const key = [Math.cos(angle) * lean, Math.sin(angle) * lean, 0];
  key[2] = Math.sqrt(1 - key[0] ** 2 - key[1] ** 2);
  state.key = key;
}
