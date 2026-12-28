import * as THREE from 'three'
import { type MapSession, type TileCatalog, exportDir, type Lighting, type Tile, type Spot } from './map.ts'
import type { TrackData } from '../track.ts'
import type { CorridorSurvey, Kerb, Barrier, Footprint } from './corridor-profile.ts'
import { type CorridorSurfaces, corridorAppearance, createCorridorSurfaceLayer, remainingRoadPaint } from './corridor-surfaces.ts'
import { type CorridorBlocks, type StreetFrontage, createCorridorFrontage } from './corridor-frontage.ts'
import { streetBands } from './corridor-catalog.ts'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { lightScene } from './map-lighting.ts'
import { calvoJoinFinish } from './calvo-join-finish.ts'
import { createTerrain, tileOrigin } from './terrain.ts'
import type { Fixture, FixtureAnimation, Bollard } from './corridor-furniture.ts'
import { createCorridorMesh, createStreetDetails } from './corridor-mesh.ts'
import { createCascoDecoration } from './casco-decoration.ts'
import { addFrontage, createOcean } from './map-scenery.ts'
import { createCalvoBuildings } from './calvo-buildings.ts'
import { type ReadJson, createRoadIndex } from './roads.ts'
import { createLocationLookup } from './location.ts'
import { createStreetHighlight } from './street-highlight.ts'
import { parkedRallyCar } from './parked-car.ts'
import { createRoundaboutFountain } from './roundabout-fountain.ts'
import { createTreeLayer } from './features.ts'

function requestAssets(world: MapSession) {
  return Promise.all([
    world.json<TileCatalog>(`${exportDir}/index.json`),
    world.bytes(`${exportDir}/elevations.bin`),
    world.json<Lighting>(`${exportDir}/lighting.json`),
    world.json<string[]>('trees/index.json').then(ids => new Set(ids)),
    world.json<TrackData>('tracks/track-2.json').then(track => {
      if (track.version !== 1) throw new Error('Track 2 tree coverage needs a linear route')
      return track.points
    }),
    world.initialImage(`${exportDir}/overview.webp`),
    world.initialImage(`${exportDir}/sky.webp`),
    world.initialImage(`${exportDir}/water.webp`),
    world.initialImage(`${exportDir}/tree-canopy.png`),
    world.json<CorridorSurvey>(`${exportDir}/corridors/nacedero.json`),
    world.json<CorridorSurfaces>(`${exportDir}/corridors/nacedero-surfaces.json`),
    world.json<CorridorBlocks>(`${exportDir}/corridors/nacedero-blocks.json`),
    Promise.all(
      streetBands.map(async ([id, name]) => {
        const [surfaces, frontage] = await Promise.all([
          world.json<CorridorSurfaces>(`${exportDir}/corridors/${id}-surfaces.json`),
          world.json<StreetFrontage>(`${exportDir}/corridors/${id}-frontage.json`),
        ])
        return { id, name, surfaces, frontage }
      }),
    ),
  ])
    .then(results => {
      world.signal.throwIfAborted()
      return results
    })
    .catch(error => {
      world.initialLoadFailed = true
      for (const texture of world.initialTextures) texture.dispose()
      throw error
    })
}

export function prepareLoaders(world: MapSession) {
  const loader = new THREE.TextureLoader()
  const gltf = new GLTFLoader()
  const initialTextures: THREE.Texture[] = []
  world.initialLoadFailed = false
  return { loader, gltf, initialTextures }
}

export async function initialAssets(world: MapSession) {
  const [
    catalog,
    elevations,
    lighting,
    trees,
    trackTreePoints,
    groundImage,
    sky,
    waterImage,
    canopy,
    corridorSurvey,
    corridorSurfaces,
    blocks,
    bandData,
  ] = await requestAssets(world)

  return {
    catalog,
    elevations,
    lighting,
    trees,
    trackTreePoints,
    groundImage,
    sky,
    waterImage,
    canopy,
    corridorSurvey,
    corridorSurfaces,
    blocks,
    bandData,
  }
}

export function setupLighting(world: MapSession) {
  const bands = world.bandData.map(band => {
    const appearance = corridorAppearance(band.surfaces)
    return {
      ...band,
      appearance,
      layer: createCorridorSurfaceLayer(appearance, undefined, band.frontage.axis, Math.min(8, world.anisotropy), world.maxTextureSize),
    }
  })
  const { scene, fog, sun, sunDirection } = lightScene(
    world.anisotropy,
    world.lighting,
    world.groundImage,
    world.sky,
    world.waterImage,
    world.canopy,
  )
  return { bands, scene, fog, sun, sunDirection }
}

export function setupTerrain(world: MapSession) {
  const [startX, startZ] = world.corridorSurvey.roads[0][0].point
  const [endX, endZ] = world.corridorSurvey.roads.at(-1)!.at(-1)!.point
  const paintClearings = world.bands.flatMap(band => band.surfaces.oldPaintClear ?? [])
  const nacederoSurfaces = { ...world.corridorSurfaces, paint: remainingRoadPaint(world.corridorSurfaces.paint, paintClearings) }
  const streetSurface = createCorridorSurfaceLayer(
    nacederoSurfaces,
    world.corridorSurvey.bridge,
    [endX - startX, endZ - startZ],
    Math.min(8, world.anisotropy),
    world.maxTextureSize,
  )
  const joinFinish = createCorridorSurfaceLayer(calvoJoinFinish, undefined, [1, 0], Math.min(8, world.anisotropy), world.maxTextureSize)
  const surfaceLayers = [streetSurface, joinFinish, ...world.bands.map(band => band.layer)]
  const terrain = createTerrain(world.elevations, world.catalog.terrain, world.groundImage, world.corridorSurvey.bridge, surfaceLayers)
  return { nacederoSurfaces, streetSurface, surfaceLayers, terrain }
}

