# Repaired Story transitions and contextual menus

[GAME-08](../investigations/game-08.md) traced a crash to skipping the normal drive setup. The [director](../../src/game/story/director.ts) rebuilt each stage on entry, restored damage silently and kept choices through a restart. The [service](../../game/story-saves.mjs) activated the latest selected campaign immediately and guarded confirmed replacements. [Escape](../../docs/architecture/escape-menus.md) consumed one press, preserved selection focus, cancelled pending lists and returned to the requested menu.

The [room service](../../game/rooms.mjs) checked expiry before recounting connected drivers and rejected stale updates from earlier races. The [menu tests](../../tests/game-escape-menu.test.mjs), [campaign tests](../../tests/game-story-saves.test.mjs) and [room tests](../../tests/game-rooms.test.mjs) covered the regressions. Chrome 159 exercised offline play and two separate multiplayer clients against disposable data on one Windows machine. Cross-machine play remained unverified.

Both production builds passed. Vite warned about large chunks. The first full run exposed an Arcade navigation check. The menu restored direct access to mode selection through Main Menu and retained the approved HUD checks. The final `npm test` run passed all 1,009 tests on Node 26.7.0.
