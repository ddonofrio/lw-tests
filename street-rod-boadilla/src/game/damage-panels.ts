import { type Harm, dentDepth, clamp, limits, press, dentWidth, type Damaged, slamBite, type PartId, weigh } from './damage.ts'
import { type Contact, kinds, type Kind, gave, outcomeOf, type CrashTier } from './collision.ts'

export function dentFrom(harm: Harm, contact: Contact, bite: number) {
  const { ahead, right, up, bottom, top, normalAhead, normalRight, normalUp, aloft, kind, seed } = contact
  const depth = dentDepth(bite)
  if (!depth) return
  const { solid, post } = kinds[kind] as Kind,
    gives = gave(outcomeOf(contact))
  const low = clamp(bottom, 0.15, 1.1),
    high = clamp(top, 0.3, 1.1)
  // A flat wall shortens the whole end. Only what is narrow bites into it.
  const flat = solid && !post && Math.abs(normalAhead) > 0.8
  if (Math.abs(normalAhead) > 0.6 && (solid || bite > 90)) {
    const crush = Math.max(0, bite - 55) * 0.0029 * Math.abs(normalAhead) * (gives || !solid ? 0.3 : post ? 0.6 : 1)
    if (normalAhead > 0) harm.noseCrush = Math.min(limits.crush, harm.noseCrush + crush)
    else harm.tailCrush = Math.min(limits.crush, harm.tailCrush + crush)
  }
  if (normalUp > 0.7) lowerRoof(harm, right, 0.3 * depth)
  press(harm, {
    x: right,
    y: aloft ? up : (low + high) / 2,
    z: -ahead,
    inX: -normalRight,
    inY: -normalUp,
    inZ: normalAhead,
    depth: flat ? 0.4 * depth : depth,
    wide: dentWidth(bite) * (flat ? 1.5 : post ? 0.8 : 1),
    tall: aloft ? 0.2 + dentWidth(bite) : (high - low) / 2 + 0.14 + 0.001 * bite,
    seed,
  })
}

function lowerRoof(harm: Harm, right: number, by: number) {
  const lean = clamp(0.5 + 0.7 * right)
  harm.roofLeft = Math.min(limits.roof, harm.roofLeft + by * (1.2 - lean))
  harm.roofRight = Math.min(limits.roof, harm.roofRight + by * (0.2 + lean))
}

// Bodywork that comes down on the road is pushed in from below, whichever way up it is.
export function dentFromFall({ flight: { slam, slamX, slamY, slamZ, qx, qy, qz, qw } }: Damaged, harm: Harm, seed: number) {
  const bite = slamBite(slam),
    depth = 0.6 * dentDepth(bite)
  if (!depth) return
  if (slamY > 1.2) lowerRoof(harm, slamX, 0.45 * depth)
  press(harm, {
    x: slamX,
    y: slamY,
    z: slamZ,
    inX: 2 * (qx * qy + qw * qz),
    inY: 1 - 2 * (qx * qx + qz * qz),
    inZ: 2 * (qy * qz - qw * qx),
    depth,
    wide: dentWidth(bite),
    tall: 0.2 + 0.5 * dentWidth(bite),
    seed,
  })
}

export const tierOf = (bite: number): CrashTier => (bite < 20 ? 'scrape' : bite < 60 ? 'hit' : bite < 120 ? 'crash' : 'wreck')

// Where a blow landed, how hard, and the number behind its details.
export type Blow = { ahead: number; right: number; up: number; tier: CrashTier; seed: number }

export function crackPane(harm: Harm, index: number, by: number, { ahead, right, up }: Blow) {
  const pane = harm.panes[index]
  if (pane.burst) return
  if (!pane.crack) Object.assign(pane, { ahead, right, up })
  pane.crack += by
  // A pane that is cracked all over does not stand the next blow.
  if (pane.crack > 1.05) burstPane(harm, index)
  pane.crack = Math.min(1, pane.crack)
}

export function burstPane(harm: Harm, index: number, wait = 0) {
  const pane = harm.panes[index]
  if (pane.burst) return
  if (wait) {
    pane.fuse = pane.fuse ? Math.min(pane.fuse, wait) : wait
    harm.pending = true
  } else {
    pane.burst = true
    pane.crack = 1
    pane.fuse = 0
  }
}

