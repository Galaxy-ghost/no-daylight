in vec3 vAt;
in vec3 vAlong;
in vec3 vSide;
in vec3 vUp;
in float vAngle;
in float vRun;
in float vToHole;
flat in vec4 vColour;
out vec4 colour;

const float TWIST = 4.6;
const float PLY = .61;
const float PLY_OUT = .39;

void main() {
  vec3 along = normalize(vAlong), side = normalize(vSide) / .25, up = normalize(vUp) / .205;
  vec2 round_ = vec2(cos(vAngle), sin(vAngle));

  // Which of the two plies this is, and where on its own round surface.
  float turn = vAngle - vRun * TWIST;
  float ply = floor(turn / 3.14159265 + .5);
  float off = turn - 3.14159265 * ply;
  float outline = PLY_OUT * cos(off) + sqrt(PLY * PLY - PLY_OUT * PLY_OUT * sin(off) * sin(off));
  float middle = vRun * TWIST + 3.14159265 * ply;
  vec2 centre = vec2(cos(middle), sin(middle));
  vec2 out_ = (round_ * outline - centre * PLY_OUT) / PLY;
  float seen = 1. - smoothstep(.5, 1.6, fwidth(vRun) * TWIST + fwidth(vAngle));

  // The ply climbs round the thread; its filaments climb round the ply a little the other way.
  vec2 climb = vec2(-centre.y, centre.x) * TWIST * PLY_OUT;
  vec3 plyAlong = normalize(along + (vSide * climb.x * .25 + vUp * climb.y * .205) * seen);
  vec3 smooth_ = normalize(side * round_.x + up * round_.y);
  vec3 n = normalize(mix(smooth_, normalize(side * out_.x + up * out_.y), seen));
  n = normalize(n - plyAlong * dot(n, plyAlong) * seen);
  vec3 across = cross(plyAlong, n);

  float spot = atan(dot(out_, vec2(-centre.y, centre.x)), dot(out_, centre));
  float strand = spot * 11. - vRun * 5. + ply * 17. + vColour.a * 60.;
  float fine = 1. - smoothstep(.25, .75, fwidth(strand));
  float wander = noise(vec2(vRun * 2.3, ply * 3. + vColour.a * 40.)) * 2.6;
  vec2 cell = vec2(strand + wander, vRun * .9 + vColour.a * 30.);
  float finest = 1. - smoothstep(.25, .75, fwidth(strand) * 3.1);
  vec2 hair = vec2(strand * 3.1 + wander * 2., vRun * 1.6 + vColour.a * 50.);
  float thin = noise(hair) - .5, filament = noise(cell) * .7 + .15 + thin * .55 * finest;
  float step_ = (noise(cell + vec2(.3, 0.)) - noise(cell)) * .8 + (noise(hair + vec2(.35, 0.)) - .5 - thin) * finest;
  n = normalize(n - across * step_ * 1.5 * fine);
  vec3 fibre = normalize(plyAlong + across * (filament - .5) * .3 * fine);

  float valley = mix(.8, smoothstep(.46, .92, outline) * .9 + .1, seen);
  float shade = valley * mix(1., .42 + 1.0 * filament, fine);
  float hole = mix(.42, 1., smoothstep(0., .26, vToHole));

  vec3 thread = vColour.rgb * (.94 + .12 * fract(vColour.a * 7.31));
  vec3 view = normalize(uEye - vAt);
  float air = openness(vAt) * hole * shade;
  float lit = roomShadow(vAt + smooth_ * .07);
  float facing = dot(n, uKey);

  // Room light, white, from over the shoulder: this is what keeps a colour the colour of its thread.
  vec3 c = thread * lit * clamp(facing * 1.05 + .12, 0., 1.) * shade * 1.55;
  c += thread * (mix(vec3(1.), room(vec3(0., 0., 1.)) * 1.6, .12) * (.13 + .36 * clamp(n.z * .5 + .5, 0., 1.))) * air;

  // Polyester shines in a band across the filaments.
  vec3 half_ = normalize(view + uKey);
  float slip = dot(fibre, half_), band = sqrt(max(1. - slip * slip, 0.));
  float gloss = pow(band, 120.) * .55 + pow(band, 18.) * .10;
  gloss *= mix(1., .25 + 2.2 * filament * filament, fine);
  c += (thread * 1.6 + .024) * gloss * lit * smoothstep(-.1, .45, facing) * shade * 1.5;

  // Daylight from the gap, brightest at the foot of the wall.
  float glow = fromBelow(vAt, n) * uDaylight;
  vec3 day = mix(vec3(1.), daylight(), .55);
  c += thread * day * glow * shade * 2.4;
  float graze = pow(1. - clamp(dot(n, view), 0., 1.), 3.);
  float edge = sqrt(max(1. - pow(dot(fibre, view), 2.), 0.));
  c += day * glow * shade * (.006 + .10 * graze) * mix(1., .3 + 1.6 * filament, fine) * edge;
  // The thinnest part of a thread lets a little through, in its own colour.
  c += thread * day * ground(vAt.xy, .14).g * uDaylight * exp(-max(vAt.z, 0.) * 5.) * .7 * shade;

  colour = vec4(throughAir(c, vAt), 1.);
}
