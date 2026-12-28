import { type Contact, type Body, drawOutcome, nextRandom, heightBand, clamp, type Probe } from './collision-contact.ts'
import { type OutcomeId, kinds, type Kind, type CrashTier, separate, type Outcome, longestList, footprint } from './collision-kinds.ts'
import type { Obstacle } from './obstacles.ts'
import type { Stunt } from './chassis.ts'
import { detail } from './random.ts'

export function outcomeOf({ kind, outcome }: Pick<Contact, 'kind' | 'outcome'>): OutcomeId {
  return (kinds[kind] as Kind).outcomes.find(({ bit }) => bit === outcome)!.id
}

// Whether it leaves its place, so that the car goes on.
export const gave = (id: OutcomeId) =>
  id === 'tear' ||
  id === 'launch' ||
  id === 'overhead' ||
  id === 'fold' ||
  id === 'shear' ||
  id === 'hook' ||
  id === 'snap' ||
  id === 'carry'

// The same touch goes on. Only a tap that turns into something harder starts anew, or it would leave no mark.
// Round a corner of a building begins another wall.
export function goesOn({ contacts, touchAge }: Body, tier: CrashTier, faceX: number, faceZ: number) {
  const last = contacts[contacts.length - 1]
  if (!last) return false
  const { solid, post } = kinds[last.kind] as Kind
  if (solid && !post && last.faceX * faceX + last.faceZ * faceZ < 0.9) return false
  return touchAge < separate && (tier === 'tap' || (tier === 'scrape' && last.tier !== 'tap'))
}

// Note a new contact and draw what the obstacle does.
export function recordContact(
  car: Body,
  obstacle: Pick<Obstacle, 'id' | 'kind'>,
  at: Omit<
    Contact,
    | 'serial'
    | 'obstacle'
    | 'kind'
    | 'toAhead'
    | 'toRight'
    | 'band'
    | 'incidence'
    | 'outcome'
    | 'seed'
    | 'against'
    | 'rubbed'
    | 'pressed'
    | 'spanFrom'
    | 'spanTo'
  >,
) {
  const { closing, sliding, bottom, top, ahead, right, tier } = at
  const plan = (kinds[obstacle.kind].outcomes as readonly Outcome[]).find(({ bit }) => bit === car.crashPlan)
  // A bollard that already leans gives way sooner.
  const weak = car.leaning.some(({ id }) => id === obstacle.id)
  const drawn = drawOutcome(car, obstacle.kind, weak ? Math.max(closing, Math.min(1.4 * closing, 119 / 3.6)) : closing, tier)
  const seed = (nextRandom(car) * 4294967296) >>> 0
  car.crashPlan = 0
  const contact: Contact = {
    ...at,
    serial: ++car.contactCount,
    obstacle: obstacle.id,
    kind: obstacle.kind,
    toAhead: ahead,
    toRight: right,
    band: at.zone === 'floor' ? 'under' : at.zone === 'roof' ? 'above' : heightBand(bottom, top),
    incidence: sliding / (Math.hypot(sliding, closing) || 1),
    outcome: (plan ?? drawn).bit,
    seed,
    against: obstacle.id,
    rubbed: 0,
    pressed: closing,
    spanFrom: ahead,
    spanTo: ahead,
  }
  car.contacts.push(contact)
  if (car.contacts.length > longestList) car.contacts.shift()
  return contact
}

// The harder the blow, the sooner the stone leaves the bumper, and the less of its weight the car feels.
export const feltShare = (closing: number) => 0.92 - 0.42 * clamp((closing * 3.6 - 40) / 120)

// What tears out of the ground under the nose throws it up. In m/s for the whole car: nothing at 40 km/h, 2.4 at 90 and 3.8 at 150.
export function liftOf(closing: number) {
  return 5.2 * (1 - Math.exp(-Math.max(0, closing - 11) / 23))
}

// A car that already rises takes less from the next one.
const highest = 6.2

export const raise = (car: Body, amount: number) => amount * clamp(1 - Math.max(0, car.verticalSpeed) / highest)

// From this much on the springs no longer hold it.
export const launching = 1

// What the blows of this tick still have to throw up, in m/s and rad/s.
export const toss = { up: 0, pitch: 0, roll: 0, seed: 0, stunt: undefined as Stunt | undefined, side: 1 }

