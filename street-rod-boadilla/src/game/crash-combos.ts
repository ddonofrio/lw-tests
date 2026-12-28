import { type PartId, squash, drop } from './damage.ts'
import { type Wrecked, setOff } from './wreck.ts'
import { detail } from './random.ts'
import { type Obstacle, knockOver, type Loose, lineOfSight, letFall, outcomeOf } from './collision.ts'
import {
  blastReach,
  upwards,
  rebound,
  loosen,
  decorate,
  reach,
  fall,
  roll,
  rollAway,
  stepWheel,
  lastTap,
  stepEncore,
  throwBack,
  comeBack,
  peel,
  hold,
} from './rolling-wheel.ts'
import { driverBit, driverEvents } from './driver-events.ts'
import { toWay } from './chassis.ts'
import { endingBit, endings } from './endings.ts'
import { kickAt } from './pilot.ts'

// bowling: a bollard that is torn out rolls through the ones behind it. dominoes: a pole or a tree comes down on the next thing, which falls too.
// pinball: the car goes from wall to wall. runaway: a lost wheel overtakes the car and knocks something over.
// encore: the hubcap of a wreck topples what still leans.
// boomerang: a part that a blow tears off goes up and comes down on the roof. christmasTree: the lantern of a lamp stays on the roof of the wreck,
// and it blinks in turns with the lamps of the car while the horn blares. convertible: the roof stays behind on the road.
// chainReaction: an explosion throws and fells what is next to it. lastStraw: the kick of the driver is too much for the wreck.
// softLanding: a hedge catches the driver. buriedTwice: once the wall lies on the nose, a last piece of it falls on the tail.
export type CrashComboId =
  | 'bowling'
  | 'dominoes'
  | 'pinball'
  | 'runaway'
  | 'encore'
  | 'boomerang'
  | 'christmasTree'
  | 'convertible'
  | 'chainReaction'
  | 'lastStraw'
  | 'softLanding'
  | 'buriedTwice'

export type CrashCombo = {
  id: CrashComboId
  index: number
  bit: number // fixed for good
  chance: number // how often it happens when everything for it is there
}

const combo = (index: number, id: CrashComboId, chance: number): CrashCombo => ({ id, index, bit: 1 << index, chance })

export const crashCombos: readonly CrashCombo[] = [
  combo(0, 'bowling', 0.8),
  combo(1, 'dominoes', 0.85),
  combo(2, 'pinball', 1),
  combo(3, 'runaway', 0.65),
  combo(4, 'encore', 0.8),
  combo(5, 'boomerang', 0.4),
  combo(6, 'christmasTree', 0.75),
  combo(7, 'convertible', 0.55),
  combo(8, 'chainReaction', 1),
  combo(9, 'lastStraw', 0.45),
  combo(10, 'softLanding', 0.85),
  combo(11, 'buriedTwice', 0.6),
]

export const crashComboBit = Object.fromEntries(crashCombos.map(({ id, bit }) => [id, bit])) as Record<CrashComboId, number>

export const comboAt = Object.fromEntries(crashCombos.map(({ id, index }) => [id, index])) as Record<CrashComboId, number>

// A wheel that has left the car and goes its own way.
export type Runaway = {
  index: number // which one, -1 for none
  target: number // what it is on its way to, 0 once it has struck it
  x: number
  y: number
  z: number // its middle
  vx: number
  vy: number
  vz: number
  way: number // the heading in which it rolls
  tilt: number // radians by which it has fallen over
  turned: number // radians that it has rolled
  resting: boolean
}

export type CrashCombos = {
  begun: number // bits
  ages: number[] // seconds since each began, by its index
  plan: number // bits to force, for the lab and the tests
  seen: number // contacts looked at
  rebounds: number // off walls, within a few seconds of each other
  sinceWall: number
  wallX: number
  wallZ: number // the way out of the last one
  ball: number // the bollard that rolls through others, 0 for none
  pace: number // m/s at which it does
  lost: number // bits of the wheels that have been looked at
  wheel: Runaway
  endings: number // bits of the ones that have been looked at
  goal: number // what the hubcap rolls to, 0 for nothing
  parts: number // how many parts of the car had gone
  flyer?: PartId // the one that comes back down on the roof
  slid: number // seconds that it has slid on its roof without glass
  blasts: number // explosions that were looked at
  stripped: number
  darkened: number // the tree and the lamp next to one, 0 for none
  acts: number // of the driver, that were looked at
  nest?: { x: number; z: number; top: number } // where a hedge catches him, and how high it is there
  lantern: number // the one that waits for the wreck to stand still, 0 for none
  second: number // the piece that is to fall on the tail, 0 for none
}

