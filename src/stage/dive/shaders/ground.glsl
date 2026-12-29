#version 300 es
precision highp float;

// Stitches as flat ribbons, end to end: what the cloth is really covered by.
layout(location = 0) in vec2 aCorner; // along 0..1, across -1..1
layout(location = 1) in vec4 aSewn;
layout(location = 2) in vec4 aMended;
uniform vec4 uRect; // left, bottom, width, height
uniform float uClosing;
uniform vec4 uZip;

vec2 moved(vec2 sewn, vec2 mended) {
  float late = clamp(1. - abs(dot(sewn, uZip.xy) - uZip.z) * uZip.w, 0., 1.);
  float t = clamp(uClosing * 1.5 - late * .5, 0., 1.);
  return mix(sewn, mended, t * t * (3. - 2. * t));
}

void main() {
  vec2 a = moved(aSewn.xy, aMended.xy), b = moved(aSewn.zw, aMended.zw), d = b - a;
  float span = max(length(d), .02);
  d /= span;
  vec2 p = a + d * (aCorner.x * (span + .04) - .02) + vec2(-d.y, d.x) * aCorner.y * .255;
  gl_Position = vec4((p - uRect.xy) / uRect.zw * 2. - 1., 0., 1.);
}
