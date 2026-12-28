import * as THREE from 'three'
import type { Point } from './roads.ts'
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import {
  prepareLoaders,
  initialAssets,
  setupLighting,
  setupTerrain,
  buildCorridor,
  buildFrontages,
  placeScenery,
  prepareTiles,
  prepareInstances,
  mapSurfaces,
  mapControls,
} from './map-scene.ts'
import { request, json, bytes, image, initialImage, release, loadTile, schedule, update, whenReady } from './map-tiles.ts'
import { findTileObject, liftInstance, readFurnitureTiles } from './map-scenery.ts'
import type { TileLamp, GardenWall, TileTree } from './standing.ts'

export type Spot = { what: 'lamp' | 'tree'; point: Point; tile?: string }

export type TileCatalog = { terrain: string[]; objects: string[] }

export type Lighting = {
  fog: string
  sun: string
  sunIntensity: number
  sunDirection: number[]
  sky: string
  ground: string
  ambientIntensity: number
}

export type Tile = { model: THREE.Group | null; trees: THREE.InstancedMesh[]; monument?: THREE.Group }

type MapAssets = (path: string, signal: AbortSignal) => Promise<Response>

export const baseUrl = import.meta.env.BASE_URL

export const exportDir = 'map-details'

export const detailRadius = 1600

export const maxRequests = 6

export async function unpack(bytes: ArrayBuffer) {
  const tag = new Uint8Array(bytes, 0, 2)
  return tag[0] === 0x1f && tag[1] === 0x8b
    ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    : bytes
}

export async function readModel(bytes: ArrayBuffer, loader: GLTFLoader, signal: AbortSignal) {
  const data = await unpack(bytes)
  signal.throwIfAborted()
  const model = (await loader.parseAsync(data, '')).scene
  model.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return
    const markings = object.name === 'RoadMarkings'
    object.castShadow = !markings
    object.receiveShadow = true
    if (markings) {
      object.material.polygonOffset = true
      object.material.polygonOffsetFactor = -1
      object.material.polygonOffsetUnits = -2
    }
  })
  return model
}

export function disposeModel(model: THREE.Group) {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.MeshStandardMaterial>()
  model.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return
    if (object instanceof THREE.InstancedMesh) object.dispose()
    geometries.add(object.geometry)
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      materials.add(material)
    }
  })
  for (const geometry of geometries) geometry.dispose()
  const textures = new Set([...materials].map(material => material.map).filter(texture => texture !== null))
  for (const texture of textures) {
    texture.dispose()
    if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) texture.image.close()
  }
  for (const material of materials) material.dispose()
}

export async function loadMap(
  signal: AbortSignal,
  anisotropy: number,
  maxTextureSize: number,
  { assets, showParkedCar = true }: { assets?: MapAssets; showParkedCar?: boolean } = {},
) {
  const world = Object.assign(new MapSession(), { signal, anisotropy, maxTextureSize, assets, showParkedCar })
  Object.assign(world, prepareLoaders(world))
  Object.assign(world, await initialAssets(world))
  Object.assign(world, setupLighting(world))
  Object.assign(world, setupTerrain(world))
  Object.assign(world, buildCorridor(world))
  Object.assign(world, buildFrontages(world))
  Object.assign(world, placeScenery(world))
  Object.assign(world, prepareTiles(world))
  Object.assign(world, prepareInstances())
  Object.assign(world, mapSurfaces(world))
  return mapControls(world)
}

