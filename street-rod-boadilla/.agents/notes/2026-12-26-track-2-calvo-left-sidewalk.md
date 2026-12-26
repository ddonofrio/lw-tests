# Warm the left sidewalk on Calvo Sotelo

Commit `42b16b0`. Maintainer direction: Diego D'Onofrio. Design and implementation: OpenCode Sol.

A tapered sandstone finish covered the existing left footway. The [Casco surface layer](../../public/map-details/corridors/repair-2-casco-surfaces.json) added two recessed planting runs at about 365–368 and 376–378 m, with fired-brick fronts that wrapped their ends. The fronts and hedges used the existing collision shapes behind a 1.80 m clear pedestrian strip. The placement and colors were authored choices.

The [focused suite](../../tests/editor-calvo-sidewalk.test.mjs) first reproduced the missing finish and planter fronts, then checked the finish, clear strip, solid furniture and unchanged sampled driving materials and elevations. The related run passed 85 tests and `npm run check` passed. The [isolated production comparison](../investigations/map-06.md#outcomes-and-checks) used a matched 360 m view and closer views at 368 and 375 m.
