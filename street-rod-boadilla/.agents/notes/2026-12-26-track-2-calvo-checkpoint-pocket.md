# Build a planted pocket at the first Track 2 checkpoint

Commit `407bee6`. Maintainer direction: Diego D'Onofrio. Design and implementation: OpenCode Sol.

The [Casco surfaces](../../public/map-details/corridors/repair-2-casco-surfaces.json) added flush warm stone accents on the checkpoint approach and defined the right corner apron through Arco. A pocket behind the right footway combined a curved fired-clay edge, flowers, a hedge, a young tree and a timber bench. The paving was a visual finish; the bench, edge, hedge and tree used existing collision models. Door approaches and the racing line stayed clear.

The initial solid edge caused a scrape in the Rally Hatch ghost; moving it inward restored the three reference runs without contact. The [focused checks](../../tests/editor-calvo-checkpoint.test.mjs) checked footway clearance, colliders and sampled driving surfaces and contact heights. The related run passed 87 tests and `npm run check` passed. [Matched production views](../investigations/map-06.md#outcomes-and-checks) verified the approach and gate at 281, 293, 299.74 and 305 m on Windows, Chrome 159, ANGLE/D3D11 and the NVIDIA GeForce RTX 3050 Ti Laptop GPU at 1280 × 720.
