# Choose one music track per race

The maintainer supplied the *Bad Times* recording credited in the [game guide](../../docs/game.md). The [race music player](../../src/game/race-music.ts) drew one track with equal odds at the shared solo and multiplayer start and loaded only that recording. It kept the track through pauses and released it on return to the menu. The MP3 copy matched the original in size (2,127,363 bytes) and SHA-256.

The [focused test](../../tests/game-race-music.test.mjs) failed against the previous player and then passed with deterministic coverage of both sides of the draw, successive runs, pause, volume and teardown. The runtime tests and type check also passed, and the production build emitted both MP3s as separate assets. The packaged *Bad Times* MP3 matched the original. Browser playback was not exercised.
