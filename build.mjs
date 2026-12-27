// blood -> wasm -> one HTML file. Run with bun: `make build`.
import { $ } from "bun";
import { deflateRawSync, gzipSync, brotliCompressSync, constants } from "node:zlib";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

mkdirSync("dist", { recursive: true });
const sizes = [];
const note = (step, file) => sizes.push([step, readFileSync(file).length]);
const features = ["--enable-simd", "--enable-bulk-memory", "--enable-nontrapping-float-to-int", "--enable-sign-ext", "--enable-mutable-globals", "--enable-multivalue", "--enable-reference-types"];

// 1. Compile for size. Hot loops keep their SIMD, because that is written by hand.
await $`blood build game --emit cdylib --target wasm32-unknown-unknown --opt ${process.env.OPT ?? "z"} -o dist/1.wasm`.quiet();
note("blood build", "dist/1.wasm");

// 2. Drop every export the page never calls, and all the code only they reached.
const keep = ["memory", "g_size", "g_out", "g_init", "g_frame", "g_race", "a_size", "a_fill"];
writeFileSync("dist/keep.json", JSON.stringify([
  { name: "page", reaches: keep, root: true },
  ...keep.map((name) => ({ name, export: name })),
]));
await $`wasm-metadce ${features} dist/1.wasm --graph-file dist/keep.json -o dist/2.wasm`.quiet();
note("unused exports removed", "dist/2.wasm");

// 3. Let Binaryen squeeze what LLVM left.
await $`wasm-opt ${features} -Oz --converge --strip-debug --strip-producers --strip-target-features dist/2.wasm -o dist/game.wasm`.quiet();
note("wasm-opt", "dist/game.wasm");

// 4. Shaders lose their comments and spaces.
const glsl = (file) => {
  const [version, ...body] = readFileSync(file, "utf8").replace(/\/\/.*$/gm, "").trim().split("\n");
  return version + "\n" + body.join(" ").replace(/\s+/g, " ").replace(/ ?([{}();,=+\-*/<>?:&|!]) ?/g, "$1").replace(/\b0\.(\d)/g, ".$1");
};
const minify = async (file, define = {}) => {
  const out = await Bun.build({ entrypoints: [file], minify: true, format: "esm", target: "browser", define });
  if (!out.success) throw new AggregateError(out.logs);
  return (await out.outputs[0].text()).trim();
};

// 5. Everything goes into one file, so the game needs one request and works offline.
const wasm = readFileSync("dist/game.wasm");
const text = JSON.stringify;
const script = await minify("web/shell.js", {
  WASM: text(deflateRawSync(wasm, { level: 9 }).toString("base64")),
  VERT: text(glsl("web/game.vert")),
  FRAG: text(glsl("web/game.frag")),
  WORKLET: text(await minify("web/worklet.js")),
});
const html = readFileSync("web/index.html", "utf8").replace(/\n/g, "").replace("/*SCRIPT*/", () => script.replaceAll("</script", "<\\/script"));
writeFileSync("dist/index.html", html);
note("index.html, everything", "dist/index.html");

const br = brotliCompressSync(html, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length;
sizes.push(["  over the wire, gzip", gzipSync(html, { level: 9 }).length], ["  over the wire, brotli", br]);
for (const [step, size] of sizes) console.log(step.padEnd(26), String(size).padStart(7));

const BUDGET = 32768;
if (br > BUDGET) throw Error(`over budget: ${br} > ${BUDGET} bytes`);