// Now and then a wreck does more than its blow asks for: nose over tail from a blow in the middle, a corkscrew from one under a corner.
// Pushed sideways hard enough, it always rolls.
function drawStunt({ closing, right, normalAhead, seed }: Contact): Stunt | undefined {
  const chance = detail(seed, 0, 21),
    kmh = closing * 3.6
  if (Math.abs(normalAhead) < 0.7) return kmh > 137 + 68 * chance ? 'barrel' : undefined
  if (Math.abs(right) < 0.55) return kmh > 205 && chance < 0.14 ? 'flip' : undefined
  if (kmh > 190 && chance < 0.22) return 'corkscrew'
  // The rarest one rolls once and drives on.
  if (kmh > 175 && chance > 0.93) return 'hero'
  // The harder the blow, the surer it rolls away from that corner.
  return kmh > 155 + 60 * chance ? 'barrel' : undefined
}

export function throwUp(car: Body, contact: Contact, lift: number) {
  if (!lift) return
  const { closing, ahead, right, normalAhead, normalRight, seed } = contact
  const up = raise(car, lift * liftOf(closing) * Math.abs(normalAhead))
  const corner = clamp(right / 0.8, -1, 1)
  toss.up += up
  toss.seed = seed
  toss.stunt = car.flight.plan ?? (lift === 1 ? drawStunt(contact) : undefined)
  toss.side = Math.abs(normalAhead) > 0.7 ? Math.sign(right) || 1 : -Math.sign(normalRight)
  // The struck end leaves first, and the car turns about the other one.
  toss.pitch += Math.sign(ahead) * 1.7 * (1 - Math.exp(-up / 1.3))
  // A blow under a corner also rolls the car away from it.
  toss.roll += corner * (0.22 * up + 0.11 * Math.max(0, closing - 51)) * (0.85 + 0.3 * detail(seed, 0, 20))
  // A car that is pushed sideways into something low trips over it.
  const over = lift * Math.abs(normalRight) * Math.max(0, closing - 31)
  if (!over) return
  toss.up += raise(car, 0.5 + 0.07 * over)
  toss.roll -= Math.sign(normalRight) * Math.min(5, 1.5 + 0.13 * over) * (0.85 + 0.3 * detail(seed, 0, 20))
}

// Sheet metal springs back from a nudge. The harder the blow, the more of it goes into crumpling.
const spring = { more: 0.2, fades: 8 }

// on top of the restitution of the kind, and the m/s over which it fades
// A hard blow at an angle deflects off a corner of the car, which crushes less than a flat nose, so the car bounces off instead of running along the wall.
const deflect = { more: 0.25, from: 5, over: 5 }

// from 45 degrees down, and the m/s from which it builds up
export const bounceOf = ({ restitution, solid }: Kind, closing: number, sliding: number) =>
  solid
    ? restitution +
      spring.more * Math.exp(-closing / spring.fades) +
      deflect.more * clamp((closing - deflect.from) / deflect.over) * clamp((2 * sliding) / closing - 0.8)
    : restitution

// The share of its lever with which a corner that crumples on a wall turns the car. The rest throws the whole car off.
// A car that goes on rubbing gets the full lever, which presses its flank flat.
export const cornering = 0.5

// Metres off the middle of the nose within which a post stops the car, and those over which it turns the car round itself instead.
const centred = { full: 0.3, none: 0.78 }

// The metal next to a corner folds back and lets the post slip past. Metres off the middle from which it begins, metres to the end of it, metres from which it folds at all and the least share it then folds, and radians that the blow then turns to the side. The less of the post lies in the way of the car, the further it turns.
const corner = { from: 0.7, over: 0.12, starts: 0.73, least: 0.48, turn: 1.05, most: 1.46 }

export function foldCorner(at: Probe, turn = corner.turn) {
  const flank = Math.abs(at.normalAhead) < 0.1,
    off = Math.abs(at.right),
    along = flank || off < corner.starts ? 0 : Math.max(corner.least, clamp((off - corner.from) / corner.over))
  if (!along) return
  const past = Math.abs(at.normalRight)
  const angle = Math.max(Math.atan2(Math.abs(at.normalRight), Math.abs(at.normalAhead)), (turn + (corner.most - turn) * past) * along)
  at.normalAhead = Math.sign(at.normalAhead) * Math.cos(angle)
  at.normalRight = Math.sign(at.right) * Math.sin(angle)
}

