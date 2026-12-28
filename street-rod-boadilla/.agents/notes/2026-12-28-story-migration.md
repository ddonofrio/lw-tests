# Upgraded single-campaign databases

[GAME-08](../investigations/game-08.md) reproduced the missing slot error that blocked the shared API. The [Story service](../../game/story-saves.mjs) migrated existing campaigns to slot 1 in a transaction. The [API](../../game/service.mjs) opened that service only for Story. All five [save API tests](../../tests/game-story-saves.test.mjs) passed, including reopening after migration. A separate copy of the local database passed SQLite integrity checks.
