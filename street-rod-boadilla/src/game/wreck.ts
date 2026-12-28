import { type Cause, type Rest, type Ending, endings, drawEnding, endingBit } from './endings.ts'
import { type PartId, type Damaged, blowApart } from './damage.ts'
import { type Pilot, stepPilot, seatPilot } from './pilot.ts'
import { type CrashCombos, stepCrashCombos, createCrashCombos } from './crash-combos.ts'
import { type CrashTouches, stepCrashTouches, createCrashTouches } from './crash-touches.ts'
import { type Contact, kinds, type Kind } from './collision.ts'
import { detail } from './random.ts'
import { takeOff, setRates, setAttitude } from './chassis.ts'
import {
  shaken,
  blown,
  deeds,
  count,
  most,
  sceneOf,
  schedule,
  drawFirst,
  blastOf,
  courses,
  judge,
  begin,
  whirl,
  startAtOnce,
  restOf,
  steadies,
} from './wreck-outcomes.ts'

export type Wreck = {
  crashes: number // how many crashes were judged destructive so far
  cause?: Cause // of the last one
  live: boolean // it still goes on: the car neither rests nor drives again
  age: number // seconds since then, or since the last explosion
  force: number // m/s of the blow, or the speed of a car that is thrown
  seed: number // every detail of what follows is a hash of it
  obstacle: number // what it struck, 0 for nothing
  x: number
  z: number // where
  wayX: number
  wayZ: number // the way the car went, as a unit vector
  rest?: Rest // how the wreck lies, once it does
  rested: number // seconds since then
  endings: number // bits of the ones that have begun
  coming: number // bits of the ones that are on their way
  ages: number[] // seconds since each began, by its index. Below 0 it is still to come
  plan: number // bits to force at the next rest, for the lab and the tests
  drawn: boolean // the first one has been drawn
  wheel: number // the one that goes on turning
  opened?: PartId // what dropped open
  owes?: Ending // a fire or an explosion on the way, which something still has to follow
  fling: number // how hard the parts that come off now are thrown, 1 in a crash
  blasts: number // how often something exploded
  fuse: number // seconds until the next time, 0 when nothing is on its way
  rolled: boolean // it has been settled what happens while it rolls out with a dead engine
  whirled: boolean // and what happens as it slides on its roof
  whirl: number // rad/s at which it began to turn there
  felled: number // radians by which what it struck has come down across it, 0 while it stands
  fellWay: number // the way of its top on the map, in radians
  contacts: number
  launches: number
  lost: number // blows, flights and lost wheels that were judged so far
}

export function createWreck(): Wreck {
  return {
    crashes: 0,
    live: false,
    age: 0,
    force: 0,
    seed: 0,
    obstacle: 0,
    x: 0,
    z: 0,
    wayX: 1,
    wayZ: 0,
    rested: 0,
    endings: 0,
    coming: 0,
    ages: endings.map(() => 0),
    plan: 0,
    drawn: false,
    wheel: 0,
    fling: 1,
    blasts: 0,
    fuse: 0,
    rolled: false,
    whirled: false,
    whirl: 0,
    felled: 0,
    fellWay: 0,
    contacts: 0,
    launches: 0,
    lost: 0,
  }
}

export type Wrecked = Damaged & { wreck: Wreck; pilot: Pilot; crashCombos: CrashCombos; crashTouches: CrashTouches; throttle: number }

// m/s from which a lost wheel ends the race.
export const fast = 15

// How square a blow has to be, as the share of its normal along the car and of its speed along the surface, and how near the middle of the car a post has to stand.
export const square = { ahead: 0.9, along: 0.35, middle: 0.62 }

export const upOf = ({ roll, pitch }: Wrecked) => Math.cos(roll) * Math.cos(pitch)

export function isSquare({ kind, normalAhead, incidence, right, aloft }: Contact) {
  const { solid, post } = kinds[kind] as Kind
  // A young tree snaps, and the car drives on.
  if (!solid || kind === 'youngTree') return false
  return aloft || (Math.abs(normalAhead) > square.ahead && incidence < square.along && (!post || Math.abs(right) < square.middle))
}

// A roll that is planned ends on the wheels when it has only whole turns to do.
export function endsBadly({ flight: { stunt, left } }: Wrecked) {
  // End over end it comes down on its roof first, whatever it does then.
  if (stunt === 'side' || stunt === 'roof' || stunt === 'teeter' || stunt === 'flip') return true
  if (stunt !== 'barrel' && stunt !== 'corkscrew') return false
  const part = (Math.abs(left) / (2 * Math.PI)) % 1
  return part > 0.2 && part < 0.8
}

