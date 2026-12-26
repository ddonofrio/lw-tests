# Render Track 2 roadside trees as 3D meshes

Commit `515c78f`. Design credit: Diego D'Onofrio. Implementation: GPT-6.2 Sol.

To improve roadside silhouettes from the car, the [tree layer](../../src/editor/features.ts) used the existing conical fir mesh for exported trees that would have used canopy cards within 40 m of the route. Existing 3D meshes, source tree positions, dimensions and collision behavior were preserved.

The [architecture record](../../docs/architecture/track-2-trees.md) records the asset counts, the [focused suite](../../tests/editor-track-trees.test.mjs) and the procedure for repeating the chase views. The [scenery investigation](../investigations/map-06.md#outcomes-and-checks) records the evidence and remaining visual checks.
