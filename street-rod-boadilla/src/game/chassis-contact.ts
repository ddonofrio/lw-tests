import { type Vehicle, turn, m, centre, tyre, spinOf, spin, ease, type Flight } from './chassis.ts'
import { carPhysics } from './car-physics.ts'

// Where the bodywork can touch the ground, in body space: the bumpers, the belt line and the edges of the roof.
export const corners: readonly (readonly [number, number, number])[] = [
  [-0.84, 0.32, -2.02],
  [0.84, 0.32, -2.02],
  [-0.84, 0.32, 2.02],
  [0.84, 0.32, 2.02],
  [-0.86, 0.92, -1.9],
  [0.86, 0.92, -1.9],
  [-0.86, 0.92, 1.9],
  [0.86, 0.92, 1.9],
  [-0.91, 0.7, -1.22],
  [0.91, 0.7, -1.22],
  [-0.91, 0.7, 1.22],
  [0.91, 0.7, 1.22],
  [-0.7, 1.48, -0.38],
  [0.7, 1.48, -0.38],
  [-0.7, 1.48, 1.32],
  [0.7, 1.48, 1.32],
]

export const wheels = 4,
  points = wheels + corners.length

// Sheet metal slides and gives nothing back. A tyre rolls forwards and holds on sideways, hard enough to trip the car.
const metal = { friction: 0.58, bounce: 0.16 }

const rubber = { friction: 1.5, rolling: 0.06, bounce: 0.22 }

// m/s. Anything slower comes to rest without a bounce.
const soft = 1.5

const passes = 6

// Per second, and per metre slid.
export const calmer = 1.9,
  plough = 0.006

// What each m/s that the ground takes from the fall costs, and the fastest that it can throw the car up, in m/s.
export const crush = { spin: 0.09, speed: 0.014, rise: 2.2 }

const px = new Float64Array(points),
  py = new Float64Array(points),
  pz = new Float64Array(points)

// from the centre of mass
export const gap = new Float64Array(points),
  aim = new Float64Array(points)

const held = new Float64Array(points),
  heldA = new Float64Array(points),
  heldB = new Float64Array(points)

const missing = -50

export function floorAt(car: Vehicle, x: number, z: number, otherwise: number) {
  const height = car.ground(x, z)
  return Number.isFinite(height) && height !== missing ? height : otherwise
}

// The lowest point of each tyre and every corner, from the centre of mass, with their distance to the ground.
export function measure(car: Vehicle) {
  const { flight } = car
  turn(flight)
  // A disc on its axle reaches down along the part of the vertical that lies in its plane.
  const flat = Math.sqrt(Math.max(1e-6, 1 - m[3] * m[3]))
  const dx = (m[3] * m[0]) / flat,
    dy = (m[3] * m[3] - 1) / flat,
    dz = (m[3] * m[6]) / flat
  const below = floorAt(car, flight.x, flight.z, flight.y - centre)
  // A wheel lying down rests on its side.
  const lean = Math.min(1, Math.abs(m[3]))
  let lowest = Infinity
  for (let i = 0; i < points; i++) {
    let x: number, y: number, z: number
    if (i < wheels) {
      const { ahead, right } = car.wheels[i],
        out = right + Math.sign(right) * 0.12 * lean
      x = m[0] * out + m[1] * (tyre - centre) - m[2] * ahead + tyre * dx
      y = m[3] * out + m[4] * (tyre - centre) - m[5] * ahead + tyre * dy
      z = m[6] * out + m[7] * (tyre - centre) - m[8] * ahead + tyre * dz
    } else {
      const corner = corners[i - wheels],
        up = corner[1] - centre
      x = m[0] * corner[0] + m[1] * up + m[2] * corner[2]
      y = m[3] * corner[0] + m[4] * up + m[5] * corner[2]
      z = m[6] * corner[0] + m[7] * up + m[8] * corner[2]
    }
    px[i] = x
    py[i] = y
    pz[i] = z
    // High up nothing needs the exact ground under every corner.
    gap[i] = flight.y + y - (flight.y - below > 6 ? below : floorAt(car, flight.x + x, flight.z + z, below))
    lowest = Math.min(lowest, gap[i])
  }
  flight.altitude = Math.max(0, lowest)
  return below
}

// The slope of the ground under the car, over the span of its wheels.
export const normal = { x: 0, y: 1, z: 0 }

export function slope(car: Vehicle, below: number) {
  const { x, z } = car.flight,
    reach = 1.2
  const dx = (floorAt(car, x + reach, z, below) - floorAt(car, x - reach, z, below)) / (2 * reach)
  const dz = (floorAt(car, x, z + reach, below) - floorAt(car, x, z - reach, below)) / (2 * reach)
  const long = Math.hypot(1, dx, dz)
  normal.x = -dx / long
  normal.y = 1 / long
  normal.z = -dz / long
}

// Change the speed of the car by a push at one of the points, without a check of its spin.
function nudge(car: Vehicle, i: number, jx: number, jy: number, jz: number) {
  const { flight } = car
  car.vx += jx
  car.verticalSpeed += jy
  car.vz += jz
  spinOf(py[i] * jz - pz[i] * jy, pz[i] * jx - px[i] * jz, px[i] * jy - py[i] * jx)
  flight.wx += spin[0]
  flight.wy += spin[1]
  flight.wz += spin[2]
}

