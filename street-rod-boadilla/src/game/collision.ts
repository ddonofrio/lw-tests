import { type Body, setVelocity, near, floorAt, probe, seen, clamp, best, sweep } from './collision-contact.ts'
import type { Obstacle, Loose } from './obstacles.ts'
import { kinds, type Kind, reach, footprint, slop } from './collision-kinds.ts'
import { tumble, leap, toss, launching } from './impact-response.ts'
import { strike, struckOut } from './ground-impact.ts'
import { takeOff, setRates, rearUp, perform } from './chassis.ts'

// Move the car through one tick of its own motion, from `x`, `z` and `from` to where the driving model wants it.
export function collide(car: Body, x: number, z: number, from: number, dt: number) {
  meetGround(car, x, z, from, dt)
  if (car.stun > 0) reel(car, dt)
}

// m/s² that tyres lose while they slide sideways, and a broken nose as the car rolls back from a wall, and the most that the tyres hold.
const reeling = { scrub: 6.5, back: 3, hold: 0.16 }

// The car slides on after a hard blow, whatever way it points, until its tyres catch it.
function reel(car: Body, dt: number) {
  car.stun = Math.max(0, car.stun - dt)
  car.grip = Math.min(car.grip, reeling.hold)
  if (car.flight.flying) return
  // Past a right angle it travels the other way round.
  if (Math.abs(car.sideslip) > Math.PI / 2) {
    car.sideslip -= Math.sign(car.sideslip) * Math.PI
    car.forwardSpeed *= -1
  }
  const sign = car.forwardSpeed < 0 ? -1 : 1
  car.speed = Math.max(0, car.speed - (reeling.scrub * Math.abs(Math.sin(car.sideslip)) + (sign < 0 ? reeling.back : 0)) * dt)
  car.forwardSpeed = sign * Math.abs(car.speed * Math.cos(car.sideslip))
  car.vx = sign * car.speed * Math.cos(car.heading + car.sideslip)
  car.vz = sign * car.speed * Math.sin(car.heading + car.sideslip)
}

export const soft = ({ kind }: Obstacle) => (kinds[kind] as Kind).soft

// m/s that every piece takes on top of its share, and the slowest that it leaves the car.
const thicket = { drag: 0.3, least: 1.5 }

// Go through a piece of hedge. It is gone, and the car is a little slower.
export function plough(car: Body, obstacle: Obstacle) {
  car.gone.push(obstacle.id)
  const pace = Math.hypot(car.vx, car.vz),
    keep = pace > thicket.least ? Math.max(thicket.least, pace * (1 - soft(obstacle)!) - thicket.drag) / pace : 1
  if (car.flight.flying) {
    car.vx *= keep
    car.vz *= keep
  } else setVelocity(car, car.vx * keep, car.vz * keep, car.speed, 0)
}

// The pieces of hedge that the car stands in.
function brush(car: Body) {
  for (const obstacle of near) {
    if (!soft(obstacle) || car.gone.includes(obstacle.id) || beyond(obstacle, car.point[0], car.point[1], reach)) continue
    const lift = obstacle.base - floorAt(car, 0, 0)
    if (lift + obstacle.top < footprint.bottom || lift + obstacle.bottom > footprint.top) continue
    if (probe(car.point[0], car.point[1], car.heading, obstacle, seen) < 0) plough(car, obstacle)
  }
}

// Whether a long obstacle is too far away for this tick. Everything short is worth a look.
function beyond({ ax, az, bx, bz, radius }: Obstacle, x: number, z: number, margin: number) {
  const dx = bx - ax,
    dz = bz - az,
    t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))
  return Math.hypot(ax + t * dx - x, az + t * dz - z) > margin + radius
}

const stuck = { deep: 0.8 }

// metres
function meetGround(car: Body, x: number, z: number, from: number, dt: number) {
  car.touchAge += dt
  car.over = 0
  let dx = car.point[0] - x,
    dz = car.point[1] - z,
    turn = car.heading - from
  near.length = 0
  const margin = reach + Math.hypot(dx, dz) + 0.1
  car.obstacles.near(x, z, margin, near)
  for (const body of car.loose) if (body.ghost <= 0 && Math.hypot(body.x - x, body.z - z) < margin + Math.max(1, body.half)) near.push(body)
  if (!near.length) return
  tumble.pitch = leap.run = 0
  let heading = from,
    left = 1,
    touched = false,
    last: Obstacle | undefined
  const face = resetFlight(car)
  for (let pass = 0; pass < 4 && left > 0; pass++) {
    const { first, struck } = earliestHit(car, x, z, dt, dx, dz, turn, margin, heading, left)
    last = struck
    if (!struck) {
      x += dx
      z += dz
      heading += turn
      break
    }
    touched = true
    heading += turn * first
    // Push the car out along the normal, so that it starts the next tick clear of the obstacle.
    const cos = Math.cos(heading),
      sin = Math.sin(heading),
      out = Math.max(0, slop - best.gap)
    x += dx * first - out * (best.normalAhead * cos - best.normalRight * sin)
    z += dz * first - out * (best.normalAhead * sin + best.normalRight * cos)
    face(heading)
    car.point[0] = x
    car.point[1] = z
    strike(car, struck, best)
    if (car.pinned || leap.run) break
    left *= 1 - first
    dx = car.vx * dt * left
    dz = car.vz * dt * left
    turn = car.yawRate * dt * left
  }
  if (!touched) return brush(car)
  face(heading)
  return resolvePin(car, x, z, dx, dz, margin, heading, left, last)
}

