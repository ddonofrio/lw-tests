import { type Body, type Probe, setVelocity, clamp, crashTier, type Contact, radians, floorAt, zoneAt } from './collision-contact.ts'
import type { Obstacle, Loose } from './obstacles.ts'
import { carPhysics } from './car-physics.ts'
import { type Kind, kinds, type OutcomeId, gyration, friction, fastestTurn, separate, type CrashTier } from './collision-kinds.ts'
import {
  laid,
  foldCorner,
  spread,
  gave,
  bounceOf,
  feltShare,
  cornering,
  goesOn,
  outcomeOf,
  breach,
  chunk,
  hurdle,
  topple,
  toss,
  throwUp,
  launching,
  dazed,
  recordContact,
} from './impact-response.ts'
import { fell, uproot, crumble, loseHead, shed } from './collision-debris.ts'
import { shake } from './suspension.ts'
import { detail } from './random.ts'

// m/s, m/s and seconds
export function strike(car: Body, obstacle: Obstacle | Loose, at: Probe) {
  const mass = carPhysics[car.model ?? 'hatch'].collisionMass
  const kind: Kind = kinds[obstacle.kind]
  laid.from = laid.to = NaN
  if (kind.post) foldCorner(at, kind.glance)
  else if (kind.solid) spread(car, obstacle, at)
  const { ahead, right, normalAhead, normalRight } = at
  const cos = Math.cos(car.heading),
    sin = Math.sin(car.heading)
  // From the obstacle to the car.
  const nx = normalRight * sin - normalAhead * cos,
    nz = -normalAhead * sin - normalRight * cos
  const rx = ahead * cos - right * sin,
    rz = ahead * sin + right * cos
  const moving = 'spin' in obstacle ? obstacle : undefined
  const vx = car.vx - car.yawRate * rz - (moving?.vx ?? 0),
    vz = car.vz + car.yawRate * rx - (moving?.vz ?? 0)
  const normal = vx * nx + vz * nz,
    closing = Math.max(0, -normal)
  const slideX = vx - normal * nx,
    slideZ = vz - normal * nz,
    sliding = Math.hypot(slideX, slideZ)
  const { tier, again, since } = classifyImpact(car, obstacle, kind, nx, nz, moving, closing, sliding)
  const contactPoint = { ahead, right, normalAhead, normalRight, rx, rz, nx, nz, cos, sin }
  const contact = groundContact({ ...contactPoint, again, car, obstacle, closing, sliding, since, slideX, slideZ, tier })
  const done = recordSlide(obstacle, kind, ahead, normalAhead, normalRight, again, contact)
  const before = car.speed
  const lever = rx * nz - rz * nx
  const { gives, impulse, rub } = transferImpulse(car, mass, kind, moving, closing, sliding, again, done, lever)
  setVelocity(car, car.vx + (impulse * nx) / mass - rub * slideX, car.vz + (impulse * nz) / mass - rub * slideZ, before, -normalAhead)
  initialImpact(car, mass, kind, moving, closing, again, contact, gives, impulse)
  breakWall(car, obstacle, kind, again, contact, done, gives)
  if (gives) fell(car, obstacle, contact, done, -nx, -nz) || uproot(car, obstacle, contact, done, -nx, -nz, slideX, slideZ)
  else if (done === 'lean') {
    leaningPost(car, obstacle, kind, nx, nz, closing)
  } else if (moving) {
    knock(car, moving, impulse / kind.mass, -nx, -nz, right, normalRight, closing, contact.seed)
  }
}

function transferImpulse(
  car: Body,
  mass: number,
  kind: Kind,
  moving: Loose | undefined,
  closing: number,
  sliding: number,
  again: boolean,
  done: OutcomeId,
  lever: number,
) {
  const gives = gave(done)
  // A gentle push does not bounce, or a car at rest against a stone would tremble.
  const bounce = closing > 0.6 && !gives ? bounceOf(kind, closing, sliding) : 0
  const loose = gives ? 1 / (kind.torn ?? kind.mass) : moving ? 1 / kind.mass : 0
  const felt = gives ? feltShare(closing) : 1
  const twist = kind.solid && !kind.post && !again ? cornering : 1
  const impulse = (felt * (1 + bounce) * closing) / (1 / mass + (twist * lever ** 2) / (mass * gyration) + loose)
  const rub = sliding > 0 ? Math.min(((kind.friction ?? friction) * impulse) / mass, sliding) / sliding : 0
  // The tyres catch the car within a tenth of a second, so the kick has to be sharp to show.
  const kick = gives ? 2.6 : twist
  car.yawRate = clamp(car.yawRate + (kick * impulse * lever) / (mass * gyration), -fastestTurn, fastestTurn)
  return { gives, impulse, rub }
}

