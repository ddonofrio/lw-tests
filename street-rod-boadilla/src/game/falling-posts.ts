import type { Obstacle, Loose, KindId } from './obstacles.ts'
import { type Body, floorAt, crashTier } from './collision-contact.ts'
import { type OutcomeId, reach, footprint, kinds, type Kind } from './collision-kinds.ts'
import { type Ride, placeRod, type LooseRod, overlap, fallOf, reboundRod, isRod } from './rods.ts'
import { toCar, type Flight, toWay, push } from './chassis.ts'
import { spot, way } from './airborne-impact.ts'
import { carPhysics } from './car-physics.ts'
import { recordContact } from './impact-response.ts'
import { lid } from './collision-debris.ts'

export function throwPlate(obstacle: Obstacle, chance: (slot: number) => number, half: number, side: number, y: number, loose: Loose) {
  // The plate sails on ahead of the car, where the driver sees it come down.
  Object.assign(loose, {
    id: -obstacle.id,
    run: -obstacle.id,
    kind: 'plate',
    half: 0.29,
    radius: 0.03,
    top: 0.06,
    y: y + half - 0.3,
    flight: 1.7 + 0.5 * chance(5),
    aimAhead: 9 + 4 * chance(6),
    aimRight: side * (1 + 1.4 * chance(7)),
    spin: 16,
  })
}

export function launchVelocity(
  car: Body,
  obstacle: Obstacle,
  closing: number,
  normalAhead: number,
  id: OutcomeId,
  alongX: number,
  alongZ: number,
  falls: { kind: string; foot: number; head: number; whirl?: number },
  chance: (slot: number) => number,
  half: number,
  side: number,
  whirl: number,
  loose: Loose,
) {
  const wide = Math.abs(normalAhead) > 0.7 ? side * (1.7 + 0.07 * closing) * (0.8 + 0.4 * chance(1)) * (0.4 + 0.6 * whirl) : 0,
    pace = closing * (0.7 + 0.2 * chance(2))
  // The bumper sweeps its foot away, so the top comes back over the car.
  loose.vx = alongX * pace - wide * Math.sin(car.heading)
  loose.vz = alongZ * pace + wide * Math.cos(car.heading)
  loose.vy = (2.4 + 0.07 * closing) * (0.85 + 0.3 * chance(3)) * (0.3 + 0.7 * whirl)
  loose.spin = -(3.4 + 0.2 * closing) * (0.8 + 0.4 * chance(4)) * whirl
  loose.rod = {
    tip: 0,
    lay: Math.atan2(alongZ, alongX),
    twirl: side * (1 + 2.5 * chance(5)) * whirl,
    foot: falls.foot,
    head: obstacle.crown ? Math.max(falls.head, 0.42 * obstacle.crown) : falls.head,
    strikes: 0,
    wait: 0.3,
  }
  return hookPost(car, id, falls, chance, half, side, loose)
}

function hookPost(
  car: Body,
  id: OutcomeId,
  falls: { kind: string; foot: number; head: number; whirl?: number },
  chance: (slot: number) => number,
  half: number,
  side: number,
  loose: Loose,
) {
  if (id === 'hook') {
    // Its foot is caught below the bumper, and the plate drags behind the car.
    const ride: Ride = {
      seconds: 2.6 + 1.6 * chance(6),
      ahead: -0.75 - half * 0.97,
      right: side * (0.35 + 0.2 * chance(7)),
      up: 0.19,
      tip: 1.63,
      lay: Math.PI - side * 0.12,
    }
    loose.rod!.ride = ride
  }
  if (id === 'carry') {
    // It lies across the bonnet, and its crown sticks out on one side.
    loose.rod!.ride = { seconds: 1.5 + 1.1 * chance(6), ahead: 1.45, right: side * 0.75, up: 1.1, tip: 1.5, lay: (side * Math.PI) / 2 }
  }
  // As thick as it takes for a car to notice it on the road.
  if (falls.foot > 0.1) loose.radius = Math.max(0.11, loose.radius)
  placeRod(loose as LooseRod)
  car.loose.push(loose)
  return true
}

