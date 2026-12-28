import * as THREE from 'three'
import { type CorridorSurfaces, type KerbJoin, remainingKerbSpans } from './corridor-surfaces.ts'
import {
  type Elevation,
  type Kerb,
  type Barrier,
  type Drawn,
  type CorridorSurvey,
  correctedRoadElevation,
  bridgeCoordinates,
} from './corridor-profile.ts'
import {
  type CorridorMeshes,
  lit,
  segments,
  addKerb,
  wall,
  stations,
  roadMarkings,
  blocksOf,
  stripe,
  offset,
  type Station,
  ribbonPair,
  elevated,
} from './corridor-mesh.ts'
import type { Point } from './roads.ts'

export function roundaboutKerb(
  surfaces: CorridorSurfaces,
  ground: Elevation,
  kerbs: Kerb[] | undefined,
  barriers: Barrier[] | undefined,
  group: THREE.Group<THREE.Object3DEventMap>,
  batch: CorridorMeshes,
  border: THREE.MeshLambertMaterial,
  foliage: THREE.MeshLambertMaterial[],
) {
  const roundabout = surfaces.flagRoundabout?.kerb
  if (roundabout) {
    const pale = lit(0xd0ccbb)
    const dark = lit(0x515354)
    for (const [a, b] of segments([...roundabout, roundabout[0]])) {
      const center: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
      addKerb(batch, pale, a, center, ground, kerbs)
      addKerb(batch, dark, center, b, ground, kerbs)
    }
  }
  for (const [run, hedge] of (surfaces.hedges ?? []).entries()) {
    for (const [a, b] of segments(hedge)) {
      const count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.65)
      const point = (t: number): Point => [THREE.MathUtils.lerp(a[0], b[0], t), THREE.MathUtils.lerp(a[1], b[1], t)]
      const base = (x: number, z: number) => ground(x, z) + 0.17
      const blocks: Drawn[][] = []
      for (let i = 0; i < count; i++) {
        const start = point(i / count)
        const end = point((i + 1) / count)
        wall(batch, border, start, end, 0.59, ground, 0.19)
        const leaves = foliage[(i + run) % foliage.length]
        blocks.push(
          batch.track([leaves], () =>
            wall(batch, leaves, start, end, 0.48 + 0.04 * Math.sin(i * 2.4), base, 0.42 + 0.075 * Math.sin(i * 1.4 + run)),
          ),
        )
      }
      if (count) barriers?.push({ kind: 'hedge', from: a, to: b, width: 0.5, height: 0.62, blocks })
    }
  }
  batch.attach(group, new Set(foliage))
  return group
}

export function bridgeSurface(
  survey: CorridorSurvey,
  ground: Elevation,
  surfaces: CorridorSurfaces,
  streetSurface: {
    texture: THREE.CanvasTexture<HTMLCanvasElement>
    bounds: THREE.Vector4
    atlas: THREE.Vector4
    axis: THREE.Vector2
    onDeck: (polygon: Point[]) => boolean
  },
  group: THREE.Group<THREE.Object3DEventMap>,
  batch: CorridorMeshes,
  asphalt: THREE.MeshLambertMaterial,
  masonry: THREE.MeshLambertMaterial,
) {
  const surface = correctedRoadElevation(ground, survey.bridge)
  const frame = bridgeCoordinates(survey.bridge)
  const approach = survey.bridge.approach
  const street = stations(survey.roads[0])
  addStreetEdges(ground, batch, asphalt, masonry, surface, frame, approach, street)
  // Keep the raised span in the deck shader so the paint follows its curved profile.
  group.add(
    roadMarkings(
      surfaces.paint.filter(polygon => !streetSurface.onDeck(polygon)),
      ground,
    ),
  )
  return { surface, frame }
}

export function traceKerb(
  ground: Elevation,
  surfaces: CorridorSurfaces,
  kerbClearings: Point[][],
  kerbs: Kerb[] | undefined,
  kerbJoins: KerbJoin[] | undefined,
  batch: CorridorMeshes,
  stoneCap: THREE.MeshLambertMaterial,
  frame: {
    length: number
    project(xWorld: number, zWorld: number): { distance: number; offset: number }
    point(distance: number, offset?: number): Point
    deck(distance: number): number
  },
) {
  // Follow the outer asphalt contour, leaving open ends at side street transitions.
  for (const loop of surfaces.asphalt) {
    for (const [a, b] of segments([...loop, loop[0]])) {
      const [x, z] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
      if (
        Math.abs(frame.project(x, z).distance - frame.length / 2) < 13 ||
        x > 1006 ||
        z < -295 ||
        (x > 760 && z < -255) ||
        (x < 793 && z > 0) ||
        (x < 687 && z > -125 && z < -90) ||
        (x > 857 && z < 12)
      )
        continue
      for (const [from, to] of remainingKerbSpans(a, b, kerbClearings)) addKerb(batch, stoneCap, from, to, ground, kerbs, kerbJoins)
    }
  }
}

