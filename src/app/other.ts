import { swatch } from "../cloth/index.ts";
import { Move } from "../design/design.ts";
import { INK, NAVY, running, textWidth } from "../stage/lettering.ts";
import type { Sewing } from "./layout.ts";
import type { State } from "./state.ts";
import { fill, mm } from "./words.ts";

export function tape(state: State, { seat, words, link, satinButton }: Sewing) {
  const { width, height, small, world, target, unit } = state.viewport;
  const twoRows = small || width < 1120;
  const h = twoRows ? 212 : 122,
    y = height - h - (twoRows ? 14 : 22);
  state.patches.push({
    view: "gap",
    box: [...world(-60, y, target), ...world(width + 60, y + h, target)],
    dye: "#ffdf2b",
    type: 0,
    kind: 1,
  });
  const { text: t, activeGap: gap, tour } = state;
  const first = gap ? fill(t.gapN, { i: state.gap + 1, n: tour.length }) : t.full[state.cloth];
  const repaired = gap && state.result && state.mend === 1 && !state.result.after.gaps.includes(gap);
  const remains = repaired && state.result?.after.gaps.some((g) => Math.hypot(g.x - gap.x, g.y - gap.y) < 1.5);
  const second = gap ? (remains ? t.still : fill(repaired ? t.shut : t.wide, { w: mm(gap.width) })) : "";
  const canMend = !!state.gaps.length && !state.mended;
  const canDive = state.canDive && gap && !repaired && !state.mended && !state.pending;
  const size = twoRows ? 20 : Math.min(27, 25 * unit);
  const baseline = twoRows ? y + 60 : y + h - 40;
  const left = twoRows ? 20 : 40;
  const firstWidth = textWidth(first, size, 0.03);
  const room = twoRows ? width - 40 : width * 0.38 - 40;
  if (firstWidth + textWidth(second, size, 0.03) + 18 < room || !second)
    words("g1", first, left, baseline, size, { id: "gapn", pad: 0 });
  else seat("gapn", 0, 0, 1, 1, first);
  if (second)
    words("g2", second, twoRows ? width - 20 : left + firstWidth + 35, baseline, size, {
      id: "gapw",
      pad: 0,
      ...(twoRows ? { align: "right" } : {}),
    });
  const navY = twoRows ? y + 178 : baseline;
  const navSize = twoRows ? 18 : Math.min(23, 21 * unit);
  const whole = link("whole", t.whole, width - left, navY, navSize, { align: "right" });
  if (tour.length) {
    const prev = link(
      "prev",
      t.prev,
      twoRows ? left : whole.x - 32 - textWidth(t.next, navSize, 0.03) - 28,
      navY,
      navSize,
      twoRows ? {} : { align: "right" },
    );
    link("next", t.next, prev.x + prev.w + 24, navY, navSize);
  }
  const actionX = twoRows ? 20 : width * 0.37;
  const actionY = y + (twoRows ? 80 : 36);
  const buttonWidth = twoRows ? (canDive ? width * 0.39 : width - 40) : width * (canDive ? 0.127 : 0.15);
  if (canMend)
    satinButton(
      "mend",
      state.pending?.kind === "mend" ? t.mending : t.mend,
      actionX,
      actionY,
      buttonWidth,
      twoRows ? 58 : 66,
      state.pending?.kind === "mend"
        ? Math.min(22, (buttonWidth - 12) / textWidth(t.mending, 1, 0.03))
        : twoRows
          ? 26
          : 30,
    );
  if (canDive) link("down", t.down, actionX + buttonWidth + 24, twoRows ? y + 116 : baseline, twoRows ? 18 : 20);
  if (state.mended && !state.firstMend)
    link("compare", state.wantMend > 0.5 ? t.before : t.after, width / 2, twoRows ? y + 116 : baseline, 22, {
      align: "mid",
    });
  seat("status", 0, 0, 1, 1, `${first} ${second}`);
}

export function matchLayout(state: State, { words, link, sat, items, seat }: Sewing) {
  const { width, height, small } = state.viewport;
  const { text: t, lang } = state;
  const center = width / 2,
    left = small ? 20 : width * 0.16;
  const titleSize = small ? Math.min(41, (width - 44) / textWidth(t.matchT, 1, 0.02)) : Math.min(68, width * 0.055);
  const label = small ? 19 : 24;
  const titleY = small ? 68 : height * 0.19;
  words("mt", t.matchT, center, titleY, titleSize, {
    align: "mid",
    ...sat(titleSize, lang === "zh" ? 0.034 : 0.052),
    id: "matchT",
    pad: 0,
  });
  words("mp", t.matchP, left, titleY + label * 2.25, label, { max: width - left * 2, id: "matchP", pad: 0 });
  link("swatch", t.swatch, left, small ? Math.min(260, height * 0.34) : height * 0.385, label);
  const pattern = swatch();
  const columns = 4,
    step = Math.min((width - 2 * left) / columns, height * 0.23);
  const size = Math.min(step * 0.72, height * 0.113);
  const base = small ? height * 0.4 : height * 0.43;
  for (let index = 0; index < 7; index++) {
    const id = `patch${index + 1}`,
      x = center + step * (index < 4 ? index - 1.5 : 5 - index),
      y = base + Math.floor(index / columns) * height * 0.19;
    const chosen = state.match === index + 1;
    const scale = size / 16.8;
    const cx = index < 4 ? 24 * index - 36 : 24 * (5 - index),
      cy = index < 4 ? -13 : 9;
    items.push({
      key: id,
      col: NAVY,
      thread: scale * 0.46,
      satin: true,
      dur: 0.55,
      delay: index * 0.09,
      hash: [size, x, y],
      make: (out) => {
        for (let i = 1; i < pattern.move.length; i++) {
          if (pattern.move[i] !== Move.Sew || Math.abs(pattern.x[i] - cx) > 9 || Math.abs(pattern.y[i] - cy) > 10)
            continue;
          out.push(
            x + (pattern.x[i - 1] - cx) * scale,
            y + (pattern.y[i - 1] - cy + 6.2) * scale,
            x + (pattern.x[i] - cx) * scale,
            y + (pattern.y[i] - cy + 6.2) * scale,
          );
        }
      },
    });
    if (chosen || state.hot === id)
      items.push({
        key: `${id}frame`,
        col: INK,
        thread: 2.5,
        hash: [x, y],
        make: (out) => {
          const a = x - size / 2 - 6,
            b = x + size / 2 + 6;
          running(a, y - 6, b, y - 6, 7, 5, out);
          running(b, y - 6, b, y + size + 6, 7, 5, out);
          running(b, y + size + 6, a, y + size + 6, 7, 5, out);
          running(a, y + size + 6, a, y - 6, 7, 5, out);
        },
      });
    words(`number${index}`, String(index + 1), x, y + size + 34, 28, { align: "mid", ...sat(28, 0.055) });
    const button = seat(id, x - step * 0.47, y - 9, step * 0.94, size + 52, fill(t.patch, { i: index + 1 }));
    button.setAttribute("aria-pressed", String(chosen));
  }
  link("patch8", t.noneMatch, left, height * 0.845, label, { on: state.match === 8 });
  if (state.matched) link("forget", t.forget, left, height * 0.92, label);
  link("back", t.back, width - left, height * 0.92, label, { align: "right" });
}
