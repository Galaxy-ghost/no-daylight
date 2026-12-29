import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { type Design, Move } from "../../src/design/design.ts";
import { type Format, OpenError, openFile, writeFile } from "../../src/formats/index.ts";

const formats: Format[] = ["dst", "pes", "exp", "jef"];
type Point = [number, number, number];

function design(points: Point[], threads: string[]): Design {
  return {
    label: "Sample",
    x: Float32Array.from(points, (p) => p[0] / 10),
    y: Float32Array.from(points, (p) => p[1] / 10),
    move: Uint8Array.from(points, (p) => p[2]),
    threads: threads.map((hex) => ({ hex, name: "" })),
  };
}
function points(d: Design): Point[] {
  return Array.from(d.move, (m, i) => [Math.round(d.x[i] * 10), Math.round(d.y[i] * 10), m]);
}

const original: Point[] = [
  [-21, 18, Move.Jump],
  [-21, 18, Move.Sew],
  [100, -103, Move.Sew],
  [100, -103, Move.Trim],
  [107, -101, Move.Jump],
  [107, -101, Move.Sew],
  [107, -101, Move.Colour],
  [24, -35, Move.Sew],
  [24, -35, Move.Sew],
  [22, 21, Move.Sew],
];
const colours = ["#000000", "#ffffff"];
const sample = design(original, colours);

test.each(formats)("%s preserves every command, including coincident needle points", (format) => {
  const bytes = writeFile(sample, format);
  const padded = new Uint8Array(bytes.length + 8);
  padded.set(bytes, 3);
  const opened = openFile(padded.subarray(3, 3 + bytes.length), format === "exp" ? "Sample.EXP" : "wrong.exp");
  expect(opened.format).toBe(format);
  expect(points(opened.design)).toEqual(original);
  expect(opened.design.threads).toHaveLength(2);
  if (format === "dst" || format === "exp") {
    expect(opened.design.threads.map((t) => t.name)).toEqual(["", ""]);
    expect(opened.design.threads[0].hex).not.toBe(opened.design.threads[1].hex);
  } else expect(opened.design.threads.map((t) => t.hex)).toEqual(["#000000", format === "pes" ? "#f0f0f0" : "#ffffff"]);
});

test.each(formats)("%s splits travel and sewing and lands on the moved point", (format) => {
  const limit = { dst: 121, pes: 2047, jef: 127, exp: 127 }[format];
  const target = limit * 3 + 1;
  const d = design(
    [
      [target, -target, Move.Jump],
      [0, 1, Move.Sew],
      [3, -1, Move.Sew],
      [3, -1, Move.Trim],
    ],
    ["#000000"],
  );
  const output = points(openFile(writeFile(d, format), `x.${format}`).design);
  let x = 0,
    y = 0;
  for (const [nx, ny] of output) {
    expect(Math.max(Math.abs(nx - x), Math.abs(ny - y))).toBeLessThanOrEqual(limit);
    x = nx;
    y = ny;
  }
  expect(output).toContainEqual([target, -target, Move.Jump]);
  expect(output.slice(-3)).toEqual([
    [0, 1, Move.Sew],
    [3, -1, Move.Sew],
    [3, -1, Move.Trim],
  ]);
});

test("PES v1 contains editor sections, PEC length, composite and one thumbnail per thread", () => {
  const data = writeFile(sample, "pes");
  const view = new DataView(data.buffer);
  const start = view.getUint32(8, true);
  const header = new TextDecoder().decode(data.subarray(0, start));
  expect(header.startsWith("#PES0001")).toBe(true);
  expect(header).toContain("CEmbOne");
  expect(header).toContain("CSewSeg");
  const end = start + 512 + (view.getUint32(start + 514, true) & 0xffffff);
  expect(data[end - 1]).toBe(0xff);
  const size = 6 * 38;
  expect(data.length - end).toBe(3 * size);
  const composite = data.slice(end, end + size),
    first = data.slice(end + size, end + 2 * size),
    second = data.slice(end + 2 * size);
  expect(first.some(Boolean) && second.some(Boolean)).toBe(true);
  expect(composite).toEqual(first.map((b, i) => b | second[i]));
});

