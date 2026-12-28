import { footprint, kinds, type Outcome, type OutcomeId, type Kind, friction, type CrashTier } from './collision-kinds.ts'
import {
  type Place,
  toCar,
  toWay,
  centre,
  yieldAt,
  tiltOf,
  type Flight,
  push,
  steadiness,
  calmTilt,
  type Vehicle,
  stepFlight,
} from './chassis.ts'
import { clamp, type Body, type Contact, crashTier, near, zoneAt } from './collision-contact.ts'
import type { Obstacle, Loose } from './obstacles.ts'
import { outcomeOf, gave, goesOn, bounceOf, feltShare, raise, liftOf, recordContact } from './impact-response.ts'
import { detail } from './random.ts'
import { place } from './falling-posts.ts'
import { carPhysics } from './car-physics.ts'
import { knock, struckOut } from './ground-impact.ts'
import { fell, uproot, loseHead, shed } from './collision-debris.ts'
import { soft, plough } from './collision.ts'

// The box of the car in the air: half its height, and how high its middle is above the wheels.
export const box = { half: (footprint.top - footprint.bottom) / 2, middle: (footprint.top + footprint.bottom) / 2 }

const hub = { height: 0.34, reach: 0.27 }

type Touch = { gap: number; x: number; y: number; z: number; nx: number; ny: number; nz: number }

// in the space of the model
const touch: Touch = { gap: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0 }

export const low: Place = { x: 0, y: 0, z: 0 },
  high: Place = { x: 0, y: 0, z: 0 },
  way: Place = { x: 0, y: 0, z: 0 },
  spot: Place = { x: 0, y: 0, z: 0 }

// How far the point at `t` of the line from `low` to `high` is from the box, with the nearest point of the box and the way out of it.
function boxGap(t: number, radius: number) {
  const x = low.x + t * (high.x - low.x),
    y = low.y + t * (high.y - low.y) - box.middle,
    z = low.z + t * (high.z - low.z)
  const ox = Math.abs(x) - footprint.width,
    oy = Math.abs(y) - box.half,
    oz = Math.abs(z) - footprint.length
  const sx = x < 0 ? -1 : 1,
    sy = y < 0 ? -1 : 1,
    sz = z < 0 ? -1 : 1
  touch.x = clamp(x, -footprint.width, footprint.width)
  touch.y = clamp(y, -box.half, box.half) + box.middle
  touch.z = clamp(z, -footprint.length, footprint.length)
  if (ox > 0 || oy > 0 || oz > 0) {
    const ex = Math.max(0, ox),
      ey = Math.max(0, oy),
      ez = Math.max(0, oz),
      distance = Math.hypot(ex, ey, ez)
    touch.nx = (sx * ex) / distance
    touch.ny = (sy * ey) / distance
    touch.nz = (sz * ez) / distance
    return (touch.gap = distance - radius)
  }
  // Inside already. Leave by the nearest side.
  const deepest = Math.max(ox, oy, oz)
  touch.nx = touch.ny = touch.nz = 0
  if (deepest === oy) {
    touch.ny = sy
    touch.y = sy * box.half + box.middle
  } else if (deepest === ox) {
    touch.nx = sx
    touch.x = sx * footprint.width
  } else {
    touch.nz = sz
    touch.z = sz * footprint.length
  }
  return (touch.gap = deepest - radius)
}

