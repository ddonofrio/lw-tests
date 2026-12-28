import { type kinds, cellSize, cell, key } from './collision-kinds.ts'
import type { Rod } from './rods.ts'

export type KindId = keyof typeof kinds

// A circle is a segment of no length. The radius of a segment is half its thickness.
export type Shape = { ax: number; az: number; bx: number; bz: number; radius: number }

export type ObstacleInput = {
  kind: KindId
  at: readonly [x: number, z: number]
  to?: readonly [x: number, z: number] // the other end of a segment
  radius: number
  base: number // height of the ground at its foot
  bottom: number
  top: number // metres above that ground
  eaves?: number // metres above that ground of the edge of the roof, from which a piece can fall
  run?: number // the wall that it is a piece of, from `run()`
  crown?: number // half the width of the top of a tree
}

export type Obstacle = Shape & {
  id: number
  run: number
  kind: KindId
  base: number
  bottom: number
  top: number
  eaves?: number
  crown?: number
}

// An obstacle that was knocked out of the ground, in flight, rolling or at rest. It keeps the id of the obstacle.
// Its collider lies across its way, as a round shaft does when it rolls.
export type Loose = Obstacle & {
  x: number
  y: number
  z: number // its centre
  px: number
  py: number
  pz: number // one tick earlier
  vx: number
  vy: number
  vz: number
  half: number // half its length
  spin: number // rad/s, end over end
  age: number
  ghost: number // seconds during which the car cannot touch it again
  bounces: number
  thud: number // how often it struck the ground, and how fast the last time, in m/s
  knocks: number
  clout: number // how often it struck another obstacle, and how fast the last time, in m/s
  rolling: boolean
  resting: boolean
  // A rare flight aims at a spot that keeps its distance from the car until shortly before it lands.
  flight: number
  aimAhead: number
  aimRight: number
  aimHeading: number
  // A piece of a house waits up there while its age is below 0, and strikes the car at most once.
  drop?: boolean
  rod?: Rod // of something long, which falls and lies its own way
  // What stands in the ground and stopped it last, and the unit vector from there to it. 0 once the combos have looked at it.
  met?: number
  metX?: number
  metZ?: number
  aim?: number // the obstacle that the combos let it knock over, which does not stop it
  order?: number // that something else than the car knocked it over, and as the how manieth of a row
  judged?: boolean // the combos have looked at it
  sure?: boolean // it comes down on the car, however far away that is
  perch?: { ahead: number; right: number } // it has come to lie on the roof of the car, there
}

export type Leaning = { id: number; angle: number; heading: number }

// radians from upright, and the way it leans
// Static obstacles in cells of 4 m, so that a tick only looks at its own neighbourhood.
export function createObstacles(...args: ConstructorParameters<typeof ObstaclesSession>) {
  return new ObstaclesSession(...args).api()
}

class ObstaclesSession {
  cells
  all
  next = 1
  constructor() {
    this.cells = new Map<number, Obstacle[]>()
    this.all = new Map<number, Obstacle>()
  }
  covered = (shape: Shape, visit: (key: number) => void) => {
    const { ax, az, bx, bz, radius } = shape
    const slack = radius + cellSize * Math.SQRT1_2
    for (let col = cell(Math.min(ax, bx) - radius); col <= cell(Math.max(ax, bx) + radius); col++) {
      for (let row = cell(Math.min(az, bz) - radius); row <= cell(Math.max(az, bz) + radius); row++) {
        // A long slanted wall skips the empty corners of its box.
        const x = (col + 0.5) * cellSize - ax,
          z = (row + 0.5) * cellSize - az,
          dx = bx - ax,
          dz = bz - az
        const t = Math.max(0, Math.min(1, (x * dx + z * dz) / (dx * dx + dz * dz || 1)))
        if (Math.hypot(x - t * dx, z - t * dz) <= slack) visit(key(col, row))
      }
    }
  }
  onAdd = (inputData: ObstacleInput) => {
    const {
      kind,
      at: [ax, az],
      to: [bx, bz] = [ax, az],
      radius,
      base,
      bottom,
      top,
      run,
      eaves,
      crown,
    } = inputData

    const id = this.next++,
      obstacle: Obstacle = { id, run: run ?? id, kind, ax, az, bx, bz, radius, base, bottom, top, eaves, crown }
    this.all.set(obstacle.id, obstacle)
    this.covered(obstacle, at => {
      const list = this.cells.get(at)
      if (list) list.push(obstacle)
      else this.cells.set(at, [obstacle])
    })
    return obstacle.id
  }
  // A number that ties the pieces of one wall together.
  onRun = () => {
    return this.next++
  }
  onRemove = (id: number) => {
    const obstacle = this.all.get(id)
    if (!obstacle) return
    this.all.delete(id)
    this.covered(obstacle, at => {
      const list = this.cells.get(at)!
      list.splice(list.indexOf(obstacle), 1)
    })
  }
  onGet = (id: number) => {
    return this.all.get(id)
  }
  // Every obstacle whose cell a circle touches, once each, into `found`.
  onNear = (x: number, z: number, radius: number, found: Obstacle[]) => {
    for (let col = cell(x - radius); col <= cell(x + radius); col++) {
      for (let row = cell(z - radius); row <= cell(z + radius); row++) {
        const list = this.cells.get(key(col, row))
        if (list) for (const obstacle of list) if (!found.includes(obstacle)) found.push(obstacle)
      }
    }
    return found
  }
  api() {
    const owner = this
    return {
      add: this.onAdd,
      run: this.onRun,
      remove: this.onRemove,
      get: this.onGet,
      get size() {
        return owner.all.size
      },
      near: this.onNear,
    }
  }
}

export type Obstacles = ReturnType<typeof createObstacles>

const inTheWay: Obstacle[] = []

// How far one can see from a point to another before a wall gets in the way, 0 to 1. Whatever is lower than the line at that place does not count.
export function lineOfSight(obstacles: Obstacles, clearance = 0.35) {
  const list = inTheWay
  return (x: number, y: number, z: number, toX: number, toY: number, toZ: number) => {
    const dx = toX - x,
      dz = toZ - z,
      long = Math.hypot(dx, dz)
    list.length = 0
    obstacles.near(x + dx / 2, z + dz / 2, long / 2 + 1, list)
    let clear = 1
    for (const { ax, az, bx, bz, base, top, radius, kind } of list) {
      if (kind === 'hedge') continue
      const ex = bx - ax,
        ez = bz - az,
        cross = dx * ez - dz * ex
      if (Math.abs(cross) < 1e-6) continue
      const t = ((ax - x) * ez - (az - z) * ex) / cross,
        u = ((ax - x) * dz - (az - z) * dx) / cross
      const slack = (radius + clearance) / Math.hypot(ex, ez)
      if (t < 0 || u < -slack || u > 1 + slack) continue
      // Stop short of the face, however flat the line meets it.
      const stop = t - ((radius + clearance) * Math.hypot(ex, ez)) / Math.abs(cross)
      if (stop < clear && base + top > y + (toY - y) * Math.min(1, t)) clear = Math.max(0, stop)
    }
    return clear
  }
}

export type LineOfSight = ReturnType<typeof lineOfSight>