export class MapSession {
  signal!: AbortSignal
  assets?: MapAssets
  anisotropy!: number
  maxTextureSize!: number
  showParkedCar!: boolean
  initialLoadFailed!: boolean
  disposed!: boolean
  wanted!: Map<string, number>
  previousCol!: number
  previousRow!: number
  loader!: ReturnType<typeof prepareLoaders>['loader']
  gltf!: ReturnType<typeof prepareLoaders>['gltf']
  initialTextures!: ReturnType<typeof prepareLoaders>['initialTextures']
  catalog!: Awaited<ReturnType<typeof initialAssets>>['catalog']
  elevations!: Awaited<ReturnType<typeof initialAssets>>['elevations']
  lighting!: Awaited<ReturnType<typeof initialAssets>>['lighting']
  trees!: Awaited<ReturnType<typeof initialAssets>>['trees']
  trackTreePoints!: Awaited<ReturnType<typeof initialAssets>>['trackTreePoints']
  groundImage!: Awaited<ReturnType<typeof initialAssets>>['groundImage']
  sky!: Awaited<ReturnType<typeof initialAssets>>['sky']
  waterImage!: Awaited<ReturnType<typeof initialAssets>>['waterImage']
  canopy!: Awaited<ReturnType<typeof initialAssets>>['canopy']
  corridorSurvey!: Awaited<ReturnType<typeof initialAssets>>['corridorSurvey']
  corridorSurfaces!: Awaited<ReturnType<typeof initialAssets>>['corridorSurfaces']
  blocks!: Awaited<ReturnType<typeof initialAssets>>['blocks']
  bandData!: Awaited<ReturnType<typeof initialAssets>>['bandData']
  bands!: ReturnType<typeof setupLighting>['bands']
  scene!: ReturnType<typeof setupLighting>['scene']
  fog!: ReturnType<typeof setupLighting>['fog']
  sun!: ReturnType<typeof setupLighting>['sun']
  sunDirection!: ReturnType<typeof setupLighting>['sunDirection']
  nacederoSurfaces!: ReturnType<typeof setupTerrain>['nacederoSurfaces']
  streetSurface!: ReturnType<typeof setupTerrain>['streetSurface']
  surfaceLayers!: ReturnType<typeof setupTerrain>['surfaceLayers']
  terrain!: ReturnType<typeof setupTerrain>['terrain']
  kerbs!: ReturnType<typeof buildCorridor>['kerbs']
  barriers!: ReturnType<typeof buildCorridor>['barriers']
  footprints!: ReturnType<typeof buildCorridor>['footprints']
  fixtures!: ReturnType<typeof buildCorridor>['fixtures']
  corridor!: ReturnType<typeof buildCorridor>['corridor']
  frontage!: ReturnType<typeof buildFrontages>['frontage']
  fixtureAnimations!: ReturnType<typeof buildFrontages>['fixtureAnimations']
  bollards!: ReturnType<typeof buildFrontages>['bollards']
  streetDetails!: ReturnType<typeof buildFrontages>['streetDetails']
  readJson!: ReturnType<typeof placeScenery>['readJson']
  roads!: ReturnType<typeof placeScenery>['roads']
  locate!: ReturnType<typeof placeScenery>['locate']
  highlight!: ReturnType<typeof placeScenery>['highlight']
  rallyCar!: ReturnType<typeof placeScenery>['rallyCar']
  fountain!: ReturnType<typeof placeScenery>['fountain']
  water!: ReturnType<typeof placeScenery>['water']
  ocean!: ReturnType<typeof placeScenery>['ocean']
  corridors!: ReturnType<typeof prepareTiles>['corridors']
  treesLayer!: ReturnType<typeof prepareTiles>['treesLayer']
  plantedTrees!: ReturnType<typeof prepareTiles>['plantedTrees']
  objects!: ReturnType<typeof prepareTiles>['objects']
  origins!: ReturnType<typeof prepareTiles>['origins']
  resident!: ReturnType<typeof prepareTiles>['resident']
  pending!: ReturnType<typeof prepareTiles>['pending']
  failed!: ReturnType<typeof prepareTiles>['failed']
  readinessChecks!: ReturnType<typeof prepareTiles>['readinessChecks']
  lifted!: ReturnType<typeof prepareInstances>['lifted']
  nowhere!: ReturnType<typeof prepareInstances>['nowhere']
  surfaces!: ReturnType<typeof mapSurfaces>['surfaces']
  replaced!: ReturnType<typeof mapSurfaces>['replaced']
  request = request.bind(null, this)
  json = <T>(path: string) => json<T>(this, path)
  bytes = bytes.bind(null, this)
  image = image.bind(null, this)
  initialImage = initialImage.bind(null, this)
  release = release.bind(null, this)
  loadTile = loadTile.bind(null, this)
  schedule = schedule.bind(null, this)
  update = update.bind(null, this)
  whenReady = whenReady.bind(null, this)
  dispose = dispose.bind(null, this)
  terrainAt = terrainAt.bind(null, this)
  drawnAt = drawnAt.bind(null, this)
  hide = hide.bind(null, this)
  lift = lift.bind(null, this)
  standing = standing.bind(null, this)
  refreshShadows = refreshShadows.bind(null, this)
}

function dispose(world: MapSession) {
  if (world.disposed) return
  world.disposed = releaseResources(
    world.surfaceLayers,
    world.terrain,
    world.plantedTrees,
    world.resident,
    world.readinessChecks,
    world.disposed,
    world.release,
  )
  world.treesLayer.dispose()
  world.highlight.dispose()
  disposeModel(world.corridor.group)
  if (world.rallyCar) disposeModel(world.rallyCar)
  disposeScenery(world.frontage, world.streetDetails, world.fountain, world.water, world.ocean)
  world.sun.shadow.dispose()
  for (const texture of [world.groundImage, world.sky, world.waterImage, world.canopy]) texture.dispose()
}

