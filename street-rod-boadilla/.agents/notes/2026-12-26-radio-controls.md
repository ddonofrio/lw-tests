# Connect the car radio to Q

The [game client](../../src/game/client.ts) connected the [keyboard shortcut](../../src/game/controls.ts) to the radio when the car pulled out and while the race was active. It used the selected station to show a brief notice below the map. The shortcut ignored autorepeat, text fields, modified system shortcuts and paused play. The [game guide](../../docs/game.md) recorded the cycle and when the shortcut was available.

The [runtime test](../../tests/game-runtime.test.mjs) failed before the keyboard hookup and then passed. The focused runtime, music, pedal, race HUD and documentation suites passed together (54 tests), and the production game built with its TypeScript check and both MP3 assets. An offline Chrome 159 probe confirmed that both packaged recordings played after a real click, with default autoplay, advancing media time and a nonzero signal at their gains connected to the audio destination.
