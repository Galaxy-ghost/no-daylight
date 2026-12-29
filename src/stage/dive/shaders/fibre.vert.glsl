#version 300 es
precision highp float;

// Loose filaments that stand off the threads nearest the eye.
layout(location = 0) in vec3 aPlace; // along the fibre 0..1, side -1 or 1, which fibre
layout(location = 1) in vec4 aSewn;
layout(location = 2) in vec4 aMended;
layout(location = 3) in vec4 aBed;
layout(location = 4) in vec4 aColour;
uniform mat4 uView;
uniform vec3 uEye;
uniform float uClosing;
uniform vec4 uZip;
uniform float uSway;
out vec3 vAt;
out vec3 vAlong;
flat out vec4 vColour;

float pick(float n) {
  return fract(sin(n * 12.9898) * 43758.5453);
}

vec2 moved(vec2 sewn, vec2 mended) {
  float late = clamp(1. - abs(dot(sewn, uZip.xy) - uZip.z) * uZip.w, 0., 1.);
  float t = clamp(uClosing * 1.5 - late * .5, 0., 1.);
  return mix(sewn, mended, t * t * (3. - 2. * t));
}

// Leaves the thread along the thread, then curls away from it.
vec3 fibreAt(float t, float seed, vec2 a, vec2 d, float span) {
  float place = .22 + .56 * pick(seed + 1.), angle = .5 + pick(seed) * 2.14;
  float bed = place < .5 ? mix(aBed.x, aBed.y, smoothstep(0., .42, place)) : mix(aBed.z, aBed.y, smoothstep(0., .42, 1. - place));
  vec3 ahead = vec3(d * (pick(seed + 4.) > .5 ? 1. : -1.), 0.), side = vec3(-d.y, d.x, 0.);
  vec3 away = normalize(side * cos(angle) + vec3(0., 0., sin(angle)));
  vec3 root = vec3(a + d * span * place, bed + .19 + aBed.w * 4. * place * (1. - place)) + away * .19;
  float reach = .08 + .75 * pow(pick(seed + 2.), 3.), bend = .5 + 3.2 * pick(seed + 3.), turned = bend * t;
  vec3 p = root + reach * (ahead * sin(turned) + away * (1. - cos(turned))) / bend;
  p += side * reach * t * t * (pick(seed + 6.) - .5) * .9;
  float loose = t * t * reach;
  return p + loose * .09 * vec3(sin(uSway * .9 + seed), cos(uSway * .7 + seed * 2.), sin(uSway * .6 + seed * 3.) * .5);
}

void main() {
  vec2 a = moved(aSewn.xy, aMended.xy), b = moved(aSewn.zw, aMended.zw), d = b - a;
  float span = max(length(d), .05);
  d /= span;
  float seed = aColour.a * 91.7 + aPlace.z * 7.13;
  vec3 p = fibreAt(aPlace.x, seed, a, d, span), next = fibreAt(aPlace.x + .02, seed, a, d, span);
  vAlong = normalize(next - p + 1e-6);
  float far = length(uEye - p);
  float width = (.0016 + .0005 * far) * smoothstep(.25, .8, far) * (1. - .6 * aPlace.x);
  vAt = p + normalize(cross(vAlong, uEye - p)) * aPlace.y * width;
  vColour = aColour;
  gl_Position = uView * vec4(vAt, 1.);
}