export function buildRails(
  barriers: Barrier[] | undefined,
  group: THREE.Group<THREE.Object3DEventMap>,
  batch: CorridorMeshes,
  masonry: THREE.MeshLambertMaterial,
  stoneCap: THREE.MeshLambertMaterial,
  brick: THREE.MeshLambertMaterial,
  surface: Elevation,
  frame: {
    length: number
    project(xWorld: number, zWorld: number): { distance: number; offset: number }
    point(distance: number, offset?: number): Point
    deck(distance: number): number
  },
  halfDeck: number,
  underArch: (distance: number) => number,
) {
  for (const side of [-1, 1]) {
    const verge = side * halfDeck
    const count = 44
    placeRows(batch, brick, frame, underArch, side, verge, count)
    const a = frame.point(-1.6, verge)
    const b = frame.point(frame.length + 1.6, verge)
    const blocks = blocksOf(batch, [masonry, stoneCap], a, b, 1, surface, (from, to, slope) => {
      wall(batch, masonry, from, to, 0.43, slope, 0.76)
      wall(batch, stoneCap, from, to, 0.56, (x, z) => slope(x, z) + 0.73, 0.11)
    })
    barriers?.push({ kind: 'parapet', from: a, to: b, width: 0.5, height: 0.84, blocks, bridge: true })
    const point = side < 0 ? a : b
    const finial = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.17, 0),
          new THREE.Vector2(0.21, 0.1),
          new THREE.Vector2(0.18, 0.24),
          new THREE.Vector2(0.09, 0.35),
          new THREE.Vector2(0, 0.39),
        ],
        10,
      ),
      stoneCap,
    )
    finial.position.set(point[0], surface(...point) + 0.84, point[1])
    finial.castShadow = true
    group.add(finial)
  }
}

function placeRows(
  batch: CorridorMeshes,
  brick: THREE.MeshLambertMaterial,
  frame: {
    length: number
    project(xWorld: number, zWorld: number): { distance: number; offset: number }
    point(distance: number, offset?: number): Point
    deck(distance: number): number
  },
  underArch: (distance: number) => number,
  side: number,
  verge: number,
  count: 44,
) {
  for (let i = 0; i < count; i++) {
    const a = (frame.length * i) / count
    const b = (frame.length * (i + 1)) / count
    const frontA = frame.point(a, verge)
    const frontB = frame.point(b, verge)
    const backA = frame.point(a, -verge)
    const backB = frame.point(b, -verge)
    const archA = underArch(a)
    const archB = underArch(b)
    batch.quad(
      brick,
      [frontA[0], archA, frontA[1]],
      [frontB[0], archB, frontB[1]],
      [frontB[0], frame.deck(b) + 0.02, frontB[1]],
      [frontA[0], frame.deck(a) + 0.02, frontA[1]],
      true,
    )
    if (side === 1) {
      batch.quad(
        brick,
        [frontA[0], archA, frontA[1]],
        [frontB[0], archB, frontB[1]],
        [backB[0], archB, backB[1]],
        [backA[0], archA, backA[1]],
        true,
      )
    }
  }
}

