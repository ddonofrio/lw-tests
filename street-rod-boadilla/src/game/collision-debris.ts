import { type Body, type Contact, gravity, clamp, crashTier } from './collision-contact.ts'
import type { Obstacle, Loose, KindId } from './obstacles.ts'
import { type OutcomeId, kinds, type Kind, footprint } from './collision-kinds.ts'
import { detail } from './random.ts'
import { looseMotion } from './loose-motion.ts'
import { place, lidAt, createFallenPost, throwPlate, launchVelocity } from './falling-posts.ts'
import { toCar, toWay, push } from './chassis.ts'
import { spot, box, way } from './airborne-impact.ts'
import { recordContact } from './impact-response.ts'

// Tear an obstacle out of the ground. `along` is the way out of the car, `closing` how hard it was pushed.
export function uproot(
  car: Body,
  obstacle: Obstacle,
  contact: Contact,
  id: OutcomeId,
  alongX: number,
  alongZ: number,
  slideX: number,
  slideZ: number,
) {
  const { closing, seed, right, normalAhead } = contact
  const chance = (slot: number) => detail(seed, 0, slot)
  const half = (obstacle.top - obstacle.bottom) / 2,
    radius = obstacle.radius * 0.87
  const x = (obstacle.ax + obstacle.bx) / 2,
    z = (obstacle.az + obstacle.bz) / 2,
    y = obstacle.base + obstacle.bottom + half
  // It flies out to the side on which it was hit, clear of the car.
  const side = Math.abs(right) > 0.2 ? Math.sign(right) : chance(0) < 0.5 ? -1 : 1
  const wide = Math.abs(normalAhead) > 0.7 ? side * (2.6 + 0.08 * closing) * (0.75 + 0.5 * chance(1)) : 0
  const pace = closing * (1.02 + 0.2 * chance(2))
  const body: Loose = {
    ...obstacle,
    kind: 'looseBollard',
    radius,
    bottom: 0,
    top: 2 * radius + 0.05,
    half,
    x,
    y,
    z,
    px: x,
    py: y,
    pz: z,
    vx: alongX * pace + 0.25 * slideX - wide * Math.sin(car.heading),
    vz: alongZ * pace + 0.25 * slideZ + wide * Math.cos(car.heading),
    vy: (2.8 + 0.13 * closing) * (0.85 + 0.3 * chance(3)),
    spin: (4 + 0.3 * closing) * (0.8 + 0.4 * chance(4)),
    ...looseMotion(),
    aimHeading: car.heading + car.sideslip + (car.forwardSpeed < 0 ? Math.PI : 0),
  }
  aimBollard(id, chance, side, body)
  if (body.flight) body.vy = (gravity * body.flight) / 2
  place(body)
  car.gone.push(obstacle.id)
  car.loose.push(body)
}

function aimBollard(id: OutcomeId, chance: (slot: number) => number, side: number, body: Loose) {
  if (id === 'launch') {
    body.flight = 2.4 + 0.3 * chance(5)
    body.aimAhead = 10 + 3 * chance(6)
    body.aimRight = side * (1.5 + 0.7 * chance(7))
    body.spin = 9 + 4 * chance(4)
  } else if (id === 'overhead') {
    body.flight = 2.2 + 0.2 * chance(5) // high enough for a car that rises too
    body.aimAhead = -4 - 0.6 * chance(6)
    body.aimRight = side * 0.9 * chance(7)
    body.spin = 7 + 4 * chance(4)
  }
}

