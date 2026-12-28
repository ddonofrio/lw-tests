import * as THREE from 'three'
import type { Point } from './roads.ts'
import {
  gap,
  surfacePoint,
  type Parcel,
  type Finish,
  type Batch,
  type Vertex,
  material,
  type CalvoEnvelopes,
  signedArea,
  edge,
} from './calvo-buildings.ts'
import type { Elevation } from './corridor-profile.ts'

export function roofPitch(
  top: number,
  faces: { length: number; at: (s: number, out?: number) => Point; across: ([x, z]: Point) => number; offset: ([x, z]: Point) => number }[],
) {
  // A low tile pitch follows complex perimeters and falls back to the eaves around each courtyard.
  const distanceToEave = (p: Point) =>
    faces.reduce((best, face) => {
      const reach = gap(p, face.at(THREE.MathUtils.clamp(face.across(p), 0, face.length)))
      return Math.min(reach, best)
    }, Infinity)
  const rise = (p: Point) => Math.min(1.55, 0.32 * distanceToEave(p))
  const lifted = (p: Point) => surfacePoint(p, top + rise(p))
  const normalAt = surfaceNormals(rise)
  return { lifted, normalAt }
}

export function placeOpenings(
  parcel: Parcel,
  length: number,
  floor: number,
  shop: boolean | undefined,
  bays: number,
  bayWidth: number,
  grouped: boolean,
) {
  const placements = grouped
    ? [
        { s: length * 0.15, width: 1.58 },
        { s: length * 0.3, width: 0.92 },
        { s: length * 0.49, width: floor ? 1.34 : 0.8 },
        { s: length * 0.7, width: 1.74 },
        { s: length * 0.83, width: 1.36 },
      ]
    : Array.from({ length: bays }, (_, i) => ({
        s: bayWidth * (i + 0.5),
        width: Math.min(bayWidth - 0.72, shop ? 2.13 : floor === 0 ? 1.13 : parcel.finish === 'brick' ? 1.3 : 1.08),
      }))
  return placements
}

export function appendTriangle(
  batches: Map<Finish, Batch>,
  a: Vertex,
  b: Vertex,
  c: Vertex,
  color: number,
  finish: Finish,
  uv: Point[],
  normalAt: ((point: Point) => THREE.Vector3) | undefined,
) {
  const batch: Batch = batches.get(finish) ?? { positions: [], colors: [], uv: [], smooth: new Map() }
  if (!batches.has(finish)) batches.set(finish, batch)
  const tint = new THREE.Color(color)
  if (normalAt) {
    const start = batch.positions.length / 3
    for (const [i, [x, , z]] of [a, b, c].entries()) batch.smooth.set(start + i, normalAt([x, z]))
  }
  batch.positions.push(...a, ...b, ...c)
  batch.colors.push(tint.r, tint.g, tint.b, tint.r, tint.g, tint.b, tint.r, tint.g, tint.b)
  batch.uv.push(...uv[0], ...uv[1], ...uv[2])
}

function surfaceNormals(rise: (p: Point) => number) {
  const normalAt = ([x, z]: Point) => {
    const span = 0.46
    return new THREE.Vector3(rise([x - span, z]) - rise([x + span, z]), 2 * span, rise([x, z - span]) - rise([x, z + span])).normalize()
  }
  return normalAt
}

export function createBody(
  quad: (a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: number, finish?: Finish, uv?: Point[]) => void,
  vertex: (s: number, y: number, out?: number) => Vertex,
) {
  const body = (
    a: number,
    b: number,
    loA: number,
    loB: number,
    hiA: number,
    hiB: number,
    color: number,
    layer: Finish = 'solid',
    out = 0,
  ) =>
    quad(vertex(a, loA, out), vertex(b, loB, out), vertex(b, hiB, out), vertex(a, hiA, out), color, layer, [
      [a, loA],
      [b, loB],
      [b, hiB],
      [a, hiA],
    ])
  return body
}

