import { type Wrecked, isSquare, endsBadly, fast, upOf, square, start } from './wreck.ts'
import { type Cause, type Rest, endings, type Need, type Scene, type Ending, drawEnding } from './endings.ts'
import { type Contact, outcomeOf, kinds, type Kind } from './collision.ts'
import { scramble, detail } from './random.ts'
import { type PartId, loosenOne, drop, squash, foldWheel } from './damage.ts'
import { setRates, toWay, takeOff } from './chassis.ts'

let struck: Contact | undefined

// Whether something on this tick ends the race of this car.
export function judge(car: Wrecked): Cause | undefined {
  const { wreck, harm, flight } = car
  let cause: Cause | undefined
  struck = undefined
  if (car.contactCount !== wreck.contacts) {
    for (const contact of car.contacts) {
      if (contact.serial <= wreck.contacts || contact.tier !== 'wreck') continue
      const found =
        outcomeOf(contact) === 'embed'
          ? 'embed'
          : isSquare(contact)
            ? 'square'
            : harm.steaming && harm.steaming < 1e-5 && flight.stunt !== 'hero'
              ? 'radiator'
              : undefined
      if (!found) continue
      cause = found
      struck = contact
    }
    wreck.contacts = car.contactCount
  }
  if (flight.launches !== wreck.launches) {
    wreck.launches = flight.launches
    if (endsBadly(car)) cause ??= 'stunt'
  }
  if (harm.lame) {
    let lost = 0
    for (const limb of harm.limbs) if (limb.lost) lost++
    if (lost > wreck.lost && car.speed > fast) cause ??= 'lostWheel'
    wreck.lost = lost
  }
  // A planned roll touches the ground upside down on its way. What counts is how it ends.
  const turning = (flight.stunt === 'barrel' || flight.stunt === 'corkscrew') && Math.abs(flight.left) > 0.8
  if (flight.flying && flight.touching && flight.stunt !== 'hero' && !turning && upOf(car) < (flight.asleep ? 0.5 : -0.35))
    cause ??= 'rolled'
  return cause
}

export function restOf(car: Wrecked): Rest | undefined {
  const { flight } = car
  if (flight.flying) return !flight.asleep ? undefined : upOf(car) < -0.45 ? 'roof' : upOf(car) < 0.6 ? 'side' : 'wheels'
  if (car.pinned) return car.pinned > 0.6 ? 'embedded' : undefined
  return car.harm.dead && car.speed < 0.3 ? 'wheels' : undefined
}

const seedOf = ({ crashRng }: Wrecked) => (scramble((crashRng ^ 0x3c6ef372) >>> 0) * 4294967296) >>> 0

export function begin(car: Wrecked, cause: Cause) {
  const { wreck } = car
  wreck.crashes++
  wreck.cause = cause
  wreck.live = true
  wreck.age = 0
  wreck.force = struck?.closing ?? car.speed
  // It comes from the state of the crash generator and takes no number from it, so it never changes what the obstacles do.
  wreck.seed = seedOf(car)
  wreck.obstacle = struck?.obstacle ?? 0
  wreck.x = struck?.x ?? car.point[0]
  wreck.z = struck?.z ?? car.point[1]
  // The blow has already turned the speed of the car. It went where the obstacle was.
  const x = struck ? -struck.faceX : car.vx,
    z = struck ? -struck.faceZ : car.vz,
    pace = Math.hypot(x, z)
  wreck.wayX = pace > 0.3 ? x / pace : Math.cos(car.heading)
  wreck.wayZ = pace > 0.3 ? z / pace : Math.sin(car.heading)
  startAtOnce(car, 'blow')
}

// Seconds after which a car on its wheels drives on, or rolls on with a dead engine.
export const steadies = 1.2

// A quiet scene needs few of them. What burns goes on until it is burnt out.
export const most = 3

export const count = (mask: number) => endings.reduce((sum, { bit }) => sum + (mask & bit ? 1 : 0), 0)

const flaps = (rest?: Rest): readonly PartId[] =>
  rest === 'roof' ? ['doorLeft', 'doorRight'] : rest === 'side' ? ['tailgate'] : ['doorLeft', 'doorRight', 'tailgate']

