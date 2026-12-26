# NET-01. Shared race starts and contact

Confirmed locally. Integration. Track 1 and Track 2. Opened 2026-12-26.

## Reason

The maintainer wanted players on different computers to share track records and race together with physical contact. Both circuits need an unmarked start grid.

## Explanation

The shared API orders the drivers and schedules one start. Each client offsets its monotonic clock using the midpoint of the request. Cars approach their slots along the start straight. Local physics resolves contact with recent remote positions. Check the largest car footprint over the entire approach, the placement of every wheel and the response of both cars in a collision.

## Evidence

- On Windows, the [grid and collision tests](../../tests/game-multiplayer-physics.test.mjs) checked six positions and 2.4 m of approach on both circuits using the game surfaces and obstacle map.
- Two isolated headless Chrome contexts used the built game and an in-memory copy of the [service](../../game/service.mjs) on loopback. On Track 2 the host could start only after both drivers were ready. The two cars remained in separate positions through the countdown.
- On Track 1 a Mini Cooper in the second position steered into a stationary Rally Hatch. The idle client's reported position and heading changed, with a peak speed of 0.49 m/s during the sample. Both clients left and the host reopened Quick Race.
- The [room tests](../../tests/game-rooms.test.mjs) exercise host actions, capacity, departures and expiry. The [standings tests](../../tests/game-shared-scores.test.mjs) verify two profiles and a database restart. Public hosting and Internet latency remain untested.

## History

- 2026-12-26. Confirmed the start straight geometry, checked a two-browser collision and reproduced stale position submissions after session expiry. The client now refreshes membership on rejection.

## Next step

Check a six-driver start over the deployed route once the shared API is installed. Recheck clearance if the start or the vehicle dimensions change.
