import type { Vehicle } from './chassis.ts'
import { type CrashState, type Contact, kinds, type Kind, gave, outcomeOf, zoneAt } from './collision.ts'
import {
  troubles,
  folded,
  steerOff,
  type Blow,
  loosen,
  crackPane,
  burstPane,
  tierOf,
  dentFrom,
  dentFromFall,
  drop,
} from './damage-panels.ts'
import { type HarmId, harmOutcomes, harmGroups, drawHarm } from './damage-outcomes.ts'
import { detail } from './random.ts'

// Bodywork pushed in, in the space of the model: x to the right, y up from the road and the nose along -z.
export type Dent = {
  x: number
  y: number
  z: number // where it was struck
  inX: number
  inY: number
  inZ: number // unit vector into the car
  depth: number // metres at its middle
  wide: number
  tall: number // half its width and half its height
  seed: number
}

// Whole, with a crack, dark, or out of its place and hanging on its wire.
export type LampState = 'whole' | 'cracked' | 'broken' | 'hanging'

export const lamps = ['headLeft', 'headRight', 'tailLeft', 'tailRight'] as const

export const panes = ['windscreen', 'rearWindow', 'leftFront', 'leftRear', 'rightFront', 'rightRear'] as const

export type Pane = {
  crack: number // 0 whole, 1 cracked all over
  burst: boolean
  fuse: number // seconds until it bursts, 0 when nothing is on its way
  ahead: number
  right: number
  up: number // where on the car the cracks start
}

// What can come off the car. A loose part still hangs by one end.
export const parts = [
  'frontBumper',
  'rearBumper',
  'bonnet',
  'tailgate',
  'spoiler',
  'doorLeft',
  'doorRight',
  'mirrorLeft',
  'mirrorRight',
  'grille',
  'plate',
  'exhaust',
] as const

export type PartId = (typeof parts)[number]

export type PartState = 'fixed' | 'loose' | 'gone'

export type Part = {
  secured?: boolean // A permanent fitting stays attached through impacts.
  state: PartState
  side: -1 | 1 // the end that came loose, 1 the right one
  hold: number // seconds at speed until it lets go
}

// What a blow did to one wheel, and what the ground model makes of it. Whole, it changes no number.
export type Limb = {
  jam: number // seconds on the move until the tyre has worn itself free of the wing, 0 when nothing touches it
  cuts: boolean // the wing goes through the tyre in the end
  flat: boolean
  rim: boolean // the tyre has gone to shreds
  left: number // metres that a flat tyre still lasts
  bent: number // radians that it leans, positive to the right
  lost: boolean
  hold: number // its share of the grip
  drag: number // m/s² that it takes from a slow car. At 90 km/h it is twice as much
  drop: number // metres that its corner sinks
}

export type Harm = {
  outcomes: number // bits of every outcome so far
  plan: number // bits to force on the next blow, for the lab and the tests
  lamps: LampState[]
  panes: Pane[]
  pending: boolean // some pane has a fuse
  parts: Record<PartId, Part>
  hanging: number // how many parts are loose
  limbs: Limb[] // front left, front right, rear left, rear right
  lame: boolean // something of the wheels or the steering is wrong
  toe: number // the same, from the wheels that are bent
  bias: number // share of the lock by which the steering is off, positive to the right
  push: number // share of the pull of the engine that still reaches the road
  crab: number // radians by which the car goes askew
  steaming: number // seconds since the radiator burst, 0 while it is whole
  life: number // seconds that the engine still runs without it
  dead: boolean // the engine has stopped for the rest of the run
  dents: Dent[] // the last ones, oldest first
  dentCount: number // of the whole run
  noseCrush: number
  tailCrush: number // metres by which each end is shorter
  roofLeft: number
  roofRight: number // metres by which each side of the roof is lower
  contacts: number
  slams: number // blows of the drive that it has taken so far
}

export function createHarm(): Harm {
  return {
    outcomes: 0,
    plan: 0,
    lamps: lamps.map(() => 'whole'),
    panes: panes.map(() => ({ crack: 0, burst: false, fuse: 0, ahead: 0, right: 0, up: 0 })),
    pending: false,
    parts: Object.fromEntries(parts.map(id => [id, { state: 'fixed', side: 1, hold: 0 }])) as Record<PartId, Part>,
    hanging: 0,
    limbs: [0, 1, 2, 3].map(() => ({
      jam: 0,
      cuts: false,
      flat: false,
      rim: false,
      left: 0,
      bent: 0,
      lost: false,
      hold: 1,
      drag: 0,
      drop: 0,
    })),
    lame: false,
    toe: 0,
    bias: 0,
    push: 1,
    crab: 0,
    steaming: 0,
    life: 0,
    dead: false,
    dents: [],
    dentCount: 0,
    noseCrush: 0,
    tailCrush: 0,
    roofLeft: 0,
    roofRight: 0,
    contacts: 0,
    slams: 0,
  }
}

