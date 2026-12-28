import { type KindId, type Obstacles, type Leaning, type Loose, createObstacles, type Shape, type Obstacle } from './obstacles.ts'
import {
  type Zone,
  type HeightBand,
  type CrashTier,
  tapSpeed,
  tapSlide,
  type Side,
  footprint,
  type Outcome,
  kinds,
  reach,
  slop,
  widestSlip,
} from './collision-kinds.ts'
import { scramble } from './random.ts'
import type { Vehicle } from './chassis.ts'

// Everything that a later stage needs to know about one touch. Car space is metres ahead and to the right of the centre.
export type Contact = {
  serial: number // 1 for the first contact of the drive
  obstacle: number
  kind: KindId
  ahead: number
  right: number // where it began
  toAhead: number
  toRight: number // where it last touched, once it slid along the car
  up: number // how high on the car, in metres above the wheels
  zone: Zone
  band: HeightBand
  bottom: number
  top: number // metres above the wheels that it reaches on the car
  closing: number // m/s along the contact normal
  sliding: number // m/s along the surface of the car
  incidence: number // 0 head-on, 1 glancing
  slideAhead: number
  slideRight: number
  slideUp: number // unit direction in which the obstacle moves past the car
  normalAhead: number
  normalRight: number
  normalUp: number // unit vector out of the car, towards the obstacle
  aloft: boolean // the car was off its wheels
  tier: CrashTier
  outcome: number // bit of the obstacle's outcome
  seed: number // every fixed detail of the contact is a hash of it
  // A touch that lasts, in the world: the way out of the obstacle, where on it the car rubs now, and how far it has rubbed along it.
  faceX: number
  faceZ: number
  x: number
  z: number
  against: number // the piece of the wall that it touches now
  rubbed: number
  pressed: number // m/s that the obstacle has taken from the car over that way, and a measure of how hard it leans on it
  spanFrom: number
  spanTo: number // the part of the flank, in metres ahead, that has lain against it
}

export type CrashState = {
  obstacles: Obstacles
  crashRng: number
  crashPlan: number // bit of the outcome to force on the next contact, or 0
  contacts: Contact[] // of the whole drive, oldest first
  contactCount: number
  gone: number[] // ids of the obstacles that no longer stand in their place
  leaning: Leaning[]
  loose: Loose[]
  touching: number // wall or obstacle touched last
  touchAge: number // seconds since then
  over: number // the wall that it is flying over, 0 for none
  pinned: number // seconds for which it has been stuck in a wall, 0 when it is not
  stun: number // seconds for which the tyres hardly hold after a hard blow against something solid
}

const nothing = createObstacles()

export function createCrashState(seed: number, obstacles: Obstacles = nothing): CrashState {
  // The same drive seed must not give the crashes the numbers of another generator.
  return {
    obstacles,
    crashRng: (seed ^ 0x5c7a54ed) >>> 0,
    crashPlan: 0,
    contacts: [],
    contactCount: 0,
    gone: [],
    leaning: [],
    loose: [],
    touching: 0,
    touchAge: Infinity,
    stun: 0,
    pinned: 0,
    over: 0,
  }
}

export function crashTier(closing: number, sliding = 0): CrashTier {
  const kmh = closing * 3.6
  if (kmh < tapSpeed && sliding * 3.6 < tapSlide) return 'tap'
  return kmh < 20 ? 'scrape' : kmh < 60 ? 'hit' : kmh < 120 ? 'crash' : 'wreck'
}

export function zoneAt(ahead: number, right: number): Side {
  const end = Math.abs(ahead) > 0.66 * footprint.length,
    side = Math.abs(right) > 0.6 * footprint.width
  const along = ahead > 0 ? 'front' : 'rear',
    across = right > 0 ? 'right' : 'left'
  // Whatever stands close to a side touches the front first and then the flank.
  return end && side ? `${along}-${across}` : end ? along : across
}

// The part of the car that an obstacle reaches first. The bumpers and sills stick out furthest.
export function heightBand(bottom: number, top: number): HeightBand {
  return top <= 0.25 ? 'under' : bottom < 0.75 ? 'bumper' : bottom < 1.3 ? 'body' : 'above'
}

export function nextRandom(state: { crashRng: number }) {
  state.crashRng = (state.crashRng + 0x6d2b79f5) >>> 0
  return scramble(state.crashRng)
}

export function drawOutcome(state: { crashRng: number }, kind: KindId, closing: number, tier?: CrashTier): Outcome {
  // A fast brush is no tap, however softly it presses.
  const kmh = tier === 'scrape' ? Math.max(tapSpeed, closing * 3.6) : closing * 3.6
  const entries = (kinds[kind].outcomes as readonly Outcome[]).filter(({ from, to }) => kmh >= from && kmh < to)
  let left = nextRandom(state) * entries.reduce((sum, { weight }) => sum + weight, 0)
  return entries.find(({ weight }) => (left -= weight) < 0) ?? entries[entries.length - 1]
}

// The nearest approach of a pose of the car to an obstacle: the gap, the contact point and the normal, in car space.
export type Probe = { gap: number; ahead: number; right: number; normalAhead: number; normalRight: number }

