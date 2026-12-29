import { type Design, Move, type Thread } from "../design/design.ts";
import { palette } from "./palette.ts";
import { bounds, check, deltas, labelField, records } from "./records.ts";

const decoder = new TextDecoder();
const utf16 = new TextDecoder("utf-16le");

function colour(bytes: Uint8Array, i: number) {
  const rgb = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
  return `#${rgb.toString(16).padStart(6, "0")}`;
}

function isUnicode(data: Uint8Array, i: number) {
  return data[i] === 0xff && data[i + 1] === 0xfe && data[i + 2] === 0xff;
}

// Only parse bytes before the PEC pointer. An unknown editor header must
// leave the machine stream and its palette available.
function metadata(header: Uint8Array, version: number) {
  let pos = 16;
  function string() {
    const wide = isUnicode(header, pos);
    if (wide) pos += 3;
    if (pos >= header.length) return "";
    const length = header[pos++] * (wide ? 2 : 1);
    const start = pos;
    pos += length;
    return (wide ? utf16 : decoder).decode(header.subarray(start, pos));
  }
  function word() {
    const start = pos;
    pos += 2;
    return header[start] | (header[start + 1] << 8);
  }
  const label = version >= 40 && pos < header.length ? string().trim() : "";
  const threads: Thread[] = [];
  if (version < 50) return { label, threads };
  for (let n = 0; n < 4; n++) string();
  const afterStrings = pos;
  if (version >= 90) {
    pos += 14;
    string(); // hoop
    pos += version === 90 ? 30 : 38;
  } else pos += version < 60 ? 24 : version < 80 ? 36 : 38;
  string(); // background image
  pos += version < 80 ? 24 : version < 90 ? 26 : 34;

  // PE-DESIGN 11 and embedded patterns have variable-length page data.
  // Locate the Unicode table by its first MFC string and require it to
  // finish exactly at the object list. See OpenStitch FILE_FORMATS.md.
  const variable = version > 100 || word() !== 0 || word() !== 0 || word() !== 0;
  if (variable) {
    pos = afterStrings;
    while (pos < header.length && !isUnicode(header, pos)) pos++;
    if (pos === header.length) return { label, threads };
    pos -= 2;
  }
  const count = word();
  if (pos + 12 * count > header.length) return { label, threads };
  for (let n = 0; n < count; n++) {
    string(); // catalog number
    const hex = colour(header, pos);
    pos += 8;
    const name = string();
    string(); // brand
    string(); // chart
    if (pos > header.length) return { label, threads: [] };
    threads.push({ hex, name });
  }
  if (variable) {
    word(); // object count
    if (word() !== 0xffff || word() !== 0) return { label, threads: [] };
  }
  return { label, threads };
}

function blockThreads(indices: Uint8Array, threads: Thread[], version: number, trailer: Uint8Array) {
  // V11's per-block RGB list disambiguates unused object colours and
  // special appliqué entries. Require the duplicate palette to agree.
  const rgb = 128 + 144 * indices.length;
  if (
    version >= 110 &&
    trailer.length >= rgb + 3 * indices.length &&
    trailer[0] === indices.length - 1 &&
    indices.every((index, i) => index === trailer[i + 1])
  ) {
    const byColour = new Map(threads.map((t) => [t.hex, t]));
    return Array.from(indices, (_, i) => {
      const hex = colour(trailer, rgb + i * 3);
      return byColour.get(hex) ?? { hex, name: "" };
    });
  }
  if (threads.length === indices.length || (threads.length > indices.length && version < 110))
    return threads.slice(0, indices.length);
  // Some headers list each distinct PEC index just once. Newer editors
  // can also include unused colours and store the PEC index as the name.
  const mapped = new Map<number, Thread>();
  return Array.from(indices, (byte) => {
    const index = byte % chart.length;
    const named = version >= 110 ? threads.find((t) => t.name === String(index)) : undefined;
    const match = mapped.get(index) ?? named ?? threads[mapped.size] ?? chart[index];
    mapped.set(index, match);
    return match;
  });
}

