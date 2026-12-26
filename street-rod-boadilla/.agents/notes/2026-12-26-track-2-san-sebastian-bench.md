# Seat the San Sebastián garden beside the footway

Commit `458bd84`. Design credit: Diego D'Onofrio. Implementation: GPT-6.2 Sol.

The [San Sebastián surface layer](../../public/map-details/corridors/san-sebastian-surfaces.json) placed a garden-facing timber bench about 1,182 m from the start, 5.65 m to the right of the centerline. It reused the María Piedad timber slats and iron frame. The small paved apron followed the existing grade outside the continuous footway and changed appearance only. The shared street detail builder added one low, fixed obstacle for the new bench; the park benches kept their previous behavior.

The [focused tests](../../tests/editor-san-sebastian.test.mjs) first reproduced the missing bench, then checked its setback, orientation, visual apron and obstacle. The focused, Casco decoration, Lab and ghost run passed 29 tests with the existing reference times, and `npm run check` passed. [Matched production views](../investigations/map-06.md#outcomes-and-checks) at 1,142 and 1,174 m added one draw call on the right. The installation was checked for clear passage, without certifying an accessibility standard.
