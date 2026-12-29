import { textWidth } from "../stage/lettering.ts";
import type { Sewing } from "./layout.ts";
import { mending, type State } from "./state.ts";
import { fill, mm, num } from "./words.ts";

/** Where the outcome and its controls are sewn, in pixels. Every `y` is a baseline. */
export interface Column {
  x: number;
  /** How wide its lines may run. */
  width: number;
  /** Size of the lines and links. */
  text: number;
  /** The number of gaps, before mending. */
  count: { y: number; size: number };
  widest: number;
  see: number;
  /** The sentence that takes the place of the number once the needle has worked. */
  headline: { y: number; size: number };
  note: { size: number; lead: number; gap: number };
  /** Whether there is room for the note on the stitches and for the advice. */
  roomy: boolean;
  /** Before and After, or lower when the notes above run long. */
  compare: number;
  button: { y: number; width: number; height: number; size: number };
}

export function outcome(S: State, kit: Sewing, column: Column) {
  const mended = S.mend === 1 && S.result;
  const gaps = mended ? mended.after.gaps : S.gaps;
  if (S.stuck && S.pull > 0.5) stuck(S, kit, column);
  else if (S.mended && !S.firstMend) afterMending(S, kit, column, gaps.length);
  else if (gaps.length) toMend(S, kit, column);
  else if (S.pull > 0.97 && S.want === 1 && !S.looking) solid(S, kit, column);
}

function count(S: State, { seat, words, sat }: Sewing, column: Column, n: number) {
  const { x } = column,
    { y } = column.count,
    unit = n === 1 ? S.text.gap1 : S.text.gaps;
  const size = Math.min(column.count.size, column.width / (textWidth(String(n), 1, 0.02) + 0.86));
  let end = x;
  for (const [i, digit] of [...String(n)].entries()) {
    words(`n${i}`, digit, end, y, size, { ...sat(size, 0.05), dur: 0.22 });
    end += textWidth(digit, size, 0.02);
  }
  words("gaps", unit, end + size * 0.06, y, size * 0.26, { thread: size * 0.024 });
  const label = seat("count", x, y - size * 0.8, end - x + size * 0.7, size * 0.9, `${n} ${unit}`);
  label.style.fontSize = "20px";
}
function solid(S: State, kit: Sewing, column: Column) {
  const { x, text, width, widest } = column;
  count(S, kit, column, 0);
  kit.words("clear", S.text.clear, x, widest, text, { id: "widest", pad: 0, max: width, lh: text * 1.36 });
}
function toMend(S: State, kit: Sewing, column: Column) {
  const { text: t, gaps } = S,
    { x, text, button } = column;
  count(S, kit, column, gaps.length);
  kit.words("widest", fill(t.widest, { w: mm(gaps[0].width) }), x, column.widest, text, { id: "widest", pad: 0 });
  if (S.firstMend) return;
  kit.link("see", t.see, x, column.see, text);
  kit.mendButton(x, button.y, button.width, button.height, button.size, mending(S));
}
/** Where the file cannot be helped, the way out comes first. */
function stuck(S: State, { words, link, sat }: Sewing, column: Column) {
  const { text: t, gaps, lang } = S,
    { x, width, note } = column,
    size = column.headline.size * 0.94;
  const head = words("remedy", t.remedy, x, column.headline.y, size, {
    ...sat(size, lang === "zh" ? 0.034 : 0.05),
    id: "count",
    pad: 0,
    max: width,
    lh: size * 1.16,
  });
  const why = words("beyond", t.beyond, x, head.y + head.h + note.lead, note.size, {
    id: "moved",
    pad: 0,
    max: width,
    lh: note.lead,
  });
  if (!gaps.length) return;
  const n = gaps.length,
    summary = fill(t.summary, { n, g: n === 1 ? t.gap1 : t.gaps, w: mm(gaps[0].width) });
  const which = words("summary", summary, x, why.y + why.h + note.lead, note.size, {
    id: "widest",
    pad: 0,
    max: width,
    lh: note.lead,
  });
  link("see", t.see, x, which.y + which.h + column.text * 1.4, column.text);
}
function afterMending(S: State, kit: Sewing, column: Column, n: number) {
  const { text: t, lang, result } = S,
    { words, link, sat, seat, satinButton } = kit,
    { x, text, note, button, width } = column;
  const left = n > 0 && S.mend === 1;
  const headline = left
    ? n === 1
      ? t.oneLeft
      : fill(t.left, { n })
    : n
      ? `${n} ${n === 1 ? t.gap1 : t.gaps}`
      : t.none;
  const size = Math.min(column.headline.size, width / textWidth(headline, 1, 0.02));
  const leadsOn = n > 0 && !S.mendRun;
  words("none", headline, x, column.headline.y, size, {
    ...sat(size, lang === "zh" ? 0.034 : 0.05),
    id: leadsOn ? "see" : "count",
    under: leadsOn ? 1 : 0,
    dom: leadsOn ? `${headline}. ${t.see}` : headline,
    pad: 0,
  });
  if (!result) return;
  const moved = fill(t.moved, { n: num(result.moved), d: mm(result.furthest) });
  let bottom = column.headline.y + size * 0.3;
  const paragraph = (key: string, id: string, text: string) => {
    const box = words(key, text, x, bottom + note.gap + note.size * 0.8, note.size, {
      id,
      pad: 0,
      max: width,
      lh: note.lead,
    });
    bottom = box.y + box.h;
  };
  if (left && !column.roomy) seat("moved", 0, 0, 1, 1, moved);
  else paragraph("moved", "moved", moved);
  if (left) paragraph("advice", "widest", t.advice);
  const y = Math.max(column.compare, bottom + text * 1.6);
  const before = link("before", t.before, x, y, text, { on: S.wantMend < 0.5 });
  link("after", t.after, before.x + before.w + text * 1.3, y, text, { on: S.wantMend > 0.5 });
  satinButton("save", t.save, x, y + text * 1.25, button.width, button.height, button.size * 0.9);
}

export function sewingControls(S: State, { words, link }: Sewing, x: number, y: number, size: number, width: number) {
  const { text: t, design } = S,
    total = design.stitches.length;
  const count = words("sewn", fill(t.sewn, { n: num(Math.min(total, S.sewShown)), t: num(total) }), x, y, size, {
    id: "count",
    pad: 0,
    max: width,
    snap: true,
  });
  const below = count.y + count.h + size * 2;
  const pause = link("pause", S.playing ? t.pause : t.go, x, below, size);
  link("stop", t.stop, pause.x + pause.w + 34, below, size);
}
