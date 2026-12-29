import { running, textWidth } from "../stage/lettering.ts";
import { working } from "./files.ts";
import type { Sewing } from "./layout.ts";
import { input, type State } from "./state.ts";
import { fill, mm, num } from "./words.ts";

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
export function homeLayout(S: State, kit: Sewing) {
  const { width: W, height: H, home, screenX: sx, screenY: sy, small, unit: u } = S.viewport;
  const { seat, words, holes, link, satinButton, clothSet, sat, items } = kit;
  const { text: t, view, gaps } = S,
    zh = S.lang === "zh",
    mending = S.wantMend !== S.mend;
  {
    const sew = view === "sew";
    const total = S.design.stitches.length;
    const status = S.pending
      ? working(S)
      : sew
        ? ""
        : mending && S.wantMend === 1
          ? t.mending
          : gaps.length
            ? t.opened
            : S.sewn && S.pull > 0.9
              ? S.looking
                ? t.looking
                : t.closed
              : t.solid;
    if (!small) {
      const big = 122 * u,
        x = 44 * u,
        yb = H - 122 * u,
        showNo = !gaps.length && !(S.mend === 1 && S.result?.after.gaps.length);
      if (showNo) words("no", t.no, x, zh ? yb : yb - big * 0.98, big, { ...sat(big, zh ? 0.034 : 0.052), dur: 0.8 });
      else holes(t.no, x, zh ? yb : yb - big * 0.98, big, big * 0.036);
      words("day", t.day, zh ? x + big * 1.04 : x, yb, big, { ...sat(big, zh ? 0.034 : 0.052), dur: 1.3, delay: 0.15 });
      seat("title", x, yb - big * (zh ? 0.9 : 1.85), big * 3.2, big * (zh ? 1.1 : 2.1), t.brand);
      words("tag", t.tag, x, H - 54 * u, Math.max(18, 21 * u), { id: "tag", pad: 0, delay: 0.5 });
      words("status", status, x, H - 22 * u, 21 * Math.max(1, u), { id: "status", pad: 0 });
      const cw = 106 * u,
        ch = 80 * u;
      clothSet(40 * u, 40 * u, cw, ch, 12 * u, 12 * u, 2, 20 * u);
      words("full", t.full[S.cloth], 42 * u, 246 * u, 20 * Math.max(0.9, u), { id: "full", pad: 0 });
      words("honest", S.matched ? t.yours : t.guess, 42 * u, 278 * u, 18 * Math.max(1, u), {
        id: "honest",
        pad: 0,
        max: 236 * u,
        lh: Math.max(21, 25 * u),
      });
      const rx = W - 44 * u,
        ls = 22 * Math.max(0.95, u);
      if (!sew) {
        link("open", t.open, rx, 62 * u, ls, { align: "right" });
        link("watch", t.watch, rx, 112 * u, ls, { align: "right" });
        link("match", t.match, rx, 162 * u, ls, { align: "right" });
      }
      link("lang", t.lang, rx, (sew ? 62 : 212) * u, ls, { align: "right" });
      S.track = {
        x0: 896 * u + (W - 1440 * u) / 2,
        y0: H - 78 * u,
        x1: Math.min(W - 150 * u, 1290 * u + (W - 1440 * u) / 2),
        y1: H - 60 * u,
      };
      const cx = W - 356 * u,
        cy = 566 * u + (H - 900 * u) * 0.6;
      if (sew) sewCluster(cx, cy, 24 * u);
      else cluster(cx, cy, 150 * u, 22 * Math.max(0.95, u), 262 * u, 70 * u, 34 * u);
      if (!sew) {
        link("toscreen", t.onscreen, S.track.x0 + 48 * u, H - 22 * u, Math.max(18, 20 * u), { on: S.want < 0.04 });
        link("tocloth", t.oncloth, S.track.x1 + 20 * u, H - 22 * u, Math.max(18, 20 * u), { on: S.want > 0.96 });
      }
    } else {
      const x = 20,
        showNo = !gaps.length && !(S.mend === 1 && S.result?.after.gaps.length),
        big = Math.min(60, W * 0.15),
        up = H < 800 ? 44 : 0;
      const nw = textWidth(t.no + (zh ? "" : " "), big, 0.02);
      if (showNo) words("no", t.no, x, 66, big, { ...sat(big, zh ? 0.036 : 0.055), thread: 2, dur: 0.8 });
      else holes(t.no, x, 66, big, 2.9);
      words("day", t.day, x + nw, 66, big, { ...sat(big, zh ? 0.036 : 0.055), thread: 2, dur: 1.1 });
      seat("title", x, 14, 290, 66, t.brand);
      link("lang", t.lang, W - 18, 56, zh ? 18 : 20, { align: "right", pad: 7 });
      words("tag", t.tag, x, 102, 19, { id: "tag", pad: 0, max: W - 36, lh: 25, delay: 0.3 });
      const base = H - (up ? 371 : 415);
      if (up || (S.mended && !S.firstMend)) seat("status", 0, 0, 1, 1, status);
      else words("status", status, x, base + (up ? 24 : 44), 19, { id: "status", pad: 0, max: W * 0.52, lh: 25 });
      S.track = { x0: W - 112, y0: base + 62, x1: W - 62, y1: H - 262 };
      if (sew) sewCluster(x, base + 90 - up / 2, 20);
      else cluster(x, base + 134 - up, 84, 19, 186, 58, 27);
      if (!sew) {
        link("toscreen", t.onscreen, W - 18, base + 34, 18, { align: "right", pad: 6, on: S.want < 0.04 });
        link("tocloth", t.oncloth, W - 18, H - 174, 18, { align: "right", pad: 6, on: S.want > 0.96 });
      }
      const cw = (W - 40 - 24) / 4;
      clothSet(20, H - 142, cw, 54, 8, 8, 4, 18);
      if (!sew) {
        const y = H - 52;
        const a = link("open", t.open, 20, y, 18, { pad: 6 });
        const b = link("watch", t.watch, 20 + a.w + 22, y, 18, { pad: 6 });
        link("match", zh ? t.match : "Match", b.x + b.w + 22, y, 18, { pad: 6, dom: t.match });
      }
      words("honest", S.matched ? t.yours : t.guess, 20, H - 15, 18, { id: "honest", pad: 0, max: W - 40 });
      seat("full", 0, 0, 1, 1, t.full[S.cloth]);
    }
    if (!sew && S.want < 0.04 && !S.dip)
      items.push({
        key: "path",
        thread: small ? 1.7 : 2.2 * Math.max(0.9, u),
        delay: 0.9,
        dur: 0.8,
        hash: [S.track],
        make: (out) => pathForNeedle(S.track, small ? 78 : 128 * u, small ? 5 : 8 * u, out),
      });
    const r = input("pull");
    r.value = String(Math.round((sew ? (S.record ?? 0) / S.design.move.length : S.want) * 100));
    r.setAttribute("aria-label", sew ? t.progress : t.pull);
    r.setAttribute(
      "aria-valuetext",
      sew
        ? fill(t.sewn, { n: num(S.sewShown), t: num(total) })
        : S.want < 0.1
          ? t.onscreen
          : S.want > 0.9
            ? t.oncloth
            : `${r.value}%`,
    );
    seat(
      "pullBox",
      Math.min(S.track.x0, S.track.x1) - 26,
      Math.min(S.track.y0, S.track.y1) - 26,
      Math.abs(S.track.x1 - S.track.x0) + 110 * (small ? 0.4 : 1),
      Math.abs(S.track.y1 - S.track.y0) + 60,
    );
    if (S.mended && !sew) {
      const b = S.design.box,
        x0 = sx(b[0] - 4),
        x1 = sx(b[2] + 4);
      seat("seamBox", x0, sy(b[1]) - 14, x1 - x0, (b[3] - b[1]) * home.scale + 28);
      input("seam").value = String(Math.round(S.wantMend * 100));
      input("seam").setAttribute("aria-label", t.seam);
      input("seam").setAttribute(
        "aria-valuetext",
        S.wantMend > 0.9 ? t.after : S.wantMend < 0.1 ? t.before : `${S.wantMend * 100}%`,
      );
    }
  }
  function count(x: number, y: number, size: number, n: number) {
    const s = String(n);
    let cx = x;
    [...s].forEach((d, i) => {
      words(`n${i}`, d, cx, y, size, { ...sat(size, 0.05), dur: 0.22 });
      cx += textWidth(d, size, 0.02);
    });
    return cx;
  }
  function cluster(x: number, y: number, size: number, ls: number, bw: number, bh: number, bs: number) {
    const n = S.mend === 1 && S.result ? S.result.after.gaps.length : gaps.length;
    if (S.mended && n && S.mend === 1 && !small) y -= 68;
    size = Math.min(size, (small ? W * 0.56 : 320 * u) / (textWidth(String(n), 1, 0.02) + 0.86));

    if (!S.mended && !n && S.pull > 0.97 && S.want === 1) {
      if (S.looking) return;
      const cx = count(x, y, size, 0);
      words("gaps", t.gaps, cx + size * 0.06, y, size * 0.26, { thread: size * 0.024 });
      seat("count", x, y - size * 0.8, cx - x + size * 0.7, size * 0.9, `0 ${t.gaps}`).style.fontSize = "20px";
      words("clear", t.clear, x, y + ls * 1.7, ls, {
        id: "widest",
        pad: 0,
        max: small ? W * 0.52 : 262 * u,
        lh: ls * 1.36,
      });
    } else if (S.mended && !S.firstMend) {
      const left = n && S.mended && S.mend === 1;
      const L = small ? 22 : 30 * u;
      const headline = left
        ? n === 1
          ? t.oneLeft
          : fill(t.left, { n })
        : n
          ? `${n} ${n === 1 ? t.gap1 : t.gaps}`
          : t.none;
      const heading = Math.min(L * 1.5, (small ? W * 0.52 : 325 * u) / textWidth(headline, 1, 0.02));

      const row = small ? (S.result ? H - (left && H >= 800 ? 392 : 349) : y) : y - size * 0.56;
      words("none", headline, x, row, heading, {
        ...sat(heading, zh ? 0.034 : 0.05),
        id: n && !S.mendRun ? "see" : "count",
        under: n && !S.mendRun ? 1 : 0,
        dom: n && !S.mendRun ? `${headline}. ${t.see}` : headline,
        pad: 0,
      });
      if (!S.result) return;
      const moved = S.result.moved ? fill(t.moved, { n: num(S.result.moved), d: mm(S.result.furthest) }) : t.unmoved;
      const short = small && H < 800 && left;
      let below = row + (small ? 34 : ls * 2.15),
        bottom = 0;
      if (short) seat("moved", 0, 0, 1, 1, moved);
      else {
        const lh = small ? 21 : ls * 1.32;
        const box = words("moved", moved, x, below, small ? 18 : ls * 0.92, {
          id: "moved",
          pad: 0,
          max: small ? W * 0.53 : 346 * u,
          lh,
        });
        below += box.h + (small ? 7 : ls * 0.45);
        bottom = box.y + box.h;
      }
      if (left) {
        const box = words("advice", t.advice, x, below, 18, {
          id: "widest",
          pad: 0,
          max: small ? W * 0.59 : 320 * u,
          lh: 21,
        });
        bottom = box.y + box.h;
      }
      const by = small ? H - 231 : Math.max(y + ls * 1.3 + (left ? 66 : 0), bottom + ls * 1.9);
      const a = link("before", t.before, x, by, ls, { on: S.wantMend < 0.5 });
      link("after", t.after, a.x + a.w + 30 * u, by, ls, { on: S.wantMend > 0.5 });
      satinButton("save", t.save, x, by + ls * 1.25, bw, bh, zh ? bs : bs * 0.88);
    } else if (n) {
      const cx = count(x, y, size, n);
      words("gaps", n === 1 ? t.gap1 : t.gaps, cx + size * 0.06, y, size * 0.26, { thread: size * 0.024 });
      const e = seat("count", x, y - size * 0.8, cx - x + size * 0.7, size * 0.9, `${n} ${n === 1 ? t.gap1 : t.gaps}`);
      e.style.fontSize = "20px";
      words("widest", fill(t.widest, { w: mm(gaps[0].width) }), x, y + ls * 1.7, ls, { id: "widest", pad: 0 });
      if (S.firstMend) return;
      if (small) link("see", t.see, x, y + ls * 3.2, ls * 0.95, { pad: 6 });
      else link("see", t.see, x, y + ls * 3.4, ls);
      const by = y + ls * (small ? 3.95 : 4.6);
      satinButton("mend", t.mend, x, by, bw, bh, zh ? bs * 1.1 : bs * 1.06);
    }
  }
  function sewCluster(x: number, y: number, ls: number) {
    words(
      "sewn",
      fill(t.sewn, { n: num(Math.min(S.design.stitches.length, S.sewShown)), t: num(S.design.stitches.length) }),
      x,
      y,
      ls,
      { id: "count", pad: 0, snap: true },
    );
    const a = link("pause", S.playing ? t.pause : t.go, x, y + ls * 2.3, ls);
    link("stop", t.stop, a.x + a.w + 34, y + ls * 2.3, ls);
  }
}
