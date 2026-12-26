# Refresh the exact obstacle inventory for deployment

Diego D'Onofrio approved the Track 2 collision changes. GPT-6.2 Sol traced the new counts and updated the [AI world test](../../tests/ai-world.test.mjs), which had stopped the deployment of `048e6ac`.

The [Nacedero start and finish changes](2026-12-26-track-2-start-finish.md) added two walls, bringing the count to 5,906. The [San Babilés lamp recesses](2026-12-26-track-2-ronda-scenery.md) left a net 11 more parapet segments and seven more hedge segments, bringing their counts to 351 and 584. The disk world replay traced the deltas to those assets, and the editor map and disk world called the same corridor builders. The [test guide](../../tests/README.md) recorded how to review future count changes.

Before the update, `node --test tests/ai-world.test.mjs` failed on exactly those three counts. After the update, `node --test tests/ai-world.test.mjs tests/docs.test.mjs` passed all six tests and `npm run check` passed. The test retained the full per-kind comparison and the obstacle height validation.
