# Stopped dialogue skips at pending Story choices

[GAME-08](../investigations/game-08.md) found that Escape had charged the player and selected a default response. The [chapter](../../src/game/story/chapter.ts) mapped each spoken section to the next unanswered question. The [director](../../src/game/story/director.ts) kept the hallway or staged the window scene as needed. Only the final reaction could skip to driving.

The [tests](../../tests/story.test.mjs) covered the fuel offers, loan, payment, window reply and reloads. Chrome 159 on Windows ran both funding paths against a disposable service. Existing saves stayed intact because they did not distinguish automatic answers from player selections.

The production game build passed with the existing Vite chunk size warning. All 1,014 tests passed.
