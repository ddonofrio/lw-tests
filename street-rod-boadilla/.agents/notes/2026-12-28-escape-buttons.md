# Reused the game buttons in the Escape menu

The [Escape menu](../../src/game/escape-menu.ts) shared the [mode selector's gold buttons](../../src/game/mode-select.css), checkerboard, arrows and focus effects. The [layout](../../src/game/escape-menu.css) dropped the rectangular panel, spaced the actions farther apart and kept wider rows for campaign and multiplayer actions. Story used the shorter Restart label.

The [menu tests](../../tests/game-escape-menu.test.mjs) covered the shared artwork and action order. Chrome 159 showed six equal-height buttons without scrolling at 800 by 450 and 960 by 540. The campaign list restored focus on return and the compiled game restarted Story through the new button.

Two Chrome clients on the same machine rejected one vote and approved the next. The open menu hid the proposal action and showed both voting buttons without scrolling. All 1,013 tests passed on Node 26.7.0. Both builds passed with Vite's large chunk warning.
