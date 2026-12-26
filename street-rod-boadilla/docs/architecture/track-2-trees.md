# Track 2 roadside trees

The [shared map loader](../../src/editor/map.ts) takes the tree corridor from the linear route in [Track 2](../../public/tracks/track-2.json), the same file used by the track selector. This keeps the garage, game and creation viewport on the same scenery. The [tree layer](../../src/editor/features.ts) checks a 40 m radius around the route segments, with round ends at the start and finish. It indexes the segments by 400 m map tile once and checks distances only while building tree instances for those tiles.

Exported trees inside that corridor that would use atlas cards share the existing conical fir mesh. Existing 3D models keep their geometry. All instances retain their original ground position, source height and species-based width; the collision system uses the same source tree list and road exclusions as before.

The disk asset comparison on Windows with Node.js 26.7.0 found 140 visible exported trees in the corridor and no atlas cards among them. The 48 replacements in five tiles add one instanced mesh and 3,552 tree triangles before view culling. These are scene counts; they do not measure browser frame time or the sun's shadow pass.

Run `node --test tests/editor-track-trees.test.mjs tests/game-posts.test.mjs tests/game-track-2.test.mjs` to check the corridor edges, tile boundaries, existing tree geometry and driving. For the visual comparison, select Track 2 in Warm Up and repeat the same chase-camera views at the start, Pedro González, the approach on Camino San Sebastián and the finish. Use commit `664f23345819bbf68151eeab02aa7e2451c1ee64` for the baseline and keep browser, viewport and graphics settings fixed.
