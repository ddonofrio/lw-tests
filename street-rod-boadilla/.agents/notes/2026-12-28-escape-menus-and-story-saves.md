# Unify Escape menus, dialogue controls, Story saves and restart voting

The [Escape menu design](../../docs/architecture/escape-menus.md) mapped the inputs and documented the references, campaign save model and vote policy for ticket 8. The game now opens a blocking contextual dialog during offline and multiplayer races, offers a current activity restart, Story Load/New Game and multiplayer leave/vote actions, and clears held controls when it opens.

Story dialogue now advances one line on a primary click. Escape skips the remaining conversation, records the default funding and careful answer when needed, and starts the race. Three campaign slots autosave by chapter transition through a validated, same-origin API backed by the shared SQLite file. The API scopes records to a hash of the anonymous profile identity, bounds the request, commits atomically and persists through an API restart. Multiplayer restart proposals use one vote per connected human, a strict majority, a 20 second deadline and coordinated restart version.

Focused chapter, save and room tests passed. `npm run check` passed. Live browser focus checks and a multi-client restart run remained to be performed.
