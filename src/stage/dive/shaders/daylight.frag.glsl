#version 300 es
precision highp float;
precision highp sampler2D;

// Bare cloth among the stitches lets the window through; bare cloth outside the design only glows.
in vec2 vUv;
uniform sampler2D uCover;
uniform float uCoverTexels;
uniform sampler2D uGap; // this gap's own cells, softened
out vec4 bare;

void main() {
  float open = 1. - textureLod(uCover, vUv, 0.).r;
  float among = smoothstep(.42, .72, textureLod(uCover, vUv, log2(1.9 * uCoverTexels)).r);
  bare = vec4(0., open * max(among * .8, smoothstep(.08, .5, texture(uGap, vUv).r)), 0., 1.);
}
