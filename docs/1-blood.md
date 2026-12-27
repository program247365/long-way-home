# Blood, by example

Blood is a compiled systems language. If you know Rust, the short version is: ownership without
lifetimes to write, `mut` marked where you call as well as where you declare, and side effects
listed in the function's type. If you don't, none of that is needed to follow along.

The compiler messages below are real output from 0.0.22, shortened only where marked with `…`.

## A package

A package is a folder with a `package.blood` and a source folder. Ours:

```blood
Package {
    name: "long-way-home"
    version: "0.1.0"
    src: "game"
    caps: []
    ffi: Ffi { symbols: ["g_*", "a_*"] }
}
```

The manifest uses the language's own syntax. `caps: []` says this package asks for no capabilities:
no files, no network. `ffi` lists the names it may export to the outside world.

Every file in `game/` starts with `namespace game`, and that is the whole module system you need
here. Files in one namespace see each other without imports, so `sim.blood` calls `sin` from
`num.blood` directly. The standard library is reached by full path: `std.f32.sqrt(x)`.

## Functions and values

```blood
pub fn lerp(a: f32, b: f32, t: f32) -> f32 { a + (b - a) * t }

pub fn unit(x: f32) -> f32 {
    if x < 0.0 { 0.0 } else if x > 1.0 { 1.0 } else { x }
}
```

The last expression is the result, and `if` is an expression. Statements end at the line break;
no semicolons needed.

`let` makes a local you can change. There is no `let mut`:

```blood
let best: f32 = 1.0e9
best = d
```

There are also no mutable globals. Only constants live at the top level:

```
rejected syntax_error: a top-level value is a `const`: `const NAME: u64 = 1`
2 | let score: u32 = 0
```

That one rule shaped the whole game: all state lives in one struct, and every function that
needs it is handed it.

## Numbers don't convert themselves

```blood
fn f(n: u32) -> f32 { n * 0.5 }
```
```
rejected type_mismatch: expected `u32`, found `f64`: convert it with `.to_u32()`
```

You write the conversion as a method: `n.to_f32() * 0.5`. This is why the source is full of
`.to_f32()` and `.to_u64()`. Array indexes are `u64`, which is the one you meet most.

Read the hint with care. Here it suggests `.to_u32()`, because it saw the `u32` first, but what
you want is `n.to_f32()`.

## Arithmetic is checked

```blood
fn dec(n: u32) -> u32 { n - 1 }     // dec(0)
```
```
blood trap: integer_overflow in t:t.dec at src/t.blood:2
```

Going past the end of an array traps too:

```
blood trap: bounds_check in t:t.at at src/t.blood:2: index 9 out of bounds for len 4
```

A trap stops the program at once instead of carrying on with a wrong number. When wrapping
is what you want, as in a hash, say so on the function:

```blood
@overflow(wrap)
pub fn hash(a: u32, b: u32) -> u32 {
    let h: u32 = a * 0x9E3779B1 ^ (b + 0x7F4A7C15) * 0x85EBCA77
    …
}
```

