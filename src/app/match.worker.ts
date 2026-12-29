import { type Cloth, clothFromSwatch } from "../cloth/index.ts";

self.onmessage = ({ data }: MessageEvent<{ base: Cloth; firstClosed: number }>) => {
  try {
    self.postMessage(clothFromSwatch(data.base, data.firstClosed));
  } catch {
    self.postMessage(null);
  }
};