export function createCrashCombos(car?: {
  crashCombos?: CrashCombos
  wreck?: { blasts: number }
  pilot?: { count: number }
  contactCount: number
  harm: { limbs: { lost: boolean }[] }
}): CrashCombos {
  return {
    begun: 0,
    ages: crashCombos.map(() => 0),
    plan: car?.crashCombos?.plan ?? 0,
    seen: car?.contactCount ?? 0,
    rebounds: 0,
    sinceWall: Infinity,
    wallX: 0,
    wallZ: 0,
    ball: 0,
    pace: 0,
    lost: car?.harm.limbs.reduce((mask, { lost }, i) => mask | (lost ? 1 << i : 0), 0) ?? 0,
    wheel: { index: -1, target: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, way: 0, tilt: 0, turned: 0, resting: false },
    endings: 0,
    goal: 0,
    parts: 0,
    slid: 0,
    blasts: car?.wreck?.blasts ?? 0,
    stripped: 0,
    darkened: 0,
    acts: car?.pilot?.count ?? 0,
    second: 0,
    lantern: 0,
  }
}

// Whether the numbers of this crash give it one, now that everything for it is there.
export function comes({ crashCombos: { plan } }: Wrecked, id: CrashComboId, seed: number) {
  const { index, bit, chance } = crashCombos[comboAt[id]]
  return plan ? (plan & bit) !== 0 : detail(seed, 200 + index, 0) < chance
}

export function begin({ crashCombos: combos }: Wrecked, id: CrashComboId) {
  if (combos.begun & crashComboBit[id]) return
  combos.begun |= crashComboBit[id]
  combos.ages[comboAt[id]] = 0
}

const nearby: Obstacle[] = []

const light = (kind: Obstacle['kind']) => kind === 'bollard' || kind === 'sign'

// What another thing can knock over. Only something heavy brings a lamp or a young tree down, and a map may have bollards as high as a house.
export const falls = ({ gone }: Wrecked, { id, kind, top, bottom }: Obstacle, heavy: boolean) =>
  (light(kind) ? kind === 'sign' || top - bottom < 1.3 : heavy && (kind === 'lamppost' || kind === 'tallLamp' || kind === 'youngTree')) &&
  !gone.includes(id)

// The nearest thing that can fall, from `least` to `most` metres from a place and at most `cone` radians off a way.
export function next(car: Wrecked, x: number, z: number, way: number, cone: number, least: number, most: number, heavy: boolean, not = 0) {
  let best: Obstacle | undefined,
    nearest = most
  nearby.length = 0
  car.obstacles.near(x, z, most, nearby)
  for (const obstacle of nearby) {
    const dx = obstacle.ax - x,
      dz = obstacle.az - z,
      far = Math.hypot(dx, dz),
      off = Math.atan2(dz, dx) - way
    if (obstacle.id === not || far < least || far >= nearest || Math.cos(off) < Math.cos(cone) || !falls(car, obstacle, heavy)) continue
    nearest = far
    best = obstacle
  }
  return best
}

// Knock one over and let it fall on the next in line, if there is one.
export function topple(car: Wrecked, target: Obstacle, way: number, pace: number, order: number) {
  const { ax, az, top, kind } = target,
    bent = car.leaning.find(({ id }) => id === target.id),
    tall = kind !== 'bollard'
  const heading = bent?.heading ?? way,
    then = tall ? next(car, ax, az, heading, bent ? 0.12 : 1.1, 0.5, top + 0.3, kind !== 'sign', target.id) : undefined
  const towards = then ? Math.atan2(then.az - az, then.ax - ax) : heading,
    body = knockOver(car, target, Math.cos(towards), Math.sin(towards), pace)
  if (!body) return
  body.order = order
  body.judged = true
  body.aim = then?.id
}

// m between the pins of a row, and to the first one.
export const row = { far: 2.7, first: 12, cone: 0.85, least: 9 }

// A bollard that has just come out finds others in a line ahead of it, and stays low.
function bowl(car: Wrecked, body: Loose, seed: number) {
  const pace = Math.hypot(body.vx, body.vz),
    way = Math.atan2(body.vz, body.vx)
  if (pace < row.least || body.flight) return
  const first = next(car, body.x, body.z, way, row.cone, 0.6, row.first, false)
  if (!first || first.kind !== 'bollard') return
  const line = Math.atan2(first.az - body.z, first.ax - body.x),
    second = next(car, first.ax, first.az, line, 0.6, 0.8, row.far, false, first.id)
  if (!second || !comes(car, 'bowling', seed)) return
  body.aim = first.id
  body.vy = Math.min(body.vy, 1.7)
  car.crashCombos.ball = body.id
  car.crashCombos.pace = Math.min(18, pace)
}

