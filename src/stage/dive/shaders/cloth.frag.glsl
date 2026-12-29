in vec3 vAt;
out vec4 colour;

float relief(vec2 p) {
  Knit k = knit(p);
  // two plies in the yarn, and its fibres
  float turn = k.along * 5.2 + k.across * 1.9 * k.leg;
  float plies = abs(fract(turn * .5) - .5) * 2.;
  return k.height * .24 + (1. - pow(plies, 2.5)) * .06 * k.height + noise(vec2(k.across * 9. + k.along * 2., k.along * 3.)) * .010;
}

void main() {
  vec2 p = vAt.xy;
  Knit k = knit(p);
  float far = length(uEye - vAt), e = max(.012, far * .0018);
  float here = relief(p);
  vec2 slope = vec2(relief(p + vec2(e, 0.)) - here, relief(p + vec2(0., e)) - here) / e;
  vec3 n = normalize(vec3(-slope * 1.1, 1.));

  float turn = k.along * 5.2 + k.across * 1.9 * k.leg;
  float seam = pow(abs(fract(turn * .5) - .5) * 2., 5.);
  float fibre = noise(vec2(k.across * 16. + k.along * 3., k.along * 2.2)) * .5 + noise(vec2(k.across * 41. + k.along * 6., k.along * 5.)) * .5;

  float day = ground(p, .05).g;
  float lit = roomShadow(vAt + vec3(0., 0., .08));
  vec3 c = uDye * (clamp(dot(n, uKey), 0., 1.) * lit * 1.05 + .34 * openness(vAt)) * (.55 + .45 * k.height) * (.8 + .4 * fibre);

  // The window behind: soft through the yarn, bare through the holes.
  vec3 yarnLight = uDye * mix(vec3(1.), daylight() * 1.3, .30);
  float body = (.50 + .32 * (1. - abs(k.across)) + .26 * dot(n, normalize(vec3(uKey.xy, 1.2)))) * (.76 + .48 * fibre) * (1. - .5 * seam);
  // Loose fibres reach into the pores, so their edges are never quite clean.
  float hole = smoothstep(.2, .85, k.open + (fibre - .5) * .7 * k.open);
  c += yarnLight * body * mix(.20, 1.45, day);
  c += daylight() * hole * (.30 * day + day * day * uDaylight * 1.25);
  colour = vec4(throughAir(c, vAt), 1.);
}
