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

// New pages arrive zeroed, which is a valid World. One is yours, the other is a ghost's.
// Nothing grows memory after this.
const world = blood.memory.buffer.byteLength, ghost = world + blood.g_size();
blood.memory.grow(Math.ceil(blood.g_size() * 2 / 65536));
const heap = blood.memory.buffer;
const ints = new Uint32Array(heap, world, 7);
const floats = new Float32Array(heap, world, 23);
const instances = new Uint8Array(heap, world + blood.g_out());
const [COUNT, SOUND, NOTE, ENERGY, BEST, WARP, SHARE, UNIFORMS] = [0, 1, 2, 3, 4, 5, 6, 7];
// A world's last two fields are its tape and the instances.
const TAPE = 8192;
const tape = (of) => new Uint8Array(heap, of + blood.g_out() - TAPE, TAPE);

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

// `#g=...` is somebody's trip: the presses, and nothing else. Blood flies it to find its time.
const link = location.hash.match(/^#g=(.+)/)?.[1];
if (link) {
  let bytes = [];
  try { bytes = Uint8Array.from(atob(link.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)); } catch {}
  if (bytes.length > TAPE) bytes = [];
  tape(ghost).set(bytes);
  blood.g_race(world, ghost, bytes.length);
}
addEventListener("hashchange", () => location.reload());

// Audio runs a second copy of the module on its own thread.
let audio, port, muted = false;
const listen = async () => {
  if (muted || paused) return;
  if (audio) return audio.resume();
  audio = new AudioContext({ latencyHint: "interactive" });
  // A data URL, unlike a blob, also loads when the page is opened straight from disk.
  await audio.audioWorklet.addModule("data:text/javascript," + encodeURIComponent(WORKLET));
  const node = new AudioWorkletNode(audio, "b", { outputChannelCount: [2], processorOptions: bytes });
  node.connect(audio.destination);
  port = node.port;
};

// The pause button is on screen exactly when there is something to pause.
const [button, sharer] = document.querySelectorAll("button");
const PAUSED = 2;
let held = 0, paused = 0;
const pause = () => {
  if (button.hidden) return;
  button.hidden = true;
  paused = PAUSED;
  audio?.suspend();
};
const resume = () => {
  button.hidden = false;
  paused = 0;
  listen().catch(console.warn);
};
// Hand over the trip that just ended as a link. Phones get their share sheet.
const share = async () => {
  const code = btoa(String.fromCharCode(...tape(world).subarray(0, ints[SHARE]))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
  // Also in the address bar, in case neither way of sharing is allowed.
  history.replaceState(0, "", "#g=" + code);
  try {
    if (navigator.share && matchMedia("(pointer:coarse)").matches) return await navigator.share({ text: "Race my ghost home", url: location.href });
    await navigator.clipboard.writeText(location.href);
    sharer.textContent = "LINK COPIED";
  } catch (e) {
    if (e.name !== "AbortError") sharer.textContent = "COPY THE ADDRESS";
  }
};
const pauses = (e) => /^(p|escape)$/i.test(e.key);

const press = (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "m") {
    muted = !muted;
    return muted ? audio?.suspend() : listen();
  }
  if (e.cancelable) e.preventDefault();
  if (e.repeat) return;
  if (e.key === "s" && !sharer.hidden) return share();
  if (pauses(e)) return paused ? resume() : pause();
  held = 1;
  resume();
};
// Letting go while paused doesn't count, so a swing is still a swing when you come back.
const release = (e) => { if (!paused && !pauses(e)) held = 0; };
button.addEventListener("pointerdown", (e) => { e.stopPropagation(); pause(); });
// Sharing needs a finished click, and neither half of that click may start the next trip.
sharer.addEventListener("pointerdown", (e) => e.stopPropagation());
sharer.addEventListener("click", () => { sharer.blur(); share(); });
addEventListener("blur", pause);
document.addEventListener("visibilitychange", () => document.hidden && pause());
// A finger going down does not unlock sound, only one coming up does.
addEventListener("pointerup", () => listen().catch(console.warn));
addEventListener("pointerdown", press);
addEventListener("keydown", press);
["pointerup", "pointercancel", "keyup", "blur"].forEach((type) => addEventListener(type, release));
addEventListener("contextmenu", (e) => e.preventDefault());

// If frames run long, draw fewer pixels rather than fewer frames. The floor is about half,
// because a phone in low power mode runs at 30 whatever we draw.
let quality = 1, slow = 0, last = 0, drawn = 0;
const frame = (now) => {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  slow = slow * 0.95 + (dt > 0.021 ? 0.05 : 0);
  if (slow > 0.6 && quality > 0.6) { quality *= 0.8; slow = 0; }

  const ratio = Math.min(devicePixelRatio, 2) * quality;
  const w = Math.round(innerWidth * ratio), h = Math.round(innerHeight * ratio);
  const resized = canvas.width !== w || canvas.height !== h;
  // A paused picture needs drawing once, and again only if the window changes shape.
  if (paused && drawn && !resized) return;
  drawn = paused;
  if (resized) {
    canvas.width = w;
    canvas.height = h;
    gl.viewport(0, 0, w, h);
  }

  blood.g_frame(world, ghost, dt, held | paused, w / h);
  gl.uniform4fv(uniforms, floats.subarray(UNIFORMS, UNIFORMS + 16));
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, instances, 0, ints[COUNT] * 32);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ints[COUNT]);

  if (sharer.hidden === ints[SHARE] > 0) {
    sharer.hidden = !ints[SHARE];
    sharer.textContent = "SHARE YOUR GHOST";
  }
  if (!paused) port?.postMessage([ints[SOUND], ints[NOTE], floats[ENERGY]]);
  if (floats[BEST] !== saved) {
    saved = floats[BEST];
    try { localStorage.home = saved; } catch {}
  }
};
requestAnimationFrame(frame);