export function footbridge(
  survey: CorridorSurvey,
  ground: Elevation,
  barriers: Barrier[] | undefined,
  batch: CorridorMeshes,
  masonry: THREE.MeshLambertMaterial,
  wood: THREE.MeshLambertMaterial,
) {
  const [footStart, footEnd] = survey.bridge.footbridge
  const [fdx, fdz] = [footEnd[0] - footStart[0], footEnd[1] - footStart[1]]
  const footLength = Math.hypot(fdx, fdz)
  const footSide: Point = [-fdz / footLength, fdx / footLength]
  const footHeight = (x: number, z: number) => {
    const distance = ((x - footStart[0]) * fdx + (z - footStart[1]) * fdz) / (footLength * footLength)
    return THREE.MathUtils.lerp(ground(...footStart) + 0.18, ground(...footEnd) + 0.18, THREE.MathUtils.clamp(distance, 0, 1))
  }
  stripe(batch, wood, footStart, footEnd, survey.bridge.footbridgeWidth, footHeight, 0)
  for (const side of [-1, 1]) {
    const displacement = (side * survey.bridge.footbridgeWidth) / 2
    const start = offset({ point: footStart, side: footSide, width: 0 }, displacement)
    const end = offset({ point: footEnd, side: footSide, width: 0 }, displacement)
    barriers?.push({ kind: 'railing', from: start, to: end, width: 0.1, height: 1.4 })
    for (const rail of [0.42, 0.94]) wall(batch, wood, start, end, 0.095, (x, z) => footHeight(x, z) + rail, 0.045)
    for (let i = 0; i <= 14; i++) {
      const point: Point = [start[0] + (fdx * i) / 14, start[1] + (fdz * i) / 14]
      wall(batch, wood, point, [point[0] + 0.1, point[1]], 0.1, footHeight, 1.02)
    }
  }
  for (const fence of survey.walls) {
    for (const [a, b] of segments(fence.points)) {
      wall(batch, masonry, a, b, fence.width, ground, fence.height)
      barriers?.push({ kind: 'wall', from: a, to: b, width: fence.width, height: fence.height })
    }
  }
}

export function gardenBoundary(
  ground: Elevation,
  barriers: Barrier[] | undefined,
  batch: CorridorMeshes,
  masonry: THREE.MeshLambertMaterial,
  stoneCap: THREE.MeshLambertMaterial,
) {
  // Low garden boundary set behind the parking kerb, with an opening at the entrance.
  const hedge = lit(0x657742)
  const garden = (along: number, depth: number): Point => [884.05 + along * 0.7 - depth * 0.714, 60.95 + along * 0.714 + depth * 0.7]
  for (const [a, b] of segments([
    garden(12.7, 11.6),
    garden(-6, 11.6),
    [817, 94],
    [809, 119],
    [825, 137],
    [893, 90],
    garden(21, 11.6),
    garden(15.7, 11.6),
  ])) {
    const n = Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 2)
    const p = (i: number): Point => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]
    const blocks = Array.from({ length: n }, (_, i) =>
      batch.track([masonry, hedge], () => {
        wall(batch, masonry, p(i), p(i + 1), 0.57, ground, 0.47)
        wall(batch, hedge, p(i), p(i + 1), 0.49, ground, 0.96 + 0.045 * Math.sin(i))
      }),
    )
    barriers?.push({ kind: 'parapet', from: a, to: b, width: 0.57, height: 0.96, blocks })
  }
  for (const t of [12.7, 15.7]) {
    wall(batch, masonry, garden(t - 0.21, 11.6), garden(t + 0.21, 11.6), 0.65, ground, 1.32)
    barriers?.push({ kind: 'wall', from: garden(t - 0.1, 11.6), to: garden(t + 0.1, 11.6), width: 0.65, height: 1.41 })
    wall(batch, stoneCap, garden(t - 0.26, 11.6), garden(t + 0.26, 11.6), 0.75, (x, z) => ground(x, z) + 1.32, 0.09)
  }
  for (let depth = 9.2; depth < 14.2; depth++) {
    stripe(batch, stoneCap, garden(14.2, depth), garden(14.2, depth + 1), 2.56, ground, 0.05)
  }
}

function addStreetEdges(
  ground: Elevation,
  batch: CorridorMeshes,
  asphalt: THREE.MeshLambertMaterial,
  masonry: THREE.MeshLambertMaterial,
  surface: Elevation,
  frame: {
    length: number
    project(xWorld: number, zWorld: number): { distance: number; offset: number }
    point(distance: number, offset?: number): Point
    deck(distance: number): number
  },
  approach: number,
  street: Station[],
) {
  for (const [i, a] of street.slice(0, -1).entries()) {
    const b = street[i + 1]
    const midpoint = (frame.project(...a.point).distance + frame.project(...b.point).distance) / 2
    if (midpoint <= -approach || midpoint >= frame.length + approach) continue
    for (const side of [-0.5, 0]) {
      ribbonPair(
        batch,
        asphalt,
        a,
        b,
        station => station.width * side,
        station => station.width * (side + 0.5),
        surface,
        0.075,
      )
    }
    if (midpoint > 0 && midpoint < frame.length) continue
    for (const side of [-1, 1]) {
      const edgeA = offset(a, (side * a.width) / 2)
      const edgeB = offset(b, (side * b.width) / 2)
      batch.quad(
        masonry,
        elevated(edgeA, surface, 0.06),
        elevated(edgeB, surface, 0.06),
        elevated(edgeB, ground, -0.12),
        elevated(edgeA, ground, -0.12),
        true,
      )
    }
  }
}
