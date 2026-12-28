import type { Shape, Obstacle, Loose } from './obstacles.ts'
import { clamp, type Body, gravity, missing } from './collision-contact.ts'
import { isRod, stepRod } from './rods.ts'
import { place, comeAcross } from './falling-posts.ts'
import { soft } from './collision.ts'
import { toWay, toWorld } from './chassis.ts'
import { way, spot } from './airborne-impact.ts'
import { lid, comeDown } from './collision-debris.ts'

type Gap = { gap: number; x: number; z: number }

// metres between two shapes, and the unit vector from the second to the first
// The point of a segment nearest to a point, as the gap between both.
function nearer(px: number, pz: number, shape: Shape, sign: number, out: Gap) {
  const dx = shape.bx - shape.ax,
    dz = shape.bz - shape.az
  const t = clamp(((px - shape.ax) * dx + (pz - shape.az) * dz) / (dx * dx + dz * dz || 1))
  const x = px - shape.ax - t * dx,
    z = pz - shape.az - t * dz,
    distance = Math.hypot(x, z)
  if (distance >= out.gap) return
  out.gap = distance
  out.x = (sign * x) / (distance || 1)
  out.z = (sign * z) / (distance || 1)
}

export function gapBetween(a: Shape, b: Shape, out: Gap) {
  const side = (s: Shape, x: number, z: number) => (s.bx - s.ax) * (z - s.az) - (s.bz - s.az) * (x - s.ax)
  if (side(a, b.ax, b.az) * side(a, b.bx, b.bz) < 0 && side(b, a.ax, a.az) * side(b, a.bx, a.bz) < 0) {
    // They cross. Leave the way the centres lie.
    const x = (a.ax + a.bx - b.ax - b.bx) / 2,
      z = (a.az + a.bz - b.az - b.bz) / 2,
      distance = Math.hypot(x, z)
    out.gap = -a.radius - b.radius
    out.x = distance ? x / distance : 1
    out.z = distance ? z / distance : 0
    return out
  }
  out.gap = Infinity
  nearer(a.ax, a.az, b, 1, out)
  nearer(a.bx, a.bz, b, 1, out)
  nearer(b.ax, b.az, a, -1, out)
  nearer(b.bx, b.bz, a, -1, out)
  out.gap -= a.radius + b.radius
  return out
}

const around: Obstacle[] = []

const between: Gap = { gap: 0, x: 0, z: 0 }

// Granite against granite gives back a third, and the scrape takes some of the rest.
const ring = 0.35,
  scour = 0.85

// Whether a loose body is as high as an obstacle. A tumbling one reaches further up and down than a rolling one.
function level(body: Loose, bottom: number, top: number) {
  if (isRod(body)) return body.base < top && body.base + body.top > bottom
  const tall = body.rolling ? body.radius : 0.7 * body.half
  return body.y - tall < top && body.y + tall > bottom
}

// What the combos send somewhere, or let fall, does not mind the other loose ones on its way.
const isFalling = ({ aim, order, rod, rolling }: Loose) => Boolean(aim) || (order !== undefined && rod !== undefined && !rolling)

// Stop a loose body at what stands or lies in its way. It moves up to half a metre in a tick, so the way is walked in short steps.
function block(car: Pick<Body, 'loose' | 'obstacles' | 'gone'>, body: Loose) {
  const wayX = body.x - body.px,
    wayZ = body.z - body.pz,
    way = Math.hypot(wayX, wayZ)
  around.length = 0
  car.obstacles.near(body.x, body.z, body.half + way + 0.3, around)
  if (!isFalling(body))
    for (const other of car.loose)
      if (
        other !== body &&
        !isFalling(other) &&
        Math.hypot(other.x - body.x, other.z - body.z) < 1.5 + way + (body.rod ? body.half : 0) + (other.rod ? other.half : 0)
      )
        around.push(other)
  if (!around.length) return
  const steps = Math.max(1, Math.ceil(way / 0.12))
  for (let i = 1; i <= steps; i++) {
    body.x = body.px + (wayX * i) / steps
    body.z = body.pz + (wayZ * i) / steps
    place(body)
    for (const obstacle of around) {
      const other = 'spin' in obstacle ? (obstacle as Loose) : undefined
      if (!other && (soft(obstacle) || obstacle.id === body.aim || car.gone.includes(obstacle.id))) continue
      if (!level(body, obstacle.base + obstacle.bottom, obstacle.base + obstacle.top) || gapBetween(body, obstacle, between).gap >= 0)
        continue
      resolveBlock(body, obstacle, other)
      place(body)
      return
    }
  }
}

