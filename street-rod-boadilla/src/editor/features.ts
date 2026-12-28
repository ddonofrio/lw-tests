import * as THREE from 'three'
import type { Point } from './roads.ts'
import { crownWidth, readTrees } from './standing.ts'
import { tileCoordinates } from './terrain.ts'

type Ground = (x: number, z: number) => number
type TrackTreeSegment = { x: number; z: number; dx: number; dz: number; lengthSquared: number }
export type PlantedTree = { point: Point; height: number; species: number }

const canopyColors = [0xadb771, 0x9ca548, 0x819451, 0xd6ac61]
const firSpecies = 2
const trackTreeReach = 40

function indexTrackTreeSegments(points: readonly Point[]) {
  const index = new Map<string, TrackTreeSegment[]>()
  for (let i = 1; i < points.length; i++) {
    const [x, z] = points[i - 1]
    const [endX, endZ] = points[i]
    const dx = endX - x,
      dz = endZ - z
    const lengthSquared = dx * dx + dz * dz
    if (!lengthSquared) continue
    const segment = { x, z, dx, dz, lengthSquared }
    const [minCol, minRow] = tileCoordinates(Math.min(x, endX) - trackTreeReach, Math.min(z, endZ) - trackTreeReach)
    const [maxCol, maxRow] = tileCoordinates(Math.max(x, endX) + trackTreeReach, Math.max(z, endZ) + trackTreeReach)
    for (let col = minCol; col <= maxCol; col++) {
      for (let row = minRow; row <= maxRow; row++) {
        const id = `${col}_${row}`
        const segments = index.get(id)
        if (segments) segments.push(segment)
        else index.set(id, [segment])
      }
    }
  }
  return index
}

function nearTrackSegment(x: number, z: number, segment: TrackTreeSegment) {
  const offsetX = x - segment.x,
    offsetZ = z - segment.z
  const along = THREE.MathUtils.clamp((offsetX * segment.dx + offsetZ * segment.dz) / segment.lengthSquared, 0, 1)
  const acrossX = offsetX - along * segment.dx,
    acrossZ = offsetZ - along * segment.dz
  return acrossX * acrossX + acrossZ * acrossZ <= trackTreeReach ** 2
}

function crownGeometry(species: number) {
  const geometry = new THREE.BufferGeometry()
  const vertices: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const v = 0.75 - species * 0.25
  const addQuad = (points: number[], startU: number) => {
    const index = vertices.length / 3
    vertices.push(...points)
    indices.push(index, index + 1, index + 2, index, index + 2, index + 3)
    uvs.push(startU + 0.002, v + 0.002, startU + 0.498, v + 0.002, startU + 0.498, v + 0.248, startU + 0.002, v + 0.248)
  }

  for (const angle of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
    const x = Math.cos(angle)
    const z = Math.sin(angle)
    addQuad([-x, 0, -z, x, 0, z, x, 1, z, -x, 1, -z], 0)
  }
  addQuad([-1, 0.65, -1, 1, 0.65, -1, 1, 0.65, 1, -1, 0.65, 1], 0.5)
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  return geometry
}