function terrainAt(world: MapSession, raycaster: THREE.Raycaster) {
  const point = raycaster.intersectObjects([world.terrain.group, world.corridor.roadway])[0]?.point
  return point && point.y >= 0 ? point : undefined
}

function drawnAt(world: MapSession, { what, point: [x, z], tile }: Spot) {
  const found = findTileObject(world.plantedTrees, world.resident, what, x, z, tile)
  return found
}

function hide(world: MapSession, mesh: THREE.InstancedMesh, index: number) {
  mesh.setMatrixAt(index, world.nowhere)
  mesh.instanceMatrix.needsUpdate = true
}

// Take a lamp or a tree out of the instances and give it a model of its own that can move, with its foot at the origin.
function lift(world: MapSession, spot: Spot, base: number) {
  const parts = world.drawnAt(spot)
  if (!parts.length) return
  const model = new THREE.Group(),
    matrix = new THREE.Matrix4(),
    color = new THREE.Color()
  model.name = spot.what
  model.position.set(spot.point[0], base, spot.point[1])
  for (const [mesh, index] of parts) {
    liftInstance(spot, base, model, matrix, color, mesh, index)
    world.hide(mesh, index)
  }
  world.scene.add(model)
  world.lifted.push(spot)
  world.refreshShadows()
  return model
}

// Every lamp, garden wall and tree of the exported tiles, and the trees that the corridors planted.
async function standing(world: MapSession, tiles: readonly string[]) {
  const lamps: (TileLamp & { tile: string })[] = [],
    walls: GardenWall[] = [],
    planted: (Omit<TileTree, 'offset'> & { tile?: string })[] = []
  await readFurnitureTiles(world.bytes, world.trees, world.corridors, world.objects, tiles, lamps, walls, planted)
  // The order in which the files arrive must not change the numbers of the obstacles.
  const order = (a: { tile?: string }, b: { tile?: string }) => ((a.tile ?? '') < (b.tile ?? '') ? -1 : a.tile === b.tile ? 0 : 1)
  walls.sort((a, b) => a.from[0] - b.from[0] || a.from[1] - b.from[1])
  return {
    lamps: lamps.sort(order),
    walls,
    trees: [
      ...planted.sort(order),
      ...world.bands
        .flatMap(band => band.frontage.trees)
        .map(({ point: [x, z], height, species }) => ({ x, z, height, species, tile: undefined })),
    ],
  }
}

// The shadow map is drawn once and kept. Ask for a new one after moving something that casts a shadow.
function refreshShadows(world: MapSession) {
  world.sun.shadow.needsUpdate = true
}

function releaseResources(
  surfaceLayers: {
    texture: THREE.CanvasTexture<HTMLCanvasElement>
    bounds: THREE.Vector4
    atlas: THREE.Vector4
    axis: THREE.Vector2
    onDeck: (polygon: Point[]) => boolean
  }[],
  terrain: {
    group: THREE.Group<THREE.Object3DEventMap>
    ground: (x: number, z: number) => number
    addDetail: (id: string, texture: THREE.Texture) => void
    removeDetail: (id: string) => void
    dispose: () => void
  },
  plantedTrees: THREE.InstancedMesh<
    THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>,
    THREE.MeshLambertMaterial,
    THREE.InstancedMeshEventMap
  >[],
  resident: Map<string, Tile>,
  readinessChecks: Set<() => void>,
  disposed: boolean,
  release: (id: string, tile: Tile) => void,
) {
  disposed = true
  for (const check of readinessChecks) check()
  for (const [id, tile] of resident) release(id, tile)
  resident.clear()
  terrain.dispose()
  for (const layer of surfaceLayers) layer.texture.dispose()
  for (const tree of plantedTrees) tree.dispose()
  return disposed
}

function disposeScenery(
  frontage: THREE.Group<THREE.Object3DEventMap>,
  streetDetails: THREE.Group<THREE.Object3DEventMap>[],
  fountain: { group: THREE.Group<THREE.Object3DEventMap>; update: (seconds: number, cameraX: number, cameraZ: number) => void },
  water: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial, THREE.Object3DEventMap>,
  ocean: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial, THREE.Object3DEventMap>,
) {
  disposeModel(frontage)
  disposeModel(fountain.group)
  for (const detail of streetDetails) disposeModel(detail)
  for (const surface of [water, ocean]) {
    surface.geometry.dispose()
    surface.material.dispose()
  }
}
