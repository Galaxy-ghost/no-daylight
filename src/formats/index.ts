import type { Design } from "../design/design.ts";

/** The machine formats the app opens and saves. */
export type Format = "dst" | "pes" | "exp" | "jef";

export interface OpenedFile {
  format: Format;
  design: Design;
}

/** Why a file could not be opened. The app turns each one into a sentence. */
export type OpenFailure = "unknown-format" | "damaged" | "empty";

export class OpenError extends Error {
  readonly reason: OpenFailure;
  constructor(reason: OpenFailure) {
    super(reason);
    this.reason = reason;
  }
}

/** Reads a machine file. The bytes decide the format where they can; the file name decides the rest. */
export function openFile(_bytes: Uint8Array, _fileName: string): OpenedFile {
  throw new Error("not written yet");
}

/** Writes a machine file that a machine can sew. */
export function writeFile(_design: Design, _format: Format): Uint8Array {
  throw new Error("not written yet");
}