export type Damaged = Vehicle & CrashState & { harm: Harm }

const longestList = 64

// Metres. The nose never reaches the wheels, and the roof never reaches the seats.
export const limits = { crush: 0.34, roof: 0.13, dent: 0.46 }

export const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))

// How hard the bodywork feels a contact, in km/h against something that does not move. What gives way hurts less than what holds.
export function biteOf(contact: Contact) {
  const { heft = 1, torn } = kinds[contact.kind] as Kind
  return contact.closing * 3.6 * heft * (torn && gave(outcomeOf(contact)) ? 0.8 : 1)
}

// A fall on the road counts for more than its few m/s, because the whole car comes down on one corner.
export const slamBite = (slam: number) => slam * 3.6 * 2.4

// Metres of a dent, and half its width, for a blow in km/h. A scrape only scratches.
export const dentDepth = (bite: number) => (bite < 20 ? 0 : Math.min(limits.dent, 0.06 + 0.0036 * (bite - 20)))

export const dentWidth = (bite: number) => Math.min(0.9, 0.34 + 0.0044 * (bite - 20))

export function press(harm: Harm, dent: Dent) {
  harm.dents.push(dent)
  if (harm.dents.length > longestList) harm.dents.shift()
  harm.dentCount++
}

export function weigh(harm: Harm) {
  harm.crab = 0
  harm.push = 1
  let toe = 0
  harm.limbs.forEach((limb, i) => {
    Object.assign(limb, { hold: 1, drag: 0, drop: 0 })
    const add = ({ hold, drag, drop, push }: (typeof troubles)[keyof typeof troubles]) => {
      harm.push = Math.min(harm.push, push)
      limb.hold *= hold
      limb.drag += drag
      limb.drop = Math.max(limb.drop, drop)
    }
    if (limb.lost) return add(troubles.lost)
    if (limb.jam) add(troubles.jam)
    if (limb.bent) {
      add(Math.abs(limb.bent) > folded / 2 ? troubles.folded : troubles.bent)
      if (i < 2) toe += Math.sign(limb.bent) * steerOff.wheel
      harm.crab += (i < 2 ? 1 : -1) * Math.sign(limb.bent) * steerOff.crab
    }
    if (limb.rim) add(troubles.rim)
    else if (limb.flat) add(troubles.flat)
  })
  harm.toe = toe
  harm.lame = harm.bias !== 0 || harm.limbs.some(({ hold }) => hold < 1)
}

// The wheel nearest to a blow.
const wheelOf = ({ ahead, right }: Blow) => (ahead > 0 ? 0 : 2) + (right > 0 ? 1 : 0)

function puncture(harm: Harm, wheel: number, lasts: number) {
  const limb = harm.limbs[wheel]
  if (limb.flat || limb.lost) return
  limb.flat = true
  limb.left = lasts
  limb.jam = 0
}

// An engine without water coughs in its last moments.
const coughs = 1.4

export function coughing({ steaming, life }: Harm) {
  const left = life - steaming
  return steaming > 0 && left < coughs && Math.floor(left * 8) % 2 === 0
}

// The troubles that take their time: a tyre that rubs itself free, and a flat one that goes to pieces.
function limp(car: Damaged, dt: number) {
  const { harm, speed } = car
  let changed = false
  for (let i = 0; i < 4; i++) {
    const limb = harm.limbs[i],
      wheel = car.wheels[i]
    wheel.drop += Math.max(-1.5 * dt, Math.min(1.5 * dt, limb.drop - wheel.drop))
    if (limb.lost || !wheel.contact || car.flight.flying) continue
    if (limb.jam && speed > 2 && (limb.jam -= dt) <= 0) {
      limb.jam = 0
      if (limb.cuts) puncture(harm, i, 160)
      changed = true
    }
    if (limb.flat && !limb.rim && (limb.left -= speed * dt) <= 0) limb.rim = changed = true
  }
  if (changed) weigh(harm)
}

const loosens =
  (id: PartId) =>
  ({ harm }: Damaged, blow: Blow, chance: (slot: number) => number) =>
    loosen(harm, id, blow, chance)

const onSide =
  (left: PartId, right: PartId) =>
  ({ harm }: Damaged, blow: Blow, chance: (slot: number) => number) =>
    loosen(harm, blow.right < 0 ? left : right, blow, chance)

