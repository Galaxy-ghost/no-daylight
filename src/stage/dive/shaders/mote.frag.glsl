in vec2 vCorner;
in vec3 vAt;
out vec4 colour;
void main() {
  float soft = smoothstep(1., .1, length(vCorner));
  float day = ground(vAt.xy, .4).g;
  colour = vec4(daylight() * uDaylight * day * exp(-vAt.z * 1.1) * soft * .8, 0.);
}
