# Separate Arcade decisions from the driving engine

The first part of [issue 6](https://github.com/ddonofrio/lw-tests/issues/6) passed 956 tests, type checking and the game build before the engine changes began. We moved the existing simulation session and world loader out of the AI folder so Arcade, training and prediction could share the same fixed tick. We separated staging, signals, timing and automatic parking from Arcade's menus, presentation, deadlines and standings. Story remained disabled.

The [architecture guide](../../docs/architecture/arcade.md) recorded the interfaces and the order of operations. The [engine tests](../../tests/engine.test.mjs) exercised a delayed signal, an untimed drive and both parking routes. The [Arcade tests](../../tests/arcade-flow.test.mjs) covered the three race flows, score submission, rejected splits and the delay before leaving the bay. The source checks also handled tracked files moved before staging.

The parser dependency also supplied a binary named `tsc`. The first checks had resolved TypeScript 6.0.3. We changed `npm run check` to invoke the project's TypeScript 7.1.2 directly. It passed, as did the game and editor builds. Vite warned about the size of the client bundle.

Chrome 159 loaded the production build on a local intercepted origin with simulated room and score responses. We verified registration, the disabled Story and Options buttons, selection, departure, HUD and Escape on both solo paths. We also waited for the Track 2 timeout and saw the report and automatic return. A live race between two machines and publication remained unverified.

The full run caught three stale links to the old AI paths. After we corrected the links, `npm test` verified formatting and line limits across 445 files and passed all 965 tests with no skips.