export function readPes(bytes: Uint8Array, name: string): Design {
  const signature = decoder.decode(bytes.subarray(0, 8));
  check(bytes.length >= 12 && /^#(PES|PEC)\d{4}$/.test(signature));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const standalone = signature.startsWith("#PEC");
  const pec = standalone ? 8 : view.getUint32(8, true);
  const block = pec + 512;
  check(pec >= (standalone ? 8 : 12) && block + 16 < bytes.length);
  const version = standalone ? 1 : Number(signature.slice(4));
  const header = metadata(bytes.subarray(0, pec), version);
  const label =
    header.label ||
    decoder
      .decode(bytes.subarray(pec + 3, pec + 19))
      .replaceAll("\0", "")
      .trim() ||
    name;
  const count = bytes[pec + 48] + 1;
  const end = block + (view.getUint32(block + 2, true) & 0xffffff);
  check(end <= bytes.length);
  const images = bytes[pec + 34] * bytes[pec + 35] * (1 + count);
  const threads = blockThreads(
    bytes.subarray(pec + 49, pec + 49 + count),
    header.threads,
    version,
    bytes.subarray(end + images),
  );
  const result = records();
  let pos = block + 16;
  let flags = 0;
  function axis() {
    check(pos < end);
    const b = bytes[pos++];
    if (!(b & 0x80)) return (b << 25) >> 25;
    check(pos < end);
    flags |= b;
    return (((b << 8) | bytes[pos++]) << 20) >> 20;
  }
  while (pos < end) {
    if (bytes[pos] === 0xff && (pos + 1 === end || bytes[pos + 1] === 0)) {
      return result.finish(label, threads);
    }
    if (bytes[pos] === 0xfe && bytes[pos + 1] === 0xb0) {
      pos += 3;
      result.add(Move.Colour, 0, 0);
      continue;
    }
    flags = 0;
    const dx = axis(),
      dy = axis();
    if (flags & 0x10) result.add(Move.Jump, dx, dy);
    else if (flags & 0x20) {
      result.add(Move.Trim, 0, 0);
      if (dx || dy) result.add(Move.Jump, dx, dy);
    } else result.add(Move.Sew, dx, dy);
  }
  check(false);
}

function pecStitches(design: Design) {
  const data: number[] = [];
  function axis(value: number, flag: number) {
    if (!flag && value >= -64 && value <= 63) data.push(value & 127);
    else data.push(0x80 | flag | ((value >> 8) & 15), value);
  }
  let colour = 0,
    trim = false;
  for (const { kind, dx, dy } of deltas(design, { positiveX: 2047, positiveY: 2047, negative: 2048 })) {
    if (trim && kind !== Move.Jump) data.push(0xa0, 0, 0xa0, 0);
    if (kind === Move.Colour) data.push(0xfe, 0xb0, colour++ % 2 ? 1 : 2);
    if (kind === Move.Sew || kind === Move.Jump) {
      const flag = kind === Move.Sew ? 0 : trim ? 0x20 : 0x10;
      axis(dx, flag);
      axis(dy, flag);
    }
    trim = kind === Move.Trim;
  }
  if (trim) data.push(0xa0, 0, 0xa0, 0);
  data.push(0xff);
  return data;
}

function thumbnails(design: Design, box: ReturnType<typeof bounds>) {
  const size = 6 * 38;
  const images = new Uint8Array(size * (1 + design.threads.length));
  const scale = Math.min(39 / Math.max(1, box.width), 29 / Math.max(1, box.height));
  const cx = (box.left + box.right) / 2,
    cy = (box.top + box.bottom) / 2;
  let block = 1;
  for (let i = 0; i < design.move.length; i++) {
    if (design.move[i] === Move.Colour) block++;
    if (design.move[i] !== Move.Sew) continue;
    const x = Math.round(23.5 + (Math.round(design.x[i] * 10) - cx) * scale);
    const y = Math.round(18.5 + (Math.round(design.y[i] * 10) - cy) * scale);
    const byte = 6 * y + (x >> 3),
      bit = 1 << (x & 7);
    images[byte] |= bit;
    images[block * size + byte] |= bit;
  }
  return images;
}

// The v1 editor object uses coordinates relative to the lower left, placed
// on a 200 mm page. Its transform never changes the PEC machine origin.
function pesHeader(design: Design, colours: number[], box: ReturnType<typeof bounds>) {
  const data: number[] = [];
  function word(n: number) {
    data.push(n, n >> 8);
  }
  function text(s: string) {
    data.push(...new TextEncoder().encode(s));
  }
  text("#PES0001");
  word(0);
  word(0);
  word(1);
  word(1);
  word(1);
  word(0xffff);
  word(0);
  word(7);
  text("CEmbOne");
  const transform = data.length + 16;
  data.push(...new Uint8Array(40));
  word(1);
  word(0);
  word(0);
  word(box.width);
  word(box.height);
  data.push(...new Uint8Array(8));
  const countOffset = data.length;
  word(0);
  word(0xffff);
  word(0);
  word(7);
  text("CSewSeg");
  let section = 0,
    block = 0,
    x = 0,
    y = 0;
  const log: number[] = [];
  for (let i = 0; i < design.move.length; ) {
    const kind = design.move[i];
    if (kind === Move.Trim || kind === Move.Colour) {
      if (kind === Move.Colour) block++;
      i++;
      continue;
    }
    let end = i + 1;
    while (end < design.move.length && design.move[end] === kind && end - i < 65535) end++;
    if (section) word(0x8003);
    if (log.at(-1) !== colours[block]) log.push(section, colours[block]);
    section++;
    word(kind);
    word(colours[block]);
    if (kind === Move.Jump) {
      word(2);
      word(x - box.left);
      word(y - box.bottom);
      i = end - 1;
    } else word(end - i);
    for (; i < end; i++) {
      x = Math.round(design.x[i] * 10);
      y = Math.round(design.y[i] * 10);
      word(x - box.left);
      word(y - box.bottom);
    }
  }
  word(log.length / 2);
  for (const n of log) word(n);
  word(0);
  word(0);
  check(section <= 65535 && box.width <= 32767 && box.height <= 32767);
  const bytes = Uint8Array.from(data);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, bytes.length, true);
  view.setUint16(countOffset, section, true);
  [1, 0, 0, 1, 1000 - box.width / 2, 1000 + box.height / 2].forEach((value, i) => {
    view.setFloat32(transform + i * 4, value, true);
  });
  return bytes;
}

