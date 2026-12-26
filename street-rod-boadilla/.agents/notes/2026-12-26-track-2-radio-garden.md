# Replace the Radio Peninsular water stain with a garden

Commit `fae5e53`. Recorded author: Diego D'Onofrio.

A blue-green strip on the left near 1,275–1,295 m came from the baked terrain layer. It followed the terrain slope and had no modeled basin. The [garden surfaces](../../public/map-details/corridors/radio-peninsular-garden-surfaces.json) covered the footprint with a gravel walk and staggered flower beds, retaining the slope and existing trees. The [map catalog](../../src/editor/corridor-catalog.ts) loaded the garden after San Sebastián as an independent treatment.

The [focused tests](../../tests/editor-radio-peninsular-garden.test.mjs), Track 2 route tests and map pack tests passed 15 checks, and `npm run check` passed. [Paired isolated production frames](../investigations/map-06.md#outcomes-and-checks) confirmed the left-hand scene change at both stations.
