# Set ochre planters by the Mártires windows

Commit `99d3c46`. Design direction: Diego D'Onofrio and the Track 2 visual review. Implementation: GPT-6.2 Sol.

The [Mártires surface layer](../../public/map-details/corridors/martires-surfaces.json) added four ochre brick planters with low hedges in two groups against the glazed frontage. A low masonry seat sat between the farther pair. The groups left the door approach, continuous kerbside footway and pedestrian crossing clear.

The [focused tests](../../tests/editor-martires-window-planters.test.mjs) first reproduced the missing furniture, then checked solid rims and seating, foliage and pedestrian clearances. The related run passed 42 tests. A matched 1,439 m capture pair used Windows, Chrome 159 and ANGLE/D3D11 on an NVIDIA GeForce RTX 3050 Ti at 1280 × 720. The [local comparison](../investigations/map-06.md#outcomes-and-checks) recorded the new obstacles and the unchanged sampled racing corridor.