function classifyImpact(
  car: Body,
  obstacle: Obstacle | Loose,
  kind: Kind,
  nx: number,
  nz: number,
  moving: Loose | undefined,
  closing: number,
  sliding: number,
) {
  // Whatever leans on something thin long enough pushes it over.
  const last = car.contacts[car.contacts.length - 1],
    pushed =
      kind.yields !== undefined && last?.obstacle === obstacle.id && car.touchAge < separate && last.pressed - last.closing > kind.yields
  const tier = pushed ? 'scrape' : crashTier(closing, sliding)
  if (pushed) car.crashPlan = (kind.outcomes.find(({ id }) => id === 'fold') ?? kind.outcomes.find(({ id }) => id === 'tear'))!.bit
  const again = !pushed && car.touching === obstacle.run && !moving && goesOn(car, tier, nx, nz),
    since = car.touchAge
  car.touching = obstacle.run
  car.touchAge = 0
  return { tier, again, since }
}

function extendContact(
  car: Body,
  obstacle: Obstacle | Loose,
  ahead: number,
  right: number,
  rx: number,
  rz: number,
  closing: number,
  sliding: number,
  since: number,
) {
  const contact = car.contacts[car.contacts.length - 1]
  contact.toAhead = ahead
  contact.toRight = right
  contact.sliding = sliding
  contact.against = obstacle.id
  contact.x = car.point[0] + rx
  contact.z = car.point[1] + rz
  contact.rubbed += sliding * Math.min(since, 0.1)
  contact.pressed += closing
  return contact
}

function recordSlide(
  obstacle: Obstacle | Loose,
  kind: Kind,
  ahead: number,
  normalAhead: number,
  normalRight: number,
  again: boolean,
  contact: Contact,
) {
  if (kind.solid && Math.abs(normalRight) > 0.7) {
    contact.spanFrom = Math.min(contact.spanFrom, ahead, laid.from || ahead)
    contact.spanTo = Math.max(contact.spanTo, ahead, laid.to || ahead)
  }
  // Only a car that goes in straight gets stuck.
  if (!again && outcomeOf(contact) === 'embed' && (normalAhead < 0.9 || contact.incidence > 0.3 || obstacle.top < 1.2))
    contact.outcome = breach
  if (!again && outcomeOf(contact) === 'vault' && (normalAhead < 0.9 || contact.incidence > 0.3)) contact.outcome = chunk
  const done = again ? 'hold' : outcomeOf(contact)
  return done
}

function breakWall(car: Body, obstacle: Obstacle | Loose, kind: Kind, again: boolean, contact: Contact, done: OutcomeId, gives: boolean) {
  if (done === 'cornice') crumble(car, obstacle, contact)
  if (done === 'embed') {
    setVelocity(car, 0, 0, 0, 0)
    car.yawRate = car.stun = 0
    car.pinned = 1e-6
  } else if (done === 'vault') hurdle(contact, obstacle)
  else if (kind.solid && !again && !gives) topple(contact)
  if (done === 'drop') loseHead(car, obstacle, contact)
  if (done === 'break' || done === 'limb') shed(car, obstacle, contact, done === 'limb')
}

function leaningPost(car: Body, obstacle: Obstacle | Loose, kind: Kind, nx: number, nz: number, closing: number) {
  const bent = car.leaning.find(({ id }) => id === obstacle.id)
  const { from, to } = kind.outcomes.find(({ id }) => id === 'lean')!,
    [least, most] = kind.bends ?? [8, 25]
  const angle = (least + (most - least) * clamp((closing * 3.6 - from) / (to - from))) * radians,
    heading = Math.atan2(-nz, -nx)
  if (bent) Object.assign(bent, { heading, angle: Math.min(most * radians, bent.angle * 0.5 + angle) })
  else car.leaning.push({ id: obstacle.id, angle, heading })
}

