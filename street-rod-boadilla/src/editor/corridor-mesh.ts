import * as THREE from 'three'
import type { Point } from './roads.ts'
import { type Drawn, type RoadVertex, type Elevation, type Kerb, kerbSize, type Barrier, type CorridorSurvey } from './corridor-profile.ts'
import { type KerbJoin, type CorridorSurfaces, type CorridorSurfaceLayer, applyCorridorSurfaceLayers } from './corridor-surfaces.ts'
import { terrainSpacing } from './terrain.ts'
import {
  type FixtureAnimation,
  type Bollard,
  type Fixture,
  createJunctionFixtures,
  createRoundaboutFurniture,
} from './corridor-furniture.ts'
import { createTimberBenches } from './casco-decoration.ts'
import { roundaboutKerb, bridgeSurface, traceKerb, gardenBoundary, buildRails, footbridge } from './corridor-structures.ts'
import { createPavementMaterial } from './pavement.ts'

type Vertex = [number, number, number]

export type Station = { point: Point; side: Point; width: number }

type Surface = { positions: number[]; uv: number[] }

export class CorridorMeshes {
  private readonly surfaces = new Map<THREE.Material, Surface>()
  private readonly tracked: [THREE.Material, Drawn][] = []

  // Draw something and remember where it is.
  track(materials: readonly THREE.Material[], draw: () => void) {
    const at = (material: THREE.Material) => (this.surfaces.get(material)?.positions.length ?? 0) / 3
    const before = materials.map(at)
    draw()
    return materials.map((material, i) => {
      const drawn: Drawn = { start: before[i], count: at(material) - before[i] }
      this.tracked.push([material, drawn])
      return drawn
    })
  }

  quad(material: THREE.Material, a: Vertex, b: Vertex, c: Vertex, d: Vertex, vertical = false) {
    let surface = this.surfaces.get(material)
    if (!surface) {
      surface = { positions: [], uv: [] }
      this.surfaces.set(material, surface)
    }
    for (const [x, y, z] of [a, b, c, a, c, d]) {
      surface.positions.push(x, y, z)
      surface.uv.push(vertical ? (x + z) / 2.8 : x / 5, vertical ? y / 1.4 : z / 5)
    }
  }

  attach(group: THREE.Group, shadowCasters: Set<THREE.Material>) {
    const meshes = new Map<THREE.Material, THREE.Mesh>()
    for (const [material, surface] of this.surfaces) {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(surface.positions, 3))
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(surface.uv, 2))
      geometry.computeVertexNormals()
      const mesh = new THREE.Mesh(geometry, material)
      mesh.castShadow = shadowCasters.has(material)
      mesh.receiveShadow = true
      group.add(mesh)
      meshes.set(material, mesh)
    }
    for (const [material, drawn] of this.tracked) drawn.mesh = meshes.get(material)
    return meshes
  }
}

export function lit(color: number, map?: THREE.Texture) {
  return new THREE.MeshLambertMaterial({ color, map: map ?? null, side: THREE.DoubleSide })
}

function brickTexture() {
  const drawing = document.createElement('canvas')
  drawing.width = 224
  drawing.height = 112
  const context = drawing.getContext('2d')!
  context.fillStyle = '#937c68'
  context.fillRect(0, 0, 224, 112)
  const colors = ['#b88065', '#aa7055', '#be886e', '#a16b54', '#b57a60']
  for (let row = 0; row < 8; row++) {
    for (let brick = -1; brick < 8; brick++) {
      const x = brick * 28 + (row % 2) * 14
      context.fillStyle = colors[(brick + row * 3 + 6) % colors.length]
      context.fillRect(x + 1, row * 14 + 1, 26, 12)
      context.fillStyle = 'rgb(246 209 174 / 16%)'
      context.fillRect(x + 2, row * 14 + 2, 24, 2)
    }
  }
  const texture = new THREE.CanvasTexture(drawing)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4
  return texture
}

