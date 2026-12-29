#version 300 es
precision highp float;

// Dust in the light over the gap.
layout(location = 0) in vec3 aCorner; // corner -1..1 twice, which mote
uniform mat4 uView;
uniform vec3 uEye;
uniform vec4 uAir; // where the dust hangs: x, y, heading
uniform float uSway;
out vec2 vCorner;
out vec3 vAt;

float pick(float n) {
  return fract(sin(n * 78.233) * 43758.5453);
}

void main() {
  float m = aCorner.z;
  float rise = fract(pick(m + 3.) + uSway * .012 * (.4 + pick(m + 5.)));
  vec2 ahead = uAir.zw, side = vec2(-ahead.y, ahead.x);
  vec2 p = uAir.xy + ahead * (.7 + 3.6 * pick(m)) + side * (pick(m + 1.) - .5) * 1.1;
  p += .05 * vec2(sin(uSway * .31 + m), cos(uSway * .27 + m * 2.));
  vec3 at = vec3(p, .1 + rise * 1.1);
  vec3 view = normalize(uEye - at), right = normalize(vec3(-view.y, view.x, 0.));
  vAt = at + (right * aCorner.x + cross(view, right) * aCorner.y) * (.003 + .006 * pick(m + 2.));
  vCorner = aCorner.xy;
  gl_Position = uView * vec4(vAt, 1.);
}
