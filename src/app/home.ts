import type { Point } from "../stage/camera.ts";
import { running, textWidth } from "../stage/lettering.ts";
import { working } from "./files.ts";
import type { Sewing } from "./layout.ts";
import { outcome, sewingControls } from "./outcome.ts";
import { input, type State } from "./state.ts";
import { fill, num } from "./words.ts";

/** A basted line that shows where the needle wants to go. */
function pathForNeedle({ x0, y0, x1, y1 }: State["track"], needle: number, head: number, out: number[]) {
  const length = Math.hypot(x1 - x0, y1 - y0),
    dx = (x1 - x0) / length,
    dy = (y1 - y0) / length;
  const end = length + needle * 0.72,
    tipX = x0 + dx * end,
    tipY = y0 + dy * end;
  running(x0 + dx * needle, y0 + dy * needle, tipX, tipY, head * 1.3, head * 1.1, out);
  for (const side of [-1, 1])
    out.push(tipX, tipY, tipX - dx * head * 1.6 - dy * head * side, tipY - dy * head * 1.6 + dx * head * side);
}
/**
 * The taut thread runs straight from the design to the needle. Moves the needle's way to the left, down to `least`,
 * until the thread passes below the outcome, whose lower left corner is `corner`.
 */
function clearOf(S: State, track: State["track"], corner: Point, least: number): State["track"] {
  const { design, viewport } = S,
    { home, width, height } = viewport;
  const tailX = (design.x[design.tail] - home.x) * home.scale + width / 2,
    tailY = (design.y[design.tail] - home.y) * home.scale + height / 2,
    [x, y] = corner;
  if (tailY >= y) return track;
  const last = tailX >= x ? x : x + ((x - tailX) * (track.y1 - y)) / (y - tailY);
  if (last >= track.x1) return track;
  return { ...track, x0: Math.max(least, track.x0 - track.x1 + last), x1: last };
}
function statusOf(S: State) {
  const { text: t, gaps } = S;
  if (S.pending) return working(S);
  if (S.view === "sew") return "";
  if (S.wantMend !== S.mend && S.wantMend === 1) return t.mending;
  if (gaps.length) return t.opened;
  if (!S.sewn || S.pull <= 0.9) return t.solid;
  return S.looking ? t.looking : t.closed;
}
/** Whether there is still something to say after the needle has worked. */
function leftOpen(S: State) {
  return S.stuck || (S.mend === 1 && !!S.result?.after.gaps.length);
}
export function homeLayout(S: State, kit: Sewing) {
  const { small, short, unit: u } = S.viewport;
  const status = statusOf(S);
  if (small) upright(S, kit, status);
  else if (short) shortWide(S, kit, status);
  else wide(S, kit, status);
  if (S.view !== "sew" && S.want < 0.04 && !S.dip)
    kit.items.push({
      key: "path",
      thread: small ? 1.7 : 2.2 * Math.max(0.9, u),
      delay: 0.9,
      dur: 0.8,
      hash: [S.track],
      make: (out) => pathForNeedle(S.track, small || short ? 78 : 128 * u, small || short ? 5 : 8 * u, out),
    });
  sliders(S, kit);
}
/** The name, with "No" unpicked while light comes through. */
function brand(S: State, { words, holes, sat }: Sewing, day: Point, no: Point, size: number, thread?: number) {
  const zh = S.lang === "zh",
    open = S.gaps.length || (S.mend === 1 && S.result?.after.gaps.length);
  const style = { ...sat(size, zh ? 0.035 : 0.053), ...(thread ? { thread } : {}) };
  if (open) holes(S.text.no, no[0], no[1], size, size * 0.04);
  else words("no", S.text.no, no[0], no[1], size, { ...style, dur: 0.8 });
  words("day", S.text.day, day[0], day[1], size, { ...style, dur: 1.2, delay: 0.1 });
}
function wide(S: State, kit: Sewing, status: string) {
  const { width: W, height: H, unit: u } = S.viewport;
  const { seat, words, link, clothSet } = kit;
  const { text: t } = S,
    zh = S.lang === "zh",
    sew = S.view === "sew";
  const big = 122 * u,
    x = 44 * u,
    yb = H - 122 * u;
  brand(S, kit, [zh ? x + big * 1.04 : x, yb], [x, zh ? yb : yb - big * 0.98], big);
  seat("title", x, yb - big * (zh ? 0.9 : 1.85), big * 3.2, big * (zh ? 1.1 : 2.1), t.brand);
  words("tag", t.tag, x, H - 54 * u, Math.max(18, 21 * u), { id: "tag", pad: 0, delay: 0.5 });
  words("status", status, x, H - 22 * u, 21 * Math.max(1, u), { id: "status", pad: 0 });
  clothSet(40 * u, 40 * u, 106 * u, 80 * u, 12 * u, 12 * u, 2, 20 * u);
  words("full", t.full[S.cloth], 42 * u, 246 * u, 20 * Math.max(0.9, u), { id: "full", pad: 0 });
  words("honest", S.matched ? t.yours : t.guess, 42 * u, 278 * u, 18 * Math.max(1, u), {
    id: "honest",
    pad: 0,
    max: 236 * u,
    lh: Math.max(21, 25 * u),
  });
  const rx = W - 44 * u,
    text = 22 * Math.max(0.95, u);
  link("lang", t.lang, rx, (sew ? 62 : 212) * u, text, { align: "right" });
  const cx = W - 356 * u,
    cy = 566 * u + (H - 900 * u) * 0.6,
    button = cy + text * 4.6;
  S.track = clearOf(
    S,
    {
      x0: 896 * u + (W - 1440 * u) / 2,
      y0: H - 78 * u,
      x1: Math.min(W - 150 * u, 1290 * u + (W - 1440 * u) / 2),
      y1: H - 60 * u,
    },
    [cx - 16 * u, button + 82 * u],
    W * 0.45,
  );
  if (sew) {
    sewingControls(S, kit, cx, cy, 24 * u, 336 * u);
    return;
  }
  link("open", t.open, rx, 62 * u, text, { align: "right" });
  link("watch", t.watch, rx, 112 * u, text, { align: "right" });
  link("match", t.match, rx, 162 * u, text, { align: "right" });
  link("toscreen", t.onscreen, S.track.x0 + 48 * u, H - 22 * u, Math.max(18, 20 * u), { on: S.want < 0.04 });
  link("tocloth", t.oncloth, S.track.x1 + 20 * u, H - 22 * u, Math.max(18, 20 * u), { on: S.want > 0.96 });
  const left = leftOpen(S);
  outcome(S, kit, {
    x: cx,
    width: 336 * u,
    text,
    count: { y: cy, size: 150 * u },
    widest: cy + text * 1.7,
    see: cy + text * 3.4,
    headline: { y: cy - 84 * u - (left ? 68 : 0), size: 45 * u },
    note: { size: Math.max(18, text * 0.92), lead: text * 1.32, gap: text * 0.7 },
    roomy: true,
    compare: cy + text * 1.3,
    button: { y: button, width: 262 * u, height: 70 * u, size: (zh ? 37 : 36) * u },
  });
}
function shortWide(S: State, kit: Sewing, status: string) {
  const { width: W, height: H, room } = S.viewport;
  const { seat, words, link, clothSet } = kit;
  const { text: t } = S,
    zh = S.lang === "zh",
    sew = S.view === "sew";
  const x = 16,
    text = 18,
    big = Math.min(42, W * 0.058),
    nameEnd = x + textWidth(t.no + (zh ? "" : " "), big, 0.02);
  brand(S, kit, [nameEnd, 44], [x, 44], big, 2);
  seat("title", x, 8, nameEnd - x + textWidth(t.day, big, 0.02), 46, t.brand);
  let right = W - x;
  const topLink = (id: string, label: string, dom: string) => {
    right = link(id, label, right, 40, text, { align: "right", pad: 7, dom }).x - 20;
  };
  topLink("lang", t.lang, t.lang);
  if (!sew) {
    topLink("match", zh ? t.match : "Match", t.match);
    topLink("watch", t.watch, t.watch);
    topLink("open", t.open, t.open);
  }
  const cloths = room.left - 14 - x,
    patch = Math.min(56, H * 0.115);
  words("tag", t.tag, x, 84, text, { id: "tag", pad: 0, max: cloths, lh: 23, delay: 0.3 });
  seat("status", 0, 0, 1, 1, status);
  clothSet(x, H - 44 - 2 * patch, (cloths - 8) / 2, patch, 8, 8, 2, text);
  words("honest", S.matched ? t.yours : t.guess, x, H - 14, text, { id: "honest", pad: 0 });
  seat("full", 0, 0, 1, 1, t.full[S.cloth]);

  const cx = room.right + 26,
    width = W - x - cx,
    button = H - 128,
    end = W - 92;
  S.track = clearOf(S, { x0: end - Math.max(130, W * 0.24), y0: H - 50, x1: end, y1: H - 44 }, [cx - 12, H - 74], 330);
  if (sew) {
    sewingControls(S, kit, cx, H * 0.42, text, width);
    return;
  }
  link("toscreen", t.onscreen, S.track.x0, H - 14, text, { pad: 6, on: S.want < 0.04 });
  link("tocloth", t.oncloth, W - x, H - 14, text, { align: "right", pad: 6, on: S.want > 0.96 });
  const size = Math.min(84, (button - 134) / 0.8),
    left = leftOpen(S);
  outcome(S, kit, {
    x: cx,
    width,
    text,
    count: { y: button - 72, size },
    widest: button - 44,
    see: button - 14,
    headline: { y: Math.max(86, button - (left ? 236 : 160)), size: 30 },
    note: { size: text, lead: 21, gap: 8 },
    roomy: H > 420,
    compare: button - 23,
    button: { y: button, width: Math.min(width, 190), height: 50, size: 25 },
  });
}
function upright(S: State, kit: Sewing, status: string) {
  const { width: W, height: H } = S.viewport;
  const { seat, words, link, clothSet } = kit;
  const { text: t } = S,
    zh = S.lang === "zh",
    sew = S.view === "sew";
  const x = 20,
    big = Math.min(60, W * 0.15),
    up = H < 800 ? 44 : 0,
    base = H - (up ? 371 : 415),
    nameEnd = x + textWidth(t.no + (zh ? "" : " "), big, 0.02);
  brand(S, kit, [nameEnd, 66], [x, 66], big, 2);
  seat("title", x, 14, 290, 66, t.brand);
  link("lang", t.lang, W - 18, 56, zh ? 18 : 20, { align: "right", pad: 7 });
  words("tag", t.tag, x, 102, 19, { id: "tag", pad: 0, max: W - 36, lh: 25, delay: 0.3 });
  if (up || S.stuck || (S.mended && !S.firstMend)) seat("status", 0, 0, 1, 1, status);
  else words("status", status, x, base + 44, 19, { id: "status", pad: 0, max: W * 0.52, lh: 25 });
  S.track = { x0: W - 112, y0: base + 62, x1: W - 62, y1: H - 262 };
  clothSet(20, H - 142, (W - 40 - 24) / 4, 54, 8, 8, 4, 18);
  words("honest", S.matched ? t.yours : t.guess, 20, H - 15, 18, { id: "honest", pad: 0, max: W - 40 });
  seat("full", 0, 0, 1, 1, t.full[S.cloth]);
  if (sew) {
    sewingControls(S, kit, x, base + 90 - up / 2, 20, W * 0.6);
    return;
  }
  link("toscreen", t.onscreen, W - 18, base + 34, 18, { align: "right", pad: 6, on: S.want < 0.04 });
  link("tocloth", t.oncloth, W - 18, H - 174, 18, { align: "right", pad: 6, on: S.want > 0.96 });
  const open = link("open", t.open, 20, H - 52, 18, { pad: 6 });
  const watch = link("watch", t.watch, open.x + open.w + 22, H - 52, 18, { pad: 6 });
  link("match", zh ? t.match : "Match", watch.x + watch.w + 22, H - 52, 18, { pad: 6, dom: t.match });
  const cy = base + 134 - up,
    left = leftOpen(S);
  outcome(S, kit, {
    x,
    width: W * 0.56,
    text: 19,
    count: { y: cy, size: 84 },
    widest: cy + 32,
    see: cy + 61,
    headline: { y: H - (left && !up ? 392 : 349), size: 33 },
    note: { size: 18, lead: 21, gap: 9 },
    roomy: !up,
    compare: H - 231,
    button: { y: cy + 75, width: 186, height: 58, size: 28 },
  });
}
/** The real inputs behind the needle and the seam, for keyboards and screen readers. */
function sliders(S: State, { seat }: Sewing) {
  const { small, short, home, screenX: sx, screenY: sy } = S.viewport;
  const { text: t, track, design } = S,
    sew = S.view === "sew";
  const pull = input("pull");
  pull.value = String(Math.round((sew ? (S.record ?? 0) / design.move.length : S.want) * 100));
  pull.setAttribute("aria-label", sew ? t.progress : t.pull);
  pull.setAttribute(
    "aria-valuetext",
    sew
      ? fill(t.sewn, { n: num(S.sewShown), t: num(design.stitches.length) })
      : S.want < 0.1
        ? t.onscreen
        : S.want > 0.9
          ? t.oncloth
          : `${pull.value}%`,
  );
  seat(
    "pullBox",
    Math.min(track.x0, track.x1) - 26,
    Math.min(track.y0, track.y1) - 26,
    Math.abs(track.x1 - track.x0) + (small ? 44 : short ? 90 : 110),
    Math.abs(track.y1 - track.y0) + (short ? 46 : 60),
  );
  if (!S.mended || sew) return;
  const b = design.box,
    x0 = sx(b[0] - 4),
    x1 = sx(b[2] + 4);
  seat("seamBox", x0, sy(b[1]) - 14, x1 - x0, (b[3] - b[1]) * home.scale + 28);
  const seam = input("seam");
  seam.value = String(Math.round(S.wantMend * 100));
  seam.setAttribute("aria-label", t.seam);
  seam.setAttribute(
    "aria-valuetext",
    S.wantMend > 0.9 ? t.after : S.wantMend < 0.1 ? t.before : `${S.wantMend * 100}%`,
  );
}
