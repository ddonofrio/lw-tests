# Creation viewport

[index.ts](index.ts) mounts the editor canvas and binds pointer lock, keyboard input and rendering. The mount function returns a callback that releases its inputs and scene resources.

- [navigation.ts](navigation.ts) handles first-person movement, walking, sprinting, jumping and flight.
- [menu.ts](menu.ts) displays the corner controls, movement speed slider and location readout.
- [minimap.ts](minimap.ts) centers the atlas and heading marker at a fixed zoom.
- [location.ts](location.ts) resolves the chunk, heading, nearest named street and place labels.
- [roads.ts](roads.ts) indexes the local road geometry and joins connected street sections between picks, including across junctions and chunk boundaries.
- [street-selection.ts](street-selection.ts) starts, extends and removes sections from the active selection and writes named records through the [local editor endpoint](../../editor/README.md).
- [street-highlight.ts](street-highlight.ts) draws the selected sections over the terrain.
- [address-search.ts](address-search.ts) searches the local street index and lets the user move the camera to a result.
- [map.ts](map.ts) loads the [map assets](../../public/README.md) and manages lighting, baked scenery and nearby glTF detail tiles.
- [terrain.ts](terrain.ts) samples the elevation grid and switches the overview to the exported local surface images around the camera.
- [calvo-park-ground.ts](calvo-park-ground.ts) blends the two painted water tints by San Babilés into the adjoining turf on the overview and detail materials for tile `1_0`. The correction runs before the corridor surface atlases.
- [calvo-join-finish.ts](calvo-join-finish.ts) fills small pedestrian gaps and underlying road texture seams below the existing Calvo Sotelo and San Babilés surface atlases.
- [features.ts](features.ts) instances low-poly crowns with trunks and branches and uses the canopy atlas for outlying trees. The [Track 2 tree corridor](../../docs/architecture/track-2-trees.md) uses 3D meshes for exported trees along the route.
- [corridor-profile.ts](corridor-profile.ts), [corridor-mesh.ts](corridor-mesh.ts) and [corridor-frontage.ts](corridor-frontage.ts) model street details and replacement blocks. The Nacedero bridge exposes its raised deck to the editor camera. Frontages can specify a roof finish per building.
- [corridor-catalog.ts](corridor-catalog.ts) registers street surface and frontage pairs for the editor and game map packs in layer order.
- [corridor-surfaces.ts](corridor-surfaces.ts) shades asphalt, block carriageways, paving and shoulders in world coordinates. Each terrain tile samples the atlases that intersect it in catalog order. The corridor mesh places white and blue paint triangles on the terrain, keeps paint on the raised deck in the surface shader and builds authored kerbs and walls. A later corridor can clear obsolete Nacedero paint by marking the centers of the old stripes. [corridor-furniture.ts](corridor-furniture.ts) models fixtures, animates the Spanish flag and clears overlapping exported road furniture.
- [pavement.ts](pavement.ts) shades the raised roadway with fine grain in world coordinates.
- [calvo-buildings.ts](calvo-buildings.ts) meshes Calvo Sotelo's recessed openings, graded bases and roofs in four material batches. Openings require a full reveal clear of adjoining volumes; shallow returns stay solid. The Casco frontage's `envelopes` contain visual parcels and additional export index ranges. Existing frontages still register their original collision footprints; the editor and game skip their earlier visual meshes where the new envelopes take over.
- [casco-decoration.ts](casco-decoration.ts) places instanced park benches and street planters. [corridor-mesh.ts](corridor-mesh.ts) reuses the timber bench model for the solid benches in San Sebastián and the Calvo Sotelo checkpoint pocket, with fixed barriers shared by the game map and headless world.
- [roundabout-fountain.ts](roundabout-fountain.ts) builds the northern Majadahonda fountain in three batches: stone, water and animated spray. The shared map uses terrain elevation for the buried footing and draws the fountain without registering a collision fixture.
- [valenoso-monument.ts](valenoso-monument.ts) mounts the static Mirage F1M on a single stone-and-steel support mesh. The shared map creates and disposes the [Valenoso monument](../../public/README.md#valenoso-mirage-monument) with its detail tile.

See the [creation viewport guide](../../docs/editor.md) for user controls.

[parked-car.ts](parked-car.ts) places the [rally hatch](../rally-car.ts) in the first diagonal bay beside the Track 1 crossing and aligns its tyres with the elevation grid. The game disables that editor model and puts the [track garage](../game/garage.ts) in the scene instead.