const last: readonly PartId[] = [
  'frontBumper',
  'rearBumper',
  'exhaust',
  'spoiler',
  'grille',
  'plate',
  'mirrorLeft',
  'mirrorRight',
  'bonnet',
]

function has({ harm, wreck }: Wrecked, need: Need) {
  if (need === 'lamp') return harm.lamps.some(lamp => lamp !== 'broken')
  if (need === 'flap') return flaps(wreck.rest).some(id => harm.parts[id].state === 'fixed')
  return last.some(id => harm.parts[id].state !== 'gone')
}

export const sceneOf = (car: Wrecked): Scene => ({ rest: car.wreck.rest!, cause: car.wreck.cause, has: need => has(car, need) })

export function schedule({ wreck }: Wrecked, { index, bit, wait: [from, to] }: Ending) {
  wreck.coming |= bit
  wreck.ages[index] = -(from + (to - from) * detail(wreck.seed, 71, index))
}

// The first ending of a wreck, or the ones that the lab asks for.
export function drawFirst(car: Wrecked) {
  const { wreck } = car
  wreck.drawn = true
  // A radiator that dies on the way has no crash of its own.
  if (!wreck.seed) wreck.seed = seedOf(car)
  if (wreck.plan)
    for (const ending of endings)
      if (wreck.plan & ending.bit & ~wreck.endings) {
        schedule(car, ending)
        // Asked for by itself, it does not wait for the one that it follows.
        if (ending.only) wreck.ages[ending.index] = -1
      }
  if (wreck.plan) return
  const ending = drawEnding(sceneOf(car), wreck.seed, 0, wreck.endings)
  if (ending) schedule(car, ending)
}

const pick = <T>(list: readonly T[], chance: number) => list[Math.min(list.length - 1, Math.floor(chance * list.length))]

// What an ending does to the car as it begins. The ones without a deed are only shown.
export const deeds: Partial<Record<Ending['id'], (car: Wrecked, chance: (slot: number) => number) => void>> = {
  dropOpen({ harm, wreck }, chance) {
    const shut = flaps(wreck.rest).filter(id => harm.parts[id].state === 'fixed')
    if (!shut.length) return
    wreck.opened = pick(shut, chance(0))
    loosenOne(harm, wreck.opened, chance(1) < 0.5 ? -1 : 1)
  },
  lastPart({ harm, wreck }, chance) {
    const hanging = last.filter(id => harm.parts[id].state === 'loose'),
      left = last.filter(id => harm.parts[id].state !== 'gone')
    if (left.length) drop(harm, pick(hanging.length ? hanging : left, chance(0)))
    wreck.fling = 0.22
  },
  bonnetFire({ harm }) {
    harm.dead = true
  },
  fuelFire({ harm }) {
    harm.dead = true
  },
  rollingFire({ harm }) {
    harm.dead = true
  },
  burntShell({ harm }) {
    harm.dead = true
  },
  // The slide turns into a spin, and no energy comes from nowhere. The lab may start one from a stop.
  roofSpin(car, chance) {
    const { wreck, speed } = car
    wreck.whirl = wreck.plan ? whirl.rate : Math.min(whirl.rate, 0.7 * speed)
    const keep = Math.sqrt(Math.max(0, 1 - 2 * (wreck.whirl / Math.max(speed, 1)) ** 2))
    car.vx *= keep
    car.vz *= keep
    courses.roofSpin!(car, 0, 0, chance)
  },
}

// Whether the blow leaves room for a set piece.
function suits({ harm, gone }: Wrecked, id: Ending['id']) {
  if (id === 'wrapAround')
    return (
      struck !== undefined &&
      Boolean((kinds[struck.kind] as Kind).post) &&
      !struck.aloft &&
      struck.normalAhead > 0.7 &&
      !gone.includes(struck.obstacle) &&
      !harm.limbs.some(({ lost }) => lost)
    )
  if (id === 'teeterOver') return struck !== undefined && !struck.aloft && struck.normalAhead > square.ahead
  return true
}

const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

