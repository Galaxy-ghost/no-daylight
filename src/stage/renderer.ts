import { type Batch, lin, type Sampler } from "./batch.ts";
import { type Bounds, clamp, mix, type Viewport } from "./camera.ts";
import { type Dip, type Embroidery, PULL_WIDTH, SEAM_WIDTH, seamX } from "./geometry.ts";
import type { Graphics } from "./gl.ts";
import * as shaders from "./shaders.ts";
import type { Sheet } from "./sheet.ts";

export interface Patch {
  view: string;
  box: Bounds;
  dye: string;
  type: number;
  kind: number;
  on?: boolean;
  id?: string;
}
export interface Dye {
  dye: string;
  /** The same cloth with the room dark. */
  deep: string;
  pucker: number[];
}
export interface Scene {
  viewport: Viewport;
  art: Embroidery;
  sampler: Sampler;
  misc: Batch;
  sheet: Sheet;
  now: number;
  pull: number;
  record: number | null;
  mend: number;
  dip: Dip | null;
  cloth: number;
  patches: Patch[];
  dyes: Dye[];
  hot: string;
  flood: number;
  activeGap?: { x: number; y: number };
  grab: { x: number; y: number; dx: number; dy: number };
  tug: number[];
  key: number[];
  sun: number[];
  /** How far the dark has run out from the thread, 0 to 1, and how far there is to run in millimetres. */
  night: number;
  nightReach: number;
  /** Where day has come back to, over how wide a band, and how much dark it leaves behind. */
  dawn: { x: number; width: number; left: number };
  exposure: number;
  spill: number;
  /** How bright the window looks through an opening. */
  glow: number;
}
export function renderer(G: Graphics, canvas: HTMLCanvasElement) {
  const { CLOTH_VS, CLOTH_FS, THREAD_VS, THREAD_FS, PATCH_VS, PATCH_FS, QUAD_VS, DOWN_FS, UP_FS, FINAL_FS } = shaders;
  const { gl } = G;
  const prog = {
    cloth: G.prog(CLOTH_VS, CLOTH_FS),
    thread: G.prog(THREAD_VS, THREAD_FS),
    patch: G.prog(PATCH_VS, PATCH_FS),
    down: G.prog(QUAD_VS, DOWN_FS),
    up: G.prog(QUAD_VS, UP_FS),
    final: G.prog(QUAD_VS, FINAL_FS),
  };
  const quadVao = gl.createVertexArray();
  gl.bindVertexArray(quadVao);
  const b = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  let simTex: WebGLTexture,
    fbo: { t: WebGLTexture[]; f: WebGLFramebuffer },
    chain: { t: WebGLTexture; f: WebGLFramebuffer; w: number; h: number }[] = [],
    gridVao: WebGLVertexArrayObject,
    gridN = 0;
  const vb = gl.createBuffer(),
    ib = gl.createBuffer();
  return { resize, draw };
  function resize(sheet: Sheet, scale: number) {
    const W = innerWidth,
      H = innerHeight,
      DPR = scale;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    sheet.resize(W, H);
    const { gl } = G;
    if (simTex) gl.deleteTexture(simTex);
    simTex = G.tex(gl.RGBA16F, sheet.nx, sheet.ny, gl.RGBA, gl.FLOAT, null);
    for (const t of fbo?.t || []) gl.deleteTexture(t);
    const w = canvas.width,
      h = canvas.height;
    const make = (ts: WebGLTexture[]) => {
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      ts.forEach((t, i) => {
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
      });
      gl.drawBuffers(ts.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
      return f;
    };
    const hdr = gl.getExtension("EXT_color_buffer_float")
      ? (a: number, b: number) => G.tex(gl.R11F_G11F_B10F, a, b, gl.RGB, gl.HALF_FLOAT, null)
      : (a: number, b: number) => G.tex(gl.RGBA8, a, b, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const t = [hdr(w, h), G.tex(gl.RGBA8, w, h, gl.RGBA, gl.UNSIGNED_BYTE, null), hdr(w, h)];
    if (fbo) gl.deleteFramebuffer(fbo.f);
    fbo = { t, f: make(t) };
    for (const c of chain || []) {
      gl.deleteTexture(c.t);
      gl.deleteFramebuffer(c.f);
    }
    chain = [];
    let a = w,
      b = h;
    for (let i = 0; i < 6; i++) {
      a = Math.max(2, a >> 1);
      b = Math.max(2, b >> 1);
      const q = hdr(a, b);
      chain.push({ t: q, f: make([q]), w: a, h: b });
    }
    const cx = 110,
      cy = Math.round((110 * H) / W) || 60,
      V = [],
      I = [];
    for (let j = 0; j <= cy; j++) for (let i = 0; i <= cx; i++) V.push(i / cx, j / cy);
    for (let j = 0; j < cy; j++)
      for (let i = 0; i < cx; i++) {
        const k = j * (cx + 1) + i;
        I.push(k, k + 1, k + cx + 1, k + 1, k + cx + 2, k + cx + 1);
      }
    if (gridVao) gl.deleteVertexArray(gridVao);
    gridVao = gl.createVertexArray();
    gl.bindVertexArray(gridVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(V), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(I), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    gridN = I.length;
  }

  function draw(scene: Scene) {
    const {
      viewport,
      art,
      sampler,
      misc,
      sheet,
      now,
      pull,
      record,
      mend,
      dip,
      cloth,
      patches,
      dyes,
      hot,
      flood,
      grab,
      tug,
      key,
      sun,
      night,
      nightReach,
      dawn,
      exposure,
      spill,
      glow,
    } = scene;
    const { width: W, height: H, camera: cam, screenX: sx, screenY: sy } = viewport;
    const { design, grid } = art;
    const DPR = canvas.width / W,
      from = dip?.from ?? cloth;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    gl.blendEquation(gl.FUNC_ADD);
    function common(p: typeof prog.cloth, quiet: number) {
      const u = p.u;
      gl.useProgram(p.p);
      gl.uniform2f(u.uView, W, H);
      gl.uniform3f(u.uCam, cam.x, cam.y, cam.scale);
      gl.uniform1f(u.uTime, now);
      gl.uniform1f(u.uPull, pull);
      gl.uniform1f(u.uUni, Number(record !== null));
      gl.uniform1f(u.uDpr, DPR);
      gl.uniform2f(u.uDusk, night, nightReach);
      gl.uniform3f(u.uDawn, dawn.x, dawn.width, dawn.left);
      gl.uniform1f(u.uQuiet, quiet);
      gl.uniform4f(u.uTail, design.x[design.tail], design.y[design.tail], design.reach, PULL_WIDTH);
      gl.uniform4f(u.uSimMap, sheet.margin, sheet.cell, sheet.nx, sheet.ny);
      gl.uniform1i(u.uSim, 0);
      gl.uniform1i(u.uPuck, 1);
      gl.uniform4fv(u.uPuckRect, art.relief.rect);
      const a = dyes[from].pucker,
        b = dyes[cloth].pucker,
        k = dip ? clamp(dip.radius / dip.extent) : 1;
      gl.uniform3f(u.uPuckAmp, mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k));
      const tg = tug;
      gl.uniform4fv(u.uGrab, [grab.x, grab.y, grab.dx, grab.dy, ...tg]);
      gl.uniform3fv(u.uKey, key);
      gl.uniform2f(u.uSun, sun[0], sun[1]);
    }
    G.bind(0, simTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, sheet.nx, sheet.ny, gl.RGBA, gl.FLOAT, sheet.out);
    G.bind(1, art.relief.texture);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.f);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);
    let p = prog.cloth,
      u = p.u;
    common(p, 0);
    G.bind(2, dip ? art.prior : art.texture);
    G.bind(3, art.texture);
    gl.uniform1i(u.uGapA, 2);
    gl.uniform1i(u.uGapB, 3);
    gl.uniform4fv(u.uGapRectA, [grid.x, grid.y, grid.w / grid.r, grid.h / grid.r]);
    gl.uniform3fv(u.uDyeA, lin(dyes[from].dye));
    gl.uniform3fv(u.uDyeB, lin(dyes[cloth].dye));
    gl.uniform3fv(u.uDeepA, lin(dyes[from].deep));
    gl.uniform3fv(u.uDeepB, lin(dyes[cloth].deep));
    gl.uniform1i(u.uTypeA, from);
    gl.uniform1i(u.uTypeB, cloth);
    gl.uniform4f(u.uDip, dip?.origin[0] ?? 0, dip?.origin[1] ?? 0, dip?.radius ?? 1e4, 5);
    gl.uniform1f(u.uMendX, seamX(design.box, mend));
    gl.uniform1f(u.uMendW, SEAM_WIDTH);
    gl.uniform1f(u.uGapGain, glow);
    gl.uniform1f(u.uSunI, 0.88);
    gl.bindVertexArray(gridVao);
    gl.drawElements(gl.TRIANGLES, gridN, gl.UNSIGNED_INT, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const patch = (kind: number) => {
      for (const q of patches) {
        if (q.kind !== kind || q.on) continue;
        const x0 = sx(q.box[0]),
          y0 = sy(q.box[1]),
          x1 = sx(q.box[2]),
          y1 = sy(q.box[3]);
        if (x1 < 0 || y1 < 0 || x0 > W || y0 > H) continue;
        const p = prog.patch,
          u = p.u;
        common(p, kind ? 0.2 : 0.4);
        gl.uniform4f(u.uBox, x0, y0, x1, y1);
        gl.uniform2f(u.uPad, 26, 26);
        gl.uniform3fv(u.uDye, lin(q.dye));
        gl.uniform1i(u.uKind, q.kind);
        gl.uniform1i(u.uType, q.type);
        gl.uniform1f(u.uMM, cam.scale);
        gl.uniform1f(u.uLiftP, q.id && hot === `l${q.id}` ? 0.8 : 0.15);
        gl.uniform1f(u.uLive, 0);
        gl.bindVertexArray(quadVao);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    };
    patch(0);
    common(prog.thread, 0.62);
    art.batch.draw();
    gl.uniform1f(prog.thread.u.uQuiet, 0.12);
    misc.draw();
    sampler.batch.draw();
    patch(1);
    common(prog.thread, 0.12);
    sampler.top.draw();
    gl.disable(gl.BLEND);
    p = prog.down;
    gl.useProgram(p.p);
    gl.bindVertexArray(quadVao);
    let src = fbo.t[2],
      pw = canvas.width,
      ph = canvas.height;
    chain.forEach((c, i) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, c.f);
      gl.viewport(0, 0, c.w, c.h);
      G.bind(0, src);
      gl.uniform1i(p.u.uT, 0);
      gl.uniform2f(p.u.uPx, 1 / pw, 1 / ph);
      gl.uniform1f(p.u.uCut, i ? 0 : 1.15);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      src = c.t;
      pw = c.w;
      ph = c.h;
    });
    p = prog.up;
    gl.useProgram(p.p);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = chain.length - 1; i > 0; i--) {
      const c = chain[i],
        d = chain[i - 1];
      gl.bindFramebuffer(gl.FRAMEBUFFER, d.f);
      gl.viewport(0, 0, d.w, d.h);
      G.bind(0, c.t);
      gl.uniform1i(p.u.uT, 0);
      gl.uniform2f(p.u.uPx, 1 / c.w, 1 / c.h);
      gl.uniform1f(p.u.uK, 0.85);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    p = prog.final;
    gl.useProgram(p.p);
    gl.uniform1f(p.u.uFlood, flood);
    const origin = scene.activeGap;
    if (flood && origin) gl.uniform2f(p.u.uOrigin, sx(origin.x) / W, 1 - sy(origin.y) / H);
    gl.uniform1f(p.u.uExposure, exposure);
    gl.uniform1f(p.u.uSpill, spill);
    (
      [
        ["uC0", fbo.t[0]],
        ["uC1", fbo.t[1]],
        ["uC2", fbo.t[2]],
        ["uB0", chain[0].t],
        ["uB1", chain[1].t],
      ] as const
    ).forEach(([n, t], i) => {
      G.bind(i, t);
      gl.uniform1i(p.u[n], i);
    });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }
}
