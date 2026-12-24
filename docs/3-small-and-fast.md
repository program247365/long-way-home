# Small and fast

Measured on an Apple M4 with Blood 0.0.22. `make build` prints the current sizes, so treat the
figures here as a snapshot.

## Where the bytes go

| Step | Bytes |
|---|---:|
| `blood build --opt z` | 35,331 |
| drop unused exports (`wasm-metadce`) | 32,349 |
| `wasm-opt -Oz --converge` | 29,909 |
| `index.html`: wasm, shaders and script in one file | 28,503 |
| over the wire, gzip | 20,084 |
| **over the wire, brotli** | **18,849** |

`build.mjs` fails if the last number passes 32 KB, so growth is a decision and not an accident.

## What made it small

**Make things instead of shipping them.** By far the biggest win. Levels come from a hash, planets
from noise in the shader, music from arithmetic, the font from a string of under 300 bytes. A single
compressed screenshot of this game is three times the size of the game.

**No heap, no imports.** One struct holds everything, so the program needs no allocator, no `Vec` and no
formatting code. Digits are drawn one at a time by `World.number`.

**Drop what nobody calls.** Blood exports runtime helpers alongside your functions. An export
counts as used, so `wasm-opt` alone must keep it. `wasm-metadce` is told the seven names the page
uses and removes the rest: 2,982 bytes.

**Optimise for size.** The speed settings double the wasm for time nobody will notice:

| `--opt` | wasm | brotli | median CPU per frame |
|---|---:|---:|---:|
| `3` | 59,185 | 24,238 | 0.0053 ms |
| `s` | 36,953 | 19,669 | 0.0059 ms |
| `z` | 29,726 | 18,435 | 0.0069 ms |

A frame at 60 Hz has 16.7 ms. To try one: `OPT=3 make build`.

**Our own sine.** `std.f32.sin` is correct to the last bit. Ours is two parabolas, off by at most
about 0.001. That saves 679 bytes after brotli, and about 0.0008 ms a frame.

**One file.** The wasm is deflated, written as text, and unpacked by the browser's own
`DecompressionStream`. One request, and it works from disk.

## What made it fast

The GPU does nearly all the work, so that's where care pays.

**One draw call.** Every shape goes into one array and is drawn by one `drawArraysInstanced`. Sharing one
blend mode is what makes that possible.

**No conversion.** `Inst` is laid out as the GPU wants it. JavaScript uploads a view of wasm memory and
never builds an object per shape, so there is little for the garbage collector to do.

**Fewer pixels before fewer frames.** If frames keep running long, `shell.js` lowers the
resolution, down to about half. Pixel density is capped at 2.

In headless Chrome at 5120 by 2880, the game held 60 frames a second with no frame over 23 ms. It has
not been measured on a phone.

## What turned out not to matter

Worth as much as the wins, because these are the ones people argue about.

**SIMD.** `World.sparks` moves four particles per instruction. It's a nice example of
`std.simd.f32x4`, and the reason the particles are stored as columns (`px`, `py`, …). Against a plain
loop it saves about 0.0006 ms a frame, for 19 more bytes. With `--opt 3` the difference is a
third of that. If this were not partly a lesson, the plain loop would be the right choice.

**Overflow checks.** Marking every function in the rules and the drawing `@overflow(wrap)` saved 184 bytes
and no time I could measure. So the checks stay, and a bug stops the game instead of corrupting it.

**CPU speed in general.** At 0.007 ms a frame, the game logic uses about 0.04% of the time available. After
the first working version, no speed work on the Blood side could have been felt by a player.

## Measure it yourself

    make build            # sizes
    bun smoke.mjs         # median time per frame, in microseconds

Change one thing, run both, write down both numbers. Differences under about 5% between runs are noise.