function initialImpact(
  car: Body,
  mass: number,
  kind: Kind,
  moving: Loose | undefined,
  closing: number,
  again: boolean,
  contact: Contact,
  gives: boolean,
  impulse: number,
) {
  if (!again && closing > 0.25) {
    const before = toss.up
    if (gives || moving) throwUp(car, contact, kind.lift)
    // What throws the car up does not make it dive.
    shake(car, contact, (moving ? 0.4 : gives ? (kind.jolt ?? 1) : 1) * clamp(1 - (toss.up - before) / launching))
    // The tyres lose their hold for a moment.
    if (closing > 1) car.grip = Math.min(car.grip, 1 - 0.75 * Math.min(1, impulse / mass / 8))
    if (kind.solid && !gives) car.stun = Math.max(car.stun, dazed.longest * clamp((closing - dazed.from) / (dazed.full - dazed.from)))
  }
}

// Knock a loose one along, a little up and out of the way of the car. `alongX` and `alongZ` point out of the car.
export function knock(
  { heading }: Body,
  body: Loose,
  push: number,
  alongX: number,
  alongZ: number,
  right: number,
  normalRight: number,
  closing: number,
  seed: number,
) {
  const side = Math.abs(right) > 0.1 ? Math.sign(right) : detail(seed, 0, 0) < 0.5 ? -1 : 1
  const wide = Math.abs(normalRight) < 0.7 ? side * Math.min(2.2, 0.5 + 0.12 * closing) : 0
  body.vx += alongX * push - wide * Math.sin(heading)
  body.vz += alongZ * push + wide * Math.cos(heading)
  if (body.rod) {
    // It slides along the ground and turns.
    body.rod.twirl += side * (0.8 + 0.08 * closing)
    body.ghost = 0.25
    body.resting = false
    return
  }
  body.vy = Math.max(body.vy, Math.min(4, 0.1 * closing))
  body.spin = 3 + 0.4 * closing
  body.ghost = 0.25
  body.age = body.flight = 0
  body.resting = body.rolling = false
}

// An obstacle that this very tick has torn out or knocked away.
export function struckOut(car: Body, obstacle: Obstacle) {
  return 'spin' in obstacle ? (obstacle as Loose).ghost > 0 : car.gone.length > 0 && car.gone.includes(obstacle.id)
}

type GroundContactInput = {
  again: boolean
  car: Body
  obstacle: Obstacle | Loose
  ahead: number
  right: number
  rx: number
  rz: number
  closing: number
  sliding: number
  since: number
  slideX: number
  cos: number
  slideZ: number
  sin: number
  normalAhead: number
  normalRight: number
  tier: CrashTier
  nx: number
  nz: number
}

function groundContact(inputData: GroundContactInput) {
  const { again, car, obstacle, ahead, right, rx, rz, closing, sliding, since, slideX } = inputData
  const { cos, slideZ, sin, normalAhead, normalRight, tier, nx, nz } = inputData

  let contact: Contact
  if (again) {
    contact = extendContact(car, obstacle, ahead, right, rx, rz, closing, sliding, since)
  } else {
    const lift = obstacle.base - floorAt(car, ahead, right),
      top = lift + obstacle.top
    // The obstacle passes the car in the opposite direction to the car's own.
    const pace = sliding || 1
    contact = recordContact(car, obstacle, {
      ahead,
      right,
      up: clamp(top - 0.1, 0.25, 0.6),
      zone: zoneAt(ahead, right),
      bottom: lift + obstacle.bottom,
      top,
      closing,
      sliding,
      slideAhead: -(slideX * cos + slideZ * sin) / pace,
      slideRight: -(slideZ * cos - slideX * sin) / pace,
      slideUp: 0,
      normalAhead,
      normalRight,
      normalUp: 0,
      aloft: false,
      tier,
      faceX: nx,
      faceZ: nz,
      x: car.point[0] + rx,
      z: car.point[1] + rz,
    })
  }

  return contact
}
