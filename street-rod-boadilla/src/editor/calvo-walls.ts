import * as THREE from 'three'
import {
  type CalvoBuildingsSession,
  edge,
  type CalvoEnvelopes,
  type Finish,
  type Batch,
  type Parcel,
  gap,
  type Part,
  clip,
  surfacePoint,
} from './calvo-buildings.ts'
import type { Elevation } from './corridor-profile.ts'
import { buildingVolumes, clipRoof, placeOpenings, type WallMasonryInput } from './calvo-geometry.ts'
import type { Point } from './roads.ts'
import { insideRing } from '../game/walls.ts'
import type { AddFloorInput } from './calvo-facade-types.ts'

export function fitsWall(
  this: CalvoBuildingsSession,
  volume: (typeof this.volumes)[number],
  face: ReturnType<typeof edge>,
  s: number,
  width: number,
  bottom: number,
  height: number,
) {
  const margin = width / 2 + 0.13
  for (const t of [-1, -0.5, 0, 0.5, 1]) {
    const across = s + t * margin
    if (!this.contains(face.at(across, -0.64), volume.rings)) return false
    for (const offset of [-0.26, 0.035, 0.28]) {
      const sample = face.at(across, offset)
      if (
        this.volumes.some(
          other => other !== volume && other.top > bottom - 0.08 && other.base - 1 < bottom + height && this.contains(sample, other.rings),
        )
      )
        return false
    }
  }
  return true
}

export function api(this: CalvoBuildingsSession) {
  const owner = this
  return owner.group
}

export function assembleBuildings(this: CalvoBuildingsSession, envelopes: CalvoEnvelopes, ground: Elevation) {
  const owner = this
  this.group = new THREE.Group()
  this.group.name = 'Calvo Sotelo building envelopes'
  this.batches = new Map<Finish, Batch>()
  this.volumes = buildingVolumes(envelopes, ground)
  const volumeFaces = this.volumes.flatMap(volume => volume.faces.map(face => ({ volume, face })))
  this.contains = (point: Point, rings: Point[][]) => insideRing(point, rings[0]) && !rings.slice(1).some(ring => insideRing(point, ring))
  const entrances = new Map<Parcel, { face: ReturnType<typeof edge>; s: number; score: number }>()
  for (const { volume, face } of volumeFaces) {
    const { parcel, part } = volume
    if (!parcel.entrance || part.floors < 2 || face.length < 2.25 || face.offset(parcel.entrance) < -0.55) continue
    const s = THREE.MathUtils.clamp(face.across(parcel.entrance), 1.05, face.length - 1.05)
    if (!this.fitsWall(volume, face, s, 1.05, ground(...face.at(s)), 2.15)) continue
    const score = gap(face.at(s), parcel.entrance)
    if (score < (entrances.get(parcel)?.score ?? 5)) entrances.set(parcel, { face, s, score })
  }
  return { owner, entrances }
}

export function buildOpenings(this: CalvoBuildingsSession) {
  const openings: {
    s: number
    width: number
    bottom: number
    height: number
    kind: 'door' | 'market-entry' | 'shop' | 'window'
  }[] = []
  return openings
}

export function openingWidth(
  this: CalvoBuildingsSession,
  volume: {
    parcel: Parcel
    part: Part
    rings: Point[][]
    base: number
    height: number
    top: number
    faces: {
      length: number
      at: (s: number, out?: number) => Point
      across: ([x, z]: Point) => number
      offset: ([x, z]: Point) => number
    }[]
  },
  landmark: boolean,
  plaza: boolean,
  market: boolean,
  face: { length: number; at: (s: number, out?: number) => Point; across: ([x, z]: Point) => number; offset: ([x, z]: Point) => number },
  length: number,
  grade: (s: number) => number,
  high: number,
  portal: { face: ReturnType<typeof edge>; s: number; score: number },
  openings: { s: number; width: number; bottom: number; height: number; kind: 'door' | 'market-entry' | 'shop' | 'window' }[],
) {
  const width = Math.min(
    market ? 3.2 : plaza ? 1.94 : landmark ? 1.65 : 1.19,
    length - 0.95,
    2 * (Math.min(portal.s, length - portal.s) - 0.32),
  )
  const bottom = Math.max(grade(portal.s - width / 2), grade(portal.s + width / 2)) + 0.025
  const doorHeight = Math.min(plaza ? 2.79 : market ? 2.38 : landmark ? 2.45 : 2.17, high - bottom - (market ? 0.37 : 0.18))
  if (doorHeight > 1.86 && this.fitsWall(volume, face, portal.s, width, bottom, doorHeight)) {
    openings.push({ s: portal.s, width, bottom, height: doorHeight, kind: market ? 'market-entry' : 'door' })
  }
}

export function drawOpenings(
  this: CalvoBuildingsSession,
  volume: {
    parcel: Parcel
    part: Part
    rings: Point[][]
    base: number
    height: number
    top: number
    faces: {
      length: number
      at: (s: number, out?: number) => Point
      across: ([x, z]: Point) => number
      offset: ([x, z]: Point) => number
    }[]
  },
  base: number,
  face: { length: number; at: (s: number, out?: number) => Point; across: ([x, z]: Point) => number; offset: ([x, z]: Point) => number },
  grade: (s: number) => number,
  floor: number,
  low: (s: number) => number,
  high: number,
  openings: { s: number; width: number; bottom: number; height: number; kind: 'door' | 'market-entry' | 'shop' | 'window' }[],
  shop: boolean | undefined,
  grouped: boolean,
  placements: { s: number; width: number }[],
) {
  for (const { s, width } of placements) {
    if (openings.some(opening => Math.abs(s - opening.s) < (width + opening.width) / 2 + 0.34)) continue
    const sillGrade = Math.max(grade(s - width / 2), grade(s), grade(s + width / 2))
    const bottom = floor === 0 ? Math.max(sillGrade + (shop ? 0.48 : 0.86), base + 0.26) : low(s) + 0.73
    const openingHeight = Math.min(shop ? 1.75 : grouped ? (width > 1.4 ? 1.03 : 1.2) : 1.51, high - bottom - 0.2)
    if (openingHeight >= 0.57 && this.fitsWall(volume, face, s, width, bottom, openingHeight)) {
      openings.push({ s, width, bottom, height: openingHeight, kind: shop ? 'shop' : 'window' })
    }
  }
}

