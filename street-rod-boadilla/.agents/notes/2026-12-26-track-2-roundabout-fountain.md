# Add the northern roundabout fountain

Commit `2f3fd72`. Approved art direction: Diego D'Onofrio. Implementation: GPT-6.2 Sol.

The [low-poly fountain](../../src/editor/roundabout-fountain.ts) gave the northern Majadahonda roundabout a centrepiece on its gravel apron. The footing followed the grade while the stone lip and blue-green pools stayed level. Stonework, water and animated spray were batched into three meshes. The fountain was decorative and added no collision fixture.

The [focused tests](../../tests/editor-roundabout-fountain.test.mjs) and related corridor and Track 2 suites passed 25 tests. Type checking and separate game and editor builds passed. After the original fixed poses proved easy to misread, the [follow-up Quick Race check](../investigations/map-06.md#route-and-game-verification) verified the loaded Track 2 route, native chase view at 894 m, same-pose comparison and execution in an uninstrumented local production build. At 923 m the normal chase view had already turned away from the fountain.