// Hold every point that reaches the ground within this tick, and rub it. Repeated passes let the points share the load.
export function ground(car: Vehicle, dt: number) {
  const { flight } = car,
    { x: nx, y: ny, z: nz } = normal
  const { any, hardest, struck } = bounce(car, dt, flight, nx, ny, nz)
  // The way across the ground in which the wheels roll. Lying on its side the car has none.
  const ax = m[3] * nz - m[6] * ny,
    ay = m[6] * nx - m[0] * nz,
    az = m[0] * ny - m[3] * nx
  const rolls = Math.hypot(ax, ay, az)
  let rub = 0,
    rubbing = 0
  if (any)
    for (let pass = 0; pass < passes; pass++)
      for (let i = 0; i < points; i++) {
        if (Number.isNaN(aim[i])) continue
        const rx = px[i],
          ry = py[i],
          rz = pz[i]
        const { ux, uy, uz, total } = resolveContact(car, flight, nx, ny, nz, i, rx, ry, rz)
        const tyred = i < wheels && rolls > 0.5
        if (tyred) {
          const tx = ax / rolls,
            ty = ay / rolls,
            tz = az / rolls
          const sx = ty * nz - tz * ny,
            sy = tz * nx - tx * nz,
            sz = tx * ny - ty * nx
          heldA[i] = rubAlong(car, i, tx, ty, tz, ux, uy, uz, rubber.rolling * total, heldA[i])
          heldB[i] = rubAlong(car, i, sx, sy, sz, ux, uy, uz, rubber.friction * total, heldB[i])
        } else {
          const pace = Math.hypot(ux, uy, uz)
          if (pace < 1e-4) continue
          if (pass === passes - 1 && i >= wheels && total > 0 && pace > rub) {
            rub = pace
            rubbing = i
          }
          const most = Math.max(0, metal.friction * total - heldA[i])
          const tx = ux / pace,
            ty = uy / pace,
            tz = uz / pace
          const jt = Math.min(most, pace / ease(rx, ry, rz, tx, ty, tz))
          heldA[i] += jt
          nudge(car, i, -jt * tx, -jt * ty, -jt * tz)
        }
      }
  recordContacts(flight, any, hardest, struck, rub, rubbing)
}

function resolveContact(car: Vehicle, flight: Flight, nx: number, ny: number, nz: number, i: number, rx: number, ry: number, rz: number) {
  let ux = car.vx + flight.wy * rz - flight.wz * ry,
    uy = car.verticalSpeed + flight.wz * rx - flight.wx * rz,
    uz = car.vz + flight.wx * ry - flight.wy * rx
  const wanted = (aim[i] - (ux * nx + uy * ny + uz * nz)) / ease(rx, ry, rz, nx, ny, nz)
  const total = Math.max(0, held[i] + wanted),
    step = total - held[i]
  held[i] = total
  if (step) nudge(car, i, step * nx, step * ny, step * nz)
  // Friction along two ways across the ground. A tyre has one that rolls.
  ux = car.vx + flight.wy * rz - flight.wz * ry
  uy = car.verticalSpeed + flight.wz * rx - flight.wx * rz
  uz = car.vz + flight.wx * ry - flight.wy * rx
  const down = ux * nx + uy * ny + uz * nz
  ux -= down * nx
  uy -= down * ny
  uz -= down * nz
  return { ux, uy, uz, total }
}

function bounce(car: Vehicle, dt: number, flight: Flight, nx: number, ny: number, nz: number) {
  const { rebound } = carPhysics[car.model ?? 'hatch']
  let any = false,
    hardest = 0,
    struck = 0
  for (let i = 0; i < points; i++) {
    held[i] = heldA[i] = heldB[i] = 0
    const ux = car.vx + flight.wy * pz[i] - flight.wz * py[i],
      uy = car.verticalSpeed + flight.wz * px[i] - flight.wx * pz[i],
      uz = car.vz + flight.wx * py[i] - flight.wy * px[i]
    const along = ux * nx + uy * ny + uz * nz
    aim[i] = NaN
    if (gap[i] * ny + along * dt >= 0) continue
    any = true
    const bounce = (i < wheels ? rubber.bounce : metal.bounce) * rebound
    // It may still close what is left of the gap.
    aim[i] = along < -soft ? -bounce * along : -Math.max(0, gap[i]) / dt
    if (-along > hardest) {
      hardest = -along
      struck = i
    }
  }
  return { any, hardest, struck }
}

function recordContacts(flight: Flight, any: boolean, hardest: number, struck: number, rub: number, rubbing: number) {
  flight.touching = any
  flight.rub = rub
  if (rub) [flight.rubX, flight.rubY, flight.rubZ] = corners[rubbing - wheels]
  blow.speed = hardest > soft ? hardest : 0
  blow.point = struck
  blow.load = 0
  for (let i = 0; i < points; i++) blow.load += i < wheels ? 0.6 * held[i] : held[i]
}

// The hardest touch of the last tick, and all that the car took from the fall.
export const blow = { speed: 0, point: 0, load: 0 }

function rubAlong(
  car: Vehicle,
  i: number,
  tx: number,
  ty: number,
  tz: number,
  ux: number,
  uy: number,
  uz: number,
  most: number,
  before: number,
) {
  const wanted = -(ux * tx + uy * ty + uz * tz) / ease(px[i], py[i], pz[i], tx, ty, tz)
  const total = Math.max(-most, Math.min(most, before + wanted)),
    step = total - before
  if (step) nudge(car, i, step * tx, step * ty, step * tz)
  return total
}