export function clipRoof(
  outer: Point[],
  outline: {
    length: number
    at: (s: number, out?: number) => Point
    across: ([x, z]: Point) => number
    offset: ([x, z]: Point) => number
  }[],
  longest: { length: number; at: (s: number, out?: number) => Point; across: ([x, z]: Point) => number; offset: ([x, z]: Point) => number },
) {
  // Clip every hip plane against its neighbours and a small upper plateau.
  const planes = [
    ...outline
      .filter(
        (axis, i) => !outline.slice(0, i).some(other => outer.every(point => Math.abs(axis.offset(point) - other.offset(point)) < 0.002)),
      )
      .map(axis => ({ axis, y: (p: Point) => -0.34 * axis.offset(p) })),
    { axis: longest, y: () => 1.55 },
  ]
  return planes
}

export function buildMeshes(group: THREE.Group<THREE.Object3DEventMap>, batches: Map<Finish, Batch>) {
  for (const [finish, batch] of batches) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.positions, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(batch.colors, 3))
    geometry.setAttribute('envelopeUv', new THREE.Float32BufferAttribute(batch.uv, 2))
    geometry.computeVertexNormals()
    const normals = geometry.getAttribute('normal')
    for (const [i, normal] of batch.smooth) normals.setXYZ(i, normal.x, normal.y, normal.z)
    const mesh = new THREE.Mesh(geometry, material(finish))
    mesh.name = `Calvo Sotelo ${finish}`
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
}

export function buildingVolumes(envelopes: CalvoEnvelopes, ground: Elevation) {
  const volumes = Object.values(envelopes).flatMap(({ parcels }) =>
    parcels.flatMap(parcel =>
      parcel.parts.map(part => {
        const rings = part.rings.map((ring, i) => (signedArea(ring) < 0 === (i === 0) ? ring : [...ring].reverse()))
        const grades = rings[0].map(point => ground(...point)).sort((a, b) => a - b)
        const base = grades[Math.floor(grades.length / 2)]
        const height = THREE.MathUtils.clamp(part.height ?? 3.04 * part.floors, 2.45 * part.floors, 3.5 * part.floors)
        return {
          parcel,
          part,
          rings,
          base,
          height,
          top: base + height,
          faces: rings.flatMap(ring =>
            ring.flatMap((a, i) => {
              const b = ring[(i + 1) % ring.length]
              return gap(a, b) > 0.025 ? [edge(a, b)] : []
            }),
          ),
        }
      }),
    ),
  )
  return volumes
}

export type ArchwayInput = {
  arch: boolean
  block: (a: number, b: number, lo: number, hi: number, back: number, front: number, color: number) => void
  s: number
  bottom: number
  a: number
  b: number
  head: number
  depth: -0.25 | -0.18
  stone: number
  width: number
  body: (a: number, b: number, loA: number, loB: number, hiA: number, hiB: number, color: number, layer?: Finish, out?: number) => void
  glass: number
  palette:
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
  finish: 'render' | 'brick'
  vertex: (s: number, y: number, out?: number) => Vertex
}

export type FinishOpeningInput = {
  door: boolean
  plaza: boolean
  palette:
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
  block: (a: number, b: number, lo: number, hi: number, back: number, front: number, color: number) => void
  a: number
  b: number
  head: number
  bottom: number
  index: number
  floor: number
  s: number
  kind: 'shop' | 'door' | 'market-entry' | 'window'
  width: number
  body: (a: number, b: number, loA: number, loB: number, hiA: number, hiB: number, color: number, layer?: Finish, out?: number) => void
  finish: 'render' | 'brick'
  vertex: (s: number, y: number, out?: number) => Vertex
  landmark: boolean
  openingHeight: number
  length: number
  bays: number
}

export type WallMasonryInput = {
  floor: number
  low: (s: number) => number
  high: number
  body: (a: number, b: number, loA: number, loB: number, hiA: number, hiB: number, color: number, layer?: Finish, out?: number) => void
  palette:
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
  finish: 'render' | 'brick'
  grade: (s: number) => number
  openings: { s: number; width: number; bottom: number; height: number; kind: 'door' | 'market-entry' | 'shop' | 'window' }[]
  plaza: boolean
  block: (a: number, b: number, lo: number, hi: number, back: number, front: number, color: number) => void
  index: number
  vertex: (s: number, y: number, out?: number) => Vertex
  landmark: boolean
  length: number
  bays: number
}
