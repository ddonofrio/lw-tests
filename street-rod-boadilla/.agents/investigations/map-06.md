# MAP-06 — Track 2 roadside scenery

Confirmed for sampled geometry; visual review partial · Route audit and scene comparison · Opened 2026-12-26

## Reason

The maintainer requested a street-level scenery pass on Track 2. [MAP-03](map-03.md) recorded the historic-center repair and [MAP-05](map-05.md) verified the route and return. This follow-up studied what the driver sees and checked that the scenery changes left the driving line usable.

## Explanation

Use route stations in metres from the racing start and world positions in map metres. Compare road-level views at fixed poses and sample surfaces and obstacles independently. A gap in the polygon coverage can expose the baked terrain, but the geometry alone cannot establish how the gap reads from the car. Count draw calls and scene geometry separately from frame time.

## Evidence

The geometry audit used baseline `664f233` on Windows with Node.js 26.7.0. It sampled 1,485 bilateral stations, plus 862 profiles in 22 windows around joins, gates and zone boundaries. No sampled centerline lost road coverage or contacted a kerb or obstacle; the scan did not validate every roadside surface. The local evidence is recorded in `.tmp/track-2-audit-findings.md` and `.tmp/capture-track-2/road-review.md`.

### Sources and art direction

- The [municipal opening notice](https://www.ayuntamientoboadilladelmonte.org/boadilla-actualidad/noticias/el-municipio-inaugura-un-parque-en-recuerdo-de-maria-piedad-garcia) identifies Parque de María Piedad García Revuelta and its amenities. The [park gallery](https://parquesdeboadilla.es/parque-de-maria-piedad/) shows low planting and paths. The [municipal rehabilitation notice](https://ayuntamientoboadilladelmonte.org/boadilla-actualidad/noticias/avanza-la-remodelacion-del-casco-historico-con-la-obra-del-nuevo) and the [earlier imagery survey](map-03.md#evidence) document the historic-center street treatment. A later check found that the archived Calvo Sotelo panorama did not load; the satellite view was available. Municipal photographs and commercial map imagery were consulted in their viewers and retained as references only, without a reuse grant.
- The [OpenStreetMap park outline and paths](../../public/geo/1_-1.json) guided the clearance around the footway and its fork. The existing Calvo Sotelo replacement frontage retains its cadastral footprint. [IGN PNOA](https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&REQUEST=GetCapabilities) gave July 2023 imagery at 0.25 m for the three park checks; this predates the rehabilitation. Aerial imagery also informed the northern roundabout island layout. See [geographic data credits and terms](../../public/README.md#geographic-data) and the separate [texture credits](../../public/README.md#textures).
- The game capture supplied the sightlines for the start and finish composition. The park and Mártires planting layouts, warm finishes, overlook seats and ornamental fountain at the northern roundabout are authored art direction. The park gallery's memorial and its separate fountain listing do not establish the location of a park fountain, and neither was used as evidence for a real fountain on the roundabout.

### Outcomes and checks

| Change | Evidence |
| --- | --- |
| [Roadside trees](../../docs/architecture/track-2-trees.md), `515c78f` | Disk asset comparison found 140 visible exported trees in the 40 m corridor and no atlas cards among them after the change. The 48 replacements affected five tiles, with a net increase of one instanced mesh and 3,552 triangles before view culling. |
| [Casco park and frontage](../notes/2026-12-26-track-2-casco-park.md), `8a3adc3` | The isolated data comparison found no changes in 69,485 material and elevation samples across 138–405 m and no changes to the 7,871 obstacle records. Paired production captures at 150 and 176 m showed planting behind the sidewalk on Windows, Chrome with SwiftShader, at 1280 × 720. |
| [Start and finish scenery](../notes/2026-12-26-track-2-start-finish.md), `eaea7ca` | At 25 cm intervals over five lateral offsets on both tracks, no sampled road material or kerb changed. The two overlook seats were the only added colliders. All three Track 2 Lab drivers finished without contact or recovery; adding this change did not affect their times in either the isolated or parallel-worktree comparison. The exact-time test in that parallel worktree differed from the reference with or without this change. Existing frames supplied a projection check only. |
| [Northern roundabout fountain](../notes/2026-12-26-track-2-roundabout-fountain.md), `2f3fd72` | A 2.46 m radius fits the reserved footprint at `[302.3, -412.0]` on the gravel apron. The sampled perimeter elevation was 127.643–127.803 m. Six production capture pairs matched camera poses with and without the fountain. It read clearly in chase views at 890 and 900 m and the aimed side view at 923 m. It added three draw calls when visible and none in the 923 m chase pose, where it was outside the view. Environment: Windows, Chrome 159, ANGLE/D3D11 on the NVIDIA GeForce RTX 3050 Ti Laptop GPU, 1280 × 720. |

## History

2026-12-26 — Audited baseline `664f233`, recorded the street-level views and checked the four implemented changes against their focused scope. Consolidated the results and references in the [map guide](../../public/README.md#track-2-scenery) and the [development log](../notes/README.md).

## Next step

Compare newly rendered start and finish scenes in the game against the original fixed poses. Repeat the paired tree views if visual coverage needs review beyond the asset comparison. Keep later scenery work in its own change records.
