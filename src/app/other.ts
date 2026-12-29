import { patches, swatch } from "../cloth/index.ts";
import { Move } from "../design/design.ts";
import { clamp } from "../stage/camera.ts";
import { INK, NAVY, running, textWidth } from "../stage/lettering.ts";
import type { Sewing } from "./layout.ts";
import { element, mending, type State } from "./state.ts";
import { fill, mm } from "./words.ts";

/** Where each thing on the tape goes, in pixels. Every `y` is a baseline, and links align at their right edge if told so. */
interface TapePlan {
  height: number;
  below: number;
  text: number;
  gap: { x: number; y: number; width: number };
  /** Right edge of the width of the gap, or null to put it beside the number. */
  widthAt: number | null;
  button: { x: number; y: number; width: number; height: number; size: number };
  down: { x: number; y: number; size: number };
  compare: { x: number; y: number };
  links: { y: number; size: number };
  whole: { x: number; y: number };
  /** Left edge of Previous, or null to put it and Next beside Whole design. */
  previous: number | null;
}
function planTape({ viewport, canDive }: State): TapePlan {
  const { width, height, small, short, unit } = viewport;
  if (short) {
    const h = 96,
      y = height - h - 10,
      buttonWidth = Math.min(180, width * 0.26),
      x = 16 + buttonWidth + 24;
    return {
      height: h,
      below: 10,
      text: 19,
      gap: { x, y: y + 42, width: width - x - 150 },
      widthAt: null,
      button: { x: 16, y: y + 24, width: buttonWidth, height: 56, size: 25 },
      down: { x, y: y + 80, size: 18 },
      compare: { x, y: y + 80 },
      links: { y: y + 80, size: 18 },
      whole: { x: width - 16, y: y + 42 },
      previous: null,
    };
  }
  if (small || width < 1120) {
    const h = 212,
      y = height - h - 14,
      buttonWidth = canDive ? width * 0.39 : width - 40;
    return {
      height: h,
      below: 14,
      text: 20,
      gap: { x: 20, y: y + 60, width: width - 40 },
      widthAt: width - 20,
      button: { x: 20, y: y + 80, width: buttonWidth, height: 58, size: 26 },
      down: { x: 20 + buttonWidth + 24, y: y + 116, size: 18 },
      compare: { x: 20, y: y + 116 },
      links: { y: y + 178, size: 18 },
      whole: { x: width - 20, y: y + 178 },
      previous: 20,
    };
  }
  const h = 122,
    y = height - h - 22,
    baseline = y + h - 40,
    x = width * 0.37,
    buttonWidth = width * (canDive ? 0.127 : 0.15);
  return {
    height: h,
    below: 22,
    text: Math.min(27, 25 * unit),
    gap: { x: 40, y: baseline, width: width * 0.38 - 40 },
    widthAt: null,
    button: { x, y: y + 36, width: buttonWidth, height: 66, size: 30 },
    down: { x: x + buttonWidth + 24, y: baseline, size: 20 },
    compare: { x, y: baseline },
    links: { y: baseline, size: Math.min(23, 21 * unit) },
    whole: { x: width - 40, y: baseline },
    previous: null,
  };
}
export function tape(state: State, { seat, words, link, mendButton }: Sewing) {
  const { width, height, world, target } = state.viewport;
  const plan = planTape(state),
    top = height - plan.height - plan.below;
  state.patches.push({
    view: "gap",
    box: [...world(-60, top, target), ...world(width + 60, top + plan.height, target)],
    dye: "#ffdf2b",
    type: 0,
    kind: 1,
  });
  const { text: t, activeGap: gap, tour } = state;
  const first = gap ? fill(t.gapN, { i: state.gap + 1, n: tour.length }) : t.full[state.cloth];
  const repaired = gap && state.result && state.mend === 1 && !state.result.after.gaps.includes(gap);
  const remains = repaired && state.result?.after.gaps.some((g) => Math.hypot(g.x - gap.x, g.y - gap.y) < 1.5);
  const second = gap ? (remains ? t.still : fill(repaired ? t.shut : t.wide, { w: mm(gap.width) })) : "";
  const { text: size, links, button, previous } = plan;
  const firstWidth = textWidth(first, size, 0.03),
    secondWidth = textWidth(second, size, 0.03);
  if (firstWidth + secondWidth + 18 < plan.gap.width || !second)
    words("g1", first, plan.gap.x, plan.gap.y, size, { id: "gapn", pad: 0 });
  else seat("gapn", 0, 0, 1, 1, first);
  if (second)
    words("g2", second, plan.widthAt ?? plan.gap.x + firstWidth + 28, plan.gap.y, size, {
      id: "gapw",
      pad: 0,
      ...(plan.widthAt === null ? {} : { align: "right" }),
    });
  link("whole", t.whole, plan.whole.x, plan.whole.y, links.size, { align: "right" });
  if (tour.length) {
    const beside = plan.whole.y === links.y ? textWidth(t.whole, links.size, 0.03) + 32 : 0;
    const next = plan.whole.x - beside - textWidth(t.next, links.size, 0.03);
    const prev = link(
      "prev",
      t.prev,
      previous ?? next - 24,
      links.y,
      links.size,
      previous === null ? { align: "right" } : {},
    );
    link("next", t.next, prev.x + prev.w + 24, links.y, links.size);
  }
  const advice = clamp(button.width / textWidth(t.remedy, 1, 0.03), 18, 24);
  if (state.stuck) words("remedy", t.remedy, button.x, button.y + button.height / 2 + 8, advice, { pad: 0 });
  else if (state.gaps.length && !state.mended)
    mendButton(button.x, button.y, button.width, button.height, button.size, mending(state));
  if (state.canDive) link("down", t.down, plan.down.x, plan.down.y, plan.down.size);
  if (state.mended && !state.firstMend)
    link("compare", state.wantMend > 0.5 ? t.before : t.after, plan.compare.x, plan.compare.y, 22);
  seat("status", 0, 0, 1, 1, `${first} ${second} ${state.stuck ? `${t.beyond} ${t.remedy}` : ""}`);
}