// Metres by which a flank or an end may miss lying flat and still take the blow along its whole length. A hard blow crushes more.
const crumple = { least: 0.03, more: 0.012 }

// A flank that lies along a wall, or a flat nose, is held along all of it and not at one end, or the car would rattle along the wall.
export function spread(car: Body, obstacle: Obstacle, at: Probe) {
  const cos = Math.cos(car.heading),
    sin = Math.sin(car.heading),
    [x, z] = car.point
  const flank = Math.abs(at.normalRight) > Math.abs(at.normalAhead),
    astray = Math.abs(flank ? at.normalAhead : at.normalRight)
  const half = flank ? footprint.length : footprint.width
  if (astray > 0.3) return
  const along = (px: number, pz: number) => (flank ? (px - x) * cos + (pz - z) * sin : (pz - z) * cos - (px - x) * sin)
  const a = along(obstacle.ax, obstacle.az),
    b = along(obstacle.bx, obstacle.bz)
  const from = Math.max(-half, Math.min(a, b)),
    to = Math.min(half, Math.max(a, b))
  if (to - from < 0.05) return
  const cosine = cos * at.normalAhead - sin * at.normalRight,
    sine = sin * at.normalAhead + cos * at.normalRight
  const vx = car.vx,
    vz = car.vz,
    closing = Math.max(0, vx * cosine + vz * sine)
  const flat = Math.exp((-2 * half * astray) / (crumple.least + crumple.more * closing))
  const middle = (from + to) / 2
  if (flank) {
    at.ahead += flat * (middle - at.ahead)
    if (astray < 0.035) ((laid.from = from), (laid.to = to))
  } else at.right += flat * (middle - at.right)
}

export const laid = { from: 0, to: 0 }

export const breach = kinds.wall.outcomes.find(({ id }) => id === 'breach')!.bit

// How the free end goes up when a wall stops the car, in rad/s and m/s.
export const tumble = { pitch: 0, twist: 0, yaw: 0, up: 0 }

export const chunk = kinds.parapet.outcomes.find(({ id }) => id === 'chunk')!.bit

// Over a low wall. Its broken top throws the nose up, and the car keeps half its speed.
export const leap = { run: 0, up: 0, nose: 0, roll: 0, along: 0 }

export function hurdle({ closing, seed, right }: Contact, { run, top }: Obstacle) {
  Object.assign(leap, {
    run,
    along: 0.55 * closing,
    up: 3.9 + 1.6 * top + 0.5 * detail(seed, 0, 70),
    nose: 0.75 + 0.3 * detail(seed, 0, 71),
    roll: -0.6 * right,
  })
}

// A blow square on lifts the other end. From 120 km/h the car may stand on its nose, turn over from there, or spin away.
export function topple({ kind, closing, sliding, normalAhead, right, seed }: Contact) {
  const { post } = kinds[kind] as Kind,
    middle = post ? clamp((centred.none - Math.abs(right)) / (centred.none - centred.full)) : 1
  const kmh = closing * 3.6,
    square = middle * clamp((Math.abs(normalAhead) - 0.8) / 0.15) * clamp(1.6 - (2 * sliding) / closing)
  if (kmh < 55 || !square) return
  const chance = detail(seed, 0, 60),
    vary = 0.92 + 0.16 * detail(seed, 0, 61),
    side = Math.abs(right) > 0.25 ? Math.sign(right) : detail(seed, 0, 62) < 0.5 ? -1 : 1
  // Faster than this it would go past the upright and lean on the wall.
  const stands = kmh > 120 && normalAhead > 0 && chance < 0.45
  let rate = 1 + 0.55 * clamp((kmh - 55) / 65) + 0.75 * clamp((kmh - 120) / 80)
  tumble.twist = tumble.yaw = 0
  if (stands) rate = 2.6
  if (stands && chance < 0.2) tumble.twist = side * 3.8
  else if (!stands && kmh > 120 && normalAhead > 0 && chance < 0.7) tumble.yaw = side * 3
  rate *= (stands ? Math.min(1, vary) : vary) * square
  tumble.pitch = -Math.sign(normalAhead) * rate
  tumble.up = 1.9 * rate
}

// A blow against something solid leaves the tyres sliding for a while, by how hard it was.
export const dazed = { from: 3, full: 24, longest: 1.1 }
