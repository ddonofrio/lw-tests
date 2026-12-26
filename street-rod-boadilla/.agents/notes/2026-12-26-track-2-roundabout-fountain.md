# Add the northern roundabout fountain

Commit `2f3fd72`. Approved art direction: Diego D'Onofrio. Implementation: GPT-6.2 Sol.

The [low-poly fountain](../../src/editor/roundabout-fountain.ts) gave the northern Majadahonda roundabout a centrepiece on its gravel apron. The footing followed the grade while the stone lip and blue-green pools stayed level. Stonework, water and animated spray were batched into three meshes. The fountain was decorative and added no collision fixture.

The [focused tests](../../tests/editor-roundabout-fountain.test.mjs) and related corridor and Track 2 suites passed 25 tests. Type checking and separate game and editor builds passed. [Paired production captures](../investigations/map-06.md#outcomes-and-checks) verified the approach and side views and the three draw calls when visible.
