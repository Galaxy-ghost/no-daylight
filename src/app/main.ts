import { openLoom } from "../cloth/index.ts";
import ClothWorker from "../cloth/worker.ts?worker&inline";
import { clamp, Viewport } from "../stage/camera.ts";
import { makeGL } from "../stage/gl.ts";
import { actions } from "./actions.ts";
import { daylight } from "./daylight.ts";
import { drawDepth, prepareDive } from "./depth.ts";
import { predict, readMatch, sample } from "./files.ts";
import { gestures } from "./hand.ts";
import { hardware } from "./hardware.ts";
import { browserHistory } from "./history.ts";
import { layout } from "./layout.ts";
import { advance, go } from "./movement.ts";
import { calm, element, highContrast, State } from "./state.ts";
import { language, WORDS } from "./words.ts";

const canvas = document.querySelector("canvas")!,
  main = document.querySelector("main")!;
const message = element("message");
function stop(text: string) {
  message.hidden = false;
  document.documentElement.lang = language() === "zh" ? "zh-CN" : "en";
  message.textContent = text;
  main.hidden = true;
}
async function start(previous: State | null) {
  const cloth = previous?.cloth ?? 1;
  const text = WORDS[language()];
  const graphics = makeGL(canvas);
  if (!graphics) {
    stop(text.gpu);
    return;
  }
  const state = new State(
    previous?.source ?? (await sample()),
    graphics,
    canvas,
    openLoom(() => new ClothWorker()),
  );
  state.cloth = cloth;
  if (previous) {
    state.lang = previous.lang;
    state.prediction = previous.prediction;
    state.fabric = previous.fabric;
    state.match = previous.match;
    state.result = previous.result;
    state.stuck = previous.stuck;
    state.mend = state.wantMend = previous.result ? previous.wantMend : 0;
    state.pull = state.goal = state.want = previous.want;
    if (state.prediction) state.art.illuminate(state.prediction, state.result);
  }
  previous = null;
  state.sampler.calm = calm.matches;
  const controller = new AbortController(),
    { signal } = controller;
  let lastFrameDrawn = false;
  let last = 0,
    slow = 0,
    ratio = clamp(devicePixelRatio, 1.5, 2);
  function resize() {
    state.renderer.resize(state.sheet, ratio);
    state.viewport = new Viewport(state.design);
    state.rope.ready = false;
    state.patches = [];
    for (const name of ["home", "gap", "match"]) state.sampler.clear(name, state.now);
    const view = state.view,
      focused = document.activeElement as HTMLElement | null;
    state.view = state.record === null ? "home" : "sew";
    layout(state, true);
    if (view === "match" || view === "gap") {
      go(state, view, true);
      layout(state, true);
    }
    // The way through the whole design hides the controls of a closer view for a moment.
    focused?.focus({ preventScroll: true });
  }
  canvas.addEventListener(
    "webglcontextlost",
    (event) => {
      event.preventDefault();
      controller.abort();
      state.pending = null;
      main.inert = false;
      element("depth").hidden = true;
      state.loom.dispose();
      stop(state.text.lost);
      canvas.addEventListener(
        "webglcontextrestored",
        () => {
          void start(state).catch(() => stop(state.text.gpu));
        },
        { once: true },
      );
    },
    { signal },
  );
  window.addEventListener("resize", resize, { signal });
  highContrast.addEventListener("change", resize, { signal });
  calm.addEventListener(
    "change",
    () => {
      state.sampler.calm = calm.matches;
      resize();
    },
    { signal },
  );
  actions(state, signal);
  gestures(state, canvas, signal);
  const keepHistory = browserHistory(state, signal);
  state.renderer.resize(state.sheet, ratio);
  layout(state, false);
  main.hidden = false;
  message.hidden = true;
  if (!state.prediction) void predict(state, state.source, cloth, [0, 0], readMatch(cloth));
  function frame(ms: number) {
    // The context is gone a moment before its event arrives, and a lost one answers every question with null.
    if (signal.aborted || graphics!.gl.isContextLost()) return;
    const elapsed = (ms - last) / 1000,
      dt = last ? clamp(elapsed, 0, 0.05) : 1 / 60;
    last = ms;
    state.now += dt;
    const delta = advance(state, dt);
    keepHistory();
    // The tape stays as it was while the eye is on its way through a gap.
    if (state.dirty && !(state.depth && state.view === "gap")) layout(state, calm.matches);
    if (!state.note && element("notice").textContent) element("notice").textContent = "";
    hardware(state, dt, delta);
    daylight(state, dt);
    if (!drawDepth(state, dt)) state.renderer.draw(state);
    if (!lastFrameDrawn) {
      lastFrameDrawn = true;
      prepareDive(state);
    }
    if (!document.hidden && ratio > 0.8 && elapsed < 0.12) {
      slow = elapsed > 0.024 ? slow + 1 : Math.max(0, slow - 0.34);
      if (slow > 35) {
        slow = 0;
        ratio *= 0.84;
        state.renderer.resize(state.sheet, ratio);
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
void start(null).catch(() => stop(WORDS[language()].gpu));