test("PES 11 reads Unicode thread names and selects the sewn colours from a larger object list", () => {
  const base = writeFile(sample, "pes");
  const pec = base.slice(new DataView(base.buffer).getUint32(8, true));
  const wide = (s: string) => [255, 254, 255, s.length, ...Buffer.from(s, "utf16le")];
  const entry = (rgb: number[], name: string) => [
    ...wide("12"),
    ...rgb,
    0,
    10,
    0,
    0,
    0,
    ...wide(name),
    ...wide(""),
    ...wide(""),
  ];
  const header = Buffer.from([
    ...Buffer.from("#PES0110"),
    ...new Uint8Array(36),
    3,
    0,
    ...entry([1, 1, 1], "unused"),
    ...entry([1, 2, 3], "紫"),
    ...entry([4, 5, 6], "青"),
    1,
    0,
    255,
    255,
    0,
    0,
    7,
    0,
    ...Buffer.from("CEmbOne"),
  ]);
  header.writeUInt32LE(header.length, 8);
  const trailer = new Uint8Array(128 + 2 * 144 + 6);
  trailer.set(pec.subarray(48, 51));
  trailer.set([1, 2, 3, 4, 5, 6], trailer.length - 6);
  const { design: d } = openFile(Buffer.concat([header, pec, trailer]), "colour.pes");
  expect(points(d)).toEqual(original);
  expect(d.threads).toEqual([
    { hex: "#010203", name: "紫" },
    { hex: "#040506", name: "青" },
  ]);
});

test("a standalone PEC block and a new PES version use the same stitch stream", () => {
  const bytes = writeFile(sample, "pes");
  const start = new DataView(bytes.buffer).getUint32(8, true);
  const raw = Buffer.concat([Buffer.from("#PEC0001"), bytes.subarray(start)]);
  bytes.set(Buffer.from("#PES0999"));
  for (const input of [bytes, raw]) expect(points(openFile(input, "sample.bin").design)).toEqual(original);
});

test("raw EXP uses the file name and keeps motion attached to colour changes", () => {
  const { design: d } = openFile(Uint8Array.of(255, 3, 128, 1, 2, 3, 128, 128, 7, 0, 1, 254), "a.b.exp");
  expect(d.label).toBe("a.b");
  expect(points(d)).toEqual([
    [-1, -3, 0],
    [-1, -3, 3],
    [1, -6, 1],
    [1, -6, 2],
    [2, -4, 0],
  ]);
});

test("reports unknown, empty and damaged input separately", () => {
  expect(() => openFile(new Uint8Array(), "x.exp")).toThrowError(expect.objectContaining({ reason: "empty" }));
  expect(() => openFile(Uint8Array.of(1, 2), "x.txt")).toThrowError(
    expect.objectContaining({ reason: "unknown-format" }),
  );
  expect(() => openFile(Uint8Array.of(128, 4, 1), "x.exp")).toThrowError(
    expect.objectContaining({ reason: "damaged" }),
  );
  expect(() => openFile(Uint8Array.of(128, 4, 1, 2), "x.exp")).toThrowError(
    expect.objectContaining({ reason: "empty" }),
  );
});

test.each(formats)("%s bounds corrupted offsets, truncated records, random input and 50 MB of zeros", (format) => {
  const name = `input.${format}`;
  const bytes = writeFile(sample, format);
  const zeros = new Uint8Array(50_000_000);
  expect(() => openFile(zeros, name)).toThrow(OpenError);
  for (let i = 0; i < bytes.length; i++) {
    for (const candidate of [bytes.subarray(0, i), crypto.getRandomValues(new Uint8Array(i))]) {
      try {
        const { design: d } = openFile(candidate, name);
        expect(d.move).toContain(Move.Sew);
        expect(d.threads.length).toBe(d.move.filter((m) => m === Move.Colour).length + 1);
      } catch (error) {
        expect(error).toBeInstanceOf(OpenError);
      }
    }
  }
});

