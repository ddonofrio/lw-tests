# Connect the university corridor and the street

We replaced the flat doorway panels in [The First Chance](../../docs/architecture/story.md) with a [view through the threshold](../../src/game/story/doorway.ts) in each direction. The first exterior pass exposed a strip of the original facade across the opening. We measured the frontage and pavement, moved the Story entrance forward and adjusted the walk down to the lot.

The [dialogue test](../../tests/story.test.mjs) first failed on Dani's uninterrupted line. We split the text at natural pauses, limited the panel to 60% of the screen and extended speech and matching gestures by 15%. We synthesized [footsteps](../../src/game/story/sound.ts) at foot contact and used the first 48 seconds of the supplied recording for the room loop. The loop faded out as the cousins reached Rulo.

We checked both sides of the doorway in Chrome 159 on Windows. The dialogue and choices stayed within 60% at 800 × 600, 960 × 540, 1024 × 768 and 1440 × 900. With a controlled clock, Web Audio reported a crowd gain of 0.57 at the door and 0.285 after four seconds. The source stopped and its output was silent at eight seconds. Pause muted the mix and resume restored it. Listening on speakers remained pending.

All 986 tests passed with `npm test`. The `npm run game:build` checks passed with the existing Vite chunk size warning. We extended the browser harness time allowance for the longer dialogue and verified all nine choices, a complete lap, switching to Arcade and leaving Story during the entry and window shots.
