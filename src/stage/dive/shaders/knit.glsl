// The same knit, in the same place, as on the big cloth: V stitches 1.18 mm wide and 0.84 mm high.
uniform vec2 uKnitOrigin; // the design's millimetres at the middle of this scene

struct Knit {
  float height; // 0 to 1
  float open; // how much of the window shows between the yarns
  float across; // -1 to 1 across the yarn
  float along; // millimetres along the yarn
  float leg; // -1 on the left leg of the V, 1 on the right
};

Knit knit(vec2 p) {
  vec2 w = vec2(p.x + uKnitOrigin.x, uKnitOrigin.y - p.y);
  float wale = w.x / 1.18, side = fract(wale) - .5, reach = abs(side);
  float course = w.y / .84 + reach * 1.15, s = fract(course);
  Knit k;
  k.across = 2. * s - 1.;
  float yarn = 1. - pow(abs(k.across), 2.2);
  float leg = smoothstep(.0, .13, reach) * smoothstep(.5, .40, reach);
  k.height = yarn * (.35 + .65 * leg);
  k.open = 1. - smoothstep(.10, .44, k.height);
  k.along = reach * 1.18 * 1.3 + floor(course) * 2.1;
  k.leg = sign(side);
  return k;
}
