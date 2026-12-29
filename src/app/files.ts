import { type Cloth, cloths, swatch } from "../cloth/index.ts";
import { extension, OpenError, openFile, writeFile } from "../formats/index.ts";
import { moth } from "../samples/moth.ts";
import { type Point, Viewport } from "../stage/camera.ts";
import { Embroidery } from "../stage/geometry.ts";
import { endDive, labelDive, liftOut } from "./depth.ts";
import MatchWorker from "./match.worker.ts?worker&inline";
import { compare, go, pullTo } from "./movement.ts";
import { calm, dyeFor, element, latestSource, mending, type Request, type Source, type State } from "./state.ts";

const { twill, jersey, fleece, tearaway } = cloths;
const fabrics = [twill, jersey, fleece, tearaway];
function matchFabric(base: Cloth, firstClosed: number) {
  return new Promise<Cloth>((resolve, reject) => {
    const worker = new MatchWorker();
    worker.onmessage = ({ data }: MessageEvent<Cloth | null>) => {
      worker.terminate();
      if (data) resolve(data);
      else reject(new Error("swatch"));
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error("swatch"));
    };
    worker.postMessage({ base, firstClosed });
  });
}
export async function sample(): Promise<Source> {
  const data = await (await fetch(moth.url)).arrayBuffer();
  const file = openFile(new Uint8Array(data), moth.fileName);
  file.design.threads = moth.threads;
  return { ...file, name: moth.fileName };
}
export function notify(state: State, message: string) {
  state.note = message;
  state.clearAt = state.now + 4;
  state.dirty = true;
  element("notice").textContent = message;
}
export function readMatch(cloth: number) {
  try {
    const choice = Number(localStorage.getItem(`needle-${cloth}`));
    if (Number.isInteger(choice) && choice >= 1 && choice <= 8) return choice;
  } catch {}
  return null;
}
function remember(state: State, match: number | null) {
  try {
    const key = `needle-${state.cloth}`;
    if (match === null) localStorage.removeItem(key);
    else localStorage.setItem(key, String(match));
  } catch {
    notify(state, state.text.storage);
  }
}
export async function predict(state: State, source: Source, cloth: number, origin: Point, match: number | null) {
  const job: Request = { kind: "predict", source, cloth, match, share: 0 };
  state.pending = job;
  state.dirty = true;
  try {
    const fabric =
      state.cloth === cloth && state.fabric && state.match === match
        ? state.fabric
        : match === null
          ? fabrics[cloth]
          : await matchFabric(fabrics[cloth], match - 1);
    if (job !== state.pending) return;
    const prediction = await state.loom.predict(source.design, fabric, 24, (share) => {
      job.share = share;
    });
    if (job !== state.pending) return;
    prediction.gaps.sort((a, b) => b.width - a.width);
    const initial = !state.prediction;
    const newFile = state.source !== source;
    if (state.depth) endDive(state);
    if (newFile) {
      const art = new Embroidery(state.graphics, source.design);
      state.art.dispose();
      state.art = art;
      state.source = source;
      state.viewport = new Viewport(state.design);
      state.dyes = dyeFor(source);
      state.rope.ready = false;
      state.sampler.clear("home", state.now);
      state.patches = [];
    }
    const { home, width, height } = state.viewport;
    state.dip =
      !newFile && state.prediction && !calm.matches
        ? {
            origin,
            radius: 0,
            extent: Math.hypot(width, height) / home.scale + 18,
            from: state.cloth,
            previous: state.prediction,
          }
        : null;
    state.cloth = cloth;
    state.fabric = fabric;
    if (match !== readMatch(cloth)) remember(state, match);
    state.match = match;
    state.prediction = prediction;
    state.result = null;
    state.stuck = false;
    state.pending = null;
    state.art.illuminate(prediction, null);
    state.seamY = null;
    state.needlePoint = null;
    state.finishAt = 0;
    state.mend = state.wantMend = 0;
    state.firstMend = false;
    state.mendRun = null;
    state.tour = [];
    state.gap = -1;
    state.record = null;
    state.playing = false;
    state.dynamic = state.dirty = true;
    if (!initial || newFile) go(state, "home", newFile || state.view === "home");
    if (initial && !newFile && !state.armed && !calm.matches) state.waitingSince = state.now;
    else if (newFile) {
      state.pull = 0;
      pullTo(state, 1, 3);
    } else if (!initial || calm.matches) pullTo(state, 1, 2.4);
  } catch {
    if (job === state.pending) {
      state.pending = null;
      notify(state, state.text.error);
    }
  }
}
export function matchMachine(state: State, answer: number | null) {
  go(state, "home", false);
  void predict(state, latestSource(state), state.cloth, [state.viewport.home.x, state.viewport.home.y], answer);
}
export function takeDropped(state: State, files: FileList) {
  const file = [...files].find(({ name }) => extension(name)) ?? files[0];
  if (file) void takeFile(state, file);
}
export async function takeFile(state: State, file: File) {
  state.armed = true;
  const reading = ++state.reading;
  try {
    const source = { ...openFile(new Uint8Array(await file.arrayBuffer()), file.name), name: file.name };
    if (state.reading !== reading) return;
    // A cloth picked a moment ago may still be on its way.
    const { cloth, match } = state.pending?.kind === "predict" ? state.pending : state;
    await predict(state, source, cloth, [0, 0], match);
  } catch (error) {
    if (reading !== state.reading) return;
    notify(
      state,
      error instanceof OpenError && error.reason === "empty"
        ? state.text.empty
        : error instanceof OpenError && error.reason === "damaged"
          ? state.text.damaged
          : state.text.cannot,
    );
  }
}
export async function mend(state: State) {
  if (!state.prediction || !state.fabric || state.result || state.stuck || state.pending) return;
  const job: Request = { kind: "mend", share: 0 };
  state.pending = job;
  if (state.depth) labelDive(state);
  state.armed = true;
  state.dirty = true;
  try {
    const result = await state.loom.mend(state.source.design, state.fabric, 0, (share) => {
      const shown = mending(state);
      job.share = share;
      if (state.pending !== job || mending(state) === shown) return;
      state.dirty = true;
      if (state.depth) labelDive(state);
    });
    if (state.pending !== job) return;
    state.pending = null;
    if (!result.moved) {
      state.stuck = state.dirty = true;
      liftOut(state, false);
      return;
    }
    result.after.gaps.sort((a, b) => b.width - a.width);
    state.result = result;
    state.art.illuminate(state.prediction, result);
    state.dip = null;
    if (state.depth) liftOut(state, true);
    else if (state.view !== "sew") compare(state, 1, true);
    state.dirty = true;
  } catch {
    if (state.pending === job) {
      state.pending = null;
      notify(state, state.text.error);
    }
    if (state.depth) labelDive(state);
  }
}
export function save(state: State, patches: boolean) {
  const { result, source } = state;
  if (!result && !patches) return;
  try {
    const bytes = patches
      ? writeFile(swatch(), source.format)
      : writeFile({ ...source.design, x: result!.x, y: result!.y }, source.format);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/octet-stream" }));
    link.download = `${patches ? "no-daylight-swatch" : `${source.name.replace(/\.[^.]*$/, "")}-no-daylight`}.${source.format}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 4000);
    notify(state, state.text.saved);
  } catch {
    notify(state, state.text.saveError);
  }
}
export function working(state: State) {
  return state.pending?.kind === "predict" ? state.text.work : state.text.mending;
}
