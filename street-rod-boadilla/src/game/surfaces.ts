// What lies under each wheel. Part of the simulation: it reads no clock and no Math.random, and knows nothing about three.js.
import { kerbSize, type Kerb } from '../editor/corridor-profile.ts'
import type { CorridorSurfaces } from '../editor/corridor-surfaces.ts'
import type { Point } from '../editor/roads.ts'

export type SurfaceId = 'none' | 'asphalt' | 'stone' | 'paving' | 'gravel' | 'grass'

export type Surface = {
  id: SurfaceId
  grip: number // share of the hold of asphalt
  drag: number // rolling resistance, in times that of asphalt
  slip: number // degrees that the tail hangs out in a hard turn, on top of those of asphalt
  answer: number // how fast the car follows the steering, 1 like on asphalt
  sink: number // metres that a wheel sinks in at most, unevenly
  loose: boolean // it gives way under the tyre, so it takes no rubber and does not squeal
}

const row = (id: SurfaceId, grip: number, drag: number, slip = 0, answer = 1, sink = 0): Surface => ({
  id,
  grip,
  drag,
  slip,
  answer,
  sink,
  loose: sink > 0,
})

// The place in this list is the number that the map and the wheels store. Outside the traced corridors there is no data,
// and the car drives as on asphalt.
export const surfaces: readonly Surface[] = [
  row('none', 1, 1),
  row('asphalt', 1, 1),
  row('stone', 0.92, 1, 1),
  row('paving', 0.85, 1, 2),
  row('gravel', 0.6, 4, 13, 0.8, 0.014),
  row('grass', 0.5, 7, 9, 0.5, 0.035),
]
export const surfaceNumber = Object.fromEntries(surfaces.map(({ id }, i) => [id, i])) as Record<SurfaceId, number>

const cellSize = 0.25
const side = 128 // cells along a chunk of 32 m
const covered = 0x80
const key = (col: number, row: number) => (col + 32768) * 65536 + row + 32768

type Rings = readonly (readonly Point[])[] | undefined

// How high a kerb holds a wheel, and the unit vector out of the kerb towards the side from which the wheel came.
export type Lift = { height: number; x: number; z: number }

const tyre = 0.34
// The tyre touches the edge of the kerb this far from its centre line, before the axle is over it.
export const kerbReach = kerbSize.width / 2 + Math.sqrt(tyre ** 2 - (tyre - kerbSize.height) ** 2)
const kerbCell = 4

// The kerbs in cells of 4 m. Each cell knows every kerb that a wheel inside it can touch, or can have crossed within a tick.
function kerbGrid(kerbs: readonly Kerb[]) {
  const cells = new Map<number, Kerb[]>(),
    margin = kerbReach + 0.6
  for (const kerb of kerbs) {
    const [[ax, az], [bx, bz]] = kerb,
      dx = bx - ax,
      dz = bz - az
    for (let col = Math.floor((Math.min(ax, bx) - margin) / kerbCell); col <= Math.floor((Math.max(ax, bx) + margin) / kerbCell); col++) {
      for (let row = Math.floor((Math.min(az, bz) - margin) / kerbCell); row <= Math.floor((Math.max(az, bz) + margin) / kerbCell); row++) {
        // A long slanted kerb skips the empty corners of its box.
        const x = (col + 0.5) * kerbCell - ax,
          z = (row + 0.5) * kerbCell - az
        const t = clamp((x * dx + z * dz) / (dx * dx + dz * dz || 1))
        if (Math.hypot(x - t * dx, z - t * dz) > margin + kerbCell * Math.SQRT1_2) continue
        const at = key(col, row),
          list = cells.get(at)
        if (list) list.push(kerb)
        else cells.set(at, [kerb])
      }
    }
  }
  return cells
}

const clamp = (value: number) => Math.max(0, Math.min(1, value))

// Where the wheels stand, painted once into a raster of cells of 25 cm. Each lookup reads one byte.
export function createTerrainMap(...args: ConstructorParameters<typeof TerrainMapSession>) {
  return new TerrainMapSession(...args).api()
}

class TerrainMapSession {
  chunks
  steps
  constructor(corridors: readonly CorridorSurfaces[], kerbs: readonly Kerb[] = []) {
    this.chunks = new Map<number, Uint8Array>()

    // The same order as on the ground of the map: a later corridor covers an earlier one, and the last layer of a corridor covers the rest.
    for (const layers of corridors) {
      const { grass, gravel, asphalt, stone, paving } = surfaceNumber
      this.fill(layers.dryVerge, old => old || grass)
      this.fill(layers.verge, () => grass)
      this.fill(layers.gravel, () => gravel)
      this.fill(layers.shoulders, () => gravel)
      this.fill(layers.asphaltHoles, old => old | covered)
      this.fill(layers.asphalt, old => (old & covered ? old : asphalt))
      this.fill(layers.blockPaving, old => (old & covered ? old : stone))
      this.fill(layers.asphaltHoles, old => old & ~covered)
      for (const rings of [layers.paving, layers.greenPaving]) this.fill(rings, () => paving)
      this.fill(layers.stonePaving, () => stone)
      this.fill(layers.planters, () => grass)
      this.fill(layers.islands, () => grass)
    }

    this.steps = kerbGrid(kerbs)
  }