export function buildCorridor(world: MapSession) {
  const kerbs: Kerb[] = [],
    barriers: Barrier[] = [],
    footprints: Footprint[] = [],
    fixtures: Fixture[] = []
  const corridor = createCorridorMesh(
    world.corridorSurvey,
    world.terrain.ground,
    world.nacederoSurfaces,
    world.streetSurface,
    world.bands.flatMap(band => band.surfaces.oldKerbClear ?? []),
    kerbs,
    barriers,
    fixtures,
    world.bands.flatMap(band => band.surfaces.kerbJoins ?? []),
  )
  return { kerbs, barriers, footprints, fixtures, corridor }
}

export function buildFrontages(world: MapSession) {
  const frontage = createCorridorFrontage(
    'Nacedero blocks',
    world.corridorSurvey.fronts,
    world.blocks,
    world.terrain.ground,
    world.footprints,
  )
  const fixtureAnimations: FixtureAnimation[] = []
  const bollards: Bollard[] = []
  const hideBuildings = new Set(
    world.bands.flatMap(({ frontage }) => Object.values(frontage.envelopes ?? {}).flatMap(tile => tile.parcels.map(parcel => parcel.id))),
  )
  const streetDetails = world.bands.flatMap(({ id, name, appearance, frontage }) => {
    const posts: Omit<Bollard, 'corridor'>[] = []
    const details = createStreetDetails(
      name,
      appearance,
      world.terrain.ground,
      fixtureAnimations,
      posts,
      world.kerbs,
      world.barriers,
      world.fixtures,
    )
    if (id === 'repair-2-casco') details.add(createCascoDecoration(world.terrain.ground))
    for (const post of posts) bollards.push({ corridor: name, ...post })
    const blocks = addFrontage(world.terrain, world.footprints, hideBuildings, name, frontage)
    if (frontage.envelopes) blocks.add(createCalvoBuildings(frontage.envelopes, world.terrain.ground))
    return [blocks, details]
  })
  return { frontage, fixtureAnimations, bollards, streetDetails }
}

export function placeScenery(world: MapSession) {
  const readJson: ReadJson = path => world.json(path)
  const roads = createRoadIndex(readJson)
  const locate = createLocationLookup(readJson, world.terrain.ground, roads)
  const highlight = createStreetHighlight(world.scene, world.corridor.surface)
  const rallyCar = world.showParkedCar ? parkedRallyCar(world.terrain.ground) : undefined
  if (rallyCar) world.scene.add(rallyCar)
  const fountain = createRoundaboutFountain(world.terrain.ground)
  world.scene.add(world.terrain.group, world.corridor.group, world.frontage, fountain.group, ...world.streetDetails)
  const { water, ocean } = createOcean(world.waterImage, world.scene)
  return { readJson, roads, locate, highlight, rallyCar, fountain, water, ocean }
}

export function prepareTiles(world: MapSession) {
  // What the corridors have put in the place of the exported furniture and trees.
  const corridors = {
    nacedero: world.corridorSurfaces,
    roundabout: world.corridorSurvey.roundabout.center,
    bands: world.bands.map(band => band.surfaces),
  }
  const treesLayer = createTreeLayer(world.canopy, world.trackTreePoints)
  const plantedTrees = treesLayer.plant(
    world.bands.flatMap(band => band.frontage.trees),
    world.terrain.ground,
  )
  world.scene.add(...plantedTrees)
  const objects = new Set(world.catalog.objects)
  const origins = new Map(world.catalog.terrain.map(id => [id, tileOrigin(id)]))
  const resident = new Map<string, Tile>()
  const pending = new Set<string>()
  const failed = new Set<string>()
  const readinessChecks = new Set<() => void>()
  world.disposed = false
  world.wanted = new Map<string, number>()
  world.previousCol = Infinity
  world.previousRow = Infinity
  return { corridors, treesLayer, plantedTrees, objects, origins, resident, pending, failed, readinessChecks }
}

export function prepareInstances() {
  // One thing that is drawn as instances: a street lamp or a tree. Without a tile a corridor has planted it.

  const lifted: Spot[] = []
  const nowhere = new THREE.Matrix4().makeScale(0, 0, 0)
  return { lifted, nowhere }
}

export function mapSurfaces(world: MapSession) {
  // Every traced surface, in the order in which one covers another.
  const surfaces = [world.corridorSurfaces, ...world.bands.map(band => band.surfaces)]

  // The exported building collisions that a corridor has replaced with its own.
  const replaced = new Set(
    [world.blocks, ...world.bands.filter(band => !band.frontage.useSourceCollision).map(band => band.frontage.tiles)]
      .flatMap(tiles => Object.values(tiles))
      .flatMap(({ buildings }) => buildings.map(({ id }) => id)),
  )
  return { surfaces, replaced }
}

export function mapControls(world: MapSession) {
  return {
    scene: world.scene,
    bollards: world.bollards,
    fixtures: world.fixtures,
    standing: world.standing,
    lift: world.lift,
    tree: world.treesLayer.single,
    surfaces: world.surfaces,
    kerbs: world.kerbs,
    barriers: world.barriers,
    footprints: world.footprints,
    replaced: world.replaced,
    refreshShadows: world.refreshShadows,
    ground: world.corridor.surface,
    rallyCar: world.rallyCar,
    roads: world.roads,
    locate: world.locate,
    highlight: world.highlight.show,
    terrainAt: world.terrainAt,
    readJson: world.readJson,
    update: world.update,
    whenReady: world.whenReady,
    dispose: world.dispose,
  }
}
