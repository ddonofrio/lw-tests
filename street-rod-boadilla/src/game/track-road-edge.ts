import type { CorridorSurfaces } from '../editor/corridor-surfaces.ts'
import type { TrackPoint } from '../track.ts'
import { footprint } from './collision.ts'
import { surfaceNumber } from './surfaces.ts'

type Rings = readonly (readonly TrackPoint[])[] | undefined
export type SurfaceAt = (x: number, z: number) => number
type Edge = readonly [TrackPoint, TrackPoint]
const rowAt = (z: number) => Math.floor(z / 4)

function boundedRings(rings: Rings) {
  return (rings ?? []).map(points => {
    let minX = Infinity,
      minZ = Infinity,
      maxX = -Infinity,
      maxZ = -Infinity
    for (const [x, z] of points) {
      minX = Math.min(minX, x)
      minZ = Math.min(minZ, z)
      maxX = Math.max(maxX, x)
      maxZ = Math.max(maxZ, z)
    }
    const rows = new Map<number, Edge[]>()
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const a = points[j],
        b = points[i]
      if (a[1] === b[1]) continue
      const edge: Edge = [a, b],
        last = rowAt(Math.max(a[1], b[1]))
      for (let row = rowAt(Math.min(a[1], b[1])); row <= last; row++) {
        const edges = rows.get(row)
        if (edges) edges.push(edge)
        else rows.set(row, [edge])
      }
    }
    return { rows, minX, minZ, maxX, maxZ }
  })
}

function contains(rings: ReturnType<typeof boundedRings>, x: number, z: number) {
  const row = rowAt(z)
  for (const { rows, minX, minZ, maxX, maxZ } of rings) {
    if (x < minX || x > maxX || z < minZ || z > maxZ) continue
    const edges = rows.get(row)
    if (!edges) continue
    let inside = false
    for (const [[ax, az], [bx, bz]] of edges) {
      if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside
    }
    if (inside) return true
  }
  return false
}

// Follow the paint order in createCorridorSurfaceLayer.
export function createRoadSurface(corridors: readonly CorridorSurfaces[]): SurfaceAt {
  const { grass, gravel, asphalt, stone, paving, none } = surfaceNumber
  const layers = [...corridors].reverse().map(corridor => ({
    closed: boundedRings([...corridor.islands, ...(corridor.planters ?? []), ...(corridor.gravel ?? []), ...(corridor.greenPaving ?? [])]),
    stone: boundedRings(corridor.stonePaving),
    paving: boundedRings(corridor.paving),
    holes: boundedRings(corridor.asphaltHoles),
    blocks: boundedRings(corridor.blockPaving),
    asphalt: boundedRings(corridor.asphalt),
    verge: boundedRings([...(corridor.verge ?? []), ...(corridor.shoulders ?? [])]),
  }))

  return (x, z) => {
    for (const layer of layers) {
      if (contains(layer.closed, x, z)) return grass
      if (contains(layer.stone, x, z)) return stone
      if (contains(layer.paving, x, z)) return paving
      if (!contains(layer.holes, x, z)) {
        if (contains(layer.blocks, x, z)) return stone
        if (contains(layer.asphalt, x, z)) return asphalt
      }
      if (contains(layer.verge, x, z)) return gravel
    }
    return none
  }
}

// Clip a pavement edge to the car in local coordinates. Its midpoint can lie
// under the car even if every wheel and all four corners are off the road.
function contact(ax: number, az: number, dx: number, dz: number, cos: number, sin: number) {
  let start = 0,
    end = 1
  function clip(origin: number, step: number, half: number) {
    if (Math.abs(step) < 1e-10) return Math.abs(origin) <= half + 1e-8
    const first = (-half - origin) / step,
      last = (half - origin) / step
    start = Math.max(start, Math.min(first, last))
    end = Math.min(end, Math.max(first, last))
    return end + 1e-8 >= start
  }
  if (clip(ax * cos + az * sin, dx * cos + dz * sin, footprint.length) && clip(az * cos - ax * sin, dz * cos - dx * sin, footprint.width))
    return (start + end) / 2
}

// Only an exposed edge of the road counts. Other polygons can cover part of it.
// Buckets keep the nearest-edge search local even on long circuits.
export function createRoadDistance(...args: ConstructorParameters<typeof RoadDistanceSession>) {
  return new RoadDistanceSession(...args).api()
}

