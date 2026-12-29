import { type Design, Move, type Thread } from "../design/design.ts";
import { palette } from "./palette.ts";
import { bounds, byteLimits, check, deltas, records, signedByte } from "./records.ts";

export function isJef(bytes: Uint8Array) {
  if (bytes.length < 116) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const offset = view.getUint32(0, true),
    colours = view.getUint32(24, true);
  return colours > 0 && offset >= 116 + 4 * colours && (offset === 116 + 8 * colours || view.getUint32(4, true) === 20);
}

export function readJef(bytes: Uint8Array, label: string): Design {
  check(bytes.length >= 116);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const offset = view.getUint32(0, true),
    count = view.getUint32(24, true);
  check(offset >= 116 + 4 * count && offset < bytes.length && count > 0 && count <= 65535);
  const threads: Thread[] = [];
  for (let i = 0; i < count; i++) {
    const index = Math.abs(view.getInt32(116 + 4 * i, true)) % chart.length;
    // Janome uses 0 to pause without changing thread.
    threads.push(index ? chart[index] : (threads[i - 1] ?? chart[1]));
  }
  const result = records();
  let zeros = 0;
  for (let i = offset; i + 1 < bytes.length; i += 2) {
    const a = bytes[i],
      b = bytes[i + 1];
    if (a !== 0x80) {
      result.add(Move.Sew, signedByte(a), -signedByte(b));
      zeros = 0;
      continue;
    }
    if (b === 0x10) return result.finish(label, threads);
    i += 2;
    check(i + 1 < bytes.length && (b === 1 || b === 2));
    const dx = signedByte(bytes[i]),
      dy = -signedByte(bytes[i + 1]);
    if (b === 2 && !dx && !dy) {
      if (++zeros === 3) {
        result.add(Move.Trim, 0, 0);
        zeros = 0;
      }
    } else {
      zeros = 0;
      if (b === 1) result.add(Move.Colour, 0, 0);
      else result.add(Move.Jump, dx, dy);
    }
  }
  check(false);
}

export function writeJef(design: Design) {
  const colours = palette(design.threads, chart);
  const start = 116 + 8 * colours.length;
  const data: number[] = [];
  for (const { kind, dx, dy } of deltas(design, byteLimits)) {
    if (kind === Move.Trim) {
      for (let n = 0; n < 3; n++) data.push(0x80, 2, 0, 0);
    } else {
      if (kind === Move.Jump && dx === 0 && dy === 0) continue;
      if (kind === Move.Colour || kind === Move.Jump) data.push(0x80, kind === Move.Colour ? 1 : 2);
      data.push(dx, -dy);
    }
  }
  data.push(0x80, 0x10);
  const bytes = new Uint8Array(start + data.length);
  const view = new DataView(bytes.buffer);
  const put = (offset: number, value: number) => view.setInt32(offset, value, true);
  put(0, start);
  put(4, 20);
  bytes.set(new TextEncoder().encode(new Date().toISOString().replace(/\D/g, "").slice(0, 14)), 8);
  put(24, colours.length);
  put(28, data.length / 2);
  // The hoop is centred on the point where the needle starts, so each side has its own reach.
  const { left, top, right, bottom } = bounds(design);
  const reach = [-left, -top, right, bottom].map((side) => Math.max(0, side));
  const x = Math.max(reach[0], reach[2]),
    y = Math.max(reach[1], reach[3]);
  const hoops = [
    [250, 250, 1],
    [550, 550, 0],
    [630, 550, 3],
    [700, 1000, 2],
    [1000, 1000, 4],
  ];
  put(32, hoops.find(([w, h]) => x <= w && y <= h)?.[2] ?? 4);
  for (const [i, side] of reach.entries()) put(36 + i * 4, side);
  function margins(offset: number, w: number, h: number) {
    for (const [i, side] of reach.entries()) put(offset + i * 4, x <= w && y <= h ? (i % 2 ? h : w) - side : -1);
  }
  margins(52, 550, 550);
  margins(68, 250, 250);
  margins(84, 700, 1000);
  margins(100, 700, 1000);
  colours.forEach((index, i) => {
    put(116 + i * 4, index);
    put(116 + (colours.length + i) * 4, 13);
  });
  bytes.set(data, start);
  return bytes;
}

