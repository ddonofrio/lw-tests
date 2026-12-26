# MAP-06 — Track 2 roadside scenery

Local visual checks confirmed; full physics audit open · Route audit and scene comparison · Opened 2026-12-26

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
- The [21 March 2025 municipal rehabilitation notice](https://www.ayuntamientoboadilladelmonte.org/boadilla-actualidad/noticias/comienzan-las-obras-de-rehabilitacion-del-casco-historico) describes accessible footways along Pedro González, Camino San Sebastián and Radio Peninsular. Photographs of [5535402VK2753N](https://st3.idealista.com/data/catastro/28/022/5535402VK2753N) and [5636702VK2753N](https://st3.idealista.com/data/catastro/28/022/5636702VK2753N) guided the warm masonry, openings and planted edges. The five San Sebastián render replacements use the bundled cadastral outlines. The finishes are game art; the street treatment does not claim to reproduce the finished works or the municipal traffic plan. The property photographs remain references only.
- The [Radio Peninsular geography tile](../../public/geo/1_-1.json) labels the blue-green strip as water; the corresponding image was baked into terrain spanning 2.59 m of elevation across that footprint's corners. This identifies the source of the appearance, not a surveyed water feature. The authored garden reuses the slope and imports no new imagery.

### Outcomes and checks

| Change | Evidence |
| --- | --- |
| [Roadside trees](../../docs/architecture/track-2-trees.md), `515c78f` | Disk asset comparison found 140 visible exported trees in the 40 m corridor and no atlas cards among them after the change. The 48 replacements affected five tiles, with a net increase of one instanced mesh and 3,552 triangles before view culling. |
| [Casco park and frontage](../notes/2026-12-26-track-2-casco-park.md), `8a3adc3` | The isolated data comparison found no changes in 69,485 material and elevation samples across 138–405 m and no changes to the 7,871 obstacle records. Paired production captures at 150 and 176 m showed planting behind the sidewalk on Windows, Chrome with SwiftShader, at 1280 × 720. |
| [Start and finish scenery](../notes/2026-12-26-track-2-start-finish.md), `eaea7ca` | At 25 cm intervals over five lateral offsets on both tracks, no sampled road material or kerb changed. The two overlook seats were the only added colliders. All three Track 2 Lab drivers finished without contact or recovery; adding this change did not affect their times in either the isolated or parallel-worktree comparison. The exact-time test in that parallel worktree differed from the reference with or without this change. Existing frames supplied a projection check only. |
| [Northern roundabout fountain](../notes/2026-12-26-track-2-roundabout-fountain.md), `2f3fd72` | A 2.46 m radius fits the reserved footprint at `[302.3, -412.0]` on the gravel apron. The sampled perimeter elevation was 127.643–127.803 m. The initial fixed poses showed a small feature around 890–900 m and a partly obscured fountain in the aimed side view at 923 m. At 923 m it was outside the native chase view and added no draw calls in that pose. See [route and game verification](#route-and-game-verification) for a moving Quick Race frame. |
| [Radio Peninsular garden](../notes/2026-12-26-track-2-radio-garden.md), `fae5e53` | Isolated production fixture replay matched 111 camera poses. At 1,275 and 1,295 m left, the turquoise strip was replaced by gravel and planting; the matching right-facing views measured no change above the capture threshold. |
| [San Sebastián street fronts](../notes/2026-12-26-track-2-san-sebastian.md), `9b3c207` and `0d2fa0e` | The initial pass changed the fourth split and finish in isolated driver runs. The follow-up restored the original surface and collision inputs for this corridor and moved the new finishes to the render treatment. The focused obstacle comparison and existing Lab and ghost timing tests passed in the recorded run. Production captures of the corrected scenery showed exposed portals, joined footways and garden margins; the mild seam near 975 m remained. |
| [Calvo Sotelo decoration](../notes/2026-12-26-track-2-casco-decoration.md), `03850f6` and `e752d2d` | Fixed right-facing production views at 165 m and along Calvo Sotelo checked benches, planters and the portal alignment with the baked bays. The geometry tests check the path, curb and crossing clearances and that the details attach to the visual map only. |
| [Ronda scenery](../notes/2026-12-26-track-2-ronda-scenery.md), `11908b8` | Fixed captures checked the splitters, planting, lamp recesses and northern island. The isolated Lab and ghost runs matched the stored Track 2 times. Recesses did change parapet and hedge geometry, so those timing results do not imply an unchanged obstacle inventory. |
| [Mártires seam and finish](../notes/2026-12-26-track-2-martires-finish.md), `0148ba9` and `5fea559` | Close views at the 1,439 m seam showed the drawn edge continuing across the join. A chase view at 1,467 m showed the final flower grouping, and a right-facing view at 74 m verified the overlook composition. In the isolated comparison for these two commits, sampled lanes, collider geometry and the three Lab car times matched. |

### Route and game verification

Both original fountain PNGs were reopened and their world positions matched the sampled Track 2 route at 900 and 923 m. The original and follow-up local map packs contained the checked-in `tracks/track-2.json` byte for byte. The fountain was about 20.76 m from the nearest Track 2 centerline and 185.94 m from Track 1. The capture at 900 m used a fixed chase pose; the 923 m camera was deliberately turned toward the island.

A separate local production-mode capture entered **Quick Race** through the Track 2 card and used Sector best for normal steering, shifting and physics from the launch signal, without placing the car at the capture point. The native chase frame at 894.010 m showed the fountain ahead and to the left at 105.43 km/h, 32.008 s into the lap, after checkpoint 3. The on/off pair used the same pose: 482 versus 479 draw calls and 1,557 changed pixels within the fountain region at an RGB-channel threshold of 24. The comparison also used a close diagnostic camera. Windows, Chrome 159, ANGLE/D3D11 on the NVIDIA GeForce RTX 3050 Ti Laptop GPU, 1280 × 720.

A browser debugger independently stepped through the compiled fountain update in a local production build with no capture hook and verified the group at world coordinates `[302.3, 127.8027, -412.0]`. These checks apply to the local builds and this portion of a race. The captures, metadata and commands are in `.tmp/capture-track-2/images-fountain-proof/README.md`.

## History

2026-12-26 — Audited baseline `664f233`, recorded the street-level views and checked the four implemented changes against their focused scope. Consolidated the results and references in the [map guide](../../public/README.md#track-2-scenery) and the [development log](../notes/README.md).

2026-12-26 — Rechecked the fountain in a running Quick Race and consolidated the confirmed visual follow-ups. Recorded the San Sebastián timing regression and its corridor-specific correction separately from the full obstacle audit.

## Next step

Reconcile the full shared-world obstacle inventory and verify the integrated physical map. The snapshot in the San Sebastián follow-up still differed; the isolated comparison identified extra wall segments in Nacedero and extra parapet and hedge segments in Ronda. Recheck the integrated result independently of the visual captures and isolated timing tests. Repeat the paired tree views if visual coverage needs review beyond the asset comparison.
