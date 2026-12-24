// Mash the button at the wasm that ships. `blood test` only covers the native build.
import { readFileSync } from "node:fs";

const module = new WebAssembly.Module(readFileSync("dist/game.wasm"));
const boot = (size) => {
  const { exports } = new WebAssembly.Instance(module);
  const at = exports.memory.buffer.byteLength;
  exports.memory.grow(Math.ceil(exports[size]() / 65536));
  return { exports, at, buffer: exports.memory.buffer };
};
const check = (ok, what) => { if (!ok) throw Error(what); };

// Six sectors' worth of starts, odd frame times, both screen shapes, random presses.
const times = [];
const STEPS = [1 / 60, 1 / 144, 1 / 30, 0.05, 0, 1 / 60];
for (let run = 0; run < 12; run++) {
  const { exports, at, buffer } = boot("g_size");
  const head = new Float32Array(buffer, at, 22), ints = new Uint32Array(buffer, at, 6);
  ints[5] = run % 6;
  exports.g_init(at);
  let seed = run * 7919 + 1, hold = 0;
  for (let i = 0; i < 20000; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    if (seed / 0x7fffffff < 0.07) hold ^= 1;
    const start = performance.now();
    exports.g_frame(at, STEPS[run % 6], i % 500 < 9 ? hold | 2 : hold, run % 2 ? 1.78 : 0.46);
    times.push(performance.now() - start);
    check(ints[0] <= 4096, `run ${run} frame ${i}: ${ints[0]} instances`);
    check(head.subarray(6, 22).every(Number.isFinite), `run ${run} frame ${i}: uniforms are not finite`);
  }
  check(exports.memory.buffer === buffer, "memory grew");
}
times.sort((a, b) => a - b);

// Twenty seconds of music with every effect fired along the way.
const { exports, at, buffer } = boot("a_size");
const head = new Float32Array(buffer, at, 2), left = new Float32Array(buffer, at + exports.a_size() - 1024, 256);
head[0] = 48000;
let peak = 0;
for (let block = 0; block < 7500; block++) {
  head[1] = block / 7500;
  exports.a_fill(at, block % 97 ? 0 : 1 << (block / 97) % 11);
  for (const v of left) {
    check(Number.isFinite(v), `audio block ${block} is not finite`);
    peak = Math.max(peak, Math.abs(v));
  }
}
check(peak > 0.1 && peak < 1, `audio peak ${peak}`);
console.log(`smoke: ${times.length} frames ok, median ${(times[times.length >> 1] * 1000).toFixed(1)} us; audio peak ${peak.toFixed(2)}`);
