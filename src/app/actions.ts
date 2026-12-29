import { clamp } from "../stage/camera.ts";
import { descend, liftOut } from "./depth.ts";
import { matchMachine, mend, predict, readMatch, save, takeDropped, takeFile } from "./files.ts";
import { compare, go, playback, pullTo, scrub, toGap } from "./movement.ts";
import { calm, element, input, latestSource, type State } from "./state.ts";
export function actions(state: State, signal: AbortSignal) {
  const { sheet } = state;
  const hot = (id: string) => {
    if (state.hot !== id) {
      state.hot = id;
      state.dirty = true;
    }
  };
  function on(id: string, fn: () => void) {
    const button = element(id);
    button.addEventListener(
      "click",
      () => {
        if (id !== "lang") state.armed = true;
        fn();
      },
      { signal },
    );
    button.addEventListener(
      "pointerdown",
      () => {
        if (calm.matches) return;
        const { left, top, width, height } = button.getBoundingClientRect();
        const x = left + width / 2,
          y = top + height / 2,
          r = Math.max(40, width * 0.45);
        sheet.press(x, y, r, -11);
        sheet.pinch(x, y, r, 0.05);
      },
      { signal },
    );
    button.addEventListener(
      "pointerenter",
      (e) => {
        if (e.pointerType === "mouse") hot(id);
      },
      { signal },
    );
    button.addEventListener("pointerleave", () => hot(""), { signal });
    button.addEventListener(
      "focus",
      () => {
        if (button.matches(":focus-visible")) hot(id);
      },
      { signal },
    );
    button.addEventListener("blur", () => hot(""), { signal });
  }
  on("see", () =>
    toGap(
      state,
      Math.max(0, (state.mend === 1 ? state.result?.after : state.prediction)?.gaps.indexOf(state.gaps[0]) ?? 0),
    ),
  );
  on("mend", () => void mend(state));
  on("save", () => save(state, false));
  on("before", () => compare(state, 0, false));
  on("after", () => compare(state, 1, false));
  on("compare", () => compare(state, state.wantMend > 0.5 ? 0 : 1, false));
  on("open", () => input("file").click());
  on("watch", () => playback(state, true));
  on("match", () => go(state, "match", false));
  on("lang", () => {
    state.lang = state.lang === "en" ? "zh" : "en";
    state.dirty = true;
  });
  on("toscreen", () => pullTo(state, 0, 1.6));
  on("tocloth", () => pullTo(state, 1, 2.2));
  on("prev", () => toGap(state, state.gap - 1));
  on("next", () => toGap(state, state.gap + 1));
  on("whole", () => go(state, "home", false));
  on("down", () => descend(state));
  on("up", () => liftOut(state, false));
  on("closeGap", () => void mend(state));
  on("swatch", () => save(state, true));
  on("back", () => go(state, "home", false));
  for (let choice = 1; choice <= 8; choice++) on(`patch${choice}`, () => matchMachine(state, choice));
  on("forget", () => matchMachine(state, null));
  on("pause", () => {
    state.playing = !state.playing;
    state.finishAt = 0;
    if (state.playing && state.record === state.design.move.length) state.record = 0;
    state.dirty = true;
  });
  on("stop", () => playback(state, false));
  const picker = input("file");
  picker.addEventListener(
    "change",
    () => {
      if (picker.files?.[0]) void takeFile(state, picker.files[0]);
      picker.value = "";
    },
    { signal },
  );
  state.dyes.forEach((_, index) => {
    input(`c${index}`).addEventListener(
      "change",
      () => {
        state.armed = true;
        const { left, top, width, height } = element(`lc${index}`).getBoundingClientRect();
        const origin = state.viewport.world(left + width / 2, top + height / 2, state.viewport.home);
        void predict(state, latestSource(state), index, origin, readMatch(index));
      },
      { signal },
    );
  });
  input("pull").addEventListener(
    "input",
    () => {
      state.armed = true;
      const value = input("pull").valueAsNumber / 100;
      if (state.view === "sew") scrub(state, value);
      else pullTo(state, value, 0);
    },
    { signal },
  );
  input("seam").addEventListener(
    "input",
    () => {
      state.mendRun = null;
      state.mend = state.wantMend = input("seam").valueAsNumber / 100;
      state.dynamic = state.dirty = true;
    },
    { signal },
  );
  window.addEventListener(
    "keydown",
    (e) => {
      if (state.depth) {
        if (e.key === "Escape") liftOut(state, false);
        const look = state.depth.look;
        if (e.key.startsWith("Arrow")) {
          const delta = e.key === "ArrowRight" || e.key === "ArrowUp" ? 0.15 : -0.15;
          const axis = e.key === "ArrowRight" || e.key === "ArrowLeft" ? "x" : "y";
          look[axis] = clamp(look[axis] + delta, -1, 1);
        }
        return;
      }
      if (e.key === "Escape") {
        if (state.view === "sew") playback(state, false);
        else if (state.view !== "home") go(state, "home", false);
      }
      if (state.view === "gap") {
        if (e.key === "ArrowRight") toGap(state, state.gap + 1);
        if (e.key === "ArrowLeft") toGap(state, state.gap - 1);
      }
    },
    { signal },
  );
  window.addEventListener(
    "dragover",
    (e) => {
      e.preventDefault();
      if (!calm.matches) sheet.press(e.clientX, e.clientY, 150, -1.6);
    },
    { signal },
  );
  window.addEventListener(
    "drop",
    (e) => {
      e.preventDefault();
      if (e.dataTransfer) takeDropped(state, e.dataTransfer.files);
    },
    { signal },
  );
}
