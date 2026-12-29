layout(location = 0) in vec2 aGrid; // -1 to 1, packed towards the eye
uniform mat4 uView;
uniform vec2 uStand;
uniform vec2 uAhead;
uniform float uReach;
out vec3 vAt;

void main() {
  vec2 p = uStand + (uAhead * aGrid.y + vec2(uAhead.y, -uAhead.x) * aGrid.x) * uReach;
  float near = 1. - smoothstep(3., 5., length(aGrid * uReach));
  vAt = vec3(p, (knit(p).height - .9) * .15 * near);
  gl_Position = uView * vec4(vAt, 1.);
}
