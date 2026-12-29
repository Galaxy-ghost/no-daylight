import type { Surroundings } from "./surroundings.ts";
import type { Vantage } from "./vantage.ts";

/** Floats per stitch: both ends sewn, both ends mended, its bed and its colour. */
const stride = 16;
const fibresPerStitch = 6;
const fibreSteps = 12;
const motes = 70;
/** Stitches further behind the eye than this only cast shadows. */
const behind = 1.8;

interface Mesh {
  array: WebGLVertexArrayObject;
  indices: number;
}

/** The rings and facets of a thread, and how far from the eye it is still good enough. */
const threads = [
  { rings: 96, facets: 26, until: 1.7 },
  { rings: 64, facets: 20, until: 6.5 },
  { rings: 14, facets: 7, until: Number.POSITIVE_INFINITY },
];

function grid(columns: number, rows: number, at: (u: number, v: number) => number[]) {
  const corners: number[] = [];
  const indices: number[] = [];
  for (let row = 0; row <= rows; row++)
    for (let column = 0; column <= columns; column++) corners.push(...at(column / columns, row / rows));
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const k = row * (columns + 1) + column;
      indices.push(k, k + 1, k + columns + 1, k + 1, k + columns + 2, k + columns + 1);
    }
  }
  return { corners, indices };
}

/** All geometry. The shapes are made once, the stitches are poured in for each gap. */
export class Meshes {
  private readonly gl: WebGL2RenderingContext;
  private readonly buffers: WebGLBuffer[] = [];
  private readonly stitches: WebGLBuffer;
  private readonly ropes: Mesh[];
  private readonly shadow: Mesh;
  private readonly fibres: Mesh;
  private readonly ribbon: Mesh;
  private readonly cloth: Mesh;
  private readonly dust: Mesh;
  private readonly nothing: WebGLVertexArrayObject;
  /** Where each kind of rope starts among the stitches, sorted from near to far. */
  private starts = [0, 0, 0, 0];
  private count = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.stitches = gl.createBuffer();
    const rope = ({ rings, facets }: { rings: number; facets: number }) =>
      this.shape(
        2,
        grid(facets, rings, (u, v) => [v, -0.7 + u * (Math.PI + 1.4)]),
      );
    this.ropes = threads.map(rope);
    this.shadow = rope({ rings: 10, facets: 5 });
    this.ribbon = this.shape(
      2,
      grid(1, 1, (u, v) => [v, u * 2 - 1]),
    );
    const strands = grid(1, fibreSteps, (u, v) => [v, u * 2 - 1]);
    const tuft = { corners: [] as number[], indices: [] as number[] };
    for (let f = 0; f < fibresPerStitch; f++) {
      const first = tuft.corners.length / 3;
      for (let i = 0; i < strands.corners.length; i += 2)
        tuft.corners.push(strands.corners[i], strands.corners[i + 1], f);
      tuft.indices.push(...strands.indices.map((k) => first + k));
    }
    this.fibres = this.shape(3, tuft);
    const packed = (t: number) => Math.sign(t) * Math.abs(t) ** 1.8;
    this.cloth = this.shape(
      2,
      grid(240, 200, (u, v) => [packed(u * 2 - 1), packed(v * 1.4 - 0.4)]),
    );
    const specks = { corners: [] as number[], indices: [] as number[] };
    for (let m = 0; m < motes; m++) {
      const k = m * 4;
      specks.corners.push(-1, -1, m, 1, -1, m, 1, 1, m, -1, 1, m);
      specks.indices.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    this.dust = this.shape(3, specks);
    this.nothing = gl.createVertexArray();
  }

  private shape(size: number, { corners, indices }: { corners: number[]; indices: number[] }): Mesh {
    const { gl } = this;
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    const [places, order] = [gl.createBuffer(), gl.createBuffer()];
    gl.bindBuffer(gl.ARRAY_BUFFER, places);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, size, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    this.buffers.push(places, order);
    return { array, indices: indices.length };
  }

  /** Points a mesh at the stitches from `first` on. */
  private thread({ array }: Mesh, first: number, attributes: number) {
    const { gl } = this;
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.stitches);
    for (let i = 0; i < attributes; i++) {
      gl.enableVertexAttribArray(i + 1);
      gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, stride * 4, (first * stride + i * 4) * 4);
      gl.vertexAttribDivisor(i + 1, 1);
    }
  }

  /** Takes over the stitches around one gap, sorted from near to far. */
  pour({ count, sewn, mended, bed, colour }: Surroundings, { x, y, heading }: Vantage) {
    const { gl } = this;
    const [hx, hy] = [Math.cos(heading), Math.sin(heading)];
    const far = new Float32Array(count);
    for (let s = 0; s < count; s++) {
      const [ax, ay, bx, by] = sewn.subarray(s * 4, s * 4 + 4);
      const [dx, dy] = [bx - ax, by - ay];
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
      const ahead = Math.max((ax - x) * hx + (ay - y) * hy, (bx - x) * hx + (by - y) * hy);
      far[s] = Math.hypot(ax + dx * t - x, ay + dy * t - y) + (ahead < -behind ? 1000 : 0);
    }
    const order = Uint32Array.from(far, (_, s) => s).sort((a, b) => far[a] - far[b]);
    const data = new Float32Array(count * stride);
    order.forEach((s, i) => {
      [sewn, mended, bed, colour].forEach((part, p) => {
        data.set(part.subarray(s * 4, s * 4 + 4), i * stride + p * 4);
      });
    });
    const within = (limit: number) => {
      const i = order.findIndex((s) => far[s] > limit);
      return i < 0 ? count : i;
    };
    this.count = count;
    this.starts = [0, within(threads[0].until), within(threads[1].until), within(900)];

    gl.bindBuffer(gl.ARRAY_BUFFER, this.stitches);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    this.ropes.forEach((mesh, i) => {
      this.thread(mesh, this.starts[i], 4);
    });
    this.thread(this.shadow, 0, 4);
    this.thread(this.fibres, 0, 4);
    this.thread(this.ribbon, 0, 2);
  }

  private instanced({ array, indices }: Mesh, count: number) {
    if (count === 0) return;
    const { gl } = this;
    gl.bindVertexArray(array);
    gl.drawElementsInstanced(gl.TRIANGLES, indices, gl.UNSIGNED_SHORT, 0, count);
  }

  /** Every stitch in sight. `before` learns how much relief this distance deserves. */
  drawRopes(before: (relief: number) => void) {
    this.ropes.forEach((mesh, i) => {
      before(i < 2 ? 1 : 0);
      this.instanced(mesh, this.starts[i + 1] - this.starts[i]);
    });
  }

  drawShadows() {
    this.instanced(this.shadow, this.count);
  }

  drawRibbons() {
    this.instanced(this.ribbon, this.count);
  }

  drawFibres() {
    this.instanced(this.fibres, this.starts[1]);
  }

  drawCloth() {
    this.instanced(this.cloth, 1);
  }

  drawDust() {
    this.instanced(this.dust, 1);
  }

  drawScreen() {
    const { gl } = this;
    gl.bindVertexArray(this.nothing);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose() {
    const { gl } = this;
    for (const { array } of [...this.ropes, this.shadow, this.fibres, this.ribbon, this.cloth, this.dust])
      gl.deleteVertexArray(array);
    gl.deleteVertexArray(this.nothing);
    for (const buffer of [...this.buffers, this.stitches]) gl.deleteBuffer(buffer);
  }
}