// Something other than the car knocks an obstacle over the way of the unit vector, at `pace` in m/s. It goes over its foot and lies there,
// as loose as anything that the car tears out. Returns nothing for what is too firm.
export function knockOver(
  car: Pick<Body, 'gone' | 'leaning' | 'loose'>,
  obstacle: Obstacle,
  wayX: number,
  wayZ: number,
  pace: number,
): Loose | undefined {
  const { id, kind, ax, az, base, bottom, top, crown } = obstacle,
    { falls } = kinds[kind] as Kind,
    half = (top - bottom) / 2
  if ((!falls && kind !== 'bollard') || car.gone.includes(id)) return
  const body: Loose = {
    ...obstacle,
    kind: falls ? (falls.kind as KindId) : 'looseBollard',
    bottom: 0,
    top: 0.3,
    half,
    x: ax,
    y: base + bottom + half,
    z: az,
    px: ax,
    py: base + bottom + half,
    pz: az,
    vx: 0,
    vy: 0,
    vz: 0,
    spin: 0,
    ...looseMotion(),
    aimHeading: 0,
  }
  return detachPost(car, obstacle, wayX, wayZ, pace, id, crown, falls, half, body)
}

function detachPost(
  car: Pick<Body, 'gone' | 'leaning' | 'loose'>,
  obstacle: Obstacle,
  wayX: number,
  wayZ: number,
  pace: number,
  id: number,
  crown: number | undefined,
  falls: { kind: string; foot: number; head: number; whirl?: number } | undefined,
  half: number,
  body: Loose,
) {
  const bent = car.leaning.findIndex(one => one.id === id)
  if (falls) {
    // What leans already goes on that way.
    const { angle, heading } = bent < 0 ? { angle: 0.06, heading: Math.atan2(wayZ, wayX) } : car.leaning[bent]
    // Its foot stays where it is, so its middle moves with its top.
    body.spin = Math.min(2.6, 0.9 + 0.16 * pace) * Math.min(1, 1.6 / half) + 0.2
    body.vx = half * body.spin * Math.cos(heading)
    body.vz = half * body.spin * Math.sin(heading)
    body.x += half * Math.sin(angle) * Math.cos(heading)
    body.z += half * Math.sin(angle) * Math.sin(heading)
    body.y -= half * (1 - Math.cos(angle))
    body.ghost = Infinity
    if (falls.foot > 0.1) body.radius = Math.max(0.11, body.radius)
    body.rod = {
      tip: angle,
      lay: heading,
      twirl: 0,
      foot: falls.foot,
      head: crown ? Math.max(falls.head, 0.42 * crown) : falls.head,
      strikes: 0,
      wait: 0.3,
    }
  } else {
    body.radius = 0.87 * obstacle.radius
    body.top = 2 * body.radius + 0.05
    body.vx = 0.42 * pace * wayX
    body.vz = 0.42 * pace * wayZ
    body.vy = Math.min(3.4, 1.5 + 0.09 * pace)
    body.spin = 5 + 0.2 * pace
  }
  if (bent >= 0) car.leaning.splice(bent, 1)
  place(body)
  car.gone.push(id)
  car.loose.push(body)
  return body
}

// Metres of the piece that falls from a house.
const cornice = { half: 0.85, radius: 0.22, highest: 6.2 }

// Break a piece off the edge of the roof above the blow. It comes down a moment later.
export function crumble(car: Body, { eaves = 0, base, ax, az, bx, bz }: Obstacle, { x, z, faceX, faceZ, seed, serial }: Contact) {
  if (eaves < 2.6) return
  const { half, radius } = cornice,
    arm = (half - radius) / (Math.hypot(bx - ax, bz - az) || 1),
    y = base + Math.min(eaves - 0.1, cornice.highest)
  letFall(
    car,
    'masonry',
    -serial,
    { half, radius, x: x + 0.5 * faceX, y, z: z + 0.5 * faceZ, acrossX: arm * (bx - ax), acrossZ: arm * (bz - az) },
    {
      wait: 0.6 + 0.4 * detail(seed, 0, 50),
      aimAhead: -0.7 + 1.1 * detail(seed, 0, 51),
      aimRight: detail(seed, 0, 52) < 0.7 ? 0.5 * detail(seed, 0, 54) : 1.6 + 0.4 * detail(seed, 0, 54),
      spin: 1.2 + detail(seed, 0, 53),
    },
  )
}

