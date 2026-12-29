import { clamp, ease, mix } from "../stage/camera.ts";
import { seamX } from "../stage/geometry.ts";
import { calm, type State, type View } from "./state.ts";

/** Seconds between two tugs, and how long to wait for a hand before the thread pulls itself. */
const TUG_EVERY = 3.1;
const PATIENCE = 10.5;

/** The needle asks to be pulled: it draws its thread tight, the cloth gives, and it lets go. */
function tug(waited: number) {
  const time = (waited - 0.9) % TUG_EVERY;
  if (waited < 0.9 || time > 2) return 0;
  return time < 1 ? 0.2 * ease(clamp(time / 0.75)) : 0.2 * Math.exp((1 - time) * 6) * Math.cos((time - 1) * 9);
}
/** The needle keeps still for a hand that reaches for it. */
function handNear({ hand, needle }: State) {
  const x = (needle.x0 + needle.x1) / 2,
    y = (needle.y0 + needle.y1) / 2;
  return hand.over && Math.hypot(hand.x - x, hand.y - y) < 170;
}
export function pullTo(state: State, value: number, duration: number) {
  state.want = value;
  state.auto = duration && !calm.matches ? { start: state.pull, time: 0, duration } : null;
  if (calm.matches) state.pull = state.goal = value;
  state.dynamic = state.dirty = true;
}
export function go(state: State, view: View, immediate: boolean) {
  const { viewport, activeGap } = state;
  const { home, small, short, unit, width } = viewport;
  const scale = Math.max(small || short ? 26 : 34 * unit, home.scale * 2);
  const camera =
    view === "gap" && activeGap
      ? { x: activeGap.x, y: activeGap.y + (small ? 98 : short ? 46 : 62) / scale, scale }
      : view === "match"
        ? { ...home, x: home.x + (width * 1.6) / home.scale }
        : home;
  if (state.view === "gap" || state.view === "match") {
    state.sampler.clear(state.view, state.now);
    state.patches = state.patches.filter((p) => p.view !== state.view);
  }
  state.settle = 0;
  state.view = view;
  viewport.flyTo(camera, calm.matches || immediate);
  state.dirty = state.dynamic = true;
}
export function toGap(state: State, index: number) {
  if (state.view === "home")
    state.tour = state.mend === 1 ? (state.result?.after.gaps ?? []) : (state.prediction?.gaps ?? []);
  const count = state.tour.length;
  if (!count) return;
  state.armed = true;
  if (state.want < 1) pullTo(state, 1, 0.65);
  state.gap = ((index % count) + count) % count;
  go(state, "gap", false);
}
export function compare(state: State, value: number, first: boolean) {
  if (state.want < 1) pullTo(state, 1, 0.6);
  state.wantMend = value;
  state.firstMend = first && !calm.matches;
  const close = state.view === "gap";
  if (first && close) {
    const [left, , right] = state.design.box,
      { target, width } = state.viewport;
    state.mend = clamp((target.x - width / 2 / target.scale - left + 3) / (right - left + 8));
  }
  state.mendRun = calm.matches ? null : { start: state.mend, time: 0, duration: first ? (close ? 3.4 : 4.4) : 1.6 };
  if (calm.matches) state.mend = value;
  state.dynamic = state.dirty = true;
}
export function scrub(state: State, share: number) {
  state.playing = false;
  state.finishAt = 0;
  state.record = share * state.design.move.length;
  state.pull = share;
  state.dynamic = state.dirty = true;
}
export function playback(state: State, start: boolean) {
  state.armed = true;
  state.auto = null;
  state.mendRun = null;
  state.firstMend = false;
  state.finishAt = 0;
  state.record = start ? 0 : null;
  state.playing = start && !calm.matches;
  state.pull = state.goal = state.want = start ? 0 : 1;
  state.mend = state.wantMend = !start && state.mended ? 1 : 0;
  state.sewShown = 0;
  go(state, start ? "sew" : "home", false);
}
export function advance(state: State, dt: number) {
  const { viewport, design, sheet, dip, auto, mendRun } = state;
  const { screenX: sx, screenY: sy } = viewport;
  const before = state.pull;
  viewport.advance(dt);
  if (state.settle && state.now >= state.settle) {
    state.settle = 0;
    state.dirty = true;
  }
  if (state.clearAt && state.now >= state.clearAt) {
    state.clearAt = 0;
    state.note = "";
    state.dirty = true;
  }
  const waited = state.now - state.waitingSince;
  if (!state.armed && waited >= PATIENCE && state.view === "home") {
    state.armed = true;
    pullTo(state, 1, 4.2);
  }
  if (dip) {
    dip.radius += dt * (dip.extent * 0.21 + dip.radius * 1.5);
    state.dynamic = true;
    if (dip.radius > dip.extent) {
      state.dip = null;
      state.dirty = true;
    }
  }
  if (auto) {
    auto.time = clamp(auto.time + dt / auto.duration);
    const t = auto.time;
    state.goal = mix(auto.start, state.want, clamp(ease(t) + Math.sin(t * 46) * 0.006 * Math.sin(t * Math.PI)));
    if (t === 1) state.auto = null;
  } else if (!state.beckoning) state.goal = state.want;
  else if (!calm.matches && !handNear(state)) state.goal = Math.max(0, tug(waited));
  if (state.record === null) {
    const difference = state.goal - state.pull;
    // A held thread sticks in the cloth and then gives, more so the tighter it is.
    if (!state.slip && Math.abs(difference) > (state.holding ? mix(0.01, 0.028, state.pull) : 0.001)) {
      state.slip = true;
      if (state.holding && !calm.matches) state.rope.pluck(1.5 + state.pull * 3);
    }
    if (state.slip || !state.holding) {
      state.pull += difference * Math.min(1, dt * (state.holding ? mix(16, 9, state.pull) : 13));
      if (Math.abs(state.goal - state.pull) < 0.0012) {
        state.pull = state.goal;
        state.slip = false;
      }
    }
  } else if (state.playing) {
    const total = design.move.length;
    state.record = Math.min(total, state.record + ((dt * total) / 16) * mix(0.25, 1, clamp(state.record / 260)));
    state.pull = state.record / total;
    if (state.record === total) {
      state.playing = false;
      state.finishAt = state.now + 1.4;
      state.dirty = true;
    }
  } else if (state.finishAt && state.now >= state.finishAt) playback(state, false);
  if (mendRun) {
    mendRun.time = clamp(mendRun.time + dt / mendRun.duration);
    const t = mendRun.time;
    state.mend = mix(mendRun.start, state.wantMend, mix(t, t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2, 0.55));
    state.dynamic = true;
    const x = seamX(design.box, state.mend),
      [a, b] = design.silhouette(x);
    if (Math.random() < 0.5) sheet.press(sx(x), sy(mix(a, b, Math.random())), 34, -2.4);
    if (t === 1) {
      state.mend = state.wantMend;
      state.mendRun = null;
      state.firstMend = false;
      state.dirty = true;
    }
  }
  const delta = state.pull - before;
  if (delta || state.dynamic) {
    state.art.place(state.prediction, state.result, state.pull, seamX(design.box, state.mend), dip, state.record);
    state.dynamic = false;
  }
  if (state.record !== null) {
    if (state.dirty || state.now - state.countAt > 0.24) {
      state.sewShown = state.art.visible;
      state.countAt = state.now;
      state.dirty = true;
    }
  } else if (state.now - state.countAt > 0.4 && state.view === "home") {
    const description = [state.gaps.length, state.sewn, state.pull === 1, state.mend === 1].join("|");
    if (state.counted !== description) {
      state.counted = description;
      state.dirty = true;
    }
    state.countAt = state.now;
  }
  return delta;
}
