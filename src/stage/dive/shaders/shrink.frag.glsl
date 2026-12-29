#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uFrom;
uniform vec2 uTexel;
uniform float uThreshold;
out vec4 colour;

vec3 take(vec2 d) {
  vec3 c = min(texture(uFrom, vUv + d * uTexel).rgb, vec3(24.));
  float m = max(c.r, max(c.g, c.b));
  return c * (uThreshold > 0. ? smoothstep(uThreshold, uThreshold * 3., m) : 1.);
}

void main() {
  vec3 c = (take(vec2(-1.)) + take(vec2(1., -1.)) + take(vec2(-1., 1.)) + take(vec2(1.))) * .125;
  c += take(vec2(0.)) * .25;
  c += (take(vec2(-2., 0.)) + take(vec2(2., 0.)) + take(vec2(0., -2.)) + take(vec2(0., 2.))) * .0625;
  colour = vec4(c, 1.);
}