export function writePes(design: Design) {
  const box = bounds(design);
  const colours = palette(design.threads, chart);
  check(colours.length <= 255);
  const header = pesHeader(design, colours, box);
  const stitches = pecStitches(design);
  const length = 16 + stitches.length;
  check(length <= 0xffffff);
  const icons = thumbnails(design, box);
  const pec = header.length,
    block = pec + 512;
  const bytes = new Uint8Array(block + length + icons.length);
  bytes.set(header);
  bytes.fill(32, pec, block);
  bytes.set(new TextEncoder().encode(labelField(design.label)), pec);
  bytes.set([0xff, 0, 6, 38], pec + 32);
  bytes[pec + 48] = colours.length - 1;
  bytes.set(colours, pec + 49);
  bytes.set(
    [
      0,
      0,
      length,
      length >> 8,
      length >> 16,
      0x31,
      0xff,
      0xf0,
      box.width,
      box.width >> 8,
      box.height,
      box.height >> 8,
      0xe0,
      1,
      0xb0,
      1,
    ],
    block,
  );
  bytes.set(stitches, block + 16);
  bytes.set(icons, block + length);
  return bytes;
}

// Thread chart from pyembroidery EmbThreadPec (EmbroidePy, MIT).
const chart: Thread[] = [
  { hex: "#000000", name: "" },
  { hex: "#0e1f7c", name: "Prussian Blue" },
  { hex: "#0a55a3", name: "Blue" },
  { hex: "#008777", name: "Teal Green" },
  { hex: "#4b6baf", name: "Cornflower Blue" },
  { hex: "#ed171f", name: "Red" },
  { hex: "#d15c00", name: "Reddish Brown" },
  { hex: "#913697", name: "Magenta" },
  { hex: "#e49acb", name: "Light Lilac" },
  { hex: "#915fac", name: "Lilac" },
  { hex: "#9ed67d", name: "Mint Green" },
  { hex: "#e8a900", name: "Deep Gold" },
  { hex: "#feba35", name: "Orange" },
  { hex: "#ffff00", name: "Yellow" },
  { hex: "#70bc1f", name: "Lime Green" },
  { hex: "#ba9800", name: "Brass" },
  { hex: "#a8a8a8", name: "Silver" },
  { hex: "#7d6f00", name: "Russet Brown" },
  { hex: "#ffffb3", name: "Cream Brown" },
  { hex: "#4f5556", name: "Pewter" },
  { hex: "#000000", name: "Black" },
  { hex: "#0b3d91", name: "Ultramarine" },
  { hex: "#770176", name: "Royal Purple" },
  { hex: "#293133", name: "Dark Gray" },
  { hex: "#2a1301", name: "Dark Brown" },
  { hex: "#f64a8a", name: "Deep Rose" },
  { hex: "#b27624", name: "Light Brown" },
  { hex: "#fcbbc5", name: "Salmon Pink" },
  { hex: "#fe370f", name: "Vermilion" },
  { hex: "#f0f0f0", name: "White" },
  { hex: "#6a1c8a", name: "Violet" },
  { hex: "#a8ddc4", name: "Seacrest" },
  { hex: "#2584bb", name: "Sky Blue" },
  { hex: "#feb343", name: "Pumpkin" },
  { hex: "#fff36b", name: "Cream Yellow" },
  { hex: "#d0a660", name: "Khaki" },
  { hex: "#d15400", name: "Clay Brown" },
  { hex: "#66ba49", name: "Leaf Green" },
  { hex: "#134a46", name: "Peacock Blue" },
  { hex: "#878787", name: "Gray" },
  { hex: "#d8ccc6", name: "Warm Gray" },
  { hex: "#435607", name: "Dark Olive" },
  { hex: "#fdd9de", name: "Flesh Pink" },
  { hex: "#f993bc", name: "Pink" },
  { hex: "#003822", name: "Deep Green" },
  { hex: "#b2afd4", name: "Lavender" },
  { hex: "#686ab0", name: "Wisteria Violet" },
  { hex: "#efe3b9", name: "Beige" },
  { hex: "#f73866", name: "Carmine" },
  { hex: "#b54b64", name: "Amber Red" },
  { hex: "#132b1a", name: "Olive Green" },
  { hex: "#c70156", name: "Dark Fuchsia" },
  { hex: "#fe9e32", name: "Tangerine" },
  { hex: "#a8deeb", name: "Light Blue" },
  { hex: "#00673e", name: "Emerald Green" },
  { hex: "#4e2990", name: "Purple" },
  { hex: "#2f7e20", name: "Moss Green" },
  { hex: "#ffcccc", name: "Flesh Pink" },
  { hex: "#ffd911", name: "Harvest Gold" },
  { hex: "#095ba6", name: "Electric Blue" },
  { hex: "#f0f970", name: "Lemon Yellow" },
  { hex: "#e3f35b", name: "Fresh Green" },
  { hex: "#ff9900", name: "Orange" },
  { hex: "#fff08d", name: "Cream Yellow" },
  { hex: "#ffc8c8", name: "Applique" },
];
