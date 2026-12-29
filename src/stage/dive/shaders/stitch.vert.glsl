#version 300 es
precision highp float;

// One stitch: a two-ply thread that comes up out of one needle hole, lies on what was sewn before it, and goes down the next.
layout(location = 0) in vec2 aPlace; // along the stitch 0..1, angle round the thread
layout(location = 1) in vec4 aSewn; // both ends, as sewn
layout(location = 2) in vec4 aMended; // both ends, after the mend
layout(location = 3) in vec4 aBed; // height under the start, the middle and the end, and how far it arches
layout(location = 4) in vec4 aColour; // linear rgb, seed

uniform mat4 uView;
uniform float uClosing;
uniform vec4 uZip; // unit heading, distance along it that closes last, 1 / length
uniform float uRope; // 1: two plies in relief. 0: a plain round thread, for the distance

out vec3 vAt;
out vec3 vAlong;
out vec3 vSide;
out vec3 vUp;
out float vAngle;
out float vRun;
out float vToHole;
flat out vec4 vColour;
invariant gl_Position;

const float HALF_WIDTH = .25;
const float HALF_HEIGHT = .205;
const float DIVE = .3;
const float TWIST = 4.6; // radians per millimetre
const float PLY = .61; // radius of a ply, as a share of the thread's
const float PLY_OUT = .39; // how far its centre lies from the thread's

vec2 moved(vec2 sewn, vec2 mended) {
  float late = clamp(1. - abs(dot(sewn, uZip.xy) - uZip.z) * uZip.w, 0., 1.);
  float t = clamp(uClosing * 1.5 - late * .5, 0., 1.);
  return mix(sewn, mended, t * t * (3. - 2. * t));
}

float bedAt(float t) {
  return t < .5 ? mix(aBed.x, aBed.y, smoothstep(0., .42, t)) : mix(aBed.z, aBed.y, smoothstep(0., .42, 1. - t));
}

float heightAt(float s, float span) {
  float t = clamp(s / span, 0., 1.);
  float q = clamp(min(s, span - s) / min(DIVE, span * .42), 0., 1.);
  float top = bedAt(t) + HALF_HEIGHT * .92 + aBed.w * 4. * t * (1. - t);
  float hole = max((t < .5 ? aBed.x : aBed.z) - .36, -.16);
  return mix(hole, top, sqrt(max(0., 1. - (1. - q) * (1. - q))));
}

void main() {
  vec2 a = moved(aSewn.xy, aMended.xy), b = moved(aSewn.zw, aMended.zw);
  vec2 d = b - a;
  float span = max(length(d), .02);
  d /= span;
  float dive = min(DIVE, span * .42), u = aPlace.x, s;
  if (u < .25) s = dive * (1. - cos(u * 6.2832));
  else if (u > .75) s = span - dive * (1. - cos((1. - u) * 6.2832));
  else s = mix(dive, span - dive, (u - .25) * 2.);

  float before = max(s - .012, 0.), after = min(s + .012, span);
  vec3 along = normalize(vec3(d * (after - before), heightAt(after, span) - heightAt(before, span)));
  vec3 side = vec3(-d.y, d.x, 0.);
  vec3 up = normalize(cross(along, side));
  if (up.z < 0.) up = -up;

  float inset = min(.11, span * .3);
  vec3 centre = vec3(a + d * mix(inset, span - inset, s / span), heightAt(s, span));
  // Length of thread, not of cloth: most of a wall is thread on its way down. Counted from the crest, so that the
  // twists of neighbours in a satin line up whichever way each one was sewn.
  float half_ = span * .5, fallen = heightAt(half_, span) - heightAt(s, span);
  float run = s - half_ + (s < half_ ? -fallen : fallen) + (aColour.a - .5) * .16;
  // The outline of two round plies lying against each other.
  float turn = aPlace.y - run * TWIST;
  float off = turn - 3.14159265 * floor(turn / 3.14159265 + .5);
  float outline = PLY_OUT * cos(off) + sqrt(PLY * PLY - PLY_OUT * PLY_OUT * sin(off) * sin(off));
  outline = mix(.9, outline, uRope);

  vAt = centre + (side * cos(aPlace.y) * HALF_WIDTH + up * sin(aPlace.y) * HALF_HEIGHT) * outline;
  vAlong = along;
  vSide = side;
  vUp = up;
  vAngle = aPlace.y;
  vRun = run;
  vToHole = min(s, span - s);
  vColour = aColour;
  gl_Position = uView * vec4(vAt, 1.);
}
