#version 300 es
precision highp float;
precision highp sampler2D;

// Everything that decides how light behaves down here. Millimetres, z up, the cloth at z = 0.
uniform sampler2D uGround; // from straight above: r = height of the threads / 4, g = daylight coming up through bare cloth
uniform vec4 uGroundRect; // left, bottom, 1 / width, 1 / height
uniform float uGroundTexels; // texels per millimetre
uniform vec3 uEye;
uniform vec3 uKey; // towards the room light
uniform vec3 uDye;
uniform float uDaylight;
uniform float uMist; // how far one can see

vec2 ground(vec2 p, float footprint) {
  vec2 g = textureLod(uGround, (p - uGroundRect.xy) * uGroundRect.zw, log2(max(footprint * uGroundTexels, 1.))).rg;
  return vec2(g.r * 4., g.g);
}

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}

// The window behind the cloth: nearly white, warmed by the dye it passed through.
vec3 daylight() {
  return mix(uDye / max(max(uDye.r, uDye.g), uDye.b), vec3(1., .96, .88), .74);
}

float roomShadow(vec3 p) {
  vec2 run = uKey.xy / uKey.z;
  float lit = 1., rise = .05;
  for (int i = 0; i < 7; i++) {
    float roof = ground(p.xy + run * rise, rise * .4).r;
    lit = min(lit, clamp(.5 + (p.z + rise - roof) / (.05 + rise * .5), 0., 1.));
    rise *= 1.72;
  }
  return lit * lit * (3. - 2. * lit);
}

float openness(vec3 p) {
  float close = ground(p.xy, .3).r - p.z, wide = ground(p.xy, 1.3).r - p.z;
  return 1. / (1. + max(close + .03, 0.) * 2.6 + max(wide, 0.) * 1.3);
}

// Light arriving at a surface from the bare cloth around its foot.
float fromBelow(vec3 p, vec3 n) {
  float sum = 0.;
  for (int k = 0; k < 6; k++) {
    float a = float(k) * 1.0472 + .4;
    vec2 d = vec2(cos(a), sin(a));
    for (int r = 0; r < 2; r++) {
      float reach = r == 0 ? .24 : .85;
      float square = reach * reach + p.z * p.z;
      vec3 l = vec3(d * reach, -p.z) / sqrt(square);
      sum += ground(p.xy + d * reach, reach * .8).g * max(dot(n, l) * .92 + .08, 0.) * reach * reach / square;
    }
  }
  return sum / 6.;
}

// The open room over the cloth, seen from between the threads: the dye's own glow.
vec3 room(vec3 d) {
  float up = clamp(d.z, 0., 1.);
  vec3 low = uDye * .30 + .006, high = uDye * .05 + .002;
  float lamp = pow(max(dot(d, uKey), 0.), 5.);
  return mix(low, high, pow(up, .55)) + (uDye * .5 + .05) * lamp * .24;
}

// Distance goes to dyed air, and the air over an open gap is bright.
vec3 throughAir(vec3 c, vec3 p) {
  vec3 ray = p - uEye;
  float far = length(ray), beam = 0.;
  for (int i = 0; i < 5; i++) {
    vec3 q = uEye + ray * (float(i) + .5) / 5.;
    beam += ground(q.xy, .35).g * exp(-max(q.z, 0.) * 2.1);
  }
  vec3 d = ray / max(far, 1e-4);
  c = mix(c, room(vec3(d.xy, max(d.z, 0.))), 1. - exp(-pow(far / uMist, 1.7)));
  return c + daylight() * uDaylight * beam * .2 * min(far, 3.) * .02;
}