// What each outcome does to the car, at the place of the blow.
const deeds: Record<HarmId, (car: Damaged, blow: Blow, chance: (slot: number) => number) => void> = {
  lensCracked: (car, blow, chance) => breakLamp(car.harm, blow, 'cracked', chance),
  lensBroken: (car, blow, chance) => breakLamp(car.harm, blow, 'broken', chance),
  lampHanging: (car, blow, chance) => breakLamp(car.harm, blow, 'hanging', chance),
  endCracked: ({ harm }, blow, chance) => crackPane(harm, blow.ahead > 0 ? 0 : 1, 0.5 + 0.4 * chance(0), blow),
  endBurst: ({ harm }, { ahead }) => burstPane(harm, ahead > 0 ? 0 : 1),
  sideCracked: ({ harm }, blow, chance) => crackPane(harm, paneOf(blow), 0.5 + 0.4 * chance(0), blow),
  sideBurst({ harm }, blow, chance) {
    const struck = paneOf(blow),
      hard = blow.tier === 'wreck' ? 2 : blow.tier === 'crash' ? 1 : 0
    burstPane(harm, struck)
    // The other window of the flank goes with it, and after a wreck the shock reaches the other side of the car.
    if (chance(1) < [0.1, 0.75, 1][hard]) burstPane(harm, struck ^ 1, 0.04 + 0.08 * chance(2))
    if (hard < 2) return
    if (chance(3) < 0.6)
      for (const [i, pane] of [0, 1].entries())
        if (chance(4 + i) < 0.8) burstPane(harm, (struck < 4 ? 4 : 2) + pane, 0.1 + 0.14 * chance(6 + i))
    crackPane(harm, blow.ahead > -0.2 ? 0 : 1, 0.4 + 0.3 * chance(8), blow)
  },
  frontBumper: loosens('frontBumper'),
  rearBumper: loosens('rearBumper'),
  bonnet: loosens('bonnet'),
  tailgate: loosens('tailgate'),
  door: onSide('doorLeft', 'doorRight'),
  mirror: onSide('mirrorLeft', 'mirrorRight'),
  spoiler: loosens('spoiler'),
  grille: loosens('grille'),
  plate: loosens('plate'),
  exhaust: loosens('exhaust'),
  wingJam({ harm }, blow, chance) {
    const wheel = wheelOf(blow),
      limb = harm.limbs[wheel],
      side = wheel % 2 ? 1 : -1
    if (limb.lost || limb.rim || limb.jam) return
    limb.jam = 4 + 5 * chance(0)
    limb.cuts = chance(1) < 0.4
    // The top of the wing goes in and down, onto the tyre.
    press(harm, {
      x: side * 0.9,
      y: 0.78,
      z: wheel < 2 ? -1.22 : 1.22,
      inX: -side * 0.8,
      inY: -0.6,
      inZ: 0,
      depth: 0.2,
      wide: 0.42,
      tall: 0.3,
      seed: blow.seed,
    })
  },
  flatTyre: ({ harm }, blow, chance) => puncture(harm, wheelOf(blow), 120 + 180 * chance(0)),
  bentWheel({ harm }, blow, chance) {
    const wheel = wheelOf(blow),
      side = wheel % 2 ? 1 : -1
    // The arm gives in, and the wheel leans in or out at the top.
    if (!harm.limbs[wheel].lost) harm.limbs[wheel].bent = side * (chance(0) < 0.65 ? 1 : -1) * (0.24 + 0.12 * chance(1))
  },
  bentSteering({ harm }, { right }, chance) {
    const side = Math.abs(right) < 0.2 ? (chance(0) < 0.5 ? -1 : 1) : Math.sign(right)
    harm.bias = clamp(harm.bias + side * (0.08 + 0.08 * chance(1)), -steerOff.most, steerOff.most)
  },
  lostWheel({ harm }, blow) {
    harm.limbs[wheelOf(blow)].lost = true
  },
  radiator({ harm }, _, chance) {
    if (harm.steaming) return
    harm.steaming = 1e-6
    harm.life = 3 + 3 * chance(0)
  },
}

// The window of the struck flank nearest to a blow. Each flank has a front one with an even index and a rear one after it.
const paneOf = ({ ahead, right }: Blow) => (right > 0 ? 4 : 2) + (ahead > -0.45 ? 0 : 1)

function breakLamp({ lamps }: Harm, { ahead, right, tier }: Blow, state: LampState, chance: (slot: number) => number) {
  const end = ahead > 0 ? 0 : 2,
    side = Math.abs(right) < 0.2 ? (chance(0) < 0.5 ? 0 : 1) : right > 0 ? 1 : 0
  const change = (lamp: number, state: LampState) => {
    const now = lamps[lamp]
    if (now === 'broken' || now === state || (state === 'cracked' && now !== 'whole')) return
    // One that already hangs falls off with the next blow.
    lamps[lamp] = now === 'hanging' ? 'broken' : state
  }
  change(end + side, state)
  // A wreck in the middle takes both.
  if ((tier === 'wreck' && Math.abs(right) < 0.6) || (tier === 'crash' && Math.abs(right) < 0.2)) change(end + 1 - side, 'broken')
}

