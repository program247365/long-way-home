#version 300 es
// One quad per instance, sized to its shape. gl_VertexID makes the corners.
in vec4 a;  // centre, half vector
in vec2 b;  // radius, glow
in vec4 c;  // colour
in uint k;  // kind, seed << 4
uniform vec4 u[4];
out vec2 p;
flat out vec4 A, C;
flat out vec2 B;
flat out int K;
flat out float S;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  K = int(k & 15u);
  S = float(k >> 4);
  A = a; B = b; C = c;
  if (K > 5 && K < 9) {
    p = q * u[0].xy;
    gl_Position = vec4(q, 0, 1);
    return;
  }
  float l = length(a.zw), m = b.x * (K == 4 ? 1.2 : 1.) + b.y;
  vec2 d = l > .02 ? a.zw / l : vec2(1, 0);
  p = d * q.x * (l + m) + vec2(-d.y, d.x) * q.y * m;
  gl_Position = vec4((a.xy + p) / u[0].xy, 0, 1);
}
