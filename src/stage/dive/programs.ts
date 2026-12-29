import cloth from "./shaders/cloth.frag.glsl?raw";
import clothPlace from "./shaders/cloth.vert.glsl?raw";
import cover from "./shaders/cover.frag.glsl?raw";
import daylight from "./shaders/daylight.frag.glsl?raw";
import depth from "./shaders/depth.frag.glsl?raw";
import fibre from "./shaders/fibre.frag.glsl?raw";
import fibrePlace from "./shaders/fibre.vert.glsl?raw";
import ribbonPlace from "./shaders/ground.glsl?raw";
import height from "./shaders/height.frag.glsl?raw";
import knit from "./shaders/knit.glsl?raw";
import light from "./shaders/light.glsl?raw";
import mote from "./shaders/mote.frag.glsl?raw";
import motePlace from "./shaders/mote.vert.glsl?raw";
import picture from "./shaders/picture.frag.glsl?raw";
import room from "./shaders/room.frag.glsl?raw";
import screenPlace from "./shaders/screen.vert.glsl?raw";
import shrink from "./shaders/shrink.frag.glsl?raw";
import spread from "./shaders/spread.frag.glsl?raw";
import stitch from "./shaders/stitch.frag.glsl?raw";
import stitchPlace from "./shaders/stitch.vert.glsl?raw";

const precise = "#version 300 es\nprecision highp float;\n";

/** Vertex and fragment source of every program. */
const sources = {
  stitch: [stitchPlace, light + stitch],
  stitchDepth: [stitchPlace, depth],
  stitchHeight: [stitchPlace, height],
  ribbon: [ribbonPlace, cover],
  daylight: [screenPlace, daylight],
  cloth: [precise + knit + clothPlace, light + knit + cloth],
  fibre: [fibrePlace, light + fibre],
  mote: [motePlace, light + mote],
  room: [screenPlace, light + room],
  shrink: [screenPlace, shrink],
  spread: [screenPlace, spread],
  picture: [screenPlace, picture],
} as const;

export type ProgramName = keyof typeof sources;

export interface Program {
  handle: WebGLProgram;
  at: Record<string, WebGLUniformLocation>;
}

/** Compiles everything without waiting for it, so the graphics driver can work while the page goes on. */
export class Programs {
  private readonly gl: WebGL2RenderingContext;
  private readonly parallel: KHR_parallel_shader_compile | null;
  private readonly handles = new Map<ProgramName, WebGLProgram>();
  private readonly linked = new Map<ProgramName, Program>();

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.parallel = gl.getExtension("KHR_parallel_shader_compile");
    for (const [name, [vertex, fragment]] of Object.entries(sources)) {
      const program = gl.createProgram();
      for (const [type, source] of [
        [gl.VERTEX_SHADER, vertex],
        [gl.FRAGMENT_SHADER, fragment],
      ] as const) {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(program);
      this.handles.set(name as ProgramName, program);
    }
  }

  /** True once using the programs no longer waits for the driver. */
  settled(): boolean {
    if (!this.parallel) return true;
    const { COMPLETION_STATUS_KHR } = this.parallel;
    return [...this.handles.values()].every((program) => this.gl.getProgramParameter(program, COMPLETION_STATUS_KHR));
  }

  get(name: ProgramName): Program {
    const known = this.linked.get(name);
    if (known) return known;
    const { gl } = this;
    const handle = this.handles.get(name)!;
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS) && !gl.isContextLost()) {
      const logs = (gl.getAttachedShaders(handle) ?? []).map((shader) => gl.getShaderInfoLog(shader));
      throw new Error(`The dive's "${name}" program did not link. ${gl.getProgramInfoLog(handle)} ${logs.join(" ")}`);
    }
    const at: Record<string, WebGLUniformLocation> = {};
    const count = gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS) ?? 0;
    for (let i = 0; i < count; i++) {
      const { name: uniform } = gl.getActiveUniform(handle, i)!;
      at[uniform] = gl.getUniformLocation(handle, uniform)!;
    }
    const program = { handle, at };
    this.linked.set(name, program);
    return program;
  }

  dispose() {
    for (const program of this.handles.values()) this.gl.deleteProgram(program);
  }
}
