#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
uniform sampler2D uFrom;
uniform vec2 uTexel;
out vec4 colour;

void main() {
  vec3 c = texture(uFrom, vUv).rgb * 4.;
  for (int i = 0; i < 4; i++) {
    vec2 d = vec2(i < 2 ? -1. : 1., (i & 1) == 0 ? -1. : 1.);
    c += texture(uFrom, vUv + d * uTexel).rgb;
    c += texture(uFrom, vUv + vec2(i < 2 ? d.y : 0., i < 2 ? 0. : d.y) * uTexel).rgb * 2.;
  }
  colour = vec4(c / 16. * .8, 1.);
}
