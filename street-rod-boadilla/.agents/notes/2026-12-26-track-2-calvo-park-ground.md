# Corrected the painted Calvo park water tints

The two turquoise shapes on the park slope at the San Babilés end of Calvo Sotelo were present in the terrain export underneath the scene. Their matching geographic water polygons and the source terrain images were preserved. The [terrain material](../../src/editor/calvo-park-ground.ts) blended the turquoise pixels into nearby turf only within the two local bounds on tile `1_0`. The detail and overview sampled their own grass texture before compositing the corridor atlas.

The [focused test](../../tests/editor-calvo-park-ground.test.mjs) failed against `a605a9f`, which lacked the overview correction. It now checks both levels of detail, the base texture, atlas order and unchanged elevation. The matched game captures, street-level comparisons and reproduction commands were saved in `.tmp/calvo-park-ground-review`.

The road edge at the source tile join and the surviving export curb near Arco remain separate items for review after the corridor changes. See the [Track 2 scenery investigation](../investigations/map-06.md).