const wheelBits = harmOutcomes.reduce((bits, { group, bit }) => (group === 'wheels' ? bits | bit : bits), 0)

// Do the outcomes of a mask to the car, in the order of the catalogue.
export function inflict(car: Damaged, mask: number, blow: Blow) {
  for (const { id, bit, index } of harmOutcomes) if (mask & bit) deeds[id](car, blow, slot => detail(blow.seed, 20 + index, slot))
  car.harm.outcomes |= mask
  if (mask & wheelBits) weigh(car.harm)
}

const sheltered = harmGroups.filter(group => group !== 'wheels')

function takeContact(car: Damaged, contact: Contact) {
  const { harm } = car,
    bite = biteOf(contact),
    tier = tierOf(bite)
  dentFrom(harm, contact, bite)
  const { zone, band, top, seed, ahead, right, up } = contact
  // A hero landing is one because the car drives on, so the wheels come through it.
  const spared = car.flight.flying && car.flight.stunt === 'hero'
  inflict(car, harm.plan || drawHarm({ zone, band, top, tier, seed }, spared ? sheltered : harmGroups), { ahead, right, up, tier, seed })
  harm.plan = 0
}

// Bodywork strikes the road. The windows go one after another, as each side of a rolling car comes down.
function takeFall(car: Damaged) {
  const {
      harm,
      flight: { slam, slamX, slamY, slamZ, slams },
    } = car,
    bite = slamBite(slam)
  const seed = Math.floor(detail(car.seed, slams, 80) * 4294967296)
  dentFromFall(car, harm, seed)
  if (bite < 20) return
  const blow: Blow = { ahead: -slamZ, right: slamX, up: slamY, tier: tierOf(bite), seed },
    chance = (slot: number) => detail(seed, 1, slot)
  inflict(
    car,
    drawHarm(
      { zone: slamY > 1.2 ? 'roof' : zoneAt(-slamZ, slamX), band: slamY > 1.2 ? 'above' : 'body', top: slamY, tier: blow.tier, seed },
      ['parts'],
    ),
    blow,
  )
  if (slamY > 0.8) {
    const side = slamY > 1.2 ? 0.85 : 0.35,
      both = Math.min(1, bite / 45)
    if (chance(0) < side * both) burstPane(harm, paneOf(blow), 0.03 + 0.05 * chance(1))
    else crackPane(harm, paneOf(blow), 0.4 + 0.4 * chance(2), blow)
    // The edge of the roof carries the windscreen and the rear window too.
    if (slamY > 1.2 && chance(3) < 0.5 * both) burstPane(harm, slamZ < 0 ? 0 : 1, 0.08 + 0.1 * chance(4))
  } else
    inflict(car, drawHarm({ zone: zoneAt(-slamZ, slamX), band: 'bumper', top: slamY, tier: blow.tier, seed }, ['lamps', 'wheels']), blow)
}

// Take in the blows of this tick, and let what they set off run its time.
export function suffer(car: Damaged, dt: number) {
  const { harm, flight } = car
  if (harm.pending) {
    harm.pending = false
    for (let i = 0; i < harm.panes.length; i++) {
      const pane = harm.panes[i]
      if (!pane.fuse) continue
      if (pane.fuse <= dt) burstPane(harm, i)
      else {
        pane.fuse -= dt
        harm.pending = true
      }
    }
  }
  if (harm.lame) limp(car, dt)
  if (harm.steaming) {
    harm.steaming += dt
    harm.dead ||= harm.steaming >= harm.life
  }
  // What hangs shakes itself off while the car moves, sooner the faster it goes.
  if (harm.hanging && car.speed > 3) {
    const wear = dt * clamp(car.speed / 14, 0.3, 2)
    for (const id of parts) {
      const part = harm.parts[id]
      if (part.state === 'loose' && (part.hold -= wear) <= 0) drop(harm, id)
    }
  }
  if (car.contactCount !== harm.contacts) {
    for (const contact of car.contacts) {
      if (contact.serial <= harm.contacts || contact.tier === 'tap') continue
      takeContact(car, contact)
    }
    harm.contacts = car.contactCount
  }
  if (flight.slams !== harm.slams) {
    harm.slams = flight.slams
    // Tyres take their own falls.
    if (flight.slamY > 0.2) takeFall(car)
  }
}

export { type Blow, burstWindow, loosenOne, drop, blowApart, squash, foldWheel } from './damage-panels.ts'
