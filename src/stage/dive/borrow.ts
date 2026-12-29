/** Texture units the dive binds. */
export const units = 3;

const unpacking = [
  "UNPACK_ALIGNMENT",
  "UNPACK_ROW_LENGTH",
  "UNPACK_IMAGE_HEIGHT",
  "UNPACK_SKIP_PIXELS",
  "UNPACK_SKIP_ROWS",
  "UNPACK_SKIP_IMAGES",
  "UNPACK_FLIP_Y_WEBGL",
  "UNPACK_PREMULTIPLY_ALPHA_WEBGL",
] as const;
const switches = [
  "BLEND",
  "CULL_FACE",
  "DEPTH_TEST",
  "SCISSOR_TEST",
  "STENCIL_TEST",
  "POLYGON_OFFSET_FILL",
  "SAMPLE_ALPHA_TO_COVERAGE",
  "SAMPLE_COVERAGE",
  "RASTERIZER_DISCARD",
] as const;

/** Runs `work` from a known state and hands the caller's context back exactly as it was. */
export function borrow<T>(gl: WebGL2RenderingContext, work: () => T): T {
  const program = gl.getParameter(gl.CURRENT_PROGRAM);
  const vertexArray = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
  const arrayBuffer = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
  const unpackBuffer = gl.getParameter(gl.PIXEL_UNPACK_BUFFER_BINDING);
  const drawTarget = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
  const readTarget = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
  const renderbuffer = gl.getParameter(gl.RENDERBUFFER_BINDING);
  const viewport: Int32Array = gl.getParameter(gl.VIEWPORT);
  const mask: boolean[] = gl.getParameter(gl.COLOR_WRITEMASK);
  const depthMask: boolean = gl.getParameter(gl.DEPTH_WRITEMASK);
  const depthFunc: number = gl.getParameter(gl.DEPTH_FUNC);
  const depthRange: Float32Array = gl.getParameter(gl.DEPTH_RANGE);
  const clearColour: Float32Array = gl.getParameter(gl.COLOR_CLEAR_VALUE);
  const clearDepth: number = gl.getParameter(gl.DEPTH_CLEAR_VALUE);
  const blend = [gl.BLEND_SRC_RGB, gl.BLEND_DST_RGB, gl.BLEND_SRC_ALPHA, gl.BLEND_DST_ALPHA].map((name) =>
    gl.getParameter(name),
  ) as [number, number, number, number];
  const equation = [gl.BLEND_EQUATION_RGB, gl.BLEND_EQUATION_ALPHA].map((name) => gl.getParameter(name)) as [
    number,
    number,
  ];
  const on = switches.map((name) => gl.isEnabled(gl[name]));
  const unpack = unpacking.map((name) => gl.getParameter(gl[name]) as number | boolean);
  const activeUnit = gl.getParameter(gl.ACTIVE_TEXTURE);
  const bound = Array.from({ length: units }, (_, unit) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    const held = { texture: gl.getParameter(gl.TEXTURE_BINDING_2D), sampler: gl.getParameter(gl.SAMPLER_BINDING) };
    gl.bindSampler(unit, null);
    return held;
  });

  for (const name of switches) gl.disable(gl[name]);
  for (const name of unpacking) gl.pixelStorei(gl[name], name === "UNPACK_ALIGNMENT" ? 4 : 0);
  gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
  gl.colorMask(true, true, true, true);
  gl.depthMask(true);
  gl.depthFunc(gl.LESS);
  gl.depthRange(0, 1);
  gl.blendEquation(gl.FUNC_ADD);
  gl.clearDepth(1);
  try {
    return work();
  } finally {
    bound.forEach(({ texture, sampler }, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.bindSampler(unit, sampler);
    });
    gl.activeTexture(activeUnit);
    unpacking.forEach((name, i) => {
      gl.pixelStorei(gl[name], unpack[i]);
    });
    switches.forEach((name, i) => {
      if (on[i]) gl.enable(gl[name]);
      else gl.disable(gl[name]);
    });
    gl.blendEquationSeparate(...equation);
    gl.blendFuncSeparate(...blend);
    gl.clearDepth(clearDepth);
    gl.clearColor(clearColour[0], clearColour[1], clearColour[2], clearColour[3]);
    gl.depthRange(depthRange[0], depthRange[1]);
    gl.depthFunc(depthFunc);
    gl.depthMask(depthMask);
    gl.colorMask(mask[0], mask[1], mask[2], mask[3]);
    gl.viewport(viewport[0], viewport[1], viewport[2], viewport[3]);
    gl.bindRenderbuffer(gl.RENDERBUFFER, renderbuffer);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, drawTarget);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, readTarget);
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, unpackBuffer);
    gl.bindBuffer(gl.ARRAY_BUFFER, arrayBuffer);
    gl.bindVertexArray(vertexArray);
    gl.useProgram(program);
  }
}
