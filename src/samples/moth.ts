import type { Thread } from "../design/design.ts";
import url from "./moth.dst?url";

/** The sample file, and the thread colours a DST file has no room for. */
export const moth: { url: string; fileName: string; threads: Thread[] } = {
  url,
  fileName: "moth.dst",
  threads: ["#1d2a4d", "#c8502b", "#f0b84a", "#6f8f7a", "#11131f", "#f3e6c8", "#11131f"].map((hex) => ({
    hex,
    name: "",
  })),
};