// The tank goes. The car jumps, sheds its doors, lids and a wheel or two, and comes down burning.
function explode(car: Wrecked) {
  const { wreck, harm, flight } = car,
    n = wreck.blasts++,
    chance = (slot: number) => detail(wreck.seed, 77 + n, slot)
  // The second one has less to throw.
  const force = n ? 0.75 : 1,
    turn = chance(0) < 0.5 ? -1 : 1
  if (car.pinned) {
    car.verticalSpeed += 2.4 * force
    car.pitchRate -= 0.8 * force
  } else {
    if (!flight.flying) takeOff(car)
    Object.assign(flight, { asleep: false, still: 0, stunt: undefined, left: 0, rears: 0, teeter: -1 })
    car.verticalSpeed = Math.max(car.verticalSpeed, 0) + force * (4.7 + 1.1 * chance(1))
    setRates(car, -force * (0.5 + 0.4 * chance(2)), force * turn * (0.5 + 0.7 * chance(3)), force * turn * (0.4 + 0.6 * chance(4)))
    // Off whatever it struck, or anywhere.
    const way = Math.atan2(-wreck.wayZ, -wreck.wayX) + (chance(5) - 0.5) * 1.4
    car.vx += 1.8 * force * Math.cos(way)
    car.vz += 1.8 * force * Math.sin(way)
  }
  const wheels = [0, 1, 2, 3].filter(i => !harm.limbs[i].lost),
    first = Math.floor(chance(6) * wheels.length)
  wreck.fling = 2.4 * force
  blowApart(
    harm,
    n ? shaken : [...blown, ...shaken.filter((_, i) => chance(10 + i) < 0.6)],
    n ? [] : [wheels[first], ...(chance(7) < 0.5 ? [wheels[(first + 2) % wheels.length]] : [])],
  )
  // Nothing quiet goes on after this.
  for (const { bit, group } of endings) if (group === 'quiet') wreck.coming &= ~bit
  wreck.rest = undefined
  wreck.rested = wreck.age = 0
  wreck.live = wreck.drawn = true
}

export function start(car: Wrecked, ending: Ending) {
  const { wreck } = car,
    { id, index, bit, then, group, begins } = ending
  wreck.coming &= ~bit
  wreck.endings |= bit
  deeds[id]?.(car, slot => detail(wreck.seed, 80 + index, slot))
  if (group === 'set' && begins) return
  if (wreck.plan || (group === 'quiet' && count(wreck.endings | wreck.coming) >= most) || detail(wreck.seed, 72, index) >= then) return
  goesOn(car, ending)
}

// What follows an ending. After a fire or an explosion on the way it has to wait until it is clear how the car lies.
function goesOn(car: Wrecked, ending: Ending) {
  const { wreck } = car
  wreck.owes = wreck.rest ? undefined : ending
  if (!wreck.rest) return
  const next = drawEnding(sceneOf(car), wreck.seed, 1 + ending.index, wreck.endings | wreck.coming, ending)
  if (next) schedule(car, next)
}

// rad/s, and how fast it dies away per second and by itself in rad/s².
const coasting = { main: 25, others: 9, fades: 0.28, brakes: 1.6 }

// The wheels of a car on its roof or its side run down. One of them takes its time.
function runDown({ wheels, wreck, harm }: Wrecked, dt: number) {
  const t = wreck.rested
  for (let i = 0; i < wheels.length; i++) {
    if (harm.limbs[i].lost) continue
    const spins = wreck.endings & endings[0].bit && i === wreck.wheel,
      k = spins ? coasting.fades : 1.6,
      from = spins ? coasting.main : coasting.others * (0.6 + 0.5 * detail(wreck.seed, 73, i))
    const rate = (from + coasting.brakes / k) * Math.exp(-k * t) - coasting.brakes / k
    if (rate > 0) wheels[i].spin -= rate * dt
  }
}

// What goes on while the wreck lies there.
function dwell(car: Wrecked, dt: number) {
  const { wreck } = car
  wreck.rested += dt
  if (!wreck.blasts && (wreck.rest === 'roof' || wreck.rest === 'side')) runDown(car, dt)
  if (!wreck.drawn) drawFirst(car)
  if (wreck.owes) goesOn(car, wreck.owes)
}