class RoadDistanceSession {
  reach
  surface
  road
  buckets
  cell
  key
  constructor(corridors: readonly CorridorSurfaces[], reach: number) {
    this.reach = reach

    this.surface = createRoadSurface(corridors)
    this.road = (x: number, z: number) => {
      const material = this.surface(x, z)
      return material === surfaceNumber.asphalt || material === surfaceNumber.stone
    }
    const margin = reach + Math.hypot(footprint.width, footprint.length)
    this.buckets = new Map<number, Edge[]>()
    this.cell = (n: number) => Math.floor(n / 12)
    this.key = (x: number, z: number) => x + z * 65536
    for (const c of corridors) {
      const layers = [
        c.asphalt,
        c.asphaltHoles,
        c.blockPaving,
        c.stonePaving,
        c.paving,
        c.greenPaving,
        c.islands,
        c.planters,
        c.gravel,
        c.verge,
        c.shoulders,
      ]
      for (const layer of layers)
        for (const ring of layer ?? []) {
          for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const a = ring[j],
              b = ring[i],
              edge: Edge = [a, b]
            for (let x = this.cell(Math.min(a[0], b[0]) - margin); x <= this.cell(Math.max(a[0], b[0]) + margin); x++) {
              for (let z = this.cell(Math.min(a[1], b[1]) - margin); z <= this.cell(Math.max(a[1], b[1]) + margin); z++) {
                const id = this.key(x, z),
                  list = this.buckets.get(id)
                if (list) list.push(edge)
                else this.buckets.set(id, [edge])
              }
            }
          }
        }
    }
  }

  onDistance = ([x, z]: TrackPoint, heading: number) => {
    if (this.road(x, z)) return 0
    const cos = Math.cos(heading),
      sin = Math.sin(heading)
    for (const ahead of [-footprint.length, footprint.length]) {
      for (const right of [-footprint.width, footprint.width]) {
        if (this.road(x + ahead * cos - right * sin, z + ahead * sin + right * cos)) return 0
      }
    }
    // Narrow joints in a crossing or the stone roadway have a lane on both sides.
    if (this.surface(x, z) === surfaceNumber.paving) {
      for (const r of [0.35, 0.75, 1.25, 1.75]) {
        if (
          (this.road(x + cos * r, z + sin * r) && this.road(x - cos * r, z - sin * r)) ||
          (this.road(x - sin * r, z + cos * r) && this.road(x + sin * r, z - cos * r))
        )
          return 0
      }
    }
    let best = this.reach + 1
    for (const [[ax, az], [bx, bz]] of this.buckets.get(this.key(this.cell(x), this.cell(z))) ?? []) {
      const dx = bx - ax,
        dz = bz - az
      const long = Math.hypot(dx, dz)
      if (!long) continue
      const eps = 0.0001 / long
      const test = (t: number, gap: number) => {
        if (gap >= best) return
        // Sample just inside the segment at vertices, on both sides of the edge.
        const inner = Math.min(1 - eps, Math.max(eps, t))
        const u = ax + dx * inner,
          v = az + dz * inner
        if (this.road(u - dz * eps, v + dx * eps) || this.road(u + dz * eps, v - dx * eps)) best = gap
      }
      const hit = contact(ax - x, az - z, dx, dz, cos, sin)
      if (hit !== undefined) test(hit, 0)
      if (!best) return 0
      this.vertexDistance(x, z, cos, sin, ax, az, dx, dz, long, test)
    }
    return best
  }

  api() {
    const owner = this
    return {
      surface: owner.surface,
      distance: this.onDistance,
    }
  }

  vertexDistance(
    x: number,
    z: number,
    cos: number,
    sin: number,
    ax: number,
    az: number,
    dx: number,
    dz: number,
    long: number,
    test: (t: number, gap: number) => void,
  ) {
    // Disjoint shapes are closest at a vertex of the car or an endpoint of the kerb.
    for (const t of [0, 1]) {
      const u = ax + t * dx - x,
        v = az + t * dz - z
      const ahead = Math.max(0, Math.abs(u * cos + v * sin) - footprint.length)
      const right = Math.max(0, Math.abs(v * cos - u * sin) - footprint.width)
      test(t, Math.hypot(ahead, right))
    }
    for (const ahead of [-footprint.length, footprint.length]) {
      for (const right of [-footprint.width, footprint.width]) {
        const u = x + ahead * cos - right * sin - ax,
          v = z + ahead * sin + right * cos - az
        const t = (u * dx + v * dz) / (long * long)
        if (t >= 0 && t <= 1) test(t, Math.abs(u * dz - v * dx) / long)
      }
    }
  }
}