// Whether the flying car overlaps an obstacle. The answer is in `touch`.
function meets(car: Body, obstacle: Obstacle) {
  const { flight } = car,
    { ax, az, bx, bz, base, bottom, top, radius } = obstacle
  // Of something long, the piece next to the car is enough.
  const dx = bx - ax,
    dz = bz - az,
    t = clamp(((flight.x - ax) * dx + (flight.z - az) * dz) / (dx * dx + dz * dz || 1))
  const x = ax + t * dx,
    z = az + t * dz
  // The rounding of the line must not make it taller than it is.
  const from = base + bottom + Math.min(radius, (top - bottom) / 2),
    to = Math.max(from, base + top - radius)
  toCar(car, x, from, z, low)
  toCar(car, x, to, z, high)
  // The distance to a box is convex along a line.
  let a = 0,
    b = 1
  for (let i = 0; i < 18; i++) {
    const c = a + (b - a) / 3,
      d = b - (b - a) / 3
    if (boxGap(c, radius) <= boxGap(d, radius)) b = d
    else a = c
  }
  if (boxGap((a + b) / 2, radius) < 0) return true
  // The wheels hang out below the box.
  const lx = high.x - low.x,
    ly = high.y - low.y,
    lz = high.z - low.z,
    long = lx * lx + ly * ly + lz * lz || 1
  for (const wheel of car.wheels) {
    const wy = hub.height + wheel.offset,
      wz = -wheel.ahead
    const s = clamp(((wheel.right - low.x) * lx + (wy - low.y) * ly + (wz - low.z) * lz) / long)
    const ox = low.x + s * lx - wheel.right,
      oy = low.y + s * ly - wy,
      oz = low.z + s * lz - wz,
      distance = Math.hypot(ox, oy, oz)
    if (distance > hub.reach + radius || distance < 1e-6) continue
    touch.gap = distance - hub.reach - radius
    touch.nx = ox / distance
    touch.ny = oy / distance
    touch.nz = oz / distance
    touch.x = wheel.right + hub.reach * touch.nx
    touch.y = wy + hub.reach * touch.ny
    touch.z = wz + hub.reach * touch.nz
    return true
  }
  return false
}

// How far below its top a car in the air takes the lantern off a lamp.
const lanternHigh = 1

// What a car in the air cannot do, it does another way. Returns whether it only clips the lantern off a lamp.
function settleAloft(contact: Contact, { kind, base, top }: Obstacle, y: number) {
  const outcomes = kinds[kind].outcomes as readonly Outcome[],
    bitOf = (id: OutcomeId) => outcomes.find(outcome => outcome.id === id)?.bit,
    done = outcomeOf(contact)
  // A pole does not hang on to a car that flies, no tree rides along, and no lantern waits for it.
  if (done === 'hook' || done === 'carry') contact.outcome = bitOf('tear')!
  // Struck near its plate, a sign folds.
  if (kind === 'sign' && gave(outcomeOf(contact)) && y - base > 0.5 * top) contact.outcome = bitOf('fold')!
  const head = bitOf('drop')
  if (!head || contact.tier === 'tap') return false
  if (y - base < top - lanternHigh) {
    if (done === 'drop') contact.outcome = bitOf('tear')!
    return false
  }
  contact.outcome = head
  return true
}

// The lantern flies on with the car that took it.
function clipHead(car: Body, { id, ax, az, base, top }: Obstacle, { closing, seed }: Contact) {
  const chance = (slot: number) => detail(seed, 0, slot),
    x = ax,
    y = base + top - 0.3,
    z = az,
    half = 0.26,
    radius = 0.17
  const body: Loose = {
    id: -id,
    run: -id,
    kind: 'lantern',
    radius,
    bottom: 0,
    top: 2 * radius,
    base: y - radius,
    half,
    ax: x,
    az: z,
    bx: x,
    bz: z,
    x,
    y,
    z,
    px: x,
    py: y,
    pz: z,
    vx: (1.05 + 0.2 * chance(1)) * car.vx + 3 * (chance(2) - 0.5),
    vy: 1.5 + 0.06 * closing,
    vz: (1.05 + 0.2 * chance(1)) * car.vz + 3 * (chance(3) - 0.5),
    spin: 7 + 5 * chance(4),
    age: 0,
    ghost: 0.5,
    bounces: 0,
    thud: 0,
    knocks: 0,
    clout: 0,
    rolling: false,
    resting: false,
    flight: 0,
    aimAhead: 0,
    aimRight: 0,
    aimHeading: 0,
  }
  place(body)
  car.loose.push(body)
}