export function createFallenPost(
  car: Body,
  obstacle: Obstacle,
  falls: { kind: string; foot: number; head: number; whirl?: number },
  half: number,
  x: number,
  z: number,
  y: number,
) {
  const loose: Loose = {
    ...obstacle,
    kind: falls.kind as KindId,
    bottom: 0,
    top: 0.3,
    half,
    x,
    y,
    z,
    px: x,
    py: y,
    pz: z,
    vx: 0,
    vy: 0,
    vz: 0,
    spin: 0,
    age: 0,
    ghost: Infinity,
    bounces: 0,
    thud: 0,
    knocks: 0,
    clout: 0,
    rolling: false,
    resting: false,
    flight: 0,
    aimAhead: 0,
    aimRight: 0,
    aimHeading: car.heading + car.sideslip,
  }
  return loose
}

// A rod that comes down on the car, or that the car drives into while it still falls.
export function comeAcross(car: Body, body: LooseRod) {
  const { rod } = body,
    { point, flight } = car
  if (rod.wait > 0 || rod.strikes > 3 || Math.hypot(body.x - point[0], body.z - point[1]) > body.half + reach) return
  const cos = Math.cos(car.heading),
    sin = Math.sin(car.heading)
  const inside = (x: number, y: number, z: number) => {
    if (flight.flying) toCar(car, x, y, z, spot)
    else {
      const dx = x - point[0],
        dz = z - point[1],
        ahead = dx * cos + dz * sin,
        right = dz * cos - dx * sin
      spot.x = right
      spot.y = y - floorAt(car, ahead, right)
      spot.z = -ahead
    }
    return (
      Math.abs(spot.x) < footprint.width && Math.abs(spot.z) < footprint.length && spot.y > 0.3 && spot.y - body.radius < lidAt(-spot.z)
    )
  }
  const along = overlap(body, inside)
  if (Number.isNaN(along)) return
  const { x, z } = spot,
    top = lidAt(-z),
    closing = Math.max(0, fallOf(body, along) + car.verticalSpeed)
  rod.strikes++
  rod.wait = 0.22
  if (closing < 0.5) return
  landOnCar(car, body, flight, along, x, z, top, closing)
}

function landOnCar(car: Body, body: LooseRod, flight: Flight, along: number, x: number, z: number, top: number, closing: number) {
  // What drops on to it slides along it, as fast as the car goes under it.
  const past = Math.hypot(car.vx - body.vx, car.vz - body.vz)
  const weight = (kinds[body.kind] as Kind).mass / carPhysics[car.model ?? 'hatch'].collisionMass
  recordContact(car, body, {
    ahead: -z,
    right: x,
    up: top,
    zone: 'roof',
    bottom: top,
    top: top + 0.2,
    closing,
    sliding: past,
    slideAhead: -1,
    slideRight: 0,
    slideUp: 0,
    normalAhead: 0,
    normalRight: 0,
    normalUp: 1,
    aloft: true,
    tier: crashTier(closing, past),
    faceX: 0,
    faceZ: 0,
    x: body.x,
    z: body.z,
  })
  reboundRod(body, along, closing)
  const blow = (closing * weight) / (1 + weight)
  if (flight.flying) {
    const { x: ux, y: uy, z: uz } = toWay(car, 0, 1, 0, way)
    push(car, ux * 0.3, uy * 0.3, uz * 0.3, 0, -blow, 0)
  } else {
    car.verticalSpeed -= 1.2 * blow
    car.pitchRate += 0.5 * blow * z
    car.rollRate -= 0.8 * blow * x
  }
}

export const lidAt = (ahead: number) => (ahead > 0.95 || ahead < -1.6 ? lid.bonnet : lid.roof)

// Lay the collider across the way it moves.
export function place(body: Loose) {
  if (isRod(body)) return placeRod(body)
  const { x, y, z, vx, vz, half, radius } = body
  const pace = Math.hypot(vx, vz)
  body.base = y - radius
  if (pace < 0.3 && body.ax !== body.bx) {
    // Too slow to turn. Carry the old direction along.
    const mx = x - (body.ax + body.bx) / 2,
      mz = z - (body.az + body.bz) / 2
    body.ax += mx
    body.bx += mx
    body.az += mz
    body.bz += mz
    return
  }
  const arm = half - radius,
    ex = pace ? (-vz / pace) * arm : arm,
    ez = pace ? (vx / pace) * arm : 0
  body.ax = x - ex
  body.az = z - ez
  body.bx = x + ex
  body.bz = z + ez
}