  // The cells `from` to `to` of a row, one chunk after the other.
  span = (row: number, from: number, to: number, value: (old: number) => number) => {
    const across = Math.floor(row / side),
      line = (row & (side - 1)) * side
    for (let col = from; col <= to;) {
      const at = key(Math.floor(col / side), across),
        end = Math.min(to, col | (side - 1))
      let chunk = this.chunks.get(at)
      if (!chunk) this.chunks.set(at, (chunk = new Uint8Array(side * side)))
      for (; col <= end; col++) {
        const i = line + (col & (side - 1))
        chunk[i] = value(chunk[i])
      }
    }
  }

  // Every cell whose centre lies inside a ring, row by row.
  fill = (rings: Rings, value: (old: number) => number) => {
    for (const ring of rings ?? []) {
      // Where each row of cell centres crosses the ring.
      const crossings = new Map<number, number[]>()
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [ax, az] = ring[j],
          [bx, bz] = ring[i]
        const end = Math.max(az, bz) / cellSize - 0.5
        for (let row = Math.ceil(Math.min(az, bz) / cellSize - 0.5); row < end; row++) {
          const x = ((bx - ax) * ((row + 0.5) * cellSize - az)) / (bz - az) + ax,
            cuts = crossings.get(row)
          if (cuts) cuts.push(x)
          else crossings.set(row, [x])
        }
      }
      for (const [row, cuts] of crossings) {
        cuts.sort((a, b) => a - b)
        for (let i = 1; i < cuts.length; i += 2) {
          this.span(row, Math.ceil(cuts[i - 1] / cellSize - 0.5), Math.ceil(cuts[i] / cellSize - 0.5) - 1, value)
        }
      }
    }
  }

  // How a kerb lifts a wheel that has rolled from `fromX`, `fromZ` to `x`, `z`. A round tyre climbs its edge in a curve.
  onLiftAt = (fromX: number, fromZ: number, x: number, z: number, out: Lift) => {
    out.height = 0
    const list = this.steps.get(key(Math.floor(x / kerbCell), Math.floor(z / kerbCell)))
    if (!list) return
    for (const [[ax, az], [bx, bz]] of list) {
      const dx = bx - ax,
        dz = bz - az,
        long = dx * dx + dz * dz
      if (!long) continue
      const along = ((x - ax) * dx + (z - az) * dz) / long,
        t = clamp(along)
      let away = Math.hypot(x - ax - t * dx, z - az - t * dz)
      const from = (fromZ - az) * dx - (fromX - ax) * dz,
        to = (z - az) * dx - (x - ax) * dz
      // A fast wheel can pass the whole kerb within a tick. It still has to go over it.
      if (from * to < 0 && along === t) away = 0
      if (away >= kerbReach) continue
      const height = Math.sqrt(tyre ** 2 - Math.max(0, away - kerbSize.width / 2) ** 2) - tyre + kerbSize.height
      if (height <= out.height) continue
      const side = (from < 0 ? -1 : 1) / Math.sqrt(long)
      out.height = height
      out.x = -dz * side
      out.z = dx * side
    }
  }

  // The number of the surface at a point.
  onSurfaceAt = (x: number, z: number) => {
    const col = Math.floor(x / cellSize),
      row = Math.floor(z / cellSize)
    const chunk = this.chunks.get(key(Math.floor(col / side), Math.floor(row / side)))
    return chunk ? chunk[(row & (side - 1)) * side + (col & (side - 1))] : 0
  }

  api() {
    const owner = this
    return {
      liftAt: this.onLiftAt,
      surfaceAt: this.onSurfaceAt,
      get chunks() {
        return owner.chunks.size
      },
    }
  }
}
export type TerrainMap = ReturnType<typeof createTerrainMap>

// How deep a soft surface lets a wheel sink at a point, 0 to 1. Long waves with a shorter one on top, fixed in the world.
export function softness(x: number, z: number) {
  return (
    0.5 +
    0.3 * Math.sin(1.9 * x + 0.8 * z) * Math.sin(1.7 * z - 0.7 * x + 1) +
    0.2 * Math.sin(5.3 * x - 3.1 * z) * Math.sin(4.7 * z + 2.9 * x)
  )
}
