export interface Target {
  frame: WebGLFramebuffer;
  texture: WebGLTexture;
  width: number;
  height: number;
}

interface Layout {
  width: number;
  height: number;
  format: "R8" | "RG16F" | "RGBA16F" | "RGBA8";
  mips: boolean;
  depth: boolean;
}

/** The dive cannot do without a picture brighter than white. */
export function allowBrightPictures(gl: WebGL2RenderingContext) {
  if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float"))
    throw new Error("The dive needs EXT_color_buffer_float or EXT_color_buffer_half_float.");
}

/** A texture to draw into, and what it takes to draw into it. */
export class Canvas implements Target {
  readonly frame: WebGLFramebuffer;
  readonly texture: WebGLTexture;
  readonly width: number;
  readonly height: number;
  private readonly depth: WebGLRenderbuffer | null;
  private readonly gl: WebGL2RenderingContext;

  constructor(gl: WebGL2RenderingContext, { width, height, format, mips, depth }: Layout) {
    this.gl = gl;
    this.width = width;
    this.height = height;
    this.texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    const levels = mips ? Math.floor(Math.log2(Math.max(width, height))) + 1 : 1;
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl[format], width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
    this.depth = depth ? gl.createRenderbuffer() : null;
    if (this.depth) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depth);
    }
  }

  dispose() {
    this.gl.deleteFramebuffer(this.frame);
    this.gl.deleteTexture(this.texture);
    this.gl.deleteRenderbuffer(this.depth);
  }
}

/** Where the view is drawn before it becomes a picture: smooth edges, light without an upper limit, and its glare. */
export class Exposure {
  readonly width: number;
  readonly height: number;
  readonly frame: WebGLFramebuffer;
  readonly scene: Canvas;
  /** Each half the size of the one before it. */
  readonly glare: Canvas[];
  private readonly colour: WebGLRenderbuffer;
  private readonly depth: WebGLRenderbuffer;
  private readonly gl: WebGL2RenderingContext;

  constructor(gl: WebGL2RenderingContext, width: number, height: number) {
    this.gl = gl;
    this.width = width;
    this.height = height;
    const offered: Int32Array = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
    const samples = Math.min(4, offered[0] ?? 0);
    this.frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    const attach = (format: number, point: number) => {
      const buffer = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, point, gl.RENDERBUFFER, buffer);
      return buffer;
    };
    this.colour = attach(gl.RGBA16F, gl.COLOR_ATTACHMENT0);
    this.depth = attach(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT);
    const canvas = (share: number) =>
      new Canvas(gl, {
        width: Math.max(1, Math.round(width * share)),
        height: Math.max(1, Math.round(height * share)),
        format: "RGBA16F",
        mips: false,
        depth: false,
      });
    this.scene = canvas(1);
    this.glare = [2, 4, 8, 16, 32, 64].map((part) => canvas(1 / part));
  }

  dispose() {
    const { gl } = this;
    gl.deleteFramebuffer(this.frame);
    gl.deleteRenderbuffer(this.colour);
    gl.deleteRenderbuffer(this.depth);
    this.scene.dispose();
    for (const canvas of this.glare) canvas.dispose();
  }
}
