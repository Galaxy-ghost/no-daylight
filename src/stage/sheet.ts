// ---------- the cloth under the hand: a damped sheet, solved on a coarse grid in screen space ----------
export class Sheet {
  nx = 0;
  ny = 0;
  cell = 0;
  margin = 48;
  ux = new Float32Array(0);
  uy = new Float32Array(0);
  height = new Float32Array(0);
  vx = new Float32Array(0);
  vy = new Float32Array(0);
  vh = new Float32Array(0);
  flat = new Float32Array(0);
  out = new Float32Array(0);

  resize(W: number, H: number) {
    this.cell = Math.max(W, H) / 84;

    this.nx = Math.ceil((W + 2 * this.margin) / this.cell) + 1;
    this.ny = Math.ceil((H + 2 * this.margin) / this.cell) + 1;
    const n = this.nx * this.ny;
    for (const k of ["ux", "uy", "height", "vx", "vy", "vh", "flat"] as const) this[k] = new Float32Array(n);
    this.out = new Float32Array(n * 4);
  }
  each(x: number, y: number, R: number, fn: (index: number, weight: number, dx: number, dy: number) => void) {
    const { nx, ny, cell, margin } = this,
      gx = (x + margin) / cell,
      gy = (y + margin) / cell,
      r = (R * 2.2) / cell;
    const x0 = Math.max(1, Math.floor(gx - r)),
      x1 = Math.min(nx - 2, Math.ceil(gx + r)),
      y0 = Math.max(1, Math.floor(gy - r)),
      y1 = Math.min(ny - 2, Math.ceil(gy + r));
    const s = (cell * cell) / (R * R);
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++)
        fn(j * nx + i, Math.exp(-((i - gx) ** 2 + (j - gy) ** 2) * s), (i - gx) * cell, (j - gy) * cell);
  }
  press(x: number, y: number, R: number, f: number) {
    this.each(x, y, R, (k, w) => {
      this.vh[k] += f * w;
    });
  }
  shove(x: number, y: number, R: number, fx: number, fy: number) {
    this.each(x, y, R, (k, w) => {
      this.vx[k] += fx * w;
      this.vy[k] += fy * w;
    });
  }
  hold(x: number, y: number, R: number, dx: number, dy: number, grip: number) {
    this.each(x, y, R, (k, w) => {
      const g = grip * w;
      this.vx[k] += (dx * w - this.ux[k]) * g;
      this.vy[k] += (dy * w - this.uy[k]) * g;
    });
  }
  pinch(x: number, y: number, R: number, amt: number) {
    this.each(x, y, R, (k, w, dx, dy) => {
      this.vx[k] -= dx * w * amt;
      this.vy[k] -= dy * w * amt;
      this.vh[k] += w * amt * 60;
    });
  }
  iron(x: number, y: number, R: number, a: number) {
    this.each(x, y, R, (k, w) => {
      this.flat[k] = Math.min(1, this.flat[k] + a * w);
    });
  }
  step(wind: number, t: number) {
    const { nx, ny, ux, uy, height, vx, vy, vh, flat, out } = this;
    const cu = 0.16,
      ku = 0.02,
      du = 0.8,
      ch = 0.2,
      kh = 0.01,
      dh = 0.925;
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 1; j < ny - 1; j++)
        for (let i = 1, k = j * nx + 1; i < nx - 1; i++, k++) {
          vx[k] = (vx[k] + cu * (ux[k - 1] + ux[k + 1] + ux[k - nx] + ux[k + nx] - 4 * ux[k]) - ku * ux[k]) * du;
          vy[k] = (vy[k] + cu * (uy[k - 1] + uy[k + 1] + uy[k - nx] + uy[k + nx] - 4 * uy[k]) - ku * uy[k]) * du;
          vh[k] =
            (vh[k] +
              ch * (height[k - 1] + height[k + 1] + height[k - nx] + height[k + nx] - 4 * height[k]) -
              kh * height[k]) *
            dh;
        }
      for (let k = 0; k < height.length; k++) {
        ux[k] += vx[k];
        uy[k] += vy[k];
        height[k] += vh[k];
      }
    }
    for (let j = 0, k = 0; j < ny; j++)
      for (let i = 0; i < nx; i++, k++) {
        flat[k] *= 0.988;
        const o = k * 4,
          x = i / nx,
          y = j / ny;
        // a slow draught behind the cloth, so it is never quite still
        const b =
          wind *
          (Math.sin(x * 5.1 + t * 0.52 + 1.3 * Math.sin(y * 3.1 + t * 0.31)) * 9 +
            Math.sin(x * 2.3 - y * 6.7 + t * 0.41) * 6);
        const m = Math.sin((x - 0.5) * 6.28) * Math.sin(t * 0.9) * wind * 1.1;
        out[o] = ux[k] + m;
        out[o + 1] = uy[k];
        out[o + 2] = height[k] + b;
        out[o + 3] = flat[k];
      }
  }
}

// ---------- the pulled thread ----------
export class Rope {
  count;
  x;
  y;
  px;
  py;
  ready;
  constructor(n: number) {
    this.count = n;
    this.x = new Float32Array(n);
    this.y = new Float32Array(n);
    this.px = new Float32Array(n);
    this.py = new Float32Array(n);
    this.ready = false;
  }
  reset(ax: number, ay: number, bx: number, by: number) {
    for (let i = 0; i < this.count; i++) {
      const t = i / (this.count - 1);
      this.x[i] = this.px[i] = ax + (bx - ax) * t;
      this.y[i] = this.py[i] = ay + (by - ay) * t + Math.sin(t * 3.14) * 30;
    }
    this.ready = true;
  }
  pluck(speed: number) {
    const last = this.count - 1;
    for (let i = 1; i < last; i++) this.py[i] += Math.sin((i / last) * Math.PI) * speed;
  }
  step(ax: number, ay: number, bx: number, by: number, len: number, weight: number, taut: number, floor: number) {
    const { count: n, x, y, px, py } = this,
      seg = len / (n - 1);
    for (let i = 1; i < n - 1; i++) {
      const vx = (x[i] - px[i]) * 0.93,
        vy = (y[i] - py[i]) * 0.93;
      px[i] = x[i];
      py[i] = y[i];
      x[i] += vx;
      y[i] += vy + weight;
      const share = i / (n - 1);
      x[i] += (ax + (bx - ax) * share - x[i]) * taut;
      y[i] += (ay + (by - ay) * share - y[i]) * taut;
      if (y[i] > floor) {
        y[i] = floor;
        px[i] = x[i] - vx * 0.4;
      }
    }
    for (let it = 0; it < 40; it++) {
      x[0] = ax;
      y[0] = ay;
      x[n - 1] = bx;
      y[n - 1] = by;
      for (let i = 0; i < n - 1; i++) {
        const dx = x[i + 1] - x[i],
          dy = y[i + 1] - y[i],
          d = Math.hypot(dx, dy) || 1e-3;
        if (d <= seg) continue; // thread goes slack, it does not push
        const f = ((d - seg) / d) * 0.5;
        x[i] += dx * f;
        y[i] += dy * f;
        x[i + 1] -= dx * f;
        y[i + 1] -= dy * f;
      }
    }
    x[0] = ax;
    y[0] = ay;
    x[n - 1] = bx;
    y[n - 1] = by;
  }
}
