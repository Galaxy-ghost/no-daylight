import type { Design } from "../design/design.ts";
import { readDst, writeDst } from "./dst.ts";
import { readExp, writeExp } from "./exp.ts";
import { isJef, readJef, writeJef } from "./jef.ts";
import { readPes, writePes } from "./pes.ts";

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

const readers = { dst: readDst, exp: readExp, jef: readJef, pes: readPes };
const writers = { dst: writeDst, exp: writeExp, jef: writeJef, pes: writePes };

/** The format a file name ends in, if it is one of ours. */
export function extension(name: string): Format | undefined {
  const ext = name.split(".").pop()?.toLowerCase();
  return ext === "exp" || ext === "dst" || ext === "pes" || ext === "jef" ? ext : undefined;
}

function identify(bytes: Uint8Array, name: string): Format {
  const signature = new TextDecoder().decode(bytes.subarray(0, 8));
  if (signature.startsWith("#PES") || signature.startsWith("#PEC")) return "pes";
  if (signature.startsWith("LA:")) return "dst";
  if (isJef(bytes)) return "jef";
  // Raw EXP has no magic or length field. Never guess it from arbitrary byte pairs.
  const ext = extension(name);
  if (ext) return ext;
  throw new OpenError("unknown-format");
}

/** Reads a machine file. The bytes decide the format where they can; the file name decides the rest. */
export function openFile(bytes: Uint8Array, fileName: string): OpenedFile {
  if (!bytes.length) throw new OpenError("empty");
  const format = identify(bytes, fileName);
  const design = readers[format](bytes, fileName.replace(/\.[^.]*$/, ""));
  return { format, design };
}

/** Writes a machine file that a machine can sew. */
export function writeFile(design: Design, format: Format): Uint8Array {
  return writers[format](design);
}