// One window goes by itself.
export const burstWindow = (harm: Harm, index: number) => burstPane(harm, index)

// Whatever is screwed to a part leaves with it.
const riders: Partial<Record<PartId, PartId>> = { tailgate: 'spoiler', doorLeft: 'mirrorLeft', doorRight: 'mirrorRight' }

// The chance that a part comes off at once, by the rank of the tier. The rest hang for a while first.
const clean = { tap: 0, scrape: 0, hit: 0.1, crash: 0.35, wreck: 0.65 }

// One step further: from fixed to loose, and from loose to gone.
export function loosen(harm: Harm, id: PartId, { right, tier }: Blow, chance: (slot: number) => number) {
  const part = harm.parts[id]
  if (part.secured || part.state === 'gone') return
  if (part.state === 'loose' || chance(0) < clean[tier]) return drop(harm, id)
  part.state = 'loose'
  part.side = Math.abs(right) < 0.15 ? (chance(1) < 0.5 ? -1 : 1) : right < 0 ? -1 : 1
  part.hold = 6 + 19 * chance(2)
  harm.hanging++
}

// Let go of one end of a part that is still in its place, without a blow.
export function loosenOne(harm: Harm, id: PartId, side: -1 | 1) {
  if (harm.parts[id].secured || harm.parts[id].state !== 'fixed') return
  Object.assign(harm.parts[id], { state: 'loose', side, hold: 20 })
  harm.hanging++
}

export function drop(harm: Harm, id: PartId) {
  const part = harm.parts[id],
    rider = riders[id]
  if (part.secured || part.state === 'gone') return
  if (part.state === 'loose') harm.hanging--
  part.state = 'gone'
  if (rider) drop(harm, rider)
  if (id === 'tailgate') burstPane(harm, 1)
  if (id === 'doorLeft') burstPane(harm, 2)
  if (id === 'doorRight') burstPane(harm, 4)
}

// An explosion: the engine is gone, every window and lamp bursts, and the parts of the first list fly. `lost` are the numbers of the
// wheels that go with them. The tyres of the others burn.
export function blowApart(harm: Harm, flying: readonly PartId[], lost: readonly number[]) {
  harm.dead = true
  for (const id of flying) drop(harm, id)
  for (let i = 0; i < harm.panes.length; i++) burstPane(harm, i)
  harm.lamps.fill('broken')
  harm.limbs.forEach((limb, i) => {
    limb.jam = 0
    if (lost.includes(i)) limb.lost = true
    else limb.flat = limb.rim = true
  })
  weigh(harm)
}

// Something heavy comes down on the car, or bends it round itself. `ahead` and `right` say where.
export function squash(harm: Harm, ahead: number, right: number, depth: number, wide: number, seed: number) {
  const roof = ahead > -1.4 && ahead < 0.7
  if (roof) lowerRoof(harm, right, 0.5 * depth)
  press(harm, { x: right, y: roof ? 1.42 : 0.95, z: -ahead, inX: 0, inY: -1, inZ: 0, depth, wide, tall: 0.5, seed })
  if (ahead > 0.3) burstPane(harm, 0)
}

// Fold a wheel out from under the car. `share` runs from 0 to 1.
export function foldWheel(harm: Harm, wheel: number, share: number) {
  const limb = harm.limbs[wheel]
  if (limb.lost) return
  limb.jam = 0
  limb.bent = (wheel % 2 ? -1 : 1) * folded * share
  weigh(harm)
}

// Radians. More than half of that and the car lies on its belly.
export const folded = 1.12

// What each trouble of a wheel costs. The drags add up, and the lowest corner counts.
export const troubles = {
  jam: { hold: 0.95, drag: 1.8, drop: 0, push: 0.85 },
  bent: { hold: 0.8, drag: 0.5, drop: 0, push: 0.95 },
  flat: { hold: 0.55, drag: 1, drop: 0.07, push: 0.8 },
  rim: { hold: 0.3, drag: 1.4, drop: 0.125, push: 0.6 },
  lost: { hold: 0.12, drag: 2.2, drop: 0.27, push: 0.4 },
  folded: { hold: 0.2, drag: 3, drop: 0.24, push: 0.3 },
}

export const steerOff = { wheel: 0.05, crab: 0.045, most: 0.2 }