// Leave something hanging up there that comes down on the car after `wait` seconds.
export function letFall(
  car: Body,
  kind: KindId,
  id: number,
  {
    half,
    radius,
    x,
    y,
    z,
    acrossX = 0,
    acrossZ = 0,
  }: { half: number; radius: number; x: number; y: number; z: number; acrossX?: number; acrossZ?: number },
  { wait, aimAhead, aimRight, spin }: { wait: number; aimAhead: number; aimRight: number; spin: number },
) {
  car.loose.push({
    id,
    run: id,
    kind,
    radius,
    bottom: 0,
    top: 2 * radius,
    base: y - radius,
    half,
    ax: x - acrossX,
    az: z - acrossZ,
    bx: x + acrossX,
    bz: z + acrossZ,
    x,
    y,
    z,
    px: x,
    py: y,
    pz: z,
    vx: 0,
    vy: 0,
    vz: 0,
    spin,
    ...looseMotion(),
    age: -wait,
    ghost: 9,
    aimAhead,
    aimRight,
    aimHeading: 0,
    drop: true,
  })
}

// The lantern of a lamp that holds comes loose and falls on the car that struck it.
export function loseHead(car: Body, { id, ax, az, base, top }: Obstacle, { seed }: Contact) {
  letFall(
    car,
    'lantern',
    -id,
    { half: 0.26, radius: 0.17, x: ax, y: base + top - 0.3, z: az },
    {
      wait: 0.45 + 0.35 * detail(seed, 0, 50),
      aimAhead: 0.1 + 1.1 * detail(seed, 0, 51),
      aimRight: 0.8 * (detail(seed, 0, 52) - 0.5),
      spin: 3 + 3 * detail(seed, 0, 53),
    },
  )
}

// A branch lets go of the tree that the car struck: a big one falls on the car, any other beside it.
export function shed(car: Body, { id, ax, az, base, top }: Obstacle, { seed, faceX, faceZ }: Contact, big: boolean) {
  const chance = (slot: number) => detail(seed, 0, slot),
    half = big ? 1.25 : 0.8,
    side = chance(0) < 0.5 ? -1 : 1
  letFall(
    car,
    'branch',
    -id,
    { half, radius: big ? 0.16 : 0.11, x: ax + 0.7 * faceX, y: base + Math.max(3, 0.5 * top), z: az + 0.7 * faceZ },
    {
      wait: 0.35 + 0.45 * chance(50),
      aimAhead: big ? -0.2 + 1.2 * chance(51) : 0.6 + 1.2 * chance(51),
      aimRight: big ? 0.7 * (chance(52) - 0.5) : side * (1.9 + 0.5 * chance(52)),
      spin: (big ? 1.6 : 2.6) + 1.5 * chance(53),
    },
  )
}

// Heights of the bonnet and the roof above the road, and m/s to the side with which a piece slides off them.
export const lid = { bonnet: 0.95, roof: 1.45, off: 1.9 }