function resolveBlock(body: Loose, obstacle: Obstacle, other: Loose | undefined) {
  const { gap, x, z } = between
  if (!other) {
    body.met = obstacle.id
    body.metX = x
    body.metZ = z
  }
  const vx = body.vx - (other?.vx ?? 0),
    vz = body.vz - (other?.vz ?? 0),
    closing = -(vx * x + vz * z)
  body.x -= gap * x
  body.z -= gap * z
  if (closing > 0) {
    // Two loose ones share the blow. What stands in the ground gives nothing.
    const push = (1 + ring) * closing * (other ? 0.5 : 1),
      slide = other ? 1 : scour
    body.vx = slide * (body.vx + closing * x) + (push - closing) * x
    body.vz = slide * (body.vz + closing * z) + (push - closing) * z
    if (!body.rod) body.spin *= 0.6
    body.flight = 0
    if (closing > 0.4) {
      body.knocks++
      body.clout = closing
      if (other) {
        other.vx -= push * x
        other.vz -= push * z
        other.flight = 0
        other.resting = false
      }
    }
  }
}

// It goes where the roof goes, until the car lies on it.
function ride(car: Body, body: Loose, { ahead, right }: { ahead: number; right: number }) {
  if (toWay(car, 0, 1, 0, way).y < 0.5) {
    body.perch = undefined
    body.ghost = 0.5
    body.resting = false
    return
  }
  Object.assign(body, toWorld(car, right, lid.roof + body.radius, -ahead, spot))
  place(body)
}

// Move everything that is loose through one tick. At rest it costs nothing.
export function stepLoose(
  car: Pick<Body, 'loose' | 'ground' | 'point' | 'vx' | 'vz' | 'obstacles' | 'gone'> & { collisionGrace?: number },
  dt: number,
) {
  const canStrike = (car.collisionGrace ?? 0) <= 0
  for (const body of car.loose) {
    if (body.ghost > 0) body.ghost -= dt
    body.px = body.x
    body.py = body.y
    body.pz = body.z
    if (body.perch) {
      ride(car as Body, body, body.perch)
      continue
    }
    if (body.resting) continue
    body.age += dt
    if (body.age < 0) continue
    if (isRod(body)) {
      stepRod(car as Body, body, dt, () => block(car, body))
      if (canStrike && !body.rolling && !body.rod.ride) comeAcross(car as Body, body)
      continue
    }
    if (body.drop) comeDown(car as Body, body, dt, canStrike)
    const rest = body.flight - body.age
    if (rest > 0.3) {
      const cos = Math.cos(body.aimHeading),
        sin = Math.sin(body.aimHeading)
      body.vx = (car.point[0] + car.vx * rest + body.aimAhead * cos - body.aimRight * sin - body.x) / rest
      body.vz = (car.point[1] + car.vz * rest + body.aimAhead * sin + body.aimRight * cos - body.z) / rest
    }
    integrateLoose(car, dt, body)
  }
}

function integrateLoose(
  car: Pick<Body, 'point' | 'ground' | 'loose' | 'vx' | 'vz' | 'obstacles' | 'gone'> & { collisionGrace?: number },
  dt: number,
  body: Loose,
) {
  body.vy -= gravity * dt
  body.x += body.vx * dt
  body.y += body.vy * dt
  body.z += body.vz * dt
  block(car, body)
  const height = car.ground(body.x, body.z)
  const floor = (Number.isFinite(height) && height !== missing ? height : body.y - 1) + (body.rolling ? body.radius : 1.35 * body.radius)
  if (body.y <= floor) {
    body.y = floor
    if (body.vy < -1.1) {
      body.thud = -body.vy
      if (body.drop) body.ghost = 0.3
      body.drop = false
      body.bounces++
      body.flight = 0
      body.vy *= -0.32
      body.vx *= 0.7
      body.vz *= 0.7
      body.spin *= 0.7
    } else {
      body.vy = 0
      body.rolling = true
      // Granite rolls badly.
      const pace = Math.hypot(body.vx, body.vz),
        slower = Math.max(0, pace - (body.kind === 'looseBollard' ? 5 : 14) * dt)
      body.vx *= slower / (pace || 1)
      body.vz *= slower / (pace || 1)
      body.resting = slower < 0.12
      if (body.resting) body.vx = body.vz = 0
    }
  }
  place(body)
}

export function looseMotion() {
  return {
    age: 0,
    ghost: 0.35,
    bounces: 0,
    thud: 0,
    knocks: 0,
    clout: 0,
    rolling: false,
    resting: false,
    flight: 0,
    aimAhead: 0,
    aimRight: 0,
  }
}
