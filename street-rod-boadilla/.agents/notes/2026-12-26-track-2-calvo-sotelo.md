# Consolidate the Calvo Sotelo scenery handoff

The [Track 2 map guide](../../public/README.md#track-2-scenery) now describes the shared building, footway and terrain treatments between 230 and 440 m. [MAP-06](../investigations/map-06.md#calvo-sotelo-comparisons) records the isolated visual and world comparisons against `a605a9f`. The cadastral outlines, municipal references and authored choices are credited in those guides.

| Change | Decisions and attribution |
| --- | --- |
| [Building envelopes](2026-12-26-track-2-calvo-building-envelopes.md), `06a4193` | Rebuilt the street faces of 23 parcels with cream render, warm brick, terracotta and painted timber. The roofs break around modeled courtyards; the openings are recessed and the bases follow the street grade. Design and implementation: OpenCode Sol, with maintainer design approval. |
| [Corridor paving and Arco seam](2026-12-26-track-2-calvo-ground.md), `d118076` and `5bd326d` | Removed 24 low flower centres, filled minor carriageway inlays with block paving, carried warm stone through thresholds and selected side-street joins, and then extended it beneath the far Arco wall. Retained the raised checkpoint pocket, solid vegetation and fixtures, road markings and projected shadows. Diego D'Onofrio authored the commits with GPT-6.2 Sol credited as co-author. |
| [Park terrain](2026-12-26-track-2-calvo-park-ground.md), `e1b2bd5` | Blended two baked water tints into adjacent turf on the detail and overview materials without changing the map sources. Diego D'Onofrio authored the commit with GPT-6.2 Sol credited as co-author. |
| [Façade refinement](2026-12-26-track-2-calvo-facade-review.md), `85888a8` | Kept shallow returns solid, cleared the 324 m doorway and distinguished the plaza portal, market corner and low frontage. GPT-6.2 Sol designed and implemented the changes from the maintainer's review brief and was credited as co-author on Diego D'Onofrio's commit. |
| [Sidewalk join finish](2026-12-26-track-2-calvo-join-finish.md), `9b91c9b` | Filled two green cutouts at the Arco mouth and one pedestrian strip at the San Babilés exit with matching warm stone. Retained the continuous Arco curb and the existing carriageway transitions. Diego D'Onofrio authored the commit with GPT-6.2 Sol credited as co-author. |

## Recorded validation

- The building pass recorded 25 focused tests and 35 passing isolated Lab, ghost and wall tests. The production comparisons and their commands are in `.tmp/calvo-implementation/README.md`.
- The ground suite failed on the original low flowers, verge classification and door paving, then passed after the edits. The ground handoff recorded 20 focused tests passing, `npm run check` passing, and both isolated Track 2 Lab and ghost cases passing. The isolated `npm test` passed all 891 tests after the scratch directory was created; the shared run reached its 240-second limit during AI training tests. Commands and the 32 observations are in `.tmp/calvo-ground/ground-handoff.md`.
- The park test rejected the baseline's missing overview correction. The corrected focused suite and `npm run check` passed. The two street-level camera positions, comparison commands and deferred checks are in `.tmp/calvo-park-ground-review/README.md`.
- The façade refinement matched 37 poses against `5bd326d`, with the same paving and park work in both builds. All 7,940 obstacle records and 54,665 ground, surface and kerb samples matched. The final geometry passed 31 focused tests, including the synthetic shallow-casing fixture and rays for the 324 m doorway and market reveal, as well as documentation and type checks. See `.tmp/calvo-second-review/README.md`.
- The join finish test failed before the sidewalk correction. The focused 25 tests and `npm run check` passed afterward. In the matched 434 m controls the closer oblique and plan were unchanged, and the two driver-height views varied by at most one RGB level. See `.tmp/calvo-join-review/README.md`.
- For this handoff, `node --test tests/docs.test.mjs` passed both navigation tests. The local heading links were also checked against their target headings.

Local follow-up comparisons are recorded. Maintainer visual sign-off on the integrated façades and joins and the full Track 2 physics audit remain open.
