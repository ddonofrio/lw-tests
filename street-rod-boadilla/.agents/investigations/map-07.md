# MAP-07: Valenoso Mirage monument

**Status:** Confirmed · **Stage:** Placement and tile integration · **Opened:** 2026-12-26

## Reason

The maintainer asked for the aircraft monument near Carrefour Market to appear at its real roundabout in the shared map.

## Explanation

Find the roundabout in the projected road vectors, check for overlapping scenery in the exported object and tree data, then anchor the authored model to the terrain. The existing driving routes remain the measure of which scenery is accessible in a race.

## Evidence

- The [municipal notice](https://ayuntamientoboadilladelmonte.org/boadilla-actualidad/noticias/obras-de-acondicionamiento-en-la-rotonda-de-valenoso-en-la-que-se) identifies Avenida Víctimas del Terrorismo at Calle Francisco de Orellana. [AirHistory](https://airhistory.net/photo/791082/C-14-14) records the displayed airframe. The [street photograph](https://imagenes.eldebate.com/files/vertical_composte_image/uploads/2024/09/09/66df198963051.jpeg) shows the stone pedestal and gray post; the north-up [Esri World Imagery orthophoto](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=-3.9063,40.40848,-3.90515,40.40928&bboxSR=4326&imageSR=3857&size=400,365&format=jpg&f=image) informs the estimated 240-degree heading. Reference imagery is not distributed with the map.
- [Dassault Aviation](https://www.dassault-aviation.com/en/passion/aircraft/military-dassault-aircraft/mirage-f1/) gives an 8.40 m wingspan and rounds the aircraft length to 15 m; [El Debate](https://www.eldebate.com/espana/madrid/20240915/tres-objetos-historicos-fuerzas-armadas-tiene-boadilla-monte_225965.html) reports 15.4 m. The authored model uses a 15.30 m by 8.40 m envelope.
- The [geographic tile](../../public/geo/-5_-2.json) contains the 30 m radius road centerline. Its center is approximately `(-1852.30, -534.24)` and the elevation buffer gives `138.89 m` there. The supplied geographic fix (`40.40890, -3.90575`) projects about 2.3 m from this center. The exported GLB has no aircraft or support in the island interior, and the nearest exported tree is over 105 m from the center.
- Sampling the game track models at 0.1 m spacing under Node.js 26.7.0 placed the landmark 2,115 m from Track 1 and 2,170 m from Track 2, measured to their centerlines. Its tile is outside the normal detail radius from either course. Warm Up uses the same track recovery logic.

## History

- 2026-12-26: Confirmed the roundabout geometry, its clear interior and its separation from both tracks. Added a static, terrain-mounted monument to the shared tile loader.

## Next step

Recheck the local alignment if the geographic tile or elevation buffer is regenerated.
