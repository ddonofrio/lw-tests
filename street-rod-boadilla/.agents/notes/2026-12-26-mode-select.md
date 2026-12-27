# Add the main menu before Arcade

The maintainer designed the three-button menu and a test agent implemented the first version. During review on December 27 the maintainer confirmed that Options stays disconnected. The [main menu](../../src/game/mode-select.ts) focuses Arcade on entry and disables both Story and Options. Escape from the standings reopens the menu. Lab keeps its own settings shortcut and restores the previous screen when the panel closes.

The [client](../../src/game/client.ts) skips scene rendering behind the opaque menu and refreshes the standings only while visible. The menu shares the Arcade button styles. The [menu tests](../../tests/game-mode-select.test.mjs) exercise the handoff and inactive choices. The [HUD checks](../../tests/game-hud.test.mjs) cover both entry paths and Escape.

The focused tests first caught the missing focus and enabled placeholders. The documentation checks found two missing link targets in the draft. The corrected menu, HUD and documentation tests passed on Node 24.
