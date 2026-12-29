import { rgb } from "../stage/batch.ts";
import { clamp, ease, mix, type Point } from "../stage/camera.ts";
import { pinDirection, SEAM_WIDTH, seamX } from "../stage/geometry.ts";
import { INK, PALE, SUN } from "../stage/lettering.ts";
import { calm, element, type State } from "./state.ts";

/** Seconds the needle spends on one gap while the mending is worked out. */
const ON_A_GAP = 1.5;

/** Where the working needle goes in: from gap to gap while it mends, else along the stitches. */
function workPoint(S: State): Point {
  const { pending, now, record, design } = S,
    { positions } = S.art;
  const gaps = S.view === "gap" && S.activeGap ? [S.activeGap] : (S.prediction?.gaps ?? []);
  if (pending?.kind === "mend" && gaps.length) {
    const turn = now / ON_A_GAP,
      { cells } = gaps[Math.floor(turn) % gaps.length],
      cell = 2 * Math.floor(((turn % 1) * cells.length) / 2);
    return [cells[cell], cells[cell + 1]];
  }
  const point = pending
    ? design.stitches[Math.floor(((pending.share * 0.7 + now * 0.22) % 1) * design.stitches.length)]
    : Math.min(design.move.length - 1, Math.floor(record ?? 0));
  return [positions[2 * point], positions[2 * point + 1]];
}
export function hardware(S: State, dt: number, dp: number) {
  const { viewport, sheet, rope, hand, grab, drags, track, misc, sampler, now } = S;
  const { width: W, height: H, home, camera: cam, unit, small, screenX: sx, screenY: sy } = viewport;
  const posNow = S.art.positions;
  // needle and pulled thread
  const inSew = S.view === "sew",
    // The needle stays in the hand, and the cloth follows it.
    tn = inSew ? (S.record ?? 0) / S.design.move.length : S.goal,
    over = clamp(S.goal - S.pull, -0.2, 0.2),
    slack = 1 - ease(clamp(tn / 0.16));

  const nx = mix(track.x0, track.x1, tn),
    ny = mix(track.y0, track.y1, tn) + (S.lift || 0);
  const ti = 2 * S.design.tail,
    ax0 = (posNow[ti] - home.x) * home.scale + W / 2,
    ay0 = (posNow[ti + 1] - home.y) * home.scale + H / 2,
    dd = Math.hypot(nx - ax0, ny - ay0);
  if (!rope.ready) rope.reset(ax0, ay0, nx, ny);
  S.simDebt += dt * 60;
  const steps = Math.min(3, Math.floor(S.simDebt));
  S.simDebt -= steps;
  if (S.simDebt > 2) S.simDebt = 0;
  for (let i = 0; i < steps; i++) {
    if (grab.on && drags.size) {
      grab.dx = mix(grab.dx, (grab.tx * 0.8) / (1 + Math.hypot(grab.tx, grab.ty) / 520), 0.35);
      grab.dy = mix(grab.dy, (grab.ty * 0.8) / (1 + Math.hypot(grab.tx, grab.ty) / 520), 0.35);
      sheet.hold(grab.x, grab.y, 120, grab.dx, grab.dy, 0.34);
    } else {
      grab.dx *= 0.8;
      grab.dy *= 0.8;
    }
    if (hand.over && !drags.size && !calm.matches) {
      sheet.press(hand.x, hand.y, 52, -0.3);
    }
    if (dp && !inSew && !calm.matches) {
      const f = clamp(dp * 70, -3, 3) / Math.max(1, steps);
      sheet.shove(sx(posNow[ti]), sy(posNow[ti + 1]), 150, f * 1.6, f * 1.1);
      const b = S.design.box,
        wx = mix(b[0], b[2], Math.random()),
        wy = mix(b[1], b[3], Math.random());
      sheet.press(sx(wx), sy(wy), 40, -Math.abs(f) * 1.6);
    }
    if (((inSew && S.playing) || S.pending) && S.needlePoint && !calm.matches)
      sheet.press(sx(S.needlePoint[0]), sy(S.needlePoint[1]), 26, -1.5);
    rope.step(
      ax0,
      ay0,
      nx,
      ny,
      mix(dd * 1.001, Math.hypot(track.x0 - ax0, track.y0 - ay0) + (small ? 60 : 64), slack),
      0.57 * slack + 0.03,
      0.14 * (1 - slack),
      H - 14,
    );
  }
  if (steps) sheet.step(calm.matches ? 0 : 1, now);
  const tx = nx - ax0,
    ty = ny - ay0,
    tl = Math.hypot(tx, ty) || 1,
    ten = inSew ? 0 : (S.pull * 18 + Math.abs(over) * 260) * (cam.scale / home.scale > 3 ? 0 : 1);
  S.tug = [sx(posNow[ti]), sy(posNow[ti + 1]), (tx / tl) * ten, (ty / tl) * ten];
  // hardware: rope, needle, pins, seam
  const B = misc;
  let n = 0;
  const w = (x: number, y: number) => S.viewport.world(x, y, home),
    tw = (small ? 3 : 4.2 * unit) / home.scale,
    inkC = rgb(INK),
    pale = rgb(PALE),
    steel = [200, 205, 215],
    sunny = rgb(SUN);
  if (S.view !== "match") {
    let run = -S.pull * 240;
    for (let i = 0; i < rope.count - 1; i++) {
      const a = w(rope.x[i], rope.y[i]),
        b = w(rope.x[i + 1], rope.y[i + 1]),
        up = Math.min(1, i / 5) * 0.55;
      B.put(n, a[0], a[1], b[0], b[1], up);
      B.look(n++, inkC, pale, tw, run, 2);
      run += Math.hypot(rope.x[i + 1] - rope.x[i], rope.y[i + 1] - rope.y[i]);
    }
    const k = rope.count - 1;
    const vx = rope.x[k] - rope.x[k - 3],
      vy = rope.y[k] - rope.y[k - 3];
    const vl = Math.hypot(vx, vy) || 1,
      base = Math.atan2(track.y1 - track.y0, track.x1 - track.x0),
      want = Math.atan2(vy / vl, vx / vl),
      ang =
        base + clamp(Math.atan2(Math.sin(want - base), Math.cos(want - base)), -0.5, 0.5) * (S.holding ? 0.8 : 0.25),
      nl = small ? 62 : 112 * unit,
      ex = rope.x[k] - Math.cos(ang) * nl * 0.1,
      ey = rope.y[k] - Math.sin(ang) * nl * 0.1;
    if ((inSew && (S.record ?? 0) < S.design.move.length) || (S.pending && !calm.matches)) {
      const [px, py] = workPoint(S);
      S.needlePoint = S.needlePoint ? [mix(S.needlePoint[0], px, 0.5), mix(S.needlePoint[1], py, 0.5)] : [px, py];
      const bob = Math.abs(Math.sin(now * 34)) * (calm.matches ? 0 : 5),
        L = (90 * unit) / cam.scale;
      B.put(
        n,
        S.needlePoint[0] + L * 0.62,
        S.needlePoint[1] - L * 0.85 - bob / cam.scale,
        S.needlePoint[0],
        S.needlePoint[1] - bob / cam.scale,
        1.2 + bob * 0.2,
      );
      B.look(n++, steel, steel, (6.5 * Math.max(0.8, unit)) / cam.scale, 2, 3);
    }
    const needle = { x0: ex, y0: ey, x1: ex + Math.cos(ang) * nl, y1: ey + Math.sin(ang) * nl };
    S.needle = needle;
    const a = w(needle.x0, needle.y0),
      b = w(needle.x1, needle.y1);
    B.put(n, a[0], a[1], b[0], b[1], S.holding ? 1.5 : 0.6);
    B.look(
      n++,
      steel,
      steel,
      (small ? 7 : 10.5 * unit) / home.scale,
      S.beckoning && !calm.matches ? ((now * 0.6) % 1.9) - 0.2 : 2,
      3,
    );
  }
  S.seamHead = null;
  if (S.mended && S.want > 0.5 && (S.view === "home" || S.view === "gap")) {
    // Sizes are for a design about as big as a hand, and shrink with a smaller one.
    const size = Math.min(1, 9 / home.scale),
      X = Math.min(
        Math.max(seamX(S.design.box, S.mend) - SEAM_WIDTH / 2, S.design.box[0] - 0.6),
        S.design.box[2] + 2.4 * size,
        (W - 22 - W / 2) / home.scale + home.x,
      ),
      [a, b] = S.design.silhouette(X),
      // Past the design's edge the pin hangs below the links instead of over them.
      crowded = !small && !viewport.short && sx(X) + 14 > element("match").getBoundingClientRect().left,
      drop = crowded
        ? Math.max(0, (element("lang").getBoundingClientRect().bottom + 14 - sy(a - 2 * size)) / home.scale)
        : 0,
      y0 = a - 2 * size + drop,
      y1 = b + 4 * size + drop,
      d = 2.6 * size,
      g = 1.5 * size;
    S.seamY = S.seamY ? [mix(S.seamY[0], y0, 0.2), mix(S.seamY[1], y1, 0.2)] : [y0, y1];
    const [u0, u1] = S.seamY,
      m = Math.min(700, Math.max(1, Math.round((u1 - u0) / (d + g))));
    for (let i = 0; i < m; i++) {
      const y = u0 + ((u1 - u0) * i) / m;
      B.put(n, X, y, X + Math.sin(i * 2.1) * 0.12, y + d, 0.15);
      B.look(n++, sunny, sunny, (0.75 * 9) / Math.max(9, home.scale), (i * 0.37) % 1, 1);
    }
    if (S.view === "home") {
      B.put(n, X, u1 + 2.2 * size, X, u1 - 9 * size, 0.9);
      B.look(n++, sunny, sunny, (small ? 26 : 28) / home.scale, 0.2, 4);
      S.seamHead = [sx(X), sy(u1 + 2.2 * size)];
    }
  }
  if (S.view === "gap" && S.activeGap) {
    const g = S.activeGap,
      [normalX, normalY] = pinDirection(g),
      L = 118 / S.viewport.target.scale,
      s = S.viewport.target.scale;
    for (const q of [-1, 1]) {
      const tx = g.x + (normalX * q * g.width) / 2,
        ty = g.y + (normalY * q * g.width) / 2,
        sw = 0.12 * q;
      const dx = normalX * q - normalY * sw,
        dy = normalY * q + normalX * sw,
        l = Math.hypot(dx, dy);
      B.put(n, tx + (dx / l) * L, ty + (dy / l) * L, tx, ty, 0.35);
      const head = q > 0 ? sunny : [255, 255, 255];
      B.look(n++, head, head, 19 / s, 0.1, 4);
    }
  }
  B.count = n;
  B.sendDyn();
  B.sendStat();
  sampler.send(now);
}
