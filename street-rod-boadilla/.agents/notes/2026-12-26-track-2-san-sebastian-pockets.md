# Plant two low garden pockets along Camino San Sebastián

Commit `aade2e3`. Design credit: Diego D'Onofrio. Implementation: GPT-6.2 Sol.

Two low flower groups at about 1,148 and 1,158 m on the right framed the open lawn. The [San Sebastián layer](../../public/map-details/corridors/san-sebastian-surfaces.json) kept the pockets in the render treatment, with an open interval between them and a clear footway to the doors.

The [focused suite](../../tests/editor-san-sebastian.test.mjs) first reproduced the missing pockets. The focused, Lab and ghost run passed 24 tests, the stored Track 2 times matched, and `npm run check` passed. The paired driver-height view at 1,142 m matched the pose, 1280 × 720 viewport and ANGLE/D3D11 renderer. See the [scenery investigation](../investigations/map-06.md#outcomes-and-checks).
