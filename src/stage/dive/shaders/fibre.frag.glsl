in vec3 vAt;
in vec3 vAlong;
flat in vec4 vColour;
out vec4 colour;

void main() {
  vec3 along = normalize(vAlong), half_ = normalize(normalize(uEye - vAt) + uKey);
  float slip = dot(along, half_), lit = roomShadow(vAt);
  float day = ground(vAt.xy, .5).g * uDaylight;
  vec3 c = vColour.rgb * (.55 + .9 * lit) + (vColour.rgb + .05) * pow(sqrt(max(1. - slip * slip, 0.)), 30.) * lit * .5;
  c += (vColour.rgb * 1.2 + .03) * day * .6;
  colour = vec4(throughAir(c, vAt), 1.);
}
