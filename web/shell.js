// The whole host: lend Blood some memory, feed it the button, upload what it drew.
const canvas = document.querySelector("canvas");
const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "high-performance" });

// Built in by build.mjs: the module, deflated then base64, and both shaders.
const packed = Uint8Array.from(atob(WASM), (c) => c.charCodeAt(0));
const bytes = await new Response(
  new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw")),
).arrayBuffer();
const { exports: blood } = (await WebAssembly.instantiate(bytes, {})).instance;

const compile = (type, text) => {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, text);
  gl.compileShader(shader);
  gl.attachShader(program, shader);
  return shader;
};
const program = gl.createProgram();
const parts = [compile(gl.VERTEX_SHADER, VERT), compile(gl.FRAGMENT_SHADER, FRAG)];
["a", "b", "c", "k"].forEach((name, i) => gl.bindAttribLocation(program, i, name));
gl.linkProgram(program);
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
  throw Error(gl.getProgramInfoLog(program) + parts.map((s) => gl.getShaderInfoLog(s)));
}
gl.useProgram(program);

// New pages arrive zeroed, which is a valid World. Nothing grows memory after this.
const world = blood.memory.buffer.byteLength;
blood.memory.grow(Math.ceil(blood.g_size() / 65536));
const heap = blood.memory.buffer;
const ints = new Uint32Array(heap, world, 6);
const floats = new Float32Array(heap, world, 22);
const instances = new Uint8Array(heap, world + blood.g_out());
const [COUNT, SOUND, NOTE, ENERGY, BEST, WARP, UNIFORMS] = [0, 1, 2, 3, 4, 5, 6];

gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, 4096 * 32, gl.STREAM_DRAW);
gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 32, 16);
gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 32, 24);
gl.vertexAttribIPointer(3, 1, gl.UNSIGNED_INT, 32, 28);
for (let i = 0; i < 4; i++) {
  gl.enableVertexAttribArray(i);
  gl.vertexAttribDivisor(i, 1);
}
gl.enable(gl.BLEND);
gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
const uniforms = gl.getUniformLocation(program, "u");

let saved = 0;
try { saved = +localStorage.home || 0; } catch {}
floats[BEST] = saved;
ints[WARP] = Math.max(0, parseInt(location.hash.slice(1)) - 1 || 0);
blood.g_init(world);

// Audio runs a second copy of the module on its own thread.
let audio, port, muted = false;
const listen = async () => {
  if (muted) return;
  if (audio) return audio.resume();
  audio = new AudioContext({ latencyHint: "interactive" });
  // A data URL, unlike a blob, also loads when the page is opened straight from disk.
  await audio.audioWorklet.addModule("data:text/javascript," + encodeURIComponent(WORKLET));
  const node = new AudioWorkletNode(audio, "b", { outputChannelCount: [2], processorOptions: bytes });
  node.connect(audio.destination);
  port = node.port;
};

let held = 0;
const press = (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "m") {
    muted = !muted;
    return muted ? audio?.suspend() : listen();
  }
  if (e.cancelable) e.preventDefault();
  if (e.repeat) return;
  held = 1;
  listen().catch(console.warn);
};
const release = () => { held = 0; };
// A finger going down does not unlock sound, only one coming up does.
addEventListener("pointerup", () => listen().catch(console.warn));
addEventListener("pointerdown", press);
addEventListener("keydown", press);
["pointerup", "pointercancel", "keyup", "blur"].forEach((type) => addEventListener(type, release));
addEventListener("contextmenu", (e) => e.preventDefault());
document.addEventListener("visibilitychange", () => audio && (document.hidden ? audio.suspend() : listen()));

// If frames run long, draw fewer pixels rather than fewer frames. The floor is about half,
// because a phone in low power mode runs at 30 whatever we draw.
let quality = 1, slow = 0, last = 0;
const frame = (now) => {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  slow = slow * 0.95 + (dt > 0.021 ? 0.05 : 0);
  if (slow > 0.6 && quality > 0.6) { quality *= 0.8; slow = 0; }

  const ratio = Math.min(devicePixelRatio, 2) * quality;
  const w = Math.round(innerWidth * ratio), h = Math.round(innerHeight * ratio);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    gl.viewport(0, 0, w, h);
  }

  blood.g_frame(world, dt, held, w / h);
  gl.uniform4fv(uniforms, floats.subarray(UNIFORMS, UNIFORMS + 16));
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, instances, 0, ints[COUNT] * 32);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ints[COUNT]);

  port?.postMessage([ints[SOUND], ints[NOTE], floats[ENERGY]]);
  if (floats[BEST] !== saved) {
    saved = floats[BEST];
    try { localStorage.home = saved; } catch {}
  }
};
requestAnimationFrame(frame);