// Let the piece go so that it comes down where the car is now, and strike the car with it.
export function comeDown(car: Body, body: Loose, dt: number, canStrike: boolean) {
  const cos = Math.cos(car.heading),
    sin = Math.sin(car.heading)
  if (body.age <= dt) {
    const fall = Math.sqrt((2 * Math.max(0.1, body.y - body.radius - (car.bodyY + 1.2))) / gravity)
    const wx = (car.point[0] + body.aimAhead * cos - body.aimRight * sin - body.x) / fall,
      wz = (car.point[1] + body.aimAhead * sin + body.aimRight * cos - body.z) / fall
    const slower = body.sure ? 1 : Math.min(1, 4.5 / (Math.hypot(wx, wz) || 1))
    body.vx = wx * slower
    body.vz = wz * slower
  }
  if (!canStrike) return
  if (car.flight.flying) {
    // It meets a car whose tail is still up.
    const { x, y, z } = toCar(car, body.x, body.y, body.z, spot)
    if (Math.abs(x) > footprint.width + 0.1 || Math.abs(z) > footprint.length || y < box.middle || y - body.radius > lid.roof) return
    const { x: ux, y: uy, z: uz } = toWay(car, 0, 1, 0, way)
    if (uy > 0.2) return dent(car, body, -z, x, lid.roof, () => push(car, ux * 0.3, uy * 0.3, uz * 0.3, 0, body.vy * 0.1, 0))
    return
  }
  const ox = body.x - car.point[0],
    oz = body.z - car.point[1],
    ahead = ox * cos + oz * sin,
    right = oz * cos - ox * sin
  if (Math.abs(ahead) > footprint.length || Math.abs(right) > footprint.width + 0.1) return
  const top = lidAt(ahead)
  if (body.y - body.radius > car.bodyY + Math.tan(car.pitch) * ahead + Math.tan(car.roll) * right + top) return
  dent(car, body, ahead, right, top, closing => {
    // The springs go down under it.
    car.verticalSpeed -= 0.16 * closing
    car.pitchRate -= 0.09 * closing * ahead
    car.rollRate -= 0.16 * closing * right
  })
}

// The piece strikes the roof or the bonnet, and slides off to the side.
function dent(car: Body, body: Loose, ahead: number, right: number, top: number, give: (closing: number) => void) {
  const closing = Math.max(0, car.verticalSpeed - body.vy),
    side = Math.sign(right) || 1
  recordContact(car, body, {
    ahead,
    right: clamp(right, -0.8, 0.8),
    up: top,
    zone: 'roof',
    bottom: top,
    top: top + 0.2,
    closing,
    sliding: 0,
    slideAhead: 0,
    slideRight: side,
    slideUp: 0,
    normalAhead: 0,
    normalRight: 0,
    normalUp: 1,
    aloft: true,
    tier: crashTier(closing),
    faceX: 0,
    faceZ: 0,
    x: body.x,
    z: body.z,
  })
  give(closing)
  body.drop = false
  body.ghost = 0.8
  body.vy = 0.16 * closing
  body.vx = -side * lid.off * Math.sin(car.heading)
  body.vz = side * lid.off * Math.cos(car.heading)
  body.spin = 5
}

// Throw something long out of its foundation, or hand it to the car to carry.
export function fell(
  car: Body,
  obstacle: Obstacle,
  { closing, seed, right, normalAhead }: Contact,
  id: OutcomeId,
  alongX: number,
  alongZ: number,
) {
  const { falls } = kinds[obstacle.kind] as Kind
  if (!falls) return false
  const chance = (slot: number) => detail(seed, 0, slot),
    half = (obstacle.top - obstacle.bottom) / 2,
    side = Math.abs(right) > 0.2 ? Math.sign(right) : chance(0) < 0.5 ? -1 : 1,
    whirl = falls.whirl ?? 1
  car.gone.push(obstacle.id)
  // What stays bent at its foot lies the way it was pushed.
  const bend = (angle: number) => {
    const heading = Math.atan2(alongZ, alongX) + 0.5 * (chance(1) - 0.5),
      bent = car.leaning.find(({ id }) => id === obstacle.id)
    if (bent) Object.assign(bent, { angle, heading })
    else car.leaning.push({ id: obstacle.id, angle, heading })
  }
  if (id === 'fold' || id === 'shear') bend(1.5)
  if (id === 'fold') return true
  const x = obstacle.ax,
    z = obstacle.az,
    y = obstacle.base + obstacle.bottom + half
  const loose = createFallenPost(car, obstacle, falls, half, x, z, y)
  if (id === 'shear') {
    throwPlate(obstacle, chance, half, side, y, loose)
    loose.py = loose.y
    loose.vy = (gravity * loose.flight) / 2
    place(loose)
    car.loose.push(loose)
    return true
  }
  return launchVelocity(car, obstacle, closing, normalAhead, id, alongX, alongZ, falls, chance, half, side, whirl, loose)
}
