import type { Mend, Prediction } from "./index.ts";
import type { Job, Reply } from "./loom.ts";
import { mend } from "./mend.ts";
import { predict } from "./predict.ts";

function transfers(result: Prediction | Mend) {
  const prediction = "after" in result ? result.after : result;
  const buffers: Transferable[] = [];
  for (const pair of [prediction, prediction.field, ...prediction.moments])
    buffers.push(pair.dx.buffer, pair.dy.buffer);
  for (const gap of prediction.gaps) buffers.push(gap.cells.buffer);
  if ("after" in result) buffers.push(result.x.buffer, result.y.buffer);
  return buffers;
}

self.onmessage = ({ data }: MessageEvent<Job>) => {
  const { design, cloth, moments, kind } = data;
  const run = kind === "predict" ? predict : mend;
  try {
    const result = run(design, cloth, moments, (progress) => self.postMessage({ progress }));
    self.postMessage({ result } satisfies Reply<Prediction | Mend>, { transfer: transfers(result) });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