// Seconds after the blow. The trunk holds, cracks and comes down until the roof stops it, at this many radians.
export const felling = { cracks: 1.3, seconds: 0.85, rests: 1.2 }

// The masonry comes in two lots.
export const falls = [0.55, 1.05] as const

// The fastest that a top turns, in rad/s, the seconds that it does, and the speeds in m/s from which a slide turns into it.
export const whirl = { rate: 8.4, seconds: 4.6, from: 13, to: 7.5 }

// Seconds in which it stands up on its nose and rocks there, and the radians at which it does.
const nose = { up: 0.75, rocks: 1.9, stands: 1.32, back: 2.1 }

const folds = [0, 0.16, 0.3, 0.52] as const,
  foldTime = 0.14,
  bumpers = [0.75, 1.1] as const

const spot = { x: 0, y: 0, z: 0 }

// What a set piece does to the car on every tick, `age` seconds after it began.
export const courses: Partial<Record<Ending['id'], (car: Wrecked, age: number, dt: number, chance: (slot: number) => number) => void>> = {
  wrapAround(car, age, dt, chance) {
    const { wreck, harm, flight } = car,
      down = age - felling.cracks,
      reached = (at: number) => age >= at && age < at + dt
    if (reached(0)) {
      squash(harm, 1.75, 0, 0.4, 0.42, wreck.seed % 997)
      harm.noseCrush = Math.max(harm.noseCrush, 0.34)
      harm.dead = true
      car.vx = car.vz = 0
      if (flight.flying) {
        // No tumble. The tail comes up a little, and falls back.
        Object.assign(flight, { rears: 0, left: 0, toRoll: 0, stunt: undefined, teeter: -1 })
        setRates(car, -1.5, 0, 0)
        car.verticalSpeed = Math.min(car.verticalSpeed, 1.2)
      }
    }
    // It stays where it is. A tail that has come up falls back.
    if (flight.flying) {
      car.vx *= Math.exp(-9 * dt)
      car.vz *= Math.exp(-9 * dt)
    } else if (!car.pinned) car.pinned = dt
    if (down < 0) return
    if (!car.gone.includes(wreck.obstacle)) {
      car.gone.push(wreck.obstacle)
      // Across the car from one side, so that the crown lies beside it and does not cover it.
      const { ax, az } = car.obstacles.get(wreck.obstacle)!
      wreck.fellWay = Math.atan2(car.point[1] - az, car.point[0] - ax) + (chance(2) < 0.5 ? -1 : 1) * (0.86 + 0.14 * chance(3))
    }
    const share = Math.min(1, down / felling.seconds)
    wreck.felled = felling.rests * share ** 2.2
    if (!reached(felling.cracks + felling.seconds)) return
    squash(harm, -0.1, 0.5 * (chance(0) - 0.5), 0.34, 0.5, wreck.seed % 991)
    car.verticalSpeed -= 1.7
    car.pitchRate -= 0.5
    car.rollRate += 0.8 * (chance(1) - 0.5)
  },
  buried(car, age, dt, chance) {
    falls.forEach((at, i) => {
      if (age < at || age >= at + dt) return
      squash(car.harm, i ? 0.55 : 1.35, 0.5 * (chance(i) - 0.5), 0.34, 0.6, (car.wreck.seed + i) % 997)
      car.harm.dead = true
      car.verticalSpeed -= 1.5
      car.pitchRate -= 0.55
    })
  },
  roofSpin(car, age, dt, chance) {
    const { flight } = car,
      left = 1 - age / whirl.seconds
    if (left < 0 || !flight.flying) return
    // It rests on the top of its roof, and slides on a little.
    const { x, z } = toWay(car, 0, 1, 0, spot)
    Object.assign(flight, {
      asleep: false,
      still: 0,
      stunt: undefined,
      left: 0,
      teeter: -1,
      wx: 4 * z,
      wy: (chance(0) < 0.5 ? -1 : 1) * car.wreck.whirl * left ** 1.15,
      wz: -4 * x,
    })
    car.vx *= Math.exp(-5 * dt)
    car.vz *= Math.exp(-5 * dt)
    car.verticalSpeed = Math.min(car.verticalSpeed, 0.3)
  },
  teeterOver(car, age, dt, chance) {
    const { flight, wreck } = car,
      side = chance(0) < 0.5 ? -1 : 1
    if (age < dt) {
      takeOff(car)
      Object.assign(flight, { rears: 0, left: 0, toRoll: 0, stunt: undefined, teeter: -1 })
      car.vx = -nose.back * wreck.wayX
      car.vz = -nose.back * wreck.wayZ
      car.verticalSpeed = 3
    }
    // On the way up its wheels may touch the road again.
    if (age < nose.up) takeOff(car)
    if (!flight.flying) return
    if (age > nose.up + nose.rocks) {
      // Down on its flank it stays there.
      if (Math.abs(car.pitch) < 0.8 && age < nose.up + nose.rocks + 2)
        setRates(car, car.pitchRate, 4.5 * (Math.sign(car.roll) * 1.55 - car.roll), car.yawRate)
      return
    }
    flight.still = 0
    flight.teeter = -1
    const t = age - nose.up,
      slow = Math.exp(-(t > 0 ? 6 : 1.2) * dt)
    car.vx *= slow
    car.vz *= slow
    // Every swing goes a little further, and the last one goes too far.
    const swing = t > 0 ? 0.13 * (0.4 + t / nose.rocks) * Math.sin(5.2 * t) : 0
    if (t < nose.rocks - 0.3) setRates(car, 11 * (-nose.stands * smooth(age / nose.up) + swing - car.pitch), side * swing * 1.5, 0)
    else {
      // Over its corner, about the way that it came.
      const push = side * (0.6 + 5 * (t - nose.rocks + 0.3))
      Object.assign(flight, { wx: push * wreck.wayX, wy: 0, wz: push * wreck.wayZ })
    }
  },
  splay(car, age, dt, chance) {
    const { harm } = car,
      first = Math.floor(4 * chance(0))
    harm.dead = true
    folds.forEach((at, n) => {
      if (age >= at && age < at + foldTime + dt) foldWheel(harm, (first + n * 3) % 4, Math.min(1, (age - at + dt) / foldTime))
    })
    bumpers.forEach((at, n) => {
      if (age < at || age >= at + dt) return
      car.wreck.fling = 0.3
      drop(harm, n ? 'rearBumper' : 'frontBumper')
    })
  },
}

