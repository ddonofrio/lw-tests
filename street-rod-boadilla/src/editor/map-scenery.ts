import * as THREE from 'three'
import type { Footprint } from './corridor-profile.ts'
import { type StreetFrontage, createCorridorFrontage, type BlockTile, removeSourceBuildings } from './corridor-frontage.ts'
import type { CorridorSurfaces } from './corridor-surfaces.ts'
import type { Point } from './roads.ts'
import { type TileLamp, type GardenWall, type TileTree, readFurniture, readTrees, coversTree, lampColors, lampFootOf } from './standing.ts'
import { unpack, exportDir, type Spot, type Tile, disposeModel } from './map.ts'
import { mapBounds } from './terrain.ts'
import type { Parcel } from './calvo-buildings.ts'

export function addFrontage(
  terrain: {
    group: THREE.Group<THREE.Object3DEventMap>
    ground: (x: number, z: number) => number
    addDetail: (id: string, texture: THREE.Texture) => void
    removeDetail: (id: string) => void
    dispose: () => void
  },
  footprints: Footprint[],
  hideBuildings: Set<string>,
  name:
    | 'Mártires and Majadahonda'
    | 'Pozuelo road'
    | 'Palace approach'
    | 'Historic center streets'
    | 'Paseo de Madrid'
    | 'San Babilés and northern junction'
    | 'San Sebastián'
    | 'Radio Peninsular garden',
  frontage: StreetFrontage,
) {
  const blocks = createCorridorFrontage(
    `${name} blocks`,
    frontage.fronts,
    frontage.tiles,
    terrain.ground,
    frontage.useSourceCollision ? undefined : footprints,
    hideBuildings,
  )
  return blocks
}

export async function readFurnitureTiles(
  bytes: (path: string) => Promise<ArrayBuffer>,
  trees: Set<string>,
  corridors: { nacedero: CorridorSurfaces; roundabout: Point; bands: CorridorSurfaces[] },
  objects: Set<string>,
  tiles: readonly string[],
  lamps: (TileLamp & { tile: string })[],
  walls: GardenWall[],
  planted: (Omit<TileTree, 'offset'> & { tile?: string })[],
) {
  await Promise.all(
    tiles.map(async tile => {
      if (objects.has(tile)) {
        const furniture = readFurniture(await unpack(await bytes(`${exportDir}/objects/${tile}.glb.gz`)), corridors)
        lamps.push(...furniture.lamps.map(lamp => ({ ...lamp, tile })))
        walls.push(...furniture.walls)
      }
      if (trees.has(tile))
        planted.push(
          ...readTrees(tile, await bytes(`trees/${tile}.bin`))
            .filter(({ x, z }) => !coversTree(corridors, x, z))
            .map(tree => ({ ...tree, tile })),
        )
    }),
  )
}

export function createOcean(
  waterImage: THREE.Texture<HTMLImageElement, THREE.TextureEventMap>,
  scene: THREE.Scene<THREE.Object3DEventMap>,
) {
  const width = mapBounds.max - mapBounds.min
  const center = (mapBounds.min + mapBounds.max) / 2
  const water = new THREE.Mesh(new THREE.PlaneGeometry(width, width), new THREE.MeshBasicMaterial({ map: waterImage }))
  water.rotation.x = -Math.PI / 2
  water.position.set(center, 0, center)
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(80000, 80000), new THREE.MeshBasicMaterial({ color: 0x223f62 }))
  ocean.rotation.x = -Math.PI / 2
  ocean.position.y = -0.5
  scene.add(ocean, water)
  return { water, ocean }
}

export function liftInstance(
  spot: Spot,
  base: number,
  model: THREE.Group<THREE.Object3DEventMap>,
  matrix: THREE.Matrix4,
  color: THREE.Color,
  mesh: THREE.InstancedMesh<
    THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>,
    THREE.Material<THREE.MaterialEventMap> | THREE.Material<THREE.MaterialEventMap>[],
    THREE.InstancedMeshEventMap
  >,
  index: number,
) {
  // An instanced mesh of one shares the shape and the material, and keeps its own colour.
  const part = new THREE.InstancedMesh(mesh.geometry, mesh.material, 1)
  mesh.getMatrixAt(index, matrix)
  matrix.elements[12] -= spot.point[0]
  matrix.elements[13] -= base
  matrix.elements[14] -= spot.point[1]
  matrix.decompose(part.position, part.quaternion, part.scale)
  part.setMatrixAt(0, new THREE.Matrix4())
  mesh.getColorAt(index, color)
  part.setColorAt(0, color)
  const offset = spot.what === 'lamp' ? lampColors.get(color.getHex()) : 0
  part.userData.part = offset ? (offset > 0.4 ? 'glass' : 'head') : undefined
  part.castShadow = part.receiveShadow = true
  model.add(part)
}

export function findTileObject(
  plantedTrees: THREE.InstancedMesh<
    THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>,
    THREE.MeshLambertMaterial,
    THREE.InstancedMeshEventMap
  >[],
  resident: Map<string, Tile>,
  what: 'lamp' | 'tree',
  x: number,
  z: number,
  tile: string | undefined,
) {
  const { model, trees = plantedTrees } = (tile ? resident.get(tile) : undefined) ?? {},
    found: [THREE.InstancedMesh, number][] = []
  const matrix = new THREE.Matrix4(),
    color = new THREE.Color()
  const look = (mesh: THREE.InstancedMesh, footOf: (index: number) => Point | undefined) => {
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix)
      const foot = footOf(i)
      if (foot && Math.hypot(foot[0] - x, foot[1] - z) < 0.05) found.push([mesh, i])
    }
  }
  if (what === 'tree') for (const mesh of trees) look(mesh, () => [matrix.elements[12], matrix.elements[14]])
  else
    model?.traverse(mesh => {
      if (mesh instanceof THREE.InstancedMesh && mesh.instanceColor)
        look(mesh, i => {
          mesh.getColorAt(i, color)
          return lampColors.has(color.getHex()) ? lampFootOf(color.getHex(), matrix.elements) : undefined
        })
    })
  return found
}

export function replaceTileBuildings(
  ground: PromiseFulfilledResult<THREE.Texture<HTMLImageElement, THREE.TextureEventMap>>,
  model: PromiseFulfilledResult<THREE.Group<THREE.Object3DEventMap> | null>,
  blockReplacements: ({ parcels: Parcel[]; remove: { count: number; ranges: [number, number][] }[] } | BlockTile)[],
) {
  try {
    if (model.value) removeSourceBuildings(model.value, ...blockReplacements)
  } catch (error) {
    ground.value.dispose()
    if (model.value) disposeModel(model.value)
    throw error
  }
}