function probePoint(ahead: number, right: number, radius: number, out: Probe) {
  const overAhead = Math.abs(ahead) - footprint.length,
    overRight = Math.abs(right) - footprint.width
  const signAhead = ahead < 0 ? -1 : 1,
    signRight = right < 0 ? -1 : 1
  if (overAhead > 0 || overRight > 0) {
    const x = Math.max(0, overAhead),
      z = Math.max(0, overRight),
      distance = Math.hypot(x, z)
    out.gap = distance - radius
    out.normalAhead = (signAhead * x) / distance
    out.normalRight = (signRight * z) / distance
  } else {
    // The centre is already inside. Leave by the nearest face.
    const end = overAhead > overRight
    out.gap = Math.max(overAhead, overRight) - radius
    out.normalAhead = end ? signAhead : 0
    out.normalRight = end ? 0 : signRight
  }
  out.ahead = Math.max(-footprint.length, Math.min(footprint.length, ahead))
  out.right = Math.max(-footprint.width, Math.min(footprint.width, right))
  if (overAhead <= 0 && overRight <= 0) {
    if (out.normalAhead) out.ahead = signAhead * footprint.length
    else out.right = signRight * footprint.width
  }
  return out.gap
}

export function probe(x: number, z: number, heading: number, shape: Shape, out: Probe, shiftX = 0, shiftZ = 0) {
  const cos = Math.cos(heading),
    sin = Math.sin(heading)
  const ax = shape.ax + shiftX - x,
    az = shape.az + shiftZ - z
  const ahead = ax * cos + az * sin,
    right = az * cos - ax * sin
  const ex = shape.bx - shape.ax,
    ez = shape.bz - shape.az
  if (!ex && !ez) return probePoint(ahead, right, shape.radius, out)
  // The distance to a rectangle is convex along a line, so a ternary search finds its minimum.
  const alongAhead = ex * cos + ez * sin,
    alongRight = ez * cos - ex * sin
  let low = 0,
    high = 1
  for (let i = 0; i < 40 && high - low > 1e-7; i++) {
    const a = low + (high - low) / 3,
      b = high - (high - low) / 3
    if (
      probePoint(ahead + a * alongAhead, right + a * alongRight, 0, out) <=
      probePoint(ahead + b * alongAhead, right + b * alongRight, 0, out)
    )
      high = b
    else low = a
  }
  const t = (low + high) / 2
  return probePoint(ahead + t * alongAhead, right + t * alongRight, shape.radius, out)
}

// What the driving model has to offer. The rest of the motion stays out of reach.
export type Body = CrashState & Vehicle

export const near: Obstacle[] = []

export const seen: Probe = { gap: 0, ahead: 0, right: 0, normalAhead: 0, normalRight: 0 }

export const best: Probe = { ...seen }

// The first moment, 0 to 1, at which the car touches the shape while it moves and turns, or 2 when it does not.
// Each step advances by the time the gap needs to close at the highest speed of any point of the car, so nothing can be skipped.
export function sweep(
  x: number,
  z: number,
  heading: number,
  dx: number,
  dz: number,
  turn: number,
  shape: Shape,
  out: Probe,
  vx = 0,
  vz = 0,
) {
  const fastest = Math.hypot(dx - vx, dz - vz) + Math.abs(turn) * reach
  let t = 0
  for (let i = 0; i < 64; i++) {
    const angle = heading + turn * t
    const gap = probe(x + dx * t, z + dz * t, angle, shape, out, vx * t, vz * t)
    if (gap > (fastest + slop) * (1 - t)) return 2
    if (gap > slop) {
      t += Math.max(gap - slop / 2, slop / 2) / fastest
      if (t > 1) return 2
      continue
    }
    // Touching. It only counts while the two still approach each other.
    const cos = Math.cos(angle),
      sin = Math.sin(angle)
    const nx = out.normalAhead * cos - out.normalRight * sin,
      nz = out.normalAhead * sin + out.normalRight * cos
    const rx = out.ahead * cos - out.right * sin,
      rz = out.ahead * sin + out.right * cos
    const approach = (dx - vx - turn * rz) * nx + (dz - vz + turn * rx) * nz
    if (approach > 1e-9 || gap < -slop) return t
    t += 1 / 32
    if (t > 1) return 2
  }
  // Creeping along at almost no distance. That is a touch.
  return out.gap < 0.02 ? Math.min(1, t) : 2
}

// Height of the plane of the wheels under a point of the car.
export function floorAt(car: Body, ahead: number, right: number) {
  return car.bodyY + Math.tan(car.pitch) * ahead + Math.tan(car.roll) * right
}

// Give the car a new velocity. The driving model keeps a speed and an angle, and runs backwards on a negative forward speed.
// `away` is the way ahead or back that leaves the obstacle.
export function setVelocity(car: Body, vx: number, vz: number, limit: number, away: number) {
  const cos = Math.cos(car.heading),
    sin = Math.sin(car.heading)
  const ahead = vx * cos + vz * sin,
    right = vz * cos - vx * sin
  let sign = ahead < 0 ? -1 : 1
  let speed = Math.min(limit, Math.hypot(ahead, right))
  let slip = Math.atan2(sign * right, sign * ahead)
  if (Math.abs(slip) > widestSlip) {
    // Almost straight sideways. The driving model has to lean one way, and it must not lean into the obstacle.
    if (Math.abs(away) > 0.1) sign = Math.sign(away)
    slip = Math.atan2(sign * right, sign * ahead)
    speed *= Math.cos(Math.abs(slip) - widestSlip)
    slip = Math.sign(slip) * widestSlip
  }
  if (speed < 0.01) speed = slip = 0
  car.speed = speed
  car.sideslip = slip
  car.forwardSpeed = sign * speed * Math.cos(slip)
  car.vx = sign * speed * Math.cos(car.heading + slip)
  car.vz = sign * speed * Math.sin(car.heading + slip)
}

export const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))

export const radians = Math.PI / 180

export const gravity = 9.81

export const missing = -50