export function buildRoof(
  this: CalvoBuildingsSession,
  rings: Point[][],
  part: Part,
  top: number,
  palette:
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number },
  faces: {
    length: number
    at: (s: number, out?: number) => Point
    across: ([x, z]: Point) => number
    offset: ([x, z]: Point) => number
  }[],
) {
  const [outer, ...holes] = rings
  const outline = outer.flatMap((a, i) => {
    const b = outer[(i + 1) % outer.length]
    return gap(a, b) > 0.025 ? [edge(a, b)] : []
  })
  const longest = outline.reduce((a, b) => (a.length > b.length ? a : b))
  if (part.roof) {
    for (const [a, b, c] of part.roof) {
      this.roofFace([a[0], top + a[2], a[1]], [b[0], top + b[2], b[1]], [c[0], top + c[2], c[1]], palette.tile, 'tile', longest)
    }
  } else if (!holes.length && part.floors > 1 && outline.every(face => outer.every(point => face.offset(point) < 0.025))) {
    const planes = clipRoof(outer, outline, longest)
    for (const plane of planes) {
      const polygon = planes.filter(other => other !== plane).reduce((points, other) => clip(points, p => other.y(p) - plane.y(p)), outer)
      const [first, ...rest] = polygon
      for (let i = 1; i < rest.length; i++)
        this.roofFace(
          surfacePoint(first, top + plane.y(first)),
          surfacePoint(rest[i - 1], top + plane.y(rest[i - 1])),
          surfacePoint(rest[i], top + plane.y(rest[i])),
          palette.tile,
          'tile',
          plane.axis,
        )
    }
  } else {
    this.roofDeck({ outer, holes, part, top, faces, palette, longest })
  }
}

export function addFloor(this: CalvoBuildingsSession, inputData: AddFloorInput) {
  const { floor, foot, firstFloor, base, course, eaveBase, face, entrance, volume, landmark, plaza } = inputData
  const { market, length, grade, groundShop, marketFace, palette, parcel } = inputData

  const low = floor === 0 ? foot : () => (floor === 1 ? firstFloor : base + floor * course)
  const high = Math.min(eaveBase, floor === 0 ? firstFloor : base + (floor + 1) * course)
  const portal = floor === 0 && face === entrance?.face ? entrance : undefined
  const openings = this.buildOpenings()
  if (portal) {
    this.openingWidth(volume, landmark, plaza, market, face, length, grade, high, portal, openings)
  }
  const shop = floor === 0 && (groundShop || marketFace) && length >= 2.8
  const bays = length < 2.75 ? 0 : Math.max(1, Math.round(length / (palette.bay + (shop ? 0.65 : 0))))
  const bayWidth = length / Math.max(bays, 1)
  const grouped = parcel.character === 'low' && face === entrance?.face && length > 12
  const placements = placeOpenings(parcel, length, floor, shop, bays, bayWidth, grouped)
  this.drawOpenings(volume, base, face, grade, floor, low, high, openings, shop, grouped, placements)
  openings.sort((a, b) => a.s - b.s)

  this.wallMasonry({ ...inputData, low, high, openings, bays })
}

export function wallMasonry(this: CalvoBuildingsSession, inputData: WallMasonryInput) {
  const { floor, low, high, body, palette, finish, grade, openings, length } = inputData

  function masonry(a: number, b: number) {
    if (b - a < 0.001) return
    const pieces = floor === 0 ? Math.ceil((b - a) / 1.4) : 1
    for (let n = 0; n < pieces; n++) {
      const left = THREE.MathUtils.lerp(a, b, n / pieces)
      const right = THREE.MathUtils.lerp(a, b, (n + 1) / pieces)
      const loA = Math.min(low(left), high),
        loB = Math.min(low(right), high)
      body(left, right, loA, loB, high, high, palette.wall, finish)
      if (floor === 0) body(left, right, grade(left) - 0.35, grade(right) - 0.35, loA, loB, palette.base)
    }
  }

  let start = 0
  for (const { s, width, bottom, height: openingHeight, kind } of openings) {
    const a = s - width / 2,
      b = s + width / 2,
      head = bottom + openingHeight
    const door = kind === 'door' || kind === 'market-entry'
    masonry(start, a)
    start = b
    body(a, b, head, head, high, high, palette.wall, finish)
    if (!door) {
      body(a, b, low(a), low(b), bottom, bottom, palette.wall, finish)
      if (!floor) body(a, b, grade(a) - 0.35, grade(b) - 0.35, low(a), low(b), palette.base)
    } else {
      body(a, b, grade(a) - 0.35, grade(b) - 0.35, bottom, bottom, palette.base)
    }

    this.finishOpening({ ...inputData, door, a, b, head, bottom, s, kind, width, openingHeight })
  }
  masonry(start, length)
}
