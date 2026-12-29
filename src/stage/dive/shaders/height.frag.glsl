#version 300 es
precision highp float;
in vec3 vAt;
out vec4 height;
void main() {
  height = vec4(max(vAt.z, 0.) / 4., 0., 0., 1.);
}