function earliestHit(
  car: Body,
  x: number,
  z: number,
  dt: number,
  dx: number,
  dz: number,
  turn: number,
  margin: number,
  heading: number,
  left: number,
) {
  let first = 2,
    struck: Obstacle | undefined
  for (const obstacle of near) {
    if (struckOut(car, obstacle) || soft(obstacle)) continue
    const moving = 'spin' in obstacle ? (obstacle as Loose) : undefined
    if (!moving && beyond(obstacle, x, z, margin)) continue
    const t = sweep(x, z, heading, dx, dz, turn, obstacle, seen, (moving?.vx ?? 0) * dt * left, (moving?.vz ?? 0) * dt * left)
    if (t >= first) continue
    const lift = obstacle.base - floorAt(car, seen.ahead, seen.right)
    if (lift + obstacle.top < footprint.bottom || lift + obstacle.bottom > footprint.top) continue
    first = t
    struck = obstacle
    Object.assign(best, seen)
  }
  return { first, struck }
}

function resolvePin(
  car: Body,
  x: number,
  z: number,
  dx: number,
  dz: number,
  margin: number,
  heading: number,
  left: number,
  last: Obstacle | undefined,
) {
  if (car.pinned) {
    // The nose goes in.
    car.point = [x + stuck.deep * Math.cos(heading), z + stuck.deep * Math.sin(heading)]
    return
  }
  ;({ x, z } = resolveWall(car, x, z, dx, dz, margin, heading, left, last))
  car.point = [x, z]
  return settleGround(car, heading)
}

function resolveWall(
  car: Body,
  x: number,
  z: number,
  dx: number,
  dz: number,
  margin: number,
  heading: number,
  left: number,
  last: Obstacle | undefined,
) {
  // A flank pressed against a wall touches it at every turn of the car. Without this last slide it would use up the tick on the spot.
  if (left > 1e-6 && last) {
    ;({ dx, dz } = slideAlongWall(dx, dz, heading))
    let free = 1
    for (const obstacle of near) {
      if (obstacle === last || struckOut(car, obstacle) || soft(obstacle) || 'spin' in obstacle || beyond(obstacle, x, z, margin)) continue
      const lift = obstacle.base - floorAt(car, 0, 0)
      if (lift + obstacle.top >= footprint.bottom && lift + obstacle.bottom <= footprint.top)
        free = Math.min(free, sweep(x, z, heading, dx, dz, 0, obstacle, seen))
    }
    x += dx * free
    z += dz * free
  }
  return { x, z }
}

function slideAlongWall(dx: number, dz: number, heading: number) {
  const cos = Math.cos(heading),
    sin = Math.sin(heading)
  const nx = best.normalAhead * cos - best.normalRight * sin,
    nz = best.normalAhead * sin + best.normalRight * cos,
    into = Math.max(0, dx * nx + dz * nz)
  dx -= into * nx
  dz -= into * nz
  return { dx, dz }
}

function resetFlight(car: Body) {
  toss.up = toss.pitch = toss.roll = 0
  toss.stunt = undefined
  // The world keeps the direction of travel while the heading changes under it.
  const face = (angle: number) => {
    car.sideslip += car.heading - angle
    car.heading = angle
  }
  return face
}

function settleGround(car: Body, heading: number) {
  car.forwardSpeed = Math.sign(car.forwardSpeed) * car.speed * Math.cos(car.sideslip)
  if (leap.run) {
    car.over = leap.run
    setVelocity(car, leap.along * Math.cos(heading), leap.along * Math.sin(heading), 99, 0)
    takeOff(car)
    car.verticalSpeed = Math.max(car.verticalSpeed, leap.up)
    setRates(car, leap.nose, leap.roll, 0.3 * car.yawRate)
    leap.run = 0
    return
  }
  if (tumble.pitch) {
    rearUp(car, tumble.pitch, car.yawRate + tumble.yaw, tumble.up, tumble.twist)
    tumble.pitch = 0
    return
  }
  if (!toss.up) return
  car.verticalSpeed += toss.up
  car.pitchRate += toss.pitch
  car.rollRate += toss.roll
  if (toss.up <= launching && Math.abs(toss.roll) < 2 && !toss.stunt) return
  takeOff(car)
  if (toss.stunt) perform(car, toss.stunt, toss.side, toss.seed)
  car.flight.plan = undefined
}

export {
  generator,
  type CrashTier,
  tiers,
  type Side,
  type Zone,
  zones,
  type HeightBand,
  footprint,
  gyration,
  type OutcomeId,
  type Outcome,
  type Kind,
  tapSpeed,
  tapSlide,
  kinds,
} from './collision-kinds.ts'

export {
  type KindId,
  type Shape,
  type ObstacleInput,
  type Obstacle,
  type Loose,
  type Leaning,
  createObstacles,
  type Obstacles,
  lineOfSight,
  type LineOfSight,
} from './obstacles.ts'

export {
  type Contact,
  type CrashState,
  createCrashState,
  crashTier,
  zoneAt,
  heightBand,
  drawOutcome,
  probe,
  type Body,
  sweep,
  setVelocity,
} from './collision-contact.ts'

export { knockOver, letFall } from './collision-debris.ts'

export { gapBetween, stepLoose } from './loose-motion.ts'

export { outcomeOf, gave, recordContact, liftOf } from './impact-response.ts'

export { fly } from './airborne-impact.ts'
