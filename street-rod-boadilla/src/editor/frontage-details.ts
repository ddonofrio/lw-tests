import * as THREE from 'three'
import type { Finish, BuildingPart, Detail } from './corridor-frontage.ts'
import type { Footprint, Frontage, Elevation } from './corridor-profile.ts'
import type { Point } from './roads.ts'

export function addShutters(
  shutter: THREE.Color,
  hero: boolean,
  trim: THREE.Color,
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
  ) => void,
  tallGlass: boolean,
  bay: number,
  across: number,
  width: number,
  height: number,
  y: number,
) {
  if (hero) {
    box(across, y + 0.28, 0.19, width, 0.044, 0.036, trim)
    if (bay % 3 !== 1) {
      for (const sign of [-1, 1]) box(across + sign * (width / 2 + 0.21), y, 0.185, 0.3, height + 0.09, 0.09, shutter)
    }
  }
  if (tallGlass) {
    for (const bar of [-0.47, 0, 0.47]) box(across, y + bar, 0.188, width, 0.037, 0.033, trim)
    for (const bar of [-0.31, 0.31]) box(across + width * bar, y, 0.188, 0.028, height, 0.032, trim)
  }
}

export function addSill(
  iron: THREE.Color,
  color: THREE.Color,
  trim: THREE.Color,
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
  ) => void,
  masonryBalcony: boolean,
  across: number,
  width: number,
  sill: number,
) {
  box(across, sill, 0.28, width + 0.33, 0.115, 0.44, trim)
  if (masonryBalcony) box(across, sill + 0.29, 0.47, width + 0.28, 0.53, 0.13, color)
  else {
    box(across, sill + 0.6, 0.49, width + 0.32, 0.045, 0.05, iron)
    for (let baluster = -2; baluster <= 2; baluster++)
      box(across + (baluster * (width + 0.32)) / 4, sill + 0.32, 0.49, 0.028, 0.52, 0.035, iron)
  }
}

export function addBalcony(
  terracotta: THREE.Color,
  hero: boolean,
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
  ) => void,
  bay: number,
  across: number,
  floor: number,
  y: number,
) {
  if (hero && floor === 1 && bay % 3 !== 1) {
    box(across, y - 0.64, 0.31, 1.18, 0.19, 0.31, terracotta)
    box(across, y - 0.485, 0.32, 1.24, 0.16, 0.32, new THREE.Color(0x697f40))
    for (const x of [-0.47, -0.25, 0.04, 0.41]) {
      box(across + x, y - 0.37, 0.39, 0.13, 0.12, 0.14, new THREE.Color(bay % 2 ? 0xf2ba88 : 0xe87860))
    }
  }
}

export function registerFootprint(
  footprints: Footprint[] | undefined,
  style: Frontage,
  color: THREE.Color,
  ring: Point[],
  samples: number[],
  top: number,
  plinthTop: number,
) {
  footprints?.push({
    building: style.id,
    ring,
    bottom: samples[0] - 1,
    top,
    front: 0.115,
    plinth: { top: plinthTop, front: 0.16 },
    color: `#${color.getHexString()}`,
  })
}

export function frontageWalls(
  streetDetails: 'balconies' | 'solid-balconies' | 'glazed-bays' | 'convent' | 'public-building' | undefined,
  part: BuildingPart,
  ring: Point[],
) {
  const walls = (streetDetails ? part.rings : [ring]).flatMap((boundary, i) =>
    boundary.map((a, index) => ({
      a,
      b: boundary[(index + 1) % boundary.length],
      index,
      boundary,
      inner: i > 0,
    })),
  )
  return walls
}