// Set PYEMBROIDERY_PYTHON to an interpreter with pyembroidery installed.
const python = process.env.PYEMBROIDERY_PYTHON;
function oracle(
  format: Format,
  input: object,
): { bytes: string; points: Point[]; threads: string[]; images: number[] } {
  const script = fileURLToPath(new URL("./oracle.py", import.meta.url));
  return JSON.parse(
    execFileSync(python!, [script], {
      input: JSON.stringify({ format, ...input }),
      encoding: "utf8",
      timeout: 15000,
      maxBuffer: 8_000_000,
    }),
  );
}

test.skipIf(!python).each(formats)("%s reads pyembroidery's bytes and vice versa", (format) => {
  const external = oracle(format, { points: original, threads: colours, version: 1 });
  const read = openFile(Buffer.from(external.bytes, "base64"), `test.${format}`).design;
  expect(points(read)).toEqual(external.points);
  const output = writeFile(sample, format);
  if (format === "pes") {
    const source = Buffer.from(external.bytes, "base64");
    const end = source.readUInt32LE(8) + 512;
    expect(output.slice(0, end)).toEqual(Uint8Array.from(source.subarray(0, end)));
  }
  const decoded = oracle(format, { bytes: Buffer.from(output).toString("base64") });
  expect(decoded.points).toEqual(original);
  if (format === "pes" || format === "jef") {
    expect(read.threads.map((t) => t.hex)).toEqual(external.threads);
    expect(decoded.threads).toEqual(format === "pes" ? ["#000000", "#f0f0f0"] : colours);
  } else expect(decoded.threads).toEqual([]);
  if (format === "pes") expect(decoded.images).toEqual([228, 228, 228]);
});

test.skipIf(!python)("PES v6 prefers exact RGB values and names to the PEC chart", () => {
  const threads = ["#014578", "#9a8102"];
  const external = oracle("pes", { points: original, threads, version: 6 });
  const read = openFile(Buffer.from(external.bytes, "base64"), "sample.pes").design;
  expect(points(read)).toEqual(external.points);
  expect(read.threads).toEqual(threads.map((hex) => ({ hex, name: `Thread ${hex}` })));
});

const moth = process.env.MOTH_DESIGN;
test.skipIf(!moth || !python).each(formats)("%s sews the full sample in the right order", (format) => {
  const { drawn, kind, threads } = JSON.parse(readFileSync(moth!, "utf8"));
  const d = design(
    drawn.map(([x, y]: number[], i: number) => [
      Math.round(x * 10),
      Math.round(y * 10),
      kind[i] === 2 ? Move.Colour : kind[i],
    ]),
    threads,
  );
  const bytes = writeFile(d, format);
  const decoded = oracle(format, { bytes: Buffer.from(bytes).toString("base64") });
  const needle = ([, , m]: Point) => m === Move.Sew || m === Move.Colour;
  const expected = points(d);
  // The sole over-limit sew runs from (-95,-68) to (-224,-134).
  if (format !== "pes") {
    expect(expected[1977]).toEqual([-224, -134, Move.Sew]);
    expected.splice(1977, 0, [-159, -101, Move.Sew]);
  }
  expect(decoded.points.filter(needle)).toEqual(expected.filter(needle));
  const reopened = openFile(bytes, `sample.${format}`).design;
  expect(points(reopened).filter(needle)).toEqual(expected.filter(needle));
  expect(reopened.move).not.toContain(Move.Trim);
  if (format === "pes" || format === "jef") expect(reopened.threads.map((t) => t.hex)).toEqual(decoded.threads);
});
