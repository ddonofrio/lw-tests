# Connect the car radio menu to driving controls

The [driving controls](../../src/game/controls.ts) used Q to toggle the [race HUD radio](../../src/game/race-hud.ts) during pullout and racing. The [client](../../src/game/client.ts) reserved the number shortcuts while the menu was open, updated the existing Music slider in ten-point steps, and closed the menu when driving ended. The [race radio](../../src/game/race-music.ts) added reverse cycling through both covers and Radio Off while preserving the normalization and the most recent song across runs.

The new [keyboard](../../tests/game-runtime.test.mjs) and [playback](../../tests/game-race-music.test.mjs) checks failed before the change. The focused runtime, music, pedal, HUD, race control and documentation suites passed (83 tests), as did `npm run check` and the Vite game build. Chrome 159.0.8154.113 verified the production entry offline at 1050 by 600 with audio muted: the menu opened in pullout and stayed open onto the grid, the title and percentage followed the controls, input fields kept their keys, and Escape removed the menu. The open menu sat directly below the minimap with about 17 pixels above the visible gear lever.

The [car radio guide](../../docs/game.md#car-radio) gathered the controls, song selection and volume in one section linked from the driving controls table.
