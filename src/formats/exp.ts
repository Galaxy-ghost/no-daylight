import { type Design, Move } from "../design/design.ts";
import { byteLimits, check, deltas, maxRecords, records, signedByte } from "./records.ts";

export function readExp(bytes: Uint8Array, label: string): Design {
  check(bytes.length % 2 === 0 && bytes.length <= 4 * maxRecords);
  const result = records();
  for (let i = 0; i < bytes.length; i += 2) {
    let command = 0;
    if (bytes[i] === 0x80) {
      command = bytes[i + 1];
      i += 2;
      check(i + 1 < bytes.length && [1, 2, 4, 0x80].includes(command));
    }
    const dx = signedByte(bytes[i]),
      dy = -signedByte(bytes[i + 1]);
    if (command === 0x80) result.add(Move.Trim, 0, 0);
    else if (command === 1) {
      result.add(Move.Colour, 0, 0);
      if (dx || dy) result.add(Move.Jump, dx, dy);
    } else result.add(command === 4 ? Move.Jump : Move.Sew, dx, dy);
  }
  return result.finish(label, null);
}

export function writeExp(design: Design) {
  const bytes: number[] = [];
  for (const { kind, dx, dy } of deltas(design, byteLimits)) {
    if (kind === Move.Trim) bytes.push(0x80, 0x80, 7, 0);
    else {
      if (kind === Move.Jump) bytes.push(0x80, 4);
      if (kind === Move.Colour) bytes.push(0x80, 1);
      bytes.push(dx, -dy);
    }
  }
  return Uint8Array.from(bytes);
}
