import type { StitchRun } from "../stage/batch.ts";
import { CREAM, INK, NAVY, PALE, running, SUN, sewLine, sewPatch, textWidth, wrap } from "../stage/lettering.ts";
import { homeLayout } from "./home.ts";
import { matchLayout, tape } from "./other.ts";
import { element, highContrast, input, type State } from "./state.ts";
import { fill } from "./words.ts";

/** The part of the button the needle has not reached. */
const UNSEWN = "#5b6a94";

interface Style {
  half?: number;
  track?: number;
  satin?: boolean;
  max?: number;
  lh?: number;
  snap?: boolean;
  col?: string | undefined;
  night?: string;
  delay?: number;
  dur?: number;
  thread?: number;
  align?: "mid" | "right";
  id?: string;
  under?: number;
  on?: boolean;
  pad?: number;
  dom?: string;
}
function sewing(S: State) {
  const zh = S.lang === "zh",
    t = S.text,
    used = new Set<string>(),
    items: StitchRun[] = [],
    tape = S.view === "gap",
    // The yellow tape keeps its dark thread, while words on the cloth turn pale with the night.
    ground = tape ? INK : undefined;
  const { home, world: toWorld } = S.viewport;
  const sat = (size: number, width: number) => ({
    satin: true,
    half: size * width,
    thread: Math.max(1.9, size * 0.026),
  });
  const seat = (id: string, x: number, y: number, w: number, h: number, label?: string) => {
    const e = element(id);
    used.add(id);
    e.classList.toggle("live-only", w <= 1 || h <= 1);
    Object.assign(e.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    if (label !== undefined) {
      const l = e.querySelector("span") || e;
      if (l.textContent !== label) l.textContent = label;
    }
    return e;
  };
  const words = (key: string, s: string, x: number, y: number, size: number, o: Style = {}) => {
    const track_ = o.satin ? 0.02 : zh ? 0.03 : 0.015,
      lines = wrap(s, size, o.max, track_),
      lh = o.lh || size * 1.36,
      th = o.thread || (zh ? size * 0.094 : size * 0.112);
    const w = Math.max(...lines.map((l) => textWidth(l, size, track_))),
      x0 = o.align === "right" ? x - w : o.align === "mid" ? x - w / 2 : x;
    items.push({
      key,
      snap: o.snap,
      col: o.col ?? ground,
      satin: o.satin,
      thread: th,
      delay: o.delay,
      dur: o.dur,
      hash: [s, x0, y, size, o.col, o.max],
      make: (out) =>
        lines.forEach((l, i) => {
          sewLine(l, x0, y + i * lh, size, { ...o, thread: th, track: track_ }, out);
        }),
    });
    const box = { x: x0, y: y - size * 0.8, w, h: size * 1.1 + (lines.length - 1) * lh };
    if (o.under)
      items.push({
        key: `${key}-u`,
        col: o.col ?? ground,
        thread: Math.max(1.5, size * 0.075),
        delay: 0.1,
        hash: [x0, y, w, size, o.under],
        make: (out) => running(x0, y + size * 0.36, x0 + w, y + size * 0.36, size * 0.36, size * 0.26, out),
      });
    if (o.under && (S.hot === o.id || o.on))
      items.push({
        key: `${key}-hot`,
        col: o.col ?? ground,
        thread: Math.max(1.8, size * 0.1),
        dur: 0.22,
        hash: [x0, y, w, size],
        make: (out) => running(x0, y + size * 0.36, x0 + w, y + size * 0.36, size * 0.5, 0, out),
      });
    if (o.id) {
      const p = o.pad ?? 9;
      const e = seat(
        o.id,
        box.x - p,
        box.y - p * 0.8,
        box.w + 2 * p,
        Math.max(box.h + 2 * p, o.under ? 44 : 0),
        o.dom ?? s,
      );
      e.style.fontSize = `${size}px`;
      e.style.lineHeight = `${lh}px`;
    }
    return box;
  };
  // an unpicked word leaves its needle holes behind
  const holes = (s: string, x: number, y: number, size: number, d: number) =>
    items.push({
      key: "holes",
      mat: 5,
      col: INK,
      thread: d,
      dur: 0.5,
      delay: 0.35,
      hash: [s, x, y, size],
      make: (out) => {
        const o: number[] = [];
        sewLine(s, x, y, size, { half: size * 0.046, thread: size * 0.062, track: 0.02 }, o);
        for (let i = 0; i < o.length; i += 8)
          out.push(o[i], o[i + 1], o[i] + 0.2, o[i + 1], o[i + 2], o[i + 3], o[i + 2] + 0.2, o[i + 3]);
      },
    });
  const link = (id: string, s: string, x: number, y: number, size: number, o: Style = {}) =>
    words(id, s, x, y, size, { id, under: 1, ...o });
  /** Its patch is sewn as the work goes on, `share` per cent of the way, over a paler one. */
  const mendButton = (x: number, y: number, w: number, h: number, size: number, share: number | null) => {
    if (share === null) {
      satinButton("mend", t.mend, x, y, w, h, size);
      return;
    }
    const thread = Math.max(2.2, h * 0.04),
      label = fill(t.share, { p: share }),
      lettering = Math.min(size, (w - h * 0.7) / textWidth(fill(t.share, { p: 100 }), 1, 0.03));
    const patch = (key: string, col: string, night: string, part: number) =>
      items.push({
        key,
        col,
        night,
        satin: true,
        snap: true,
        thread,
        dur: 0.3,
        hash: [x, y, w, h, part],
        make: (out) => {
          const all: number[] = [];
          sewPatch(x, y, w, h, thread, all);
          for (let i = 0; i < Math.round((all.length / 4) * part) * 4; i++) out.push(all[i]);
        },
      });
    patch("mending", UNSEWN, tape ? UNSEWN : PALE, 1);
    patch("mending-sewn", NAVY, tape ? NAVY : SUN, share / 100);
    buttonWord("mending-word", label, x, y, w, h, lettering, true);
    seat("mend", x, y, w, h, label);
  };
  const buttonWord = (
    key: string,
    s: string,
    x: number,
    y: number,
    w: number,
    h: number,
    size: number,
    snap: boolean,
  ) =>
    items.push({
      key,
      snap,
      col: CREAM,
      night: tape ? CREAM : NAVY,
      satin: true,
      thread: Math.max(1.7, size * 0.062),
      delay: 0.25,
      hash: [s, x, y, size],
      make: (out) => {
        const tw = textWidth(s, size, 0.03);
        sewLine(
          s,
          x + (w - tw) / 2,
          y + h / 2 + size * (zh ? 0.37 : 0.33),
          size,
          { half: size * (zh ? 0.038 : 0.043), thread: Math.max(1.7, size * 0.062), track: 0.03 },
          out,
        );
      },
    });
  const satinButton = (id: string, s: string, x: number, y: number, w: number, h: number, size: number) => {
    const th = Math.max(2.2, h * 0.04);
    items.push({
      key: `${id}-pad`,
      col: NAVY,
      night: tape ? NAVY : SUN,
      satin: true,
      thread: th,
      dur: 0.7,
      hash: [x, y, w, h],
      make: (out) => sewPatch(x, y, w, h, th, out),
    });
    buttonWord(`${id}-word`, s, x, y, w, h, size, false);
    seat(id, x, y, w, h, s);
  };
  const clothSet = (x: number, y: number, w: number, h: number, gx: number, gy: number, cols: number, size: number) => {
    S.dyes.forEach((c, i) => {
      const px = x + (i % cols) * (w + gx),
        py = y + ((i / cols) | 0) * (h + gy),
        on = i === S.cloth;
      const a = toWorld(px, py, home),
        b = toWorld(px + w, py + h, home);
      S.patches.push({ view: S.view, box: [...a, ...b], dye: c.dye, type: i, kind: 0, on, id: `c${i}` });
      const e = seat(`lc${i}`, px - 3, py - 3, w + 6, h + 6, t.cloth[i]);
      e.style.fontSize = `${size}px`;
      const sz = Math.min(Math.max(18, size), (w - 12) / textWidth(t.cloth[i], 1, 0.015));
      words(`cn${i}`, t.cloth[i], px + w / 2, py + h / 2 + size * 0.33, sz, {
        align: "mid",
        col: on ? undefined : INK,
      });
      if (on)
        items.push({
          key: "con",
          thread: 2.4,
          dur: 0.5,
          hash: [i, px, py],
          make: (out) => {
            const m = 1;
            running(px + m, py + m, px + w - m, py + m, 9, 6, out);
            running(px + w - m, py + m, px + w - m, py + h - m, 9, 6, out);
            running(px + w - m, py + h - m, px + m, py + h - m, 9, 6, out);
            running(px + m, py + h - m, px + m, py + m, 9, 6, out);
          },
        });
      else
        for (const [u, v] of [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ])
          items.push({
            key: `ct${i}${u}${v}`,
            col: INK,
            thread: 2,
            hash: [px, py],
            make: (out) => {
              const cx = px + (u ? w - 12 : 12),
                cy = py + (v ? h - 12 : 12);
              out.push(cx - 4, cy - 4, cx + 4, cy + 4, cx + 4, cy - 4, cx - 4, cy + 4);
            },
          });
    });
  };

  return { seat, words, holes, link, satinButton, mendButton, clothSet, sat, items, used };
}
/** Back from the dive the way in is still there. Elsewhere the first control of the view has to do. */
function focusAgain(fromDive: boolean) {
  const controls = [...document.querySelectorAll<HTMLElement>("main button, main input:not(#file)")];
  const first = controls.find((control) => !control.closest("[hidden]"));
  const down = element("down");
  (fromDive && !down.hidden ? down : first)?.focus({ preventScroll: true });
}
export type Sewing = ReturnType<typeof sewing>;
export function layout(S: State, quick: boolean) {
  const kit = sewing(S),
    { items, used } = kit;
  const { width, height, target } = S.viewport;
  const view = S.view === "sew" ? "home" : S.view;
  S.patches = S.patches.filter((p) => (p.view === "sew" ? "home" : p.view) !== view);
  if (view === "home") homeLayout(S, kit);
  else if (view === "gap") tape(S, kit);
  else matchLayout(S, kit);
  const focused = document.activeElement;
  for (const e of document.querySelectorAll<HTMLElement>("[data-seat]")) e.hidden = !used.has(e.id);
  if (S.refocus || focused?.closest("[data-seat][hidden]")) focusAgain(S.refocus);
  S.refocus = false;
  document.documentElement.lang = S.lang === "zh" ? "zh-CN" : "en";
  document.title = S.text.brand;
  element("lang").setAttribute("aria-label", S.text.langLabel);
  element("lang").lang = S.lang === "zh" ? "en" : "zh-CN";
  const { dye, deep } = S.dyes[S.cloth];
  document.querySelector<HTMLMetaElement>("meta[name=theme-color]")!.content = S.gaps.length ? deep : dye;
  S.dyes.forEach((_, i) => {
    input(`c${i}`).checked = i === (S.pending?.kind === "predict" ? S.pending.cloth : S.cloth);
    element(`lc${i}`).title = S.text.full[i];
    input(`c${i}`).setAttribute("aria-label", S.text.full[i]);
  });
  element("cloths").setAttribute("aria-label", S.text.clothLabel);
  element("before").setAttribute("aria-pressed", String(S.wantMend < 0.5));
  element("after").setAttribute("aria-pressed", String(S.wantMend > 0.5));
  S.sampler.set(view, highContrast.matches ? [] : items, target, width, height, S.now, quick);
  // Disabling a button would drop the focus. A press while something runs does nothing.
  for (const id of ["mend", "closeGap"]) element(id).setAttribute("aria-disabled", String(!!S.pending));

  S.dirty = false;
}
