import type { Design } from "../design/design.ts";
import { type Cloth, type Loom, type Mend, type Prediction, Superseded } from "./index.ts";

export interface Job {
  kind: "predict" | "mend";
  design: Design;
  cloth: Cloth;
  moments: number;
}
export type Reply<T> = { progress: number } | { result: T } | { error: string };

/** `spawn` starts a worker that runs `worker.ts`. */
export function openLoom(spawn: () => Worker): Loom {
  const active = new Map<Job["kind"], () => void>();
  let disposed = false;
  function run<T extends Prediction | Mend>(
    kind: Job["kind"],
    design: Design,
    cloth: Cloth,
    moments: number,
    progress: (share: number) => void,
  ) {
    active.get(kind)?.();
    if (disposed) return Promise.reject<T>(new Superseded());
    return new Promise<T>((resolve, reject) => {
      const worker = spawn();
      function finish() {
        worker.onmessage = null;
        worker.onerror = null;
        worker.onmessageerror = null;
        worker.terminate();
        active.delete(kind);
      }
      function fail(error: Error) {
        finish();
        reject(error);
      }
      active.set(kind, () => fail(new Superseded()));
      worker.onmessage = ({ data }: MessageEvent<Reply<T>>) => {
        if ("progress" in data) progress(data.progress);
        else if ("error" in data) fail(new Error(data.error));
        else {
          finish();
          resolve(data.result);
        }
      };
      worker.onerror = (e) => fail(new Error(e.message));
      worker.onmessageerror = () => fail(new Error("Unreadable worker response"));
      // Only the copies change ownership. The app keeps the original file for comparison.
      const x = design.x.slice(),
        y = design.y.slice(),
        move = design.move.slice();
      const job: Job = { kind, design: { ...design, x, y, move }, cloth, moments };
      try {
        worker.postMessage(job, [x.buffer, y.buffer, move.buffer]);
      } catch (error) {
        finish();
        reject(error);
      }
    });
  }
  return {
    predict: (...args) => run<Prediction>("predict", ...args),
    mend: (...args) => run<Mend>("mend", ...args),
    dispose() {
      disposed = true;
      for (const cancel of active.values()) cancel();
    },
  };
}
