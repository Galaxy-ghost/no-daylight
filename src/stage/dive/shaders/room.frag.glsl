in vec2 vUv;
uniform mat4 uUnview;
out vec4 colour;
void main() {
  vec4 far = uUnview * vec4(vUv * 2. - 1., 1., 1.);
  vec3 d = normalize(far.xyz / far.w - uEye);
  colour = vec4(room(vec3(d.xy, max(d.z, 0.))), 1.);
}