// Everything loose goes outwards, what leans goes over, the nearest tree is stripped and the nearest lamp goes out.
function shove(car: Wrecked) {
  const {
      point: [x, z],
      crashCombos: combos,
      wreck: { seed },
      loose,
      leaning,
      obstacles,
    } = car,
    near = (one: { x: number; z: number }) => Math.hypot(one.x - x, one.z - z) < blastReach
  const thrown = loose.filter(body => near(body) && !body.perch && !(body.rod && !body.resting) && body.age >= 0)
  const bent = leaning.map(({ id }) => obstacles.get(id)!).filter(one => one && near({ x: one.ax, z: one.az }) && falls(car, one, true))
  if ((!thrown.length && !bent.length) || !comes(car, 'chainReaction', seed)) return
  thrown.forEach((body, i) => {
    const dx = body.x - x,
      dz = body.z - z,
      far = Math.hypot(dx, dz) || 1,
      push = (body.rod ? 5 : 8.5) * (1 - (0.6 * far) / blastReach) * (0.8 + 0.4 * detail(seed, 210, i))
    Object.assign(body, {
      vx: (push * dx) / far,
      vz: (push * dz) / far,
      vy: (body.rod ? 2.6 : 4.2) + 1.6 * detail(seed, 211, i),
      spin: body.rod ? 1.1 : 9,
      resting: false,
      rolling: false,
      ghost: 0.5,
      flight: 0,
    })
    if (body.rod) Object.assign(body.rod, { twirl: detail(seed, 212, i) < 0.5 ? -3 : 3, wait: 0.3 })
  })
  for (const one of bent) topple(car, one, Math.atan2(one.az - z, one.ax - x), 9, 1)
  let tree = 11,
    lamp = 14
  nearby.length = 0
  obstacles.near(x, z, 14, nearby)
  for (const { id, kind, ax, az } of nearby) {
    const far = Math.hypot(ax - x, az - z),
      leafy = kind === 'tree' || kind === 'youngTree'
    if (leafy && far < tree) [tree, combos.stripped] = [far, id]
    else if ((kind === 'lamppost' || kind === 'tallLamp') && far < lamp && !car.gone.includes(id)) [lamp, combos.darkened] = [far, id]
  }
  begin(car, 'chainReaction')
}

const thrownOut = driverBit.throwAhead | driverBit.throwSide,
  kick = driverEvents.findIndex(({ id }) => id === 'kick')

// A hedge in the way of the driver who flies out, 5 to 13 m from the car.
function catchHim(car: Wrecked) {
  const {
      pilot,
      wreck,
      point: [x, z],
      crashCombos: combos,
      obstacles,
    } = car,
    side = pilot.begun & driverBit.throwSide
  const { x: rightX, z: rightZ } = toWay(car, pilot.side, 0, 0, upwards),
    way = side ? Math.atan2(rightZ, rightX) : Math.atan2(wreck.wayZ, wreck.wayX)
  let best = 13
  nearby.length = 0
  obstacles.near(x, z, 14, nearby)
  for (const { kind, ax, az, bx, bz, top } of nearby)
    if (kind === 'hedge')
      for (let i = 0; i <= 8; i++) {
        const hx = ax + ((bx - ax) * i) / 8,
          hz = az + ((bz - az) * i) / 8,
          far = Math.hypot(hx - x, hz - z)
        if (far < 5 || far >= best || Math.cos(Math.atan2(hz - z, hx - x) - way) < 0.8) continue
        best = far
        combos.nest = { x: hx, z: hz, top }
      }
  if (!combos.nest) return
  if (
    !comes(car, 'softLanding', pilot.seed) ||
    lineOfSight(obstacles, 0)(x, car.bodyY + 2.2, z, combos.nest.x, car.bodyY + 1.2, combos.nest.z) < 1
  )
    combos.nest = undefined
  else begin(car, 'softLanding')
}

// The car was only waiting for somebody to touch it.
function giveIn(car: Wrecked) {
  const { pilot, wreck, harm } = car
  if (
    wreck.rest !== 'wheels' ||
    harm.limbs.some(({ lost }) => lost) ||
    wreck.blasts ||
    wreck.endings & endingBit.splay ||
    !comes(car, 'lastStraw', pilot.seed)
  )
    return
  begin(car, 'lastStraw')
  if (detail(pilot.seed, 213, 0) < 0.28) setOff(car, 'lateBlast', 0.35)
  else setOff(car, 'splay')
}

// Seconds after the wall began to come down.
const again = 1.7

