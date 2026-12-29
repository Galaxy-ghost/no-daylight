import { liftOut } from "./depth.ts";
import { go, playback } from "./movement.ts";
import type { State } from "./state.ts";

/** One entry stands for everything that is not the whole design, so the system's Back leads there. */
export function browserHistory(state: State, signal: AbortSignal) {
  const onAwayEntry = () => history.state?.away === true;
  let returning = false;
  window.addEventListener(
    "popstate",
    () => {
      if (returning) returning = false;
      else if (!onAwayEntry()) toWholeDesign(state);
    },
    { signal },
  );
  /** Runs every frame, after the view had its chance to change more than once. */
  return function keep() {
    const away = state.view !== "home" && !state.depth?.home;
    if (returning || away === onAwayEntry()) return;
    if (away) history.pushState({ away: true }, "");
    else {
      returning = true;
      history.back();
    }
  };
}
function toWholeDesign(state: State) {
  if (state.depth) {
    state.depth.home = true;
    liftOut(state, false);
  } else if (state.view === "sew") playback(state, false);
  else if (state.view !== "home") go(state, "home", false);
}