// A blow against the car in the air, wherever it lands.
function strikeAloft(car: Body, obstacle: Obstacle | Loose) {
  const mass = carPhysics[car.model ?? 'hatch'].collisionMass
  const { flight } = car,
    { gap, x, y, z, nx: ox, ny: oy, nz: oz } = touch
  const moving = 'spin' in obstacle ? obstacle : undefined
  const { x: nx, y: ny, z: nz } = toWay(car, ox, oy, oz, way),
    { x: rx, y: ry, z: rz } = toWay(car, x, y - centre, z, spot)
  const vx = car.vx + flight.wy * rz - flight.wz * ry - (moving?.vx ?? 0)
  const vy = car.verticalSpeed + flight.wz * rx - flight.wx * rz - (moving?.vy ?? 0)
  const vz = car.vz + flight.wx * ry - flight.wy * rx - (moving?.vz ?? 0)
  const closing = Math.max(0, vx * nx + vy * ny + vz * nz)
  const slideX = vx - closing * nx,
    slideY = vy - closing * ny,
    slideZ = vz - closing * nz,
    sliding = Math.hypot(slideX, slideY, slideZ)
  const kind: Kind = kinds[obstacle.kind],
    tier = crashTier(closing, sliding),
    ahead = -z
  const again = car.touching === obstacle.run && !moving && goesOn(car, tier, -nx, -nz)
  car.touching = obstacle.run
  car.touchAge = 0
  const contactPoint = { x, y, ox, oy, oz, nx, nz, rx, ry, rz, ahead }
  const motion = { sliding, slideX, slideY, slideZ, closing, tier, flight }
  const { done, seed, clips } = airContact({ ...contactPoint, ...motion, again, car, obstacle })
  const gives = gave(done) || clips
  const bounce = closing > 0.6 && !gives ? bounceOf(kind, closing, sliding) : 0
  const loose = clips ? mass / kinds.lantern.mass : gives ? mass / (kind.torn ?? kind.mass) : moving ? mass / kind.mass : 0
  const blow = ((gives ? feltShare(closing) : 1) * (1 + bounce) * closing) / (yieldAt(car, rx, ry, rz, nx, ny, nz) + loose)
  const rub = sliding > 0 ? Math.min((kind.friction ?? friction) * blow, sliding) / sliding : 0
  // The stone goes away under the car. It must not work like a ramp.
  const pace = Math.hypot(vx, vz),
    rise = -blow * ny - rub * slideY,
    light = gives || moving
  const { pitch, roll } = tiltOf(car, tilt)
  pushObstacle(car, nx, nz, rx, ry, rz, slideX, slideZ, blow, rub, pace, rise, light)
  lightImpact(car, flight, rx, ry, rz, closing, kind, again, seed, pace, light, pitch, roll)
  if (moving) knock(car, moving, (blow * mass) / kind.mass, nx, nz, x, ox, closing, seed)
  // What holds pushes the car out.
  if (!gives && !moving && gap < 0) {
    flight.x += gap * nx
    flight.y += gap * ny
    flight.z += gap * nz
  }
}

function lightImpact(
  car: Body,
  flight: Flight,
  rx: number,
  ry: number,
  rz: number,
  closing: number,
  kind: Kind,
  again: boolean,
  seed: number,
  pace: number,
  light: true | Loose | undefined,
  pitch: number,
  roll: number,
) {
  if (!again && light) {
    // Coming out of the ground it heaves up whatever is above it.
    const up = raise(car, kind.lift * liftOf(Math.max(closing, 0.6 * pace))) * (ry < 0.2 ? 1 : 0.3)
    push(car, rx, ry, rz, 0, up, 0, 0.16 * (0.8 + 0.4 * detail(seed, 0, 20)))
  }
  // Below the speed of a rollover, a stone under an upright car lifts it and hardly tips it.
  if (!flight.stunt && Math.cos(car.pitch) * Math.cos(car.roll) > 0.7) {
    const share = steadiness(pace)
    tiltOf(car, tilt)
    calmTilt(car, share * (tilt.pitch - pitch), share * (tilt.roll - roll))
  }
}

function pushObstacle(
  car: Body,
  nx: number,
  nz: number,
  rx: number,
  ry: number,
  rz: number,
  slideX: number,
  slideZ: number,
  blow: number,
  rub: number,
  pace: number,
  rise: number,
  light: true | Loose | undefined,
) {
  push(
    car,
    rx,
    ry,
    rz,
    -blow * nx - rub * slideX,
    light ? Math.min(rise, liftOf(0.8 * pace)) : rise,
    -blow * nz - rub * slideZ,
    light ? 0.25 : 1,
  )
}