Only `hash`, `World.rand` and `Synth.noise` need it here. The checks stay on in the shipped game,
and [cost almost nothing](3-small-and-fast.md#what-turned-out-not-to-matter).

## Structs and methods

```blood
@derive(Copy)
@repr(C)
pub struct Ent {
    kind: u32
    seed: u32
    x: f32
    …
}
```

- `@derive(Copy)` lets a value be copied by assignment, so `let e = w.ents[i]` gives you your own.
- `@repr(C)` fixes the field order in memory. We need that because JavaScript and the GPU read
  these bytes.

A method is a function with the type in its name. It can live in any file of the namespace, which is
how `World` has its rules in `sim.blood` and its drawing in `draw.blood`:

```blood
pub fn World.speed(w: World) -> f32 { hypot(w.vx, w.vy) }
```

`..` fills in the rest from another value. `level.blood` uses it to describe each thing by what
is special about it:

```blood
let blank = Ent { kind: NONE, seed: h, x, y, vx: 0.0, vy: 0.0, r: 0.0, t: 0.0 }
w.spawn(Ent { kind: HEART, x: mid + 90.0, y: -lane, r: 20.0, ..blank })
```

## Borrow, `mut`, `move`

This is the heart of the language. A parameter is one of three things:

| Written | Meaning |
|---|---|
| `w: World` | borrowed: look, don't touch |
| `mut w: World` | borrowed, and I will change it |
| `move w: World` | give it to me; you can't use it after |

Passing `World` costs nothing, though it is 176 KB, because a borrow is a pointer. No `&` in sight.

Writing through a plain borrow is refused:

```
rejected cannot_mutate_immutable_borrow: this parameter is a read borrow, so it cannot be
written through: declare it `mut` in the signature (`mut x: T`) and pass `mut x` at every call site …
3 | fn push(p: P) { p.x += 1.0 }
```

So signatures tell the truth. `World.lined_up(w: World)` decides whether the line is gold, and
you can see it changes nothing without reading it. `World.bot` takes a plain `World` too, so the
bot cannot cheat by moving itself.

For functions, `mut` appears at the call as well:

```
rejected convention_mismatch: `t.push` takes argument 1 by `mut`, but this argument is `view`;
the callee writes it: write `mut` at the call
5 |  push(p)
```

Write `push(mut p)`. Method calls are the exception: `w.kick(0.5, 0.0)` needs no `mut`.
You can see both in the particle code: `store_slice(vx, mut w.pvx, i)`.

After a `move`, the old name is dead, and the compiler shows both places:

```
rejected use_after_move: use of moved value `b` (moved at expr 5) — `.clone()` `b` before moving it
6 |  assert n == b.items.len() }
 at src/t.blood:5:19 (expr 5): `b` moved here
5 |  let n = eat(move b)
```

This game never moves anything, because nothing in it owns heap memory. In a program with `Vec`
and `str` you would meet `move` daily.

### Copy, change, write back

A pattern you'll see in `World.touch`:

```blood
let e = w.ents[i]      // a copy, because Ent is Copy
e.x += e.vx * h        // changes the copy
w.ents[i] = e          // puts it back
```

It keeps the loop free to call `w.burst(…)` in between, which needs all of `w` as `mut`.
Forget the last line and nothing moves, with no error. That's the price of convenient copies.

## Choosing

`match` must cover every case. With an enum, the compiler names the one you forgot:

```
rejected non_exhaustive_match: no arm matches `Dead`; add an arm for each, or a `_ =>` arm
3 | fn n(m: Mode) -> u32 { match m { Mode.Title => 0, Mode.Play => 1 } }
```

This game uses `u32` constants (`TITLE`, `PLAY`, …) instead of enums, and so gives that check up.
The reason is that a `World` starts life as zeroed memory from the page, and zero has to mean something
sensible in every field. For state that never crosses that border, use an enum.

## Loops

```blood
for i in 0..ENTS { … }           // up to, not including
for i in 0..7u32 { … }           // the suffix picks the counter's type
for v in mut s.voices { … }      // v changes the array in place
while w.trail_t > 0.012 { … }
loop { … break }
```

## Effects: what a function may do

Reading a file is part of a function's type:

```blood
fn load(path: str) -> str
    needs { std.sys.Fs }
    fails { std.sys.IoError, std.Malformed } {
    std.sys.Fs.read_text(path)?
}
```

- `needs` lists the services it uses. Leave it out and the compiler refuses:
  `this call needs std.sys.Fs, which the enclosing definition does not hold`.
- `fails` lists how it can go wrong. `?` passes a failure up to the caller.

No function in `game/` has either word. That is a checked promise that the game can't touch
the outside world, and it's also why the wasm file has no imports.

## Tests

Tests sit next to the code and need no framework:

```blood
test "drifting does not get you home" {
    let w = blank()
    w.begin(PLAY)
    for _ in 0..240 * 120u32 { w.advance(false) }
    dbg("idle: ${w.deaths} deaths, sector ${w.sector}")
    assert w.mode != HOME && w.deaths > 3
}
```

`dbg` prints while you work and vanishes in release builds. `${…}` puts a value in a string.

### Tests on every core

One test plays forty whole trips, and each pretend player looks ahead by copying the `World` and trying
things on the copy. That is a lot of work, so it goes to all the cores:

```blood
provide { std.tasks.PoolTasks } {
    let trips = std.tasks.par_map(laps, { lap => person(lap) })
    …
}
```

`par_map` needs a service that runs tasks, and `provide` supplies one for the block. The package
file must allow that too: `test_caps: [.Scheduler]` grants it to tests, while the game itself keeps
`caps: []`. There is no lock to forget, because `person` builds its own `World` and shares nothing.

## The commands you'll use

    blood check                 # types and ownership; fast, run it constantly
    blood test -k drifting      # tests whose name matches
    blood test --release        # optimised; the map test plays for minutes without it
    blood lint                  # style and dead code
    blood show World.fling      # a function's source, wherever it lives
    blood guide ownership       # the manual, a topic at a time (`blood guide list`)

## Where to go next

`blood guide language`, then `blood guide traps`, which lists the surprises. After that, read
`game/num.blood` and `game/level.blood`: they are short and use most of what is on this page.