// Tapered, asymmetric rings share one vertex-coloured mesh per species.
function streetTree(species: number) {
  const vertices: number[] = []
  const colors: number[] = []
  const bark = new THREE.Color(0x73533a)
  const leaves = new THREE.Color([0x899f58, 0x69874d, 0x416941, 0xad9b58, 0x4c683c][species])
  const triangle = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, color: THREE.Color) => {
    vertices.push(...a.toArray(), ...b.toArray(), ...c.toArray())
    for (let i = 0; i < 3; i++) colors.push(...color.toArray())
  }
  function stem(x: number, y: number, z: number, radius: number, base: number) {
    const ring = Array.from({ length: 5 }, (_, i) => new THREE.Vector3(Math.cos(i * 1.257), 0, Math.sin(i * 1.257)))
    for (const [i, a] of ring.entries()) {
      const b = ring[(i + 1) % ring.length]
      const foot = (v: THREE.Vector3) =>
        v
          .clone()
          .multiplyScalar(radius)
          .add(new THREE.Vector3(0, base, 0))
      const tip = (v: THREE.Vector3) =>
        v
          .clone()
          .multiplyScalar(radius * 0.46)
          .add(new THREE.Vector3(x, y, z))
      triangle(foot(a), tip(a), foot(b), bark)
      triangle(foot(b), tip(a), tip(b), bark)
    }
  }
  stem(0, 0.68, 0, 0.063, -0.025)
  const fir = species === firSpecies
  const cypress = species === 4
  if (!fir && !cypress) {
    stem(0.53, 0.58, 0.12, 0.036, 0.255)
    stem(-0.37, 0.55, -0.34, 0.042, 0.31)
  }
  return crownBuilder(species, vertices, colors, leaves, triangle, fir, cypress)
}

