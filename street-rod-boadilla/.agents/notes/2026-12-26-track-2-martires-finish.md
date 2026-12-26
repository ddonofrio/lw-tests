# Align the Mártires kerb edges and group the finish flowers

Commits `0148ba9` and `5fea559`. Maintainer direction: Diego D'Onofrio. Visual review and implementation: GPT-6.2 Sol.

The visual seam near 1,439 m showed a lateral step where the two drawn kerb layers overlapped. The change aligned the visible ends while retaining the original wheel-contact spans in that commit. At the finish crossing, the [Mártires scenery](../../public/map-details/corridors/martires-surfaces.json) replaced scattered flower patches with a compact two-lobed bed on each side, leaving pedestrian gaps.

Production frames at 74 m and 1,467 m covered the overlook and finish. Close-ups recorded the two aligned kerb edges. The focused and related run passed 68 tests and `npm run check` passed. The [isolated comparison](../investigations/map-06.md#outcomes-and-checks) checked sampled lanes, collider geometry and three Lab car times for these two commits; it did not establish the final shared-world obstacle inventory.