// An ending that does not wait for the wreck to lie still.
export function startAtOnce(car: Wrecked, moment: Ending['begins']) {
  const { wreck } = car
  // A piece of the wall that is on its way down has its own moment.
  if (moment === 'blow' && !wreck.plan && car.loose.some(({ drop, kind }) => drop && kind === 'masonry')) return
  for (const ending of endings) {
    const { bit, begins, causes, chance = 0, index } = ending
    if (begins !== moment || (causes && !causes.includes(wreck.cause!))) continue
    if (wreck.plan ? !(wreck.plan & bit) : detail(wreck.seed, 75, index) >= chance) continue
    if (!suits(car, ending.id)) continue
    // A fire takes the place of the one that the wreck would have drawn. A set piece ends, and then the wreck has its last word.
    wreck.drawn ||= ending.group !== 'set'
    start(car, ending)
    return
  }
}

// Let an ending begin that nobody has drawn, now or in a moment.
export function setOff(car: Wrecked, id: Ending['id'], wait = 0) {
  const { wreck } = car,
    ending = endings.find(one => one.id === id)!
  if (wreck.endings & ending.bit) return
  schedule(car, ending)
  wreck.ages[ending.index] = -wait
  if (!wait) start(car, ending)
}

export const blastOf = ({ blast }: Ending, seed: number, index: number) =>
  blast ? blast[0] + (blast[1] - blast[0]) * detail(seed, 76, index) : Infinity

// Always gone after an explosion, and those of which some hold.
export const blown: readonly PartId[] = ['bonnet', 'tailgate', 'doorLeft', 'doorRight', 'exhaust'],
  shaken: readonly PartId[] = ['frontBumper', 'rearBumper', 'grille', 'mirrorLeft', 'mirrorRight']