export function stations(run: RoadVertex[]) {
  const result: Station[] = []
  const closed = run[0].point[0] === run.at(-1)!.point[0] && run[0].point[1] === run.at(-1)!.point[1]
  const sides: Point[] = run.map((vertex, index) => {
    const previous = run[index - 1] ?? (closed ? run[run.length - 2] : vertex)
    const next = run[index + 1] ?? (closed ? run[1] : vertex)
    const dx = next.point[0] - previous.point[0]
    const dz = next.point[1] - previous.point[1]
    const length = Math.hypot(dx, dz) || 1
    return [-dz / length, dx / length]
  })
  for (let index = 0; index < run.length - 1; index++) {
    const a = run[index]
    const b = run[index + 1]
    const dx = b.point[0] - a.point[0]
    const dz = b.point[1] - a.point[1]
    const count = Math.ceil(Math.hypot(dx, dz) / 2.1)
    for (let step = 0; step < count; step++) {
      const t = step / count
      const sx = THREE.MathUtils.lerp(sides[index][0], sides[index + 1][0], t)
      const sz = THREE.MathUtils.lerp(sides[index][1], sides[index + 1][1], t)
      const scale = 1 / (Math.hypot(sx, sz) || 1)
      result.push({
        point: [a.point[0] + dx * t, a.point[1] + dz * t],
        side: [sx * scale, sz * scale],
        width: THREE.MathUtils.lerp(a.width, b.width, t),
      })
    }
  }
  result.push({ point: run.at(-1)!.point, side: sides.at(-1)!, width: run.at(-1)!.width })
  return result
}

export function offset(station: Station, metres: number): Point {
  return [station.point[0] + station.side[0] * metres, station.point[1] + station.side[1] * metres]
}

export function elevated(point: Point, height: Elevation, lift: number): Vertex {
  return [point[0], height(...point) + lift, point[1]]
}

export function ribbonPair(
  batch: CorridorMeshes,
  material: THREE.Material,
  a: Station,
  b: Station,
  from: (station: Station) => number,
  to: (station: Station) => number,
  elevation: Elevation,
  lift: number,
) {
  batch.quad(
    material,
    elevated(offset(a, from(a)), elevation, lift),
    elevated(offset(a, to(a)), elevation, lift),
    elevated(offset(b, to(b)), elevation, lift),
    elevated(offset(b, from(b)), elevation, lift),
  )
}

export function stripe(
  batch: CorridorMeshes,
  material: THREE.Material,
  a: Point,
  b: Point,
  width: number,
  elevation: Elevation,
  lift: number,
) {
  const dx = b[0] - a[0]
  const dz = b[1] - a[1]
  const length = Math.hypot(dx, dz)
  if (!length) return
  const side: Point = [-dz / length, dx / length]
  ribbonPair(
    batch,
    material,
    { point: a, side, width },
    { point: b, side, width },
    () => -width / 2,
    () => width / 2,
    elevation,
    lift,
  )
}

export function segments(points: Point[]) {
  return points.slice(1).map((point, index) => [points[index], point] as const)
}

export function wall(
  batch: CorridorMeshes,
  material: THREE.Material,
  a: Point,
  b: Point,
  width: number,
  elevation: Elevation,
  rise: number,
) {
  const dx = b[0] - a[0]
  const dz = b[1] - a[1]
  const length = Math.hypot(dx, dz)
  if (!length) return
  const side: Point = [-dz / length, dx / length]
  const corners: Point[] = [
    offset({ point: a, side, width }, -width / 2),
    offset({ point: a, side, width }, width / 2),
    offset({ point: b, side, width }, width / 2),
    offset({ point: b, side, width }, -width / 2),
  ]
  const base = corners.map(point => elevated(point, elevation, -0.08))
  const top = corners.map(point => elevated(point, elevation, rise))
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4
    batch.quad(material, base[i], base[next], top[next], top[i], true)
  }
  batch.quad(material, top[0], top[1], top[2], top[3])
}

