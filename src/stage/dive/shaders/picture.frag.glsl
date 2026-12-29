#version 300 es
precision highp float;
precision highp sampler2D;

// From light to picture. A colour keeps its hue as it brightens and only turns white where it is truly blinding.
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uGlare;
uniform float uFlood; // 1: nothing but light
out vec4 colour;

void main() {
  vec3 c = texture(uScene, vUv).rgb + texture(uGlare, vUv).rgb * (.10 + 1.6 * uFlood);
  float gain = exp2(uFlood * 5.);
  c = c * gain + pow(uFlood, 4.) * 3.;
  float m = max(max(c.r, max(c.g, c.b)), 1e-4), shown = 1. - exp(-m * 1.12);
  c *= shown / m;
  c = mix(c, vec3(shown), smoothstep(1.6, 7., m) * .96);
  c = mix(c, vec3(1., .96, .89), smoothstep(.72, 1., uFlood));
  c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c));
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;
  colour = vec4(clamp(c + grain / 255., 0., 1.), 1.);
}
