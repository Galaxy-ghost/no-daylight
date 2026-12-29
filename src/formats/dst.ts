import { type Design, Move } from "../design/design.ts";
import { bounds, check, deltas, labelField, records } from "./records.ts";

// Balanced ternary, least significant trit first. Each pair is + / -,
// with the Y masks reversed for screen coordinates. Reference: pyembroidery (MIT).
const xBits = [1, 0x100, 4, 0x400, 0x40000];
const yBits = [0x40, 0x4000, 0x10, 0x1000, 0x100000];

function decode(word: number, masks: number[]) {
  let value = 0,
    weight = 1;
  for (const mask of masks) {
    if (word & mask) value += weight;
    if (word & (mask << 1)) value -= weight;
    weight *= 3;
  }
  return value;
}

function encode(value: number, masks: number[]) {
  let word = 0;
  for (const mask of masks) {
    const quotient = Math.round(value / 3);
    const digit = value - 3 * quotient;
    if (digit !== 0) word |= digit === 1 ? mask : mask << 1;
    value = quotient;
  }
  return word;
}

function move(bytes: Uint8Array, i: number) {
  const word = bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16);
  return { dx: decode(word, xBits), dy: decode(word, yBits) };
}

export function readDst(bytes: Uint8Array, name: string): Design {
  const header = new TextDecoder().decode(bytes.subarray(0, 512));
  check(header.startsWith("LA:") || header.includes("ST:"));
  const label = header.match(/^LA:([^\r\n\0]*)/)?.[1].trim() || name;
  const result = records();
  for (let i = 512; i + 2 < bytes.length; i += 3) {
    const control = bytes[i + 2];
    if ((control & 0xf3) === 0xf3) return result.finish(label, null);
    check((control & 3) === 3 && (control & 0xc0) !== 0x40);
    const { dx, dy } = move(bytes, i);
    if ((control & 0xc0) === 0xc0) {
      if (dx || dy) result.add(Move.Jump, dx, dy);
      result.add(Move.Colour, 0, 0);
    } else if (control & 0x80) {
      // Three jumps returning to the same spot signal a cut. Travelling
      // three records can also just mean the destination was far away.
      if ((bytes[i + 5] & 0xc3) === 0x83 && (bytes[i + 8] & 0xc3) === 0x83) {
        const b = move(bytes, i + 3),
          c = move(bytes, i + 6);
        if (dx + b.dx + c.dx === 0 && dy + b.dy + c.dy === 0) {
          result.add(Move.Trim, 0, 0);
          i += 6;
          continue;
        }
      }
      result.add(Move.Jump, dx, dy);
    } else result.add(Move.Sew, dx, dy);
  }
  check(false);
}

export function writeDst(design: Design) {
  const data: number[] = [];
  function put(dx: number, dy: number, flag: number) {
    const word = encode(dx, xBits) | encode(dy, yBits);
    data.push(word, word >> 8, (word >> 16) | flag);
  }
  for (const { kind, dx, dy } of deltas(design, { positiveX: 121, positiveY: 121, negative: 121 })) {
    if (kind === Move.Trim) {
      put(2, 2, 0x83);
      put(-4, -4, 0x83);
      put(2, 2, 0x83);
    } else put(dx, dy, kind === Move.Sew ? 3 : kind === Move.Jump ? 0x83 : 0xc3);
  }
  const { left, right, top, bottom, x, y } = bounds(design);
  const field = (value: number, width: number) => String(value).padStart(width);
  const signed = (value: number) => (value < 0 ? "-" : "+") + field(Math.abs(value), 5);
  const header =
    labelField(design.label) +
    `ST:${field(data.length / 3, 7)}\rCO:${field(design.threads.length - 1, 3)}\r` +
    `+X:${field(Math.max(0, right), 5)}\r-X:${field(Math.max(0, -left), 5)}\r` +
    `+Y:${field(Math.max(0, -top), 5)}\r-Y:${field(Math.max(0, bottom), 5)}\r` +
    `AX:${signed(x)}\rAY:${signed(-y)}\rMX:+    0\rMY:+    0\rPD:******\r\x1a`;
  const bytes = new Uint8Array(512 + data.length + 3);
  bytes.set(new TextEncoder().encode(header.padEnd(512)));
  bytes.set(data, 512);
  bytes[bytes.length - 1] = 0xf3;
  return bytes;
}
