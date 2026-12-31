# Long Way Home

**[Play it](https://program247365.github.io/long-way-home/)**

A one-button game about an astronaut getting home, written in [Blood](https://github.com/anomalyco/blood)
and compiled to WebAssembly. The whole thing is one HTML file: 20 KB over the wire with brotli,
including the levels, the font, the music and the dog.

![Swinging past a comet](docs/img/play.webp)

**Hold** any key, the mouse or a finger to swing on the nearest planet. **Let go** to fly.
Let go while the dotted line is gold for a perfect launch. Don't let the void catch you.
`p`, `Esc` or the button in the corner pauses, and so does leaving the tab. `m` mutes.

**Race a friend.** Get home and press `s` or the button to share your ghost. The link is the whole recording: every
press you made, usually in under a thousand characters, and no server. Whoever opens it flies the same road beside you.

The game declares `caps: []`, so the compiler guarantees it can't touch files, the network or the clock.

## Run it

You need [Blood](https://github.com/anomalyco/blood) 0.0.22, [Bun](https://bun.sh), and
`brew install lld binaryen`.

    make serve    # build, then play at http://127.0.0.1:8417
    make check    # types, lints, forty maps flown by a pretend player, size budget, and a mash test of the shipped wasm
    make publish  # check, then put that build on GitHub Pages

`dist/index.html` also works opened straight from disk. Add `#3` to the address to start in sector 3.

## Learn from it

[docs/](docs/README.md) teaches Blood through this code, explains how the game is put together,
and measures which size and speed tricks were worth it.

## License

[MIT](LICENSE)