// Thread chart from pyembroidery EmbThreadJef (EmbroidePy, MIT).
const chart: Thread[] = [
  { hex: "#000000", name: "" },
  { hex: "#000000", name: "Black" },
  { hex: "#ffffff", name: "White" },
  { hex: "#ffff17", name: "Yellow" },
  { hex: "#ff6600", name: "Orange" },
  { hex: "#2f5933", name: "Olive Green" },
  { hex: "#237336", name: "Green" },
  { hex: "#65c2c8", name: "Sky" },
  { hex: "#ab5a96", name: "Purple" },
  { hex: "#f669a0", name: "Pink" },
  { hex: "#ff0000", name: "Red" },
  { hex: "#b1704e", name: "Brown" },
  { hex: "#0b2f84", name: "Blue" },
  { hex: "#e4c35d", name: "Gold" },
  { hex: "#481a05", name: "Dark Brown" },
  { hex: "#ac9cc7", name: "Pale Violet" },
  { hex: "#fcf294", name: "Pale Yellow" },
  { hex: "#f999b7", name: "Pale Pink" },
  { hex: "#fab381", name: "Peach" },
  { hex: "#c9a480", name: "Beige" },
  { hex: "#970533", name: "Wine Red" },
  { hex: "#a0b8cc", name: "Pale Sky" },
  { hex: "#7fc21c", name: "Yellow Green" },
  { hex: "#e5e5e5", name: "Silver Gray" },
  { hex: "#889b9b", name: "Gray" },
  { hex: "#98d6bd", name: "Pale Aqua" },
  { hex: "#b2e1e3", name: "Baby Blue" },
  { hex: "#368ba0", name: "Powder Blue" },
  { hex: "#4f83ab", name: "Bright Blue" },
  { hex: "#386a91", name: "Slate Blue" },
  { hex: "#071650", name: "Navy Blue" },
  { hex: "#f999a2", name: "Salmon Pink" },
  { hex: "#f9676b", name: "Coral" },
  { hex: "#e3311f", name: "Burnt Orange" },
  { hex: "#e2a188", name: "Cinnamon" },
  { hex: "#b59474", name: "Umber" },
  { hex: "#e4cf99", name: "Blond" },
  { hex: "#ffcb00", name: "Sunflower" },
  { hex: "#e1add4", name: "Orchid Pink" },
  { hex: "#c3007e", name: "Peony Purple" },
  { hex: "#80004b", name: "Burgundy" },
  { hex: "#540571", name: "Royal Purple" },
  { hex: "#b10525", name: "Cardinal Red" },
  { hex: "#cae0c0", name: "Opal Green" },
  { hex: "#899856", name: "Moss Green" },
  { hex: "#5c941a", name: "Meadow Green" },
  { hex: "#003114", name: "Dark Green" },
  { hex: "#5dae94", name: "Aquamarine" },
  { hex: "#4cbf8f", name: "Emerald Green" },
  { hex: "#007772", name: "Peacock Green" },
  { hex: "#595b61", name: "Dark Gray" },
  { hex: "#fffff2", name: "Ivory White" },
  { hex: "#b15818", name: "Hazel" },
  { hex: "#cb8a07", name: "Toast" },
  { hex: "#986c80", name: "Salmon" },
  { hex: "#98692d", name: "Cocoa Brown" },
  { hex: "#4d3419", name: "Sienna" },
  { hex: "#4c330b", name: "Sepia" },
  { hex: "#33200a", name: "Dark Sepia" },
  { hex: "#523a97", name: "Violet Blue" },
  { hex: "#0d217e", name: "Blue Ink" },
  { hex: "#1e77ac", name: "Sola Blue" },
  { hex: "#b2dd53", name: "Green Dust" },
  { hex: "#f33689", name: "Crimson" },
  { hex: "#de649e", name: "Floral Pink" },
  { hex: "#984161", name: "Wine" },
  { hex: "#4c5612", name: "Olive Drab" },
  { hex: "#4c881f", name: "Meadow" },
  { hex: "#e4de79", name: "Mustard" },
  { hex: "#cb8a1a", name: "Yellow Ocher" },
  { hex: "#cba21c", name: "Old Gold" },
  { hex: "#ff9805", name: "Honey Dew" },
  { hex: "#fcb257", name: "Tangerine" },
  { hex: "#ffe505", name: "Canary Yellow" },
  { hex: "#f0331f", name: "Vermilion" },
  { hex: "#1a842d", name: "Bright Green" },
  { hex: "#386cae", name: "Ocean Blue" },
  { hex: "#e3c4b4", name: "Beige Gray" },
  { hex: "#e3ac81", name: "Bamboo" },
];
