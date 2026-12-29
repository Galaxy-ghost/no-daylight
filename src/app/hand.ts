import { clamp, mix } from "../stage/camera.ts";
import { descend } from "./depth.ts";
import { go, pullTo, scrub, toGap } from "./movement.ts";
import { calm, type Drag, type State } from "./state.ts";

export function gestures(S: State, canvas: HTMLCanvasElement, signal: AbortSignal) {
  const { hand, rope, sheet, grab, drags } = S;
  const world = (x: number, y: number) => S.viewport.world(x, y, S.viewport.camera);
  const nearRope = (x: number, y: number) => {
    if (S.view !== "home" && S.view !== "sew") return false;
    const e = S.needle;
    const t = clamp(
      ((x - e.x0) * (e.x1 - e.x0) + (y - e.y0) * (e.y1 - e.y0)) / ((e.x1 - e.x0) ** 2 + (e.y1 - e.y0) ** 2 || 1),
    );
    if (Math.hypot(x - mix(e.x0, e.x1, t), y - mix(e.y0, e.y1, t)) < 30) return true;
    for (let i = 6; i < rope.count; i++) if (Math.hypot(rope.x[i] - x, rope.y[i] - y) < 18) return true;
    return false;
  };
  const nearSeam = (x: number, y: number) =>
    S.mended && S.view === "home" && S.seamHead && Math.hypot(S.seamHead[0] - x, S.seamHead[1] - y) < 34;
  const alongTrack = (x: number, y: number) => {
    const dx = S.track.x1 - S.track.x0,
      dy = S.track.y1 - S.track.y0;
    return ((x - S.track.x0) * dx + (y - S.track.y0) * dy) / (dx * dx + dy * dy);
  };
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (S.depth || drags.size >= 2) return;
      canvas.setPointerCapture(e.pointerId);
      hand.x = e.clientX;
      hand.y = e.clientY;
      const d: Drag = {
        offset: 0,
        span: 0,
        x: e.clientX,
        y: e.clientY,
        x0: e.clientX,
        y0: e.clientY,
        time: S.now,
        moved: 0,
        kind: "cloth",
      };
      if (drags.size === 1) {
        const o = [...drags.values()][0];
        if (o.kind === "cloth") {
          o.kind = d.kind = "zoom";
          grab.on = false;
          o.span = d.span = Math.hypot(o.x - d.x, o.y - d.y);
        }
      } else if (nearRope(d.x, d.y)) {
        d.kind = "thread";
        S.auto = null;
        S.armed = true;
        d.offset = (S.view === "sew" ? (S.record ?? 0) / S.design.move.length : S.pull) - alongTrack(d.x, d.y);
        S.playing = false;
        S.holding = true;
      } else if (nearSeam(d.x, d.y)) {
        d.kind = "seam";
        S.mendRun = null;
        S.firstMend = false;
        d.offset = S.seamHead![0] - d.x;
      } else {
        grab.on = true;
        grab.x = d.x;
        grab.y = d.y;
        grab.tx = 0;
        grab.ty = 0;
        sheet.press(d.x, d.y, 60, 5);
      }
      drags.set(e.pointerId, d);
      canvas.style.cursor = "grabbing";
    },
    { signal },
  );
  canvas.addEventListener(
    "pointermove",
    (e) => {
      const vx = e.clientX - hand.x,
        vy = e.clientY - hand.y;
      hand.x = e.clientX;
      hand.y = e.clientY;
      hand.over = true;
      const d = drags.get(e.pointerId),
        sp = Math.hypot(vx, vy);
      if (S.depth) {
        S.depth.look = {
          x: clamp((hand.x / innerWidth) * 2 - 1, -1, 1),
          y: clamp((hand.y / innerHeight) * 2 - 1, -1, 1),
        };
        return;
      }
      if (!d) {
        if (!calm.matches) {
          canvas.style.cursor = nearRope(hand.x, hand.y) || nearSeam(hand.x, hand.y) ? "grab" : "default";
          if (sp > 0) sheet.iron(hand.x, hand.y, 74, Math.min(0.22, sp * 0.012));
        }
        return;
      }
      const dx = e.clientX - d.x,
        dy = e.clientY - d.y;
      d.x = e.clientX;
      d.y = e.clientY;
      d.moved += Math.hypot(dx, dy);
      if (d.kind === "thread") {
        const v = clamp(alongTrack(d.x, d.y) + d.offset);
        S.lift = clamp((d.y - mix(S.track.y0, S.track.y1, v)) * 0.3, -26, 26);
        if (S.view === "sew") {
          scrub(S, v);
        } else pullTo(S, v, 0);
      } else if (d.kind === "seam") {
        const b = S.design.box,
          X = world(d.x + d.offset, 0)[0];
        S.wantMend = S.mend = clamp((X - b[0] + 4) / (b[2] - b[0] + 8));
        S.dynamic = true;
        S.dirty = true;
      } else if (d.kind === "zoom") {
        const [a, b] = [...drags.values()];
        const span = Math.hypot(a.x - b.x, a.y - b.y),
          cx = (a.x + b.x) / 2,
          cy = (a.y + b.y) / 2;
        zoomAt(cx, cy, span / (d.span || span));
        pan(dx / 2, dy / 2);
        sheet.pinch(cx, cy, 90, clamp((d.span || span) - span, -1, 1) * 0.02);
        a.span = b.span = span;
      } else if (S.view === "gap" && d.kind !== "spent") {
        pan(dx * 0.9, dy * 0.9);
        sheet.shove(d.x, d.y, 110, dx * 0.12, dy * 0.12);
      } else {
        grab.tx = d.x - d.x0;
        grab.ty = d.y - d.y0;
      }
    },
    { signal },
  );
  const lift = (e: PointerEvent) => {
    const d = drags.get(e.pointerId);
    if (!d) return;
    drags.delete(e.pointerId);
    canvas.style.cursor = "default";
    for (const o of drags.values()) {
      if (o.kind === "zoom") o.kind = "spent";
    }
    if (d.kind === "thread") {
      S.holding = false;
      S.lift = 0;
      if (S.view !== "sew") {
        S.want = S.want > 0.9 ? 1 : S.want < 0.07 ? 0 : clamp(S.want - 0.02);
        if (e.type === "pointerup" && d.moved < 5) pullTo(S, S.pull < 0.5 ? 1 : 0, 2);
      }
      S.dirty = true;
    }
    if (d.kind === "seam") {
      S.dynamic = true;
      S.wantMend = S.mend = S.mend > 0.95 ? 1 : S.mend < 0.04 ? 0 : S.mend;
      S.dirty = true;
    }
    if (d.kind === "cloth") {
      grab.on = false;
      if (e.type === "pointerup" && d.moved < 6 && S.now - d.time < 0.5) {
        const w = world(d.x, d.y);
        let best = -1,
          bd = (7 * 9) / S.viewport.camera.scale;
        const gaps = S.view === "gap" ? S.tour : ((S.mend === 1 ? S.result?.after : S.prediction)?.gaps ?? []);
        gaps.forEach((g, i) => {
          const q = Math.hypot(g.x - w[0], g.y - w[1]);
          if (q < bd && S.pull > 0.1) {
            bd = q;
            best = i;
          }
        });
        if (best >= 0 && S.view !== "match" && S.view !== "sew") toGap(S, best);
      }
    }
  };
  canvas.addEventListener("pointerup", lift, { signal });
  canvas.addEventListener("pointercancel", lift, { signal });
  canvas.addEventListener(
    "pointerleave",
    () => {
      hand.over = false;
    },
    { signal },
  );

  function pan(dx: number, dy: number) {
    const { viewport } = S;
    viewport.camera.x -= dx / viewport.camera.scale;
    viewport.camera.y -= dy / viewport.camera.scale;
    viewport.flight = null;
    S.settle = S.now + 0.12;
  }
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0016));
    },
    { passive: false, signal },
  );
  function zoomAt(x: number, y: number, k: number) {
    if (S.view === "match" || S.view === "sew" || S.depth) return;
    const { viewport } = S;
    const { camera, home, width, height } = viewport;
    const scale = clamp(camera.scale * k, home.scale, Math.max(86, home.scale * 4));
    if (scale <= home.scale * 1.01 && k < 1) {
      if (S.view === "gap") go(S, "home", false);
      return;
    }
    const point = world(x, y);
    if (S.view === "home") {
      S.view = "gap";
      S.armed = true;
      S.tour = S.gaps;
      S.gap = -1;
    }
    let nearby = -1,
      nearest = 65;
    S.tour.forEach((gap, index) => {
      const distance = Math.hypot(gap.x - point[0], gap.y - point[1]) * camera.scale;
      if (distance < nearest) {
        nearby = index;
        nearest = distance;
      }
    });
    if (nearby >= 0) S.gap = nearby;
    if (
      k > 1 &&
      scale >= 65 &&
      S.activeGap &&
      Math.hypot(S.activeGap.x - camera.x, S.activeGap.y - camera.y) * camera.scale < height * 0.55
    ) {
      descend(S);
      if (S.depth) return;
    }
    viewport.flight = null;
    viewport.camera = { scale, x: point[0] - (x - width / 2) / scale, y: point[1] - (y - height / 2) / scale };
    S.settle = S.now + 0.17;
  }
}