export function addTrim(
  ground: Elevation,
  stone: THREE.Color,
  pediments: number[],
  shopGlass: THREE.Color,
  timber: THREE.Color,
  trim: THREE.Color,
  top: number,
  length: number,
  pointAt: (across: number, front?: number) => Point,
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
  ) => void,
) {
  const middle = length / 2
  const width = Math.min(7.85, length * 0.56)
  const front = 0.26
  const rise = 2.29
  const left = pointAt(middle - width / 2, front)
  const right = pointAt(middle + width / 2, front)
  const peak = pointAt(middle, front)
  pediments.push(left[0], top, left[1], right[0], top, right[1], peak[0], top + rise, peak[1])
  const doorstep = ground(...peak) + 0.08
  const columns = top - doorstep
  for (const side of [-1, 1]) box(middle + side * width * 0.45, doorstep + columns / 2, 0.22, 0.42, columns, 0.25, trim)
  box(middle, top + 0.045, 0.28, width, 0.15, 0.41, trim)
  box(middle, doorstep + 1.38, 0.2, 1.65, 2.76, 0.23, timber)
  box(middle, doorstep + 2.82, 0.27, 2.24, 0.2, 0.41, trim)
  box(middle, doorstep, 0.39, 2.56, 0.13, 0.8, stone)
  box(middle, doorstep + 4.48, 0.19, 0.62, 1.34, 0.16, shopGlass)
  box(middle, top + rise + 0.32, 0.25, 0.085, 0.72, 0.12, trim)
  box(middle, top + rise + 0.42, 0.25, 0.4, 0.075, 0.12, trim)
}

export function addShop(
  terracotta: THREE.Color,
  trim: THREE.Color,
  top: number,
  index: number,
  length: number,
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
  ) => void,
) {
  if (index === 1) {
    box(length / 2, top + 2.45, -7.7, length * 0.78, 0.15, 0.26, terracotta)
    for (const fraction of [0.19, 0.45, 0.74]) {
      box(length * fraction, top + 2.07, -5.2, 0.92, 1.85, 0.72, trim)
      box(length * fraction, top + 2.95, -5.2, 1.13, 0.16, 0.89, terracotta)
    }
  }
}

export function addFacade(
  hero: boolean,
  streetDetails: 'balconies' | 'solid-balconies' | 'glazed-bays' | 'convent' | 'public-building' | undefined,
  roofs: number[],
  part: BuildingPart,
  ring: Point[],
  top: number,
  rim: number[][],
) {
  if (hero) {
    // Hip ends meet the ridge one half-span in from each short face.
    const ridge = (a: number, b: number, c: number, d: number) => [
      0.445 * (ring[a][0] + ring[b][0]) + 0.055 * (ring[c][0] + ring[d][0]),
      top + 2.45,
      0.445 * (ring[a][1] + ring[b][1]) + 0.055 * (ring[c][1] + ring[d][1]),
    ]
    const l = ridge(0, 1, 2, 3)
    const r = ridge(2, 3, 0, 1)
    const [a, b, c, d] = rim
    roofs.push(...a, ...l, ...b, ...b, ...l, ...c, ...c, ...l, ...r, ...c, ...r, ...d, ...d, ...r, ...a, ...a, ...r, ...l)
  } else if (part.roof) {
    for (const triangle of part.roof) {
      for (const [x, z, height] of triangle) roofs.push(x, top + height, z)
    }
  } else {
    const outline = ring.map(p => new THREE.Vector2(...p))
    const holes = streetDetails ? part.rings.slice(1) : []
    const roofVertices = rim.concat(holes.flat().map(([x, z]) => [x, top, z]))
    for (const face of THREE.ShapeUtils.triangulateShape(
      outline,
      holes.map(hole => hole.map(p => new THREE.Vector2(...p))),
    )) {
      for (const i of face.reverse()) roofs.push(...roofVertices[i])
    }
  }
}

export function addStripes(
  awning: THREE.Color[],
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
  ) => void,
  across: number,
  width: number,
  y: number,
) {
  for (let stripe = -3; stripe <= 3; stripe++) {
    box(across + (stripe * width) / 7, y + 0.62, 0.43, width / 7 + 0.008, 0.041, 0.6, awning[Math.abs(stripe) % 2], 'plain', 0.38)
  }
}

export function boxBuilder(
  placements: Record<Finish, Detail[]>,
  transform: THREE.Object3D<THREE.Object3DEventMap>,
  direction: Point,
  pointAt: (across: number, front?: number) => Point,
) {
  const box = (
    across: number,
    y: number,
    front: number,
    width: number,
    height: number,
    depth: number,
    tint: THREE.Color,
    finish: Finish = 'plain',
    tilt = 0,
  ) => {
    const [x, z] = pointAt(across, front)
    transform.position.set(x, y, z)
    transform.rotation.set(0, Math.atan2(-direction[1], direction[0]), 0)
    if (tilt) transform.rotateX(tilt)
    transform.scale.set(width, height, depth)
    transform.updateMatrix()
    placements[finish].push({ matrix: transform.matrix.clone(), color: tint })
  }
  return box
}
