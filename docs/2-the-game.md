# How the game works

```
 web/shell.js                     game/*.blood                      web/game.frag
 ------------                     ------------                      -------------
 button, clock  ── g_frame() ──>  advance: rules
                                  render:  writes a list of shapes
                <── same memory ──
 upload list, one draw call ───────────────────────────────────>   works out each pixel
 sound bits ──> web/worklet.js ── a_fill() ──> synth.blood          (a second copy of the wasm)
```

| File | Job |
|---|---|
| `game/world.blood` | the one struct that holds everything, and the shared constants |
| `game/num.blood` | small maths: sine, easing, hashing |
| `game/level.blood` | builds the road ahead, forgets the road behind |
| `game/sim.blood` | the rules, the bot, the particles |
| `game/draw.blood`, `text.blood` | turn the world into a list of shapes |
| `game/synth.blood` | music and sound effects |
| `game/page.blood` | the six functions JavaScript can call |
| `web/` | the page: shaders, input, upload, audio thread |

## One block of memory

Blood has no mutable globals, so somebody has to own the `World`. The page does:

```js
const world = blood.memory.buffer.byteLength;            // the end of memory as it is now
blood.memory.grow(Math.ceil(blood.g_size() / 65536));    // add enough 64 KB pages
blood.g_init(world);                                     // hand over the address
```

On the other side, that number arrives as an ordinary borrow:

```blood
@export("g_frame")
pub fn frame(mut w: World, dt: f32, input: u32, aspect: f32) {
    if input & PAUSED != 0 {
        w.render(0.0, aspect)
        w.paused()
        return
    }
    w.advance(dt, input & HOLD != 0)
    w.render(dt, aspect)
}
```

`@export` gives the function a name JavaScript can call, and a borrowed struct crosses the border as
its address. New wasm memory is always zeroed, so "all zeroes" is designed to be a valid `World`,
and `init` sets only the few fields that differ. Nothing is ever allocated after that.

**The compiler can't check this border.** The page reads the first few fields by position, so
their order in `world.blood` and the numbers in `shell.js` have to agree. `out` also has to stay last.

## One frame

1. The browser calls `frame(now)`. The page works out how long it has been.
2. `World.advance` runs the rules. It splits the time into steps of about 1/125 s, so swings behave
   much the same on a 60 Hz and a 144 Hz screen.
3. `World.render` writes the list of shapes.
4. The page uploads the list and draws it with one call.
5. The page passes this frame's sound bits to the audio thread.

**Pausing** needed no new state in `World`, because rules and drawing were already separate: skip
`advance`, draw, and put a sign on top. The page draws a paused picture once, then does no work until
you come back or the window changes shape. It also ignores the button coming up while paused. Otherwise
you'd let go of your planet by reaching for `p`.

## The rules

One button. Hold to tether to the best planet, let go to fly. What makes it feel good is mostly
forgiveness:

- **The pick is generous.** `World.pick` prefers planets near where you're *about* to be and
  marks down those behind you. The ring shows what a press would grab.
- **Early presses count.** Holding with nothing in reach keeps asking.
- **The rope only shortens.** `World.swing` keeps your speed and bends its direction, so
  catching a planet never jerks you. It works in the planet's own frame, which is the whole of how
  comets tow you.
- **Gold means go.** `World.lined_up` checks whether flying straight from here passes the next
  planet closely enough to grab. That one test drives the gold line, the bonus and the tutorial.
- **Planets are bumpers.** Only mines and the void hurt.

The pressure comes from the void in `World.chase`. It moves faster than you drift (520 against
340 units a second) and slower than a good swinger, and it never falls more than 1750 behind.

The feel comes from small lies: time stops for a few hundredths of a second on a hit (`stop`), the
camera kicks (`shake`) and pulls back with speed, and the last moments before the void
gets you run at 72% speed.

## Levels without level data

`World.build_chunk(c)` builds the 520 units of road around planet number `c` using only
`hash(seed, c)`. The same number always gives the same road, so nothing is stored. Each lap changes the
seed and raises the difficulty. Five sectors each add an idea: swinging, rocks, mines, comets,
everything at once.

Things live in a fixed table of 256. `spawn` takes the first free slot, and `stream` frees slots
behind you.

## Drawing: everything is a line with a radius

There are no images. Each shape is 32 bytes:

```blood
pub struct Inst { x: f32, y: f32, hx: f32, hy: f32, r: f32, g: f32, color: u32, kind: u32 }
```

That is a centre, a half-length vector, a radius and a glow width. The fragment shader works out
each pixel's distance from the line and colours it by that. A dot is a line with no length; a limb,
a rope, a letter stroke and a comet tail are all lines. `kind` picks fancier shading for planets,
rocks, mines, the nebula and the void.

Blood writes these straight into the array the GPU reads, so JavaScript never looks at one. A typical
frame is roughly 350 to 750 shapes.

One blend mode covers all of it. Colours are premultiplied, so a shape with alpha 0 *adds light*
(glows, sparks, text) and one with alpha 1 *covers* (planets, the suit). Without that, the list would have
to be split into several draw calls.

The font is a string. Each letter is a path over a 3 by 5 grid of points named `a` to `o`, so `A` is
`mdbfo gi`, and a space lifts the pen.

On a tall screen, `World.eye` turns the road to run upwards. No other code in the rules knows.

## Sound

An `AudioWorklet` runs a second, separate copy of the same wasm on the audio thread and asks for
128 samples at a time. `Synth.tick` runs every sixteenth note and decides which instruments play;
`Synth.fill` makes the samples.

The music follows the game through one number, `energy`. The title has pad and arpeggio only. In play
the drums and bass join, a combo brings in the melody, and nova takes the arpeggio up an octave. The
stars you collect climb a pentatonic scale, so any run of them sounds like a tune.

Sound effects cross over as bits: the game sets `S_SMASH` and friends in `w.sound`, and `Synth.cue` turns
each into one or more sliding tones.

## Testing a game with a bot

`World.bot` is a dozen lines that press the button when the line isn't gold and let go when it
is. It plays behind the title screen, and it is also the test:

- **The bot gets home for four laps**, each within 300 seconds and 30 deaths. So every one of those
  roads can be finished.
- **Drifting doesn't get you home.** This began as a real bug: a player who never touched the
  button used to win. Three separate rewards had added up to a free ride.

`smoke.mjs` then mashes the button at random for 240,000 frames against the wasm that ships, looking for
traps, broken numbers and memory growth, and renders 20 seconds of audio.

What none of this can tell you is whether it is fun, or how hard it is for a person. The bot has perfect
timing. Play it.
