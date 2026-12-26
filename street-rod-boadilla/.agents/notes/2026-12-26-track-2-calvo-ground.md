# Clean the Calvo Sotelo ground through the thresholds

The published Track 2 scenery made low flowers read as decals and left patches of baked grass between the sidewalk and buildings. The ground pass removed 24 flush flower groups between Enrique Calabia and the Ronda entrance, kept the existing raised pocket, and joined warm stone across both sidewalks, the entrance recesses and the nearby lateral returns. The brown triangle visible from 281 m and the separate pale wedge were filled with the surrounding block finish. The two brown strips at Juan Carlos I became warm stone.

The [Casco](../../public/map-details/corridors/repair-2-casco-surfaces.json) and [Ronda](../../public/map-details/corridors/repair-2-ronda-surfaces.json) data preserve the original wheel-surface masks under the appearance treatment. No solid fixture moved. The [ground tests](../../tests/editor-calvo-ground.test.mjs) failed before the cleanup and passed afterward. A paired world check matched 7,940 obstacle records and all 236,321 sampled grip and elevation values from 230 to 440 m. The 140 before/after game views, commands and finding dispositions are in `.tmp/calvo-ground/`.

The [Track 2 map guide](../../public/README.md#track-2-scenery) documents the adjacent areas and sources. The separate park-terrain pass owns the two blue tints; the remaining baked road halos outside the pedestrian overlays require the terrain pass. The visual comparison kept the buildings on the published revision so the ground changes could be reviewed on their own.

The first paired review still showed a narrow green strip at the far Arco wall from the 281 m right-facing view. Four samples from that strip became regression points for the final sidewalk outline.

## Left plinth at 383 m

The second review found a green wedge centered at `(589.632, 14.634)` in the 383 m chase view. A single warm-stone polygon in `appearance.stonePaving` overlaps the existing sidewalk and extends it to the plinth. Its closest edge is 2.32 m from the block carriageway. The base surface and fixture data matched the previous revision exactly.

The focused test failed on the exposed center before the change and passed on the projected outline and its interior afterward. The offline comparison against `9b91c9b` matched 11 chase camera poses from 380 to 385 m at half-metre intervals. The 383 m image crop went from 2,970 green pixels to zero. See `.tmp/calvo-383-wedge/383-wedge-before-after.png` and `.tmp/calvo-383-wedge/380-385-matched-views.png`.
