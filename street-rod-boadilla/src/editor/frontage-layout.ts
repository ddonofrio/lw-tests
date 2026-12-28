import * as THREE from 'three'
import { type Finish, type Detail, facadeMaterial, type BuildingPart, type CorridorBlocks } from './corridor-frontage.ts'
import type { Frontage, Elevation, Footprint } from './corridor-profile.ts'
import type { Point } from './roads.ts'

export function assembleFrontage(
  name: string,
  placements: Record<Finish, Detail[]>,
  roofGroups: Map<string | number, number[]>,
  pediments: number[],
) {
  const group = new THREE.Group()
  group.name = name
  for (const finish of Object.keys(placements) as Finish[]) {
    const details = placements[finish]
    if (!details.length) continue
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), facadeMaterial(finish), details.length)
    for (const [index, { matrix, color }] of details.entries()) {
      mesh.setMatrixAt(index, matrix)
      mesh.setColorAt(index, color)
    }
    mesh.castShadow = finish === 'plain'
    mesh.receiveShadow = true
    group.add(mesh)
  }
  for (const [color, roofs] of roofGroups) {
    if (!roofs.length) continue
    const roof = new THREE.BufferGeometry()
    roof.setAttribute('position', new THREE.Float32BufferAttribute(roofs, 3))
    roof.computeVertexNormals()
    const mesh = new THREE.Mesh(roof, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }))
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  if (pediments.length) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pediments, 3))
    geometry.computeVertexNormals()
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color: 0xd0c0a8, side: THREE.DoubleSide }))
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
}

export type DecorateBayInput = {
  entrance: boolean
  floor: number
  length: number
  shopfront: boolean
  bays: number
  civic: boolean
  convent: boolean
  tallGlass: boolean
  levelHeight: number
  threshold: number
  base: number
  top: number
  iron: THREE.Color
  trim: THREE.Color
  box: (
    across: number,
    y: number,
    front: number,
    width: number,
    height: number,
    depth: number,
    tint: THREE.Color,
    finish?: Finish,
    tilt?: number,
  ) => void
  across: number
  timber: THREE.Color
  shopGlass: THREE.Color
  glass: THREE.Color[]
  bay: number
  index: number
  hero: boolean
  stone: THREE.Color
  shutter: THREE.Color
  streetDetails: 'balconies' | 'solid-balconies' | 'glazed-bays' | 'convent' | 'public-building' | undefined
  terracotta: THREE.Color
  library: boolean
  style: Frontage
  masonryBalcony: boolean
  color: THREE.Color
  awning: THREE.Color[]
}

export type PlaceBaysInput = {
  streetDetails: 'balconies' | 'solid-balconies' | 'glazed-bays' | 'convent' | 'public-building' | undefined
  part: BuildingPart
  index: number
  length: number
  shopfront: boolean
  top: number
  base: number
  ground: Elevation
  stone: THREE.Color
  shopGlass: THREE.Color
  timber: THREE.Color
  trim: THREE.Color
  pointAt: (across: number, front?: number) => Point
  box: (
    across: number,
    y: number,
    front: number,
    width: number,
    height: number,
    depth: number,
    tint: THREE.Color,
    finish?: Finish,
    tilt?: number,
  ) => void
  hero: boolean
  iron: THREE.Color
  glass: THREE.Color[]
  shutter: THREE.Color
  terracotta: THREE.Color
  library: boolean
  style: Frontage
  color: THREE.Color
  awning: THREE.Color[]
}

export type AddFacadeInput = {
  a: Point
  b: Point
  boundary: Point[]
  inner: boolean
  transform: THREE.Object3D<THREE.Object3DEventMap>
  samples: number[]
  style: Frontage
  streetDetails: 'balconies' | 'solid-balconies' | 'glazed-bays' | 'convent' | 'public-building' | undefined
  plinthTop: number
  lowerWall: THREE.Color
  stone: THREE.Color
  top: number
  color: THREE.Color
  trim: THREE.Color
  eave: THREE.Color
  base: number
  shopGlass: THREE.Color
  terracotta: THREE.Color
  hero: boolean
  index: number
  part: BuildingPart
  ground: Elevation
  timber: THREE.Color
  iron: THREE.Color
  glass: THREE.Color[]
  shutter: THREE.Color
  awning: THREE.Color[]
}

export type AddBuildingInput = {
  tiles: CorridorBlocks
  style: Frontage
  defaultRoofColor: 10449750 | 11623230
  terracotta: THREE.Color
  stone: THREE.Color
  ground: Elevation
  footprints: Footprint[] | undefined
  hideBuildings: ReadonlySet<string> | undefined
  transform: THREE.Object3D<THREE.Object3DEventMap>
  shopGlass: THREE.Color
  timber: THREE.Color
  iron: THREE.Color
  glass: THREE.Color[]
  shutter: THREE.Color
  awning: THREE.Color[]
}
