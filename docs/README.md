# How this was built

Three pages, best read in order. Each stands alone if you only want one.

1. [Blood, by example](1-blood.md): the language, taught with code from this game and the
   compiler's own error messages.
2. [How the game works](2-the-game.md): memory, one frame from button to pixels, the rules,
   the drawing, the music, how ghosts work, and how pretend players test it.
3. [Small and fast](3-small-and-fast.md): every trick, what it saved, and the ones that
   turned out not to matter.

Blood is pre-alpha. This was written against version 0.0.22, so expect details to move.
When these pages and `blood guide` disagree, believe `blood guide`.

## Try changing something

Run `make serve`, edit, run `make build`, reload. Roughly in order of difficulty:

| Change | Where | What it teaches |
|---|---|---|
| Make the void slower or faster | `base` in `World.chase`, `game/sim.blood` | constants, and how one number sets the mood |
| Change the tune | `TUNE` in `game/synth.blood` | const arrays; 99 is a rest, the rest are semitones |
| Rename a sector | `words` in `game/draw.blood` | `match` on constants |
| Add a character to the font | `GLYPHS` and `slot` in `game/text.blood` | byte slices |
| Add a shield that eats one hit | copy how `HEART` is used in each file | the whole path: build, touch, draw, sound |
| Give the bot better judgement | `World.bot` in `game/sim.blood` | reading state through a borrow; the tests score you |

Any change to the rules or the roads stops old ghost links from working.

For the shield, start by adding `pub const SHIELD: u32 = 9` to `game/world.blood` and a `spawn` in
`World.build_chunk`. If you add a field to `World`, put it somewhere between `uni` and `tape_n`: the
page reads the first fields by position and expects `tape` and `out` to be last. The tests will also ask you to set it in `blank()`.
