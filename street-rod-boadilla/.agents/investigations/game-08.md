# GAME-08. Ticket 8 regressions

Confirmed. Verification. Game client and shared API. Opened 2026-12-28.

## Reason

The maintainer reported a broken game and a Vite error while preparing a query for the slot column.

## Explanation

Compare existing and new SQLite schemas, then exercise the normal browser entry, dialogue skip, re-entry and restart. Preserve existing records, prepare a playable car on every route to the grid and isolate multiplayer from offline controls.

## Evidence

Read-only inspection found a single profile key and a text timestamp. Chrome 159 also reported missing instruments and track limits on the first Escape during the opening conversation.

## History

2026-12-28. Reproduced both independent failures. The [migration test](../../tests/game-story-saves.test.mjs) failed with the reported missing column before the fix. On Node 26.7.0 a SQLite backup of the existing database opened twice, kept all four table counts, passed integrity checks and served both rooms and Story.

2026-12-28. Tested the production entry with Playwright, Chrome 159 on Windows and SwiftShader at 960 × 540. The harness served the bundle from disk, exposed the session for assertions and routed HTTP requests into the game service with disposable SQLite storage. It advanced selected cinematics and supplied a finish result for return and end checks. The browser checks covered a click, a refusal and loan, skips during the opening, lot and final exchange, a paused race, held inputs, restart, slot choice, immediate exit and reload, cancellation and replacement, window, return, exit and completed checkpoints, Arcade selection and restart. Chrome kept the tab open for Quit Game and displayed the main menu.

Two independent Chrome contexts used the same room service. A local menu kept the shared race clock running. Tests covered a split vote, approval, simultaneous restart version, expiry, disconnect and cleanup. An initial run exposed a stale position returning HTTP 409. The repeated run passed without that error. Arcade and multiplayer sent zero Story requests. No remote machines or public deployment were involved.

Read-only checks on the live file later found the slot column, one valid campaign and a successful integrity check. A load for a disposable identity against the running Vite instance on port 5174 returned HTTP 200 and a save list.

The final Chrome run returned from Arcade actions to the main menu, restarted Quick Race on Track 2, entered Story on Track 1 and restored Track 2 after leaving Story. The original HUD checks and the behavioral menu tests covered the two stages of navigation.

2026-12-28. The maintainer reported that Escape bypassed both Story choices. The earlier tests had accepted automatic payment and a default reply. The corrected [chapter tests](../../tests/story.test.mjs) reproduced a drive checkpoint where the first offer should have appeared. The new skip destinations stopped at each pending choice. In Chrome 159 the opening question and window question both survived a page reload. Repeated Escape at each prompt sent zero save requests. Declining twice recorded the loan. A new slot followed the paid route and skipped Rulo's speech after advancing the silent handoff and approach. The selected reply survived a race restart.

## Next step

Reopen for a failing schema, saved checkpoint or room transition with reproduction steps.
