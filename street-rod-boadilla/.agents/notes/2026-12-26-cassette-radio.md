# Fit a cassette radio below the minimap

GPT-6.3 Astra designed and implemented the [cassette faceplate](../../src/game/car-radio.css) to make the radio recognizable at driving size. The [HUD](../../src/game/race-hud.ts) turned the dial with the volume and depressed the matching numbered key on each command. The [focused test](../../tests/game-race-hud.test.mjs) first failed on the old key labels. All 55 HUD, runtime and race music tests then passed, along with type checking and the Vite game build.

Chrome 159.0.8154.113 ran the production game offline with muted audio. At 1050 by 600 the radio cleared the gear gate by 15 pixels. A layout check found overlap in short landscape windows, so the map moved up into the available space on those screens. Maintainer review remained pending.
