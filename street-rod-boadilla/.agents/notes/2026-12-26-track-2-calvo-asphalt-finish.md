# Removed two carried-through texture stains on Calvo Sotelo

The street-height capture at Arco showed a pale diagonal even with the exported and authored road paint hidden. The atlas opacity view located it on the seam between two block-paving polygons. At the Vega mouth, the earlier taper exposed green and beige from the discontinuous source terrain images.

The [local terrain finish](../../src/editor/calvo-join-finish.ts) filled the Arco seam with the same block-paving material and tapered neutral asphalt through the existing Vega curb lines. The original texture assets, road and sidewalk shapes, markings, signs and physical inputs were retained. The [focused test](../../tests/editor-calvo-join-finish.test.mjs) failed on the uncovered Arco samples before the repair and now checks both areas.

Matched driver-height, oblique, and plan captures and the markings comparison were saved in `.tmp/calvo-asphalt-review`.
