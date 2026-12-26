# Add the Valenoso Mirage monument

The maintainer asked to bring the retired Mirage F1M, its tapered stone pedestal and gray post into the map at Glorieta de la Constitución Española. The [monument model](../../src/editor/valenoso-monument.ts) mounted the aircraft at the estimated 240-degree heading and 15-degree climb angle. The [shared map](../../src/editor/map.ts) loaded and disposed it with tile `-5_-2`, leaving the two courses and simulation as they were.

The [mounting test](../../tests/editor-valenoso-monument.test.mjs) checked the surveyed tile, footing on a slope, support batch and aircraft pose. Two offline captures through the shared map loader in Chrome on Windows showed the footing, post and aircraft together at street height and from an elevated angle. [MAP-07](../investigations/map-07.md) recorded the sources and the checks against the exported tile and game routes.
