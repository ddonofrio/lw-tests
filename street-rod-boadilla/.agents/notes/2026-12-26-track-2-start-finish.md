# Frame the Track 2 start and finish

Commit `eaea7ca`. Design: Diego D'Onofrio, with visual review by Sol. Implementation: GPT-6.2 Sol.

The launch and riverbanks gained groups of low planting and warm verges, leading to two stone seats at the overlook. Warm finishes and dry verges framed the final approach on Calle de los Mártires, with flower groups beside the crossing.

The [focused and related suites](../../tests/README.md) passed 69 tests and `npm run check` passed. The [comparison](../investigations/map-06.md#outcomes-and-checks) found only the two seats added to the obstacle map and no changes to the sampled roadway or isolated Lab times. The initial checks projected the seat and flower positions onto existing frames. The [later production capture review](2026-12-26-track-2-martires-finish.md) covered the start and finish from the game camera and recorded the planting adjustment.

The overlook's two stone pads are now a visual finish over the original sidewalk, with both seats still solid. The [track limits suite](../../tests/game-track-limits.test.mjs) checks recovery after two seconds at 77.75 m and 17 m right of the racing line, where the car is 5.25 m beyond the road.