function fallAgain(car: Wrecked, dt: number) {
  const { wreck, crashCombos: combos, point, heading } = car,
    buried = endings.find(({ id }) => id === 'buried')!,
    age = wreck.endings & buried.bit ? wreck.ages[buried.index] : 0
  if (!age || age < again || age >= again + dt || combos.second || wreck.blasts) return
  const wall = car.obstacles.get(wreck.obstacle)
  if (!wall || (wall.eaves ?? 0) < 2.6 || !comes(car, 'buriedTwice', wreck.seed)) return
  combos.second = -900000 - car.contactCount
  const half = 0.85,
    long = Math.hypot(wall.bx - wall.ax, wall.bz - wall.az) || 1,
    arm = 0.6 / long,
    ahead = 1.1
  letFall(
    car,
    'masonry',
    combos.second,
    {
      half,
      radius: 0.24,
      x: point[0] + ahead * Math.cos(heading),
      y: wall.base + Math.min(wall.eaves! - 0.1, 6),
      z: point[1] + ahead * Math.sin(heading),
      acrossX: arm * (wall.bx - wall.ax),
      acrossZ: arm * (wall.bz - wall.az),
    },
    { wait: 0.5, aimAhead: -1.6, aimRight: 0.3 * (detail(wreck.seed, 214, 0) - 0.5), spin: 1.6 },
  )
}

function hitTail(car: Wrecked) {
  begin(car, 'buriedTwice')
  squash(car.harm, -1.55, 0, 0.36, 0.6, car.wreck.seed % 983)
  car.verticalSpeed -= 1.4
  car.pitchRate += 0.6
  car.wreck.fling = 0.35
  for (const id of ['tailgate', 'rearBumper'] as const) if (car.harm.parts[id].state !== 'gone') drop(car.harm, id)
}

export function stepCrashCombos(car: Wrecked, dt: number) {
  const { crashCombos: combos } = car
  if (combos.begun) for (let i = 0; i < combos.ages.length; i++) if (combos.begun & (1 << i)) combos.ages[i] += dt
  combos.sinceWall += dt
  if (car.contactCount !== combos.seen) {
    for (const contact of car.contacts) {
      if (contact.serial <= combos.seen) continue
      rebound(car, contact)
      if (outcomeOf(contact) === 'drop') loosen(car, contact)
      if (contact.kind === 'lantern' && contact.zone === 'roof') decorate(car, contact)
      if (combos.second && contact.obstacle === combos.second && contact.zone === 'roof') hitTail(car)
    }
    combos.seen = car.contactCount
  }
  for (const body of car.loose) {
    if (!body.judged) {
      body.judged = true
      const seed = car.contacts[car.contacts.length - 1]?.seed ?? 1
      if (body.rod) reach(car, body, seed)
      else if (body.kind === 'looseBollard') bowl(car, body, seed)
    }
    if (body.rod) {
      if (body.aim || body.met) fall(car, body)
    } else if (body.aim) roll(car, body)
    body.met = 0
  }
  if (car.harm.lame)
    car.harm.limbs.forEach(({ lost }, i) => {
      if (!lost || combos.lost & (1 << i)) return
      combos.lost |= 1 << i
      rollAway(car, i, car.contacts[car.contacts.length - 1]?.seed ?? car.wreck.seed)
    })
  return followWheel(car, dt, combos)
}

function followWheel(car: Wrecked, dt: number, combos: CrashCombos) {
  if (combos.wheel.index >= 0 && !combos.wheel.resting) stepWheel(car, combos.wheel, dt)
  if (car.wreck.endings !== combos.endings) {
    if (car.wreck.endings & ~combos.endings & endingBit.hubcap) lastTap(car)
    combos.endings = car.wreck.endings
  }
  if (combos.goal) stepEncore(car, dt)
  const { wreck, pilot } = car
  if (car.contactCount) {
    throwBack(car, car.contacts[car.contacts.length - 1].seed)
    if (combos.flyer) comeBack(car, dt)
  }
  if (car.flight.flying) peel(car, dt)
  if (!wreck.crashes) return
  if (combos.lantern) hold(car, dt)
  if (wreck.blasts !== combos.blasts) {
    combos.blasts = wreck.blasts
    shove(car)
  }
  fallAgain(car, dt)
  if (pilot.count !== combos.acts) {
    combos.acts = pilot.count
    if (pilot.event >= 0 && driverEvents[pilot.event].bit & thrownOut) catchHim(car)
  }
  if (pilot.event === kick && pilot.age >= kickAt && pilot.age - dt < kickAt) giveIn(car)
}

export { encore, jingle, boomerang } from './rolling-wheel.ts'