function applyOutcome(
  car: Body,
  obstacle: Obstacle | Loose,
  nx: number,
  nz: number,
  slideX: number,
  slideZ: number,
  done: OutcomeId,
  clips: boolean,
  contact: Contact,
) {
  if (clips) {
    clipHead(car, obstacle, contact)
    // The bare end of the pole is too thin to hold it.
    car.over = obstacle.run
  } else if (gave(done)) {
    // It leaves the way the car goes. What is hit from above is swept along.
    const along = Math.hypot(nx, nz) > 0.3 ? Math.hypot(nx, nz) : 0,
      pace = Math.hypot(car.vx, car.vz) || 1
    const wayX = along ? nx / along : car.vx / pace,
      wayZ = along ? nz / along : car.vz / pace
    fell(car, obstacle, contact, done, wayX, wayZ) || uproot(car, obstacle, contact, done, wayX, wayZ, slideX, slideZ)
  } else if (done === 'drop') loseHead(car, obstacle, contact)
  else if (done === 'break' || done === 'limb') shed(car, obstacle, contact, done === 'limb')
}

const aside: Place = { x: 0, y: 0, z: 0 }

const tilt = { pitch: 0, roll: 0 }

// A direction in the world as the car sees it.
function toCarWay(car: Body, x: number, y: number, z: number) {
  const { flight } = car
  toCar(car, flight.x + x, flight.y + y, flight.z + z, aside)
  aside.y -= centre
}

// Look for everything that the flying car runs into where it is now.
function meetAloft(car: Vehicle) {
  const body = car as Body
  for (const obstacle of near) {
    if (struckOut(body, obstacle) || obstacle.run === body.over || !meets(body, obstacle)) continue
    if (soft(obstacle)) plough(body, obstacle)
    else strikeAloft(body, obstacle)
  }
}

// Move the car through one tick off its wheels. It covers its way in steps so short that no edge of it can jump over a stone.
export function fly(car: Body, dt: number) {
  car.touchAge += dt
  const { flight } = car
  if (flight.asleep) return
  const way = Math.hypot(car.vx, car.verticalSpeed, car.vz) * dt,
    margin = 2.6 + way
  near.length = 0
  car.obstacles.near(flight.x, flight.z, margin, near)
  // A rare flight keeps clear of the car until it lands.
  for (const body of car.loose)
    if (body.ghost <= 0 && !body.flight && Math.hypot(body.x - flight.x, body.z - flight.z) < margin + Math.max(1, body.half))
      near.push(body)
  if (near.length) stepFlight(car, dt, Math.max(1, Math.ceil(way / 0.1)), meetAloft)
  else stepFlight(car, dt)
}

type AirContactInput = {
  again: boolean
  car: Body
  ahead: number
  x: number
  sliding: number
  obstacle: Obstacle | Loose
  y: number
  slideX: number
  slideY: number
  slideZ: number
  oy: number
  closing: number
  oz: number
  ox: number
  tier: CrashTier
  nx: number
  nz: number
  flight: Flight
  rx: number
  rz: number
  ry: number
}

function airContact(inputData: AirContactInput) {
  const { again, car, ahead, x, sliding, obstacle, y, slideX, slideY, slideZ, oy } = inputData
  const { closing, oz, ox, tier, nx, nz, flight, rx, rz, ry } = inputData

  let done: OutcomeId = 'hold',
    seed = 0,
    clips = false
  if (again) {
    const contact = car.contacts[car.contacts.length - 1]
    contact.toAhead = ahead
    contact.toRight = x
    contact.sliding = sliding
  } else {
    const pace = sliding || 1,
      reach = obstacle.radius
    // The heights on the car that the stone covers beside the point of contact.
    const bottom = Math.max(Math.min(low.y, high.y) - reach, y - 0.35),
      top = Math.min(Math.max(low.y, high.y) + reach, y + 0.35)
    toCarWay(car, slideX, slideY, slideZ)
    const contact = recordContact(car, obstacle, {
      ahead,
      right: x,
      up: y,
      zone: oy > 0.7 ? 'roof' : oy < -0.7 ? 'floor' : zoneAt(ahead, x),
      bottom,
      top,
      closing,
      sliding,
      slideAhead: aside.z / pace,
      slideRight: -aside.x / pace,
      slideUp: -aside.y / pace,
      normalAhead: -oz,
      normalRight: ox,
      normalUp: oy,
      aloft: true,
      tier,
      faceX: -nx,
      faceZ: -nz,
      x: flight.x + rx,
      z: flight.z + rz,
    })
    clips = settleAloft(contact, obstacle, flight.y + ry)
    done = outcomeOf(contact)
    seed = contact.seed
    applyOutcome(car, obstacle, nx, nz, slideX, slideZ, done, clips, contact)
  }

  return { done, seed, clips }
}