// A straight wall in short lengths that look like one, so that each can break off. `draw` gets the ends and heights that follow a straight line.
export function blocksOf(
  batch: CorridorMeshes,
  materials: readonly THREE.Material[],
  a: Point,
  b: Point,
  step: number,
  elevation: Elevation,
  draw: (from: Point, to: Point, elevation: Elevation, i: number) => void,
) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    long = Math.hypot(dx, dz),
    count = Math.max(1, Math.round(long / step))
  const low = elevation(...a),
    high = elevation(...b),
    slope: Elevation = (x, z) => low + ((high - low) * ((x - a[0]) * dx + (z - a[1]) * dz)) / (long * long || 1)
  const point = (i: number): Point => [a[0] + (dx * i) / count, a[1] + (dz * i) / count]
  return Array.from({ length: count }, (_, i) => batch.track(materials, () => draw(point(i), point(i + 1), slope, i)))
}

export function addKerb(
  batch: CorridorMeshes,
  material: THREE.Material,
  a: Point,
  b: Point,
  ground: Elevation,
  kerbs?: Kerb[],
  joins: KerbJoin[] = [],
) {
  kerbs?.push([a, b])
  // Keep the wheel-contact line; only align the visible stone at a layer join.
  const visualEnd = ([x, z]: Point): Point =>
    joins.find(({ ends }) => ends.some(([ex, ez]) => Math.hypot(ex - x, ez - z) < 0.001))?.point ?? [x, z]
  const [ax, az] = visualEnd(a),
    [bx, bz] = visualEnd(b)
  const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5)
  const point = (t: number): Point => [ax + (bx - ax) * t, az + (bz - az) * t]
  for (let i = 0; i < steps; i++) wall(batch, material, point(i / steps), point((i + 1) / steps), kerbSize.width, ground, kerbSize.height)
}

function clipPaint(polygon: Point[], distance: (point: Point) => number) {
  if (!polygon.length) return polygon
  const clipped: Point[] = []
  let a = polygon.at(-1)!
  let from = distance(a)
  for (const b of polygon) {
    const to = distance(b)
    if ((from < 0 && to > 0) || (from > 0 && to < 0)) {
      const t = from / (from - to)
      clipped.push([THREE.MathUtils.lerp(a[0], b[0], t), THREE.MathUtils.lerp(a[1], b[1], t)])
    }
    if (to >= 0) clipped.push(b)
    a = b
    from = to
  }
  return clipped
}

export function roadMarkings(polygons: Point[][], ground: Elevation, color = 0xeee9da) {
  // Clip before lifting so paint follows the height field through cell edges and diagonals.
  const positions: number[] = []
  const step = terrainSpacing
  for (const polygon of polygons) {
    const contour = polygon.map(point => new THREE.Vector2(...point))
    for (const triangle of THREE.ShapeUtils.triangulateShape(contour, [])) {
      const points = triangle.reverse().map(i => polygon[i])
      const xs = points.map(([x]) => x)
      const zs = points.map(([, z]) => z)
      for (let x = Math.floor(Math.min(...xs) / step) * step; x < Math.max(...xs); x += step) {
        const left = clipPaint(points, ([px]) => px - x)
        const column = clipPaint(left, ([px]) => x + step - px)
        for (let z = Math.floor(Math.min(...zs) / step) * step; z < Math.max(...zs); z += step) {
          const top = clipPaint(column, ([, pz]) => pz - z)
          const cell = clipPaint(top, ([, pz]) => z + step - pz)
          const diagonal = x + z + step
          for (const side of [-1, 1]) {
            const [a, ...rim] = clipPaint(cell, ([px, pz]) => side * (px + pz - diagonal))
            for (const [b, c] of segments(rim)) {
              if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) < 1e-8) continue
              positions.push(...elevated(a, ground, 0.012), ...elevated(b, ground, 0.012), ...elevated(c, ground, 0.012))
            }
          }
        }
      }
    }
  }
  const lines = new THREE.BufferGeometry()
  lines.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  lines.computeVertexNormals()
  const paint = lit(color)
  paint.polygonOffset = true
  paint.polygonOffsetFactor = -1
  paint.polygonOffsetUnits = -1
  const markings = new THREE.Mesh(lines, paint)
  markings.receiveShadow = true
  return markings
}