// Let the endings run their time. What burns goes on while the car is in the air.
function goOn(car: Wrecked, dt: number) {
  const { wreck } = car
  let next = Infinity
  for (const ending of endings) {
    const { index, bit } = ending
    if (!((wreck.endings | wreck.coming) & bit)) continue
    const before = wreck.ages[index],
      blast = blastOf(ending, wreck.seed, index)
    wreck.ages[index] += dt
    if (wreck.coming & bit && wreck.ages[index] >= 0) start(car, ending)
    // An explosion ends them all.
    if (!wreck.blasts && wreck.endings & bit)
      courses[ending.id]?.(car, wreck.ages[index] - dt, dt, slot => detail(wreck.seed, 80 + index, slot))
    if (wreck.ages[index] < blast) next = Math.min(next, blast - wreck.ages[index])
    else if (before < blast) explode(car)
  }
  wreck.fuse = next === Infinity ? 0 : next
}

// The wreck, then the man in it, and then whatever comes of several of these things at once.
export function stepWreck(car: Wrecked, dt: number) {
  goThrough(car, dt)
  stepPilot(car, dt)
  stepCrashCombos(car, dt)
  stepCrashTouches(car, dt)
}

function goThrough(car: Wrecked, dt: number) {
  const { wreck } = car,
    cause = judge(car)
  if (cause && !wreck.live && !wreck.rest) begin(car, cause)
  else if (wreck.live) wreck.age += dt
  if (wreck.endings | wreck.coming) goOn(car, dt)
  if (wreck.rest) return dwell(car, dt)
  if (
    !wreck.whirled &&
    wreck.live &&
    car.flight.flying &&
    car.flight.touching &&
    upOf(car) < -0.8 &&
    car.speed < whirl.from &&
    (wreck.plan || car.speed > whirl.to)
  ) {
    wreck.whirled = true
    startAtOnce(car, 'roof')
  }
  // It has got away from the crash, and its engine has died since.
  if (car.harm.dead && wreck.crashes && !wreck.live && !wreck.rolled && !car.flight.flying && !car.pinned && car.speed > 2) {
    wreck.rolled = true
    startAtOnce(car, 'rolling')
  }
  const rest = restOf(car)
  if (rest) {
    wreck.rest = rest
    wreck.rested = 0
    wreck.live = false
    // The highest wheel that is left turns longest.
    if (rest === 'roof' || rest === 'side') {
      let highest = -Infinity
      car.wheels.forEach(({ right, ahead }, i) => {
        const up =
          Math.sign(right) * Math.sin(car.roll) * 2 + (car.harm.limbs[i].lost ? -9 : 0) + 0.1 * detail(wreck.seed, 74, i) + 0.01 * ahead
        if (up > highest) [highest, wreck.wheel] = [up, i]
      })
    }
  } else if (wreck.live && wreck.age > steadies && !car.flight.flying && !car.pinned) wreck.live = false
}

// A car that the lab has set up again. Nothing that has happened to it counts any more, and its driver is back at the wheel.
export function renewWreck(car: Wrecked) {
  car.wreck = {
    ...createWreck(),
    plan: car.wreck.plan,
    crashes: car.wreck.crashes,
    contacts: car.contactCount,
    launches: car.flight.launches,
    lost: car.harm.limbs.filter(({ lost }) => lost).length,
  }
  seatPilot(car)
  car.crashCombos = createCrashCombos(car)
  car.crashTouches = createCrashTouches(car)
}

// Lay the car down where it stands, for the lab and the tests. `plan` forces its endings.
export function wreckHere(car: Wrecked, rest: Rest, plan = 0) {
  renewWreck(car)
  const { wreck } = car
  if (rest === 'embedded') {
    // The nose goes into the wall in front of it.
    car.point = [car.point[0] + 0.85 * Math.cos(car.heading), car.point[1] + 0.85 * Math.sin(car.heading)]
    car.pinned = 0.5
  } else if (rest === 'wheels') car.harm.dead = true
  else {
    takeOff(car)
    car.flight.y += rest === 'roof' ? 0.75 : 0.6
    // It must not rock on its edge and fall back on its wheels.
    car.flight.teeter = -1
    setAttitude(car, rest === 'roof' ? Math.PI - 0.12 : 1.5)
  }
  Object.assign(car, { speed: 0, forwardSpeed: 0, vx: 0, vz: 0, yawRate: 0 })
  wreck.plan = plan & ~endingBit.blowUp
  begin(car, rest === 'embedded' ? 'embed' : rest === 'wheels' ? 'square' : 'rolled')
  // One that burns as it rolls has to roll.
  if (plan & endingBit.rollingFire && rest === 'wheels')
    Object.assign(car, { speed: 9, forwardSpeed: 9, vx: 9 * Math.cos(car.heading), vz: 9 * Math.sin(car.heading) })
  Object.assign(wreck, { plan, x: car.point[0] + 2 * Math.cos(car.heading), z: car.point[1] + 2 * Math.sin(car.heading) })
}

export { felling, falls, setOff } from './wreck-outcomes.ts'
