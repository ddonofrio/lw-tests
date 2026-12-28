# Keep one main menu selection

Arcade kept its highlight when the pointer moved to Story. The new [menu test](../../tests/game-mode-select.test.mjs) reproduced the stale focus. The [menu](../../src/game/mode-select.ts) moved focus on pointer entry, and the [styles](../../src/game/mode-select.css) used that single selection for scale, brightness and arrows.

The focused tests and `npm run game:build` passed. Chrome 159 on Windows showed one highlighted mode when switching with the mouse, Tab and Shift+Tab. Reduced motion kept the highlight without the arrow animation. Options stayed disabled.