export function createStreetDetails(
  name: string,
  surfaces: CorridorSurfaces,
  ground: Elevation,
  animations?: FixtureAnimation[],
  bollards?: Omit<Bollard, 'corridor'>[],
  kerbs?: Kerb[],
  barriers?: Barrier[],
  fixtures?: Fixture[],
) {
  const group = new THREE.Group()
  group.name = name + ' street details'
  group.add(roadMarkings(surfaces.paint, ground), createJunctionFixtures(surfaces, ground, animations, bollards, fixtures))
  if (surfaces.benches?.length) group.add(createTimberBenches('Timber benches', surfaces.benches, ground, barriers))
  if (surfaces.bluePaint?.length) group.add(roadMarkings(surfaces.bluePaint, ground, 0x4a81b3))
  const batch = new CorridorMeshes()
  const kerb = lit(0xb9aa94)
  const border = lit(0xa19277)
  const foliage = [0x5d7342, 0x667845, 0x71834d].map(color => lit(color))
  for (const kerbRun of surfaces.kerbs ?? []) {
    for (const [a, b] of segments(kerbRun)) addKerb(batch, kerb, a, b, ground, kerbs, surfaces.kerbJoins)
  }
  if (surfaces.brickWalls?.length) {
    const brick = lit(0xc78665, brickTexture())
    for (const run of surfaces.brickWalls) {
      for (const [a, b] of segments(run)) {
        const blocks = blocksOf(batch, [brick], a, b, 1.1, ground, (from, to, slope) => wall(batch, brick, from, to, 0.26, slope, 0.45))
        barriers?.push({ kind: 'parapet', from: a, to: b, width: 0.26, height: 0.45, blocks })
      }
    }
  }
  return roundaboutKerb(surfaces, ground, kerbs, barriers, group, batch, border, foliage)
}

export function createCorridorMesh(
  survey: CorridorSurvey,
  ground: Elevation,
  surfaces: CorridorSurfaces,
  streetSurface: CorridorSurfaceLayer,
  kerbClearings: Point[][],
  kerbs?: Kerb[],
  barriers?: Barrier[],
  fixtures?: Fixture[],
  kerbJoins?: KerbJoin[],
) {
  const group = new THREE.Group()
  group.name = 'Nacedero streets and bridge'
  const batch = new CorridorMeshes()
  const asphalt = createPavementMaterial()
  applyCorridorSurfaceLayers(asphalt, [streetSurface], 'bridge deck surface')
  const masonry = lit(0xa7967f)
  const stoneCap = lit(0xb9aa94)
  const bricks = brickTexture()
  const brick = lit(0xffffff, bricks)
  const wood = lit(0x826345)
  const streambed = lit(0x707c5d)

  const { surface, frame } = bridgeSurface(survey, ground, surfaces, streetSurface, group, batch, asphalt, masonry)
  traceKerb(ground, surfaces, kerbClearings, kerbs, kerbJoins, batch, stoneCap, frame)
  gardenBoundary(ground, barriers, batch, masonry, stoneCap)
  group.add(createRoundaboutFurniture(surfaces, ground, fixtures))

  for (const [a, b] of segments(survey.bridge.channel)) stripe(batch, streambed, a, b, 1.1, ground, 0.05)
  const halfDeck = survey.bridge.width / 2
  const archHalfWidth = frame.length * 0.38
  const underArch = (distance: number) => {
    const opening = (distance - frame.length / 2) / archHalfWidth
    return Math.abs(opening) < 1 ? frame.deck(distance) - 1.8 + 1.18 * Math.sqrt(1 - opening * opening) : frame.deck(distance) - 2.6
  }
  buildRails(barriers, group, batch, masonry, stoneCap, brick, surface, frame, halfDeck, underArch)

  footbridge(survey, ground, barriers, batch, masonry, wood)

  const meshes = batch.attach(group, new Set([brick, masonry, stoneCap, wood]))
  const roadway = meshes.get(asphalt)!
  return { group, surface, roadway }
}