function crownBuilder(
  species: number,
  vertices: number[],
  colors: number[],
  leaves: THREE.Color,
  triangle: (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, color: THREE.Color) => void,
  fir: boolean,
  cypress: boolean,
) {
  function crown(base: number, height: number, width: number, seed: number, x = 0, z = 0, sides = 8) {
    buildCrown(leaves, triangle, fir, base, height, width, seed, x, z, sides)
  }
  if (cypress) {
    crown(0.09, 0.94, 0.94, 1.92)
  } else if (fir) {
    crown(0.18, 0.49, 1, 0.2)
    crown(0.39, 0.46, 0.81, 0.7)
    crown(0.6, 0.43, 0.6, 1.3)
  } else {
    // Offset two shorter boughs from the leader to break the skyline and expose the fork.
    const narrow = species === 1
    crown(0.43, narrow ? 0.62 : 0.56, narrow ? 0.58 : 0.72, species + 0.3, -0.13, 0.04)
    crown(0.35, narrow ? 0.44 : 0.38, 0.48, 0.82, 0.48, 0.13, 6)
    crown(0.39, species === 0 ? 0.43 : 0.34, 0.41, 1.53, -0.49, -0.31, 6)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

function buildCrown(
  leaves: THREE.Color,
  triangle: (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, color: THREE.Color) => void,
  fir: boolean,
  base: number,
  height: number,
  width: number,
  seed: number,
  x: number,
  z: number,
  sides: number,
) {
  const levels = fir
    ? [
        [0, 0.14],
        [0.12, 1],
        [1, 0],
      ]
    : [
        [0, 0.19],
        [0.18, 0.86],
        [0.54, 1],
        [0.87, 0.65],
        [1, 0],
      ]
  let previous: THREE.Vector3[] = []
  for (const [level, [y, radius]] of levels.entries()) {
    const ring = Array.from({ length: sides }, (_, i) => {
      const a = (i * Math.PI * 2) / sides + seed + level * 0.26
      const r = width * radius * (0.89 + 0.15 * Math.sin(17 * a + seed))
      return new THREE.Vector3(
        x + r * Math.cos(a) + y * (fir ? 0.05 : 0.16),
        base + height * (y + radius * 0.086 * Math.cos(a * 3 + seed)),
        z + r * Math.sin(a),
      )
    })
    if (level) {
      for (const [i, point] of ring.entries()) {
        const next = (i + 1) % ring.length
        const color = leaves.clone().multiplyScalar(0.58 + 0.53 * y + 0.09 * Math.cos(i * 13 + seed))
        triangle(previous[i], point, previous[next], color)
        if (radius) triangle(previous[next], point, ring[next], color)
      }
    }
    previous = ring
  }
}

export function createTreeLayer(...args: ConstructorParameters<typeof TreeLayerSession>) {
  return new TreeLayerSession(...args).api()
}

class TreeLayerSession {
  material
  foliage
  geometries
  colors
  transform
  trackSegments
  constructor(atlas: THREE.Texture, trackPoints: readonly Point[] = []) {
    this.material = new THREE.MeshBasicMaterial({ map: atlas, alphaTest: 0.39, side: THREE.DoubleSide })
    this.foliage = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
    this.geometries = [...canopyColors.map((_, i) => crownGeometry(i)), ...canopyColors.map((_, i) => streetTree(i)), streetTree(4)]
    this.colors = canopyColors.map(color => new THREE.Color(color))
    this.transform = new THREE.Object3D()
    this.trackSegments = indexTrackTreeSegments(trackPoints)
  }

  place = (
    mesh: THREE.InstancedMesh,
    index: number,
    ground: Ground,
    x: number,
    z: number,
    height: number,
    species: number,
    local: boolean,
    seed: number,
  ) => {
    const width = crownWidth(height, species)
    this.transform.position.set(x, ground(x, z), z)
    this.transform.rotation.y = seed * 0.16
    this.transform.scale.set(width, height, local ? width * (0.88 + 0.13 * Math.cos(seed)) : width)
    this.transform.updateMatrix()
    mesh.setMatrixAt(index, this.transform.matrix)
    mesh.setColorAt(index, local ? new THREE.Color().setScalar(0.85 + 0.22 * Math.sin(seed)) : this.colors[species])
  }

  tile = (
    id: string,
    data: ArrayBuffer,
    ground: Ground,
    onRoad: (x: number, z: number) => boolean,
    streetTrees: (x: number, z: number) => boolean,
  ) => {
    const variants = this.geometries.map(() => [] as ReturnType<typeof readTrees>)
    const segments = this.trackSegments.get(id)
    for (const tree of readTrees(id, data)) {
      const { x, z, species } = tree
      if (onRoad(x, z)) continue
      const local = (x > 500 && x < 1170 && z > -420 && z < 320 && Math.abs(x - z - 865) < 280) || streetTrees(x, z)
      if (local) variants[species + 4].push(tree)
      // Change the drawn geometry while keeping the tree's source dimensions and collision identity.
      else if (segments?.some(segment => nearTrackSegment(x, z, segment))) variants[firSpecies + 4].push(tree)
      else variants[species].push(tree)
    }

    return variants.flatMap((entries, variant) => {
      if (!entries.length) return []
      const local = variant >= 4
      const mesh = new THREE.InstancedMesh(this.geometries[variant], local ? this.foliage : this.material, entries.length)
      for (const [index, { x, z, height, species, offset }] of entries.entries())
        this.place(mesh, index, ground, x, z, height, species, local, offset)
      mesh.castShadow = true
      return [mesh]
    })
  }

  plant = (trees: PlantedTree[], ground: Ground) => {
    return this.geometries.slice(4).flatMap((geometry, species) => {
      const matching = trees.filter(tree => tree.species === species)
      if (!matching.length) return []
      const mesh = new THREE.InstancedMesh(geometry, this.foliage, matching.length)
      for (const [
        index,
        {
          point: [x, z],
          height,
        },
      ] of matching.entries()) {
        this.place(mesh, index, ground, x, z, height, species, true, x * 2.7 + z * 3.3)
      }
      mesh.castShadow = true
      return [mesh]
    })
  }

  // One tree with a model of its own, with its foot at the origin.
  single = (height: number, species: number) => {
    const model = new THREE.Group(),
      mesh = new THREE.InstancedMesh(this.geometries[species + 4], this.foliage, 1)
    this.place(mesh, 0, () => 0, 0, 0, height, species, true, 7)
    mesh.castShadow = true
    model.add(mesh)
    return model
  }

  dispose = () => {
    for (const geometry of this.geometries) geometry.dispose()
    this.material.dispose()
    this.foliage.dispose()
  }

  api() {
    const owner = this
    return { tile: owner.tile, plant: owner.plant, single: owner.single, dispose: owner.dispose }
  }
}