/** Where the question goes, and where the patches to choose from. */
interface MatchPlan {
  left: number;
  title: { x: number; y: number; size: number; align: "mid" | undefined };
  text: number;
  /** How wide the question may run. */
  measure: number;
  question: number;
  swatch: number;
  none: number;
  back: { x: number; y: number };
  /** Middle of the patches, the step from one to the next, and the size of each. */
  patches: { x: number; y: number; step: number; row: number; size: number };
}
function planMatch({ viewport, text }: State): MatchPlan {
  const { width, height, small, short } = viewport;
  if (short) {
    const measure = width * 0.4,
      size = Math.min(80, height * 0.19),
      step = (width - measure - 60) / 4;
    return {
      left: 16,
      title: { x: 16, y: 46, size: Math.min(34, measure / textWidth(text.matchT, 1, 0.02)), align: undefined },
      text: 18,
      measure,
      question: 80,
      swatch: height - 104,
      none: height - 60,
      back: { x: width - 16, y: height - 16 },
      patches: { x: width - 16 - step * 2, y: height * 0.09, step, row: size + 58, size: Math.min(size, step * 0.72) },
    };
  }
  const left = small ? 20 : width * 0.16,
    title = small ? Math.min(41, (width - 44) / textWidth(text.matchT, 1, 0.02)) : Math.min(68, width * 0.055),
    label = small ? 19 : 24,
    titleY = small ? 68 : height * 0.19,
    step = Math.min((width - 2 * left) / 4, height * 0.23);
  return {
    left,
    title: { x: width / 2, y: titleY, size: title, align: "mid" },
    text: label,
    measure: width - left * 2,
    question: titleY + label * 2.25,
    swatch: small ? Math.min(260, height * 0.34) : height * 0.385,
    none: height * 0.845,
    back: { x: width - left, y: height * 0.92 },
    patches: {
      x: width / 2,
      y: height * (small ? 0.4 : 0.43),
      step,
      row: height * 0.19,
      size: Math.min(step * 0.72, height * 0.113),
    },
  };
}
export function matchLayout(state: State, { words, link, sat, items, seat }: Sewing) {
  const { text: t, lang } = state;
  const plan = planMatch(state),
    { left, title, text: label } = plan,
    { step, size } = plan.patches;
  words("mt", t.matchT, title.x, title.y, title.size, {
    ...(title.align ? { align: title.align } : {}),
    ...sat(title.size, lang === "zh" ? 0.034 : 0.052),
    id: "matchT",
    pad: 0,
  });
  words("mp", t.matchP, left, plan.question, label, { max: plan.measure, id: "matchP", pad: 0 });
  link("swatch", t.swatch, left, plan.swatch, label);
  const pattern = swatch();
  for (const [index, { x: cx, y: cy }] of patches.entries()) {
    const id = `patch${index + 1}`,
      x = plan.patches.x + (step * cx) / 24,
      y = plan.patches.y + Math.floor(index / 4) * plan.patches.row;
    const chosen = state.match === index + 1;
    const scale = size / 16.8;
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
  link("patch8", t.noneMatch, left, plan.none, label, { on: state.match === 8 });
  element("patch8").setAttribute("aria-pressed", String(state.match === 8));
  if (state.matched) link("forget", t.forget, left, plan.back.y, label);
  link("back", t.back, plan.back.x, plan.back.y, label, { align: "right" });
}
