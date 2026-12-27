#version 300 es
precision highp float;
in vec2 p;
flat in vec4 A, C;
flat in vec2 B;
flat in int K;
flat in float S;
// u[0]: half width, half height, clock, tall   u[1]: camera x, y, scale, void edge
// u[2]: sector tint, nova
uniform vec4 u[4];
out vec4 o;

float hash(vec2 v) {
  v = fract(v * vec2(.1031, .1030));
  v += dot(v, v.yx + 33.33);
  return fract((v.x + v.y) * v.x);
}
float noise(vec2 v) {
  vec2 i = floor(v), f = v - i;
  f *= f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
float fbm(vec2 v) {
  return noise(v) * .55 + noise(v * 2.1 + 7.) * .3 + noise(v * 4.3 + 3.) * .15;
}

// Alpha 0 adds light, alpha 1 covers. One blend mode does both, so one draw call does everything.
void main() {
  float r = B.x, g = B.y, t = u[0].z, h = dot(A.zw, A.zw);
  float d = length(p - A.zw * clamp(dot(p, A.zw) / max(h, 1e-6), -1., 1.)) - r;
  float s = max(0., 1. - max(d, 0.) / g), aa = clamp(.5 - d, 0., 1.);
  vec2 n = p / r;
  if (K == 0) {
    o = vec4((C.rgb * s * s * s * .6 + mix(C.rgb, vec3(1), .45) * clamp(1. - d, 0., 1.)) * C.a, 0);
  } else if (K == 1 || K == 9) {
    float z = sqrt(max(0., 1. - dot(n, n))), light = clamp(dot(vec3(n, z), vec3(-.55, .6, .58)), 0., 1.);
    vec3 c = C.rgb, e = C.rgb;
    if (K == 9) {
      vec2 q = n / (.6 + z) * 2.2 + vec2(t * .03, 0);
      c = mix(vec3(.04, .2, .55), vec3(.16, .5, .2), smoothstep(.5, .56, fbm(q + 4.)));
      c = mix(c, vec3(1), smoothstep(.5, .75, fbm(q * 1.6 + t * .02 + 20.)) * .85);
      e = vec3(.35, .7, 1);
    } else {
      float a = S * 2.4, w = dot(n, vec2(sin(a), cos(a)));
      float f = fbm(vec2(w * 5., dot(n, vec2(cos(a), -sin(a))) * (mod(S, 3.) < 1. ? 4. : .8)) + S);
      c *= .45 + 1.1 * smoothstep(.25, .75, f);
      c = mix(c, c.gbr, .35 * noise(vec2(w * 3., S)));
    }
    c = c * (.07 + 1.15 * light) + e * pow(1. - z, 3.) * .7;
    o = vec4(c * aa + e * s * s * s * .4 * (1. - aa), aa);
  } else if (K == 2) {
    d = abs(length(p) - r) - 1.5;
    s = max(0., 1. - max(d, 0.) / g);
    o = vec4((C.rgb * s * s * s * .6 + mix(C.rgb, vec3(1), .3) * clamp(1. - d, 0., 1.)) * C.a, 0);
  } else if (K == 3) {
    float light = .72 + .28 * clamp(dot(p, vec2(-.6, .8)) / (r + sqrt(h)) + .3, 0., 1.);
    o = vec4(C.rgb * light * smoothstep(0., -1.8, d + .6), 1) * aa * C.a;
  } else if (K == 4) {
    // Turn into the rock's own frame, then dent the outline and light the lumps.
    vec2 e = normalize(A.zw), q = vec2(dot(n, e), dot(n, vec2(-e.y, e.x)));
    float l = length(n), k = S * .37, w = noise(q / max(l, .01) * 1.7 + k);
    d = (l - .72 - .42 * w) * r;
    aa = clamp(.5 - d, 0., 1.);
    float z = noise(q * 2.6 + k) - noise(q * 2.6 + k + vec2(dot(vec2(-.2, .25), e), dot(vec2(-.2, .25), vec2(-e.y, e.x))));
    float light = .48 + .5 * dot(n, vec2(-.55, .65)) + z * 1.6 + .35 * smoothstep(-5., 0., d);
    o = vec4(C.rgb * clamp(light, .07, 1.5) * aa, aa);
  } else if (K == 5) {
    float a = atan(p.y, p.x) - atan(A.w, A.z), l = length(p);
    d = l - r * (.66 + .5 * pow(abs(cos(a * 4.)), 5.));
    aa = clamp(.5 - d, 0., 1.);
    float beat = .5 + .5 * sin(t * 9.);
    vec3 c = mix(vec3(.16, .02, .05), C.rgb * 1.3, smoothstep(r * .5, 0., l) * (.4 + beat));
    s = max(0., 1. - max(l - r, 0.) / g);
    o = vec4((c + C.rgb * smoothstep(-3., 0., d)) * aa + C.rgb * s * s * s * (.25 + .3 * beat) * (1. - aa), aa);
  } else if (K == 6) {
    vec2 q = (u[0].w > .5 ? vec2(p.y, -p.x) : p) / 620. + u[1].xy * .00016;
    float f = fbm(q * 1.3 + fbm(q * 2. + t * .02) * 1.4), v = noise(q * .7 + 40.);
    vec3 c = u[2].rgb * pow(f, 2.) * 1.7 + u[2].gbr * pow(v, 4.) * .5;
    c += pow(hash(floor(gl_FragCoord.xy / 2.)), 900.) * .8;
    c *= 1. - .35 * dot(p / u[0].xy, p / u[0].xy);
    o = vec4(c + u[2].w * u[2].rgb * .25 + .012, 1);
  } else if (K == 7) {
    vec2 q = u[0].w > .5 ? vec2(p.y, -p.x) : p;
    float x = q.x - u[1].w, y = q.y / 210.;
    float f = fbm(vec2(x / 260. + t * .9, y + t * .15)), e = x + (f - .5) * 260.;
    float a = smoothstep(26., -26., e), rim = exp(-abs(e) / 26.), halo = exp(-max(e, 0.) / 130.) * .4;
    vec3 c = vec3(1, .32, .12) * rim * 1.5 + vec3(.75, .1, .5) * halo;
    c += vec3(.5, .08, .35) * pow(f, 3.) * a * exp(e / 300.) * 1.5;
    o = vec4(c, a);
  } else {
    o = vec4(C.rgb * C.a, C.a);
  }
}
