# GAME-08. Ticket 8 regressions

Confirmed. Reproduction. Game client and shared API. Opened 2026-12-28.

## Reason

The maintainer reported a broken game and a Vite error while preparing a query for the slot column.

## Explanation

Compare existing and new SQLite schemas, then exercise the normal browser entry, dialogue skip, re-entry and restart. Preserve existing records, prepare a playable car on every route to the grid and isolate multiplayer from offline controls.

## Evidence

Read-only inspection found a single profile key and a text timestamp. Chrome 159 also reported missing instruments and track limits on the first Escape during the opening conversation.

## History

2026-12-28. Reproduced both independent failures. The [migration test](../../tests/game-story-saves.test.mjs) failed with the reported missing column before the fix. On Node 26.7.0 a SQLite backup of the existing database opened twice, kept all four table counts, passed integrity checks and served both rooms and Story.

## Next step

Check the browser flows against disposable data.
