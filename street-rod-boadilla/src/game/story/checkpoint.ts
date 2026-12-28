import type { ChapterState } from './chapter.ts'
import type { Condition, Mark } from './condition.ts'
import { assess, type Lap } from './return.ts'
import { parts, type Harm } from '../damage.ts'

function validDamage(harm: Harm) {
  return (
    harm &&
    [harm.outcomes, harm.hanging, harm.toe, harm.bias, harm.push, harm.crab, harm.steaming, harm.life].every(Number.isFinite) &&
    [harm.lame, harm.dead, harm.pending].every(flag => typeof flag === 'boolean') &&
    Array.isArray(harm.dents) &&
    harm.dents.length <= 64 &&
    harm.dents.every(d => d && [d.x, d.y, d.z, d.inX, d.inY, d.inZ, d.depth, d.tall, d.wide, d.seed].every(Number.isFinite)) &&
    [harm.noseCrush, harm.tailCrush, harm.roofLeft, harm.roofRight, harm.dentCount].every(Number.isFinite) &&
    Array.isArray(harm.panes) &&
    harm.panes.length === 6 &&
    harm.panes.every(p => p && typeof p.burst === 'boolean' && [p.fuse, p.crack, p.ahead, p.right, p.up].every(Number.isFinite)) &&
    Array.isArray(harm.limbs) &&
    harm.limbs.length === 4 &&
    harm.limbs.every(
      limb =>
        limb &&
        [limb.flat, limb.lost, limb.rim, limb.cuts].every(flag => typeof flag === 'boolean') &&
        [limb.hold, limb.drag, limb.drop, limb.jam, limb.left, limb.bent].every(Number.isFinite),
    ) &&
    Array.isArray(harm.lamps) &&
    harm.lamps.length === 4 &&
    harm.lamps.every(state => ['whole', 'cracked', 'broken', 'hanging'].includes(state)) &&
    parts.every(
      id =>
        Number.isFinite(harm.parts?.[id]?.hold) &&
        [1, -1].includes(harm.parts[id].side) &&
        ['fixed', 'loose', 'gone'].includes(harm.parts?.[id]?.state),
    )
  )
}

const beats = [
  'walk',
  'offer',
  'appeal',
  'again',
  'pay',
  'loan',
  'exit',
  'lot',
  'departure',
  'window',
  'answer',
  'reaction',
  'drive',
  'return',
  'outside',
  'meeting',
  'end',
]

function validMark(m: Mark) {
  if (!m || typeof m !== 'object') return false
  const dimensions = 'wayX' in m ? [m.wayX, m.wayY, m.wayZ, m.y, m.normalY, m.long, m.wide] : [m.from, m.to, m.low, m.high, m.spread]
  return [m.x, m.z, m.normalX, m.normalZ, m.depth, m.seed, ...dimensions].every(Number.isFinite)
}

function validCondition(car: Condition) {
  const e = car?.engine
  return !!(
    e &&
    [2, 3, 4].includes(e.cylinders) &&
    typeof e.engineFailed === 'boolean' &&
    typeof e.seized === 'boolean' &&
    [e.failures, e.failureSeed, e.failureAge, e.failureSeverity, e.missPhase, e.combos, e.extras, e.held, e.heldFor].every(
      Number.isFinite,
    ) &&
    typeof car.rolled === 'boolean' &&
    Number.isFinite(car.damage) &&
    car.damage >= 0 &&
    car.damage <= 1 &&
    Array.isArray(car.marks) &&
    car.marks.every(validMark) &&
    validDamage(car.harm)
  )
}

function validLap(lap: Lap) {
  if (!validCondition(lap) || ![lap.elapsed, lap.distance, lap.topSpeed].every(Number.isFinite)) return false
  if (!Array.isArray(lap.splits) || lap.splits.length !== 4 || !lap.splits.every(Number.isFinite)) return false
  if (!Array.isArray(lap.seconds) || lap.seconds.length !== 5 || !lap.seconds.every(Number.isFinite)) return false
  let reference = 0
  return (
    Array.isArray(lap.checkpoints) &&
    lap.checkpoints.length === 4 &&
    lap.checkpoints.every((cp, i) => {
      reference += lap.seconds[i]
      return cp && cp.crossing === lap.splits[i] && cp.reference === reference && cp.lateBy === Math.max(0, cp.crossing - reference)
    })
  )
}

function validReturn(state: ChapterState) {
  const { resumeBeat: beat, settled, lap, carLoan, retryFees, repairs, retryCar } = state
  if (!Number.isSafeInteger(retryFees) || retryFees < 0 || retryFees % 20 !== 0) return false
  if (typeof repairs?.engine !== 'boolean' || typeof repairs.body !== 'boolean' || typeof carLoan !== 'boolean') return false
  if (!['return', 'outside', 'meeting', 'end'].includes(beat)) {
    if (lap !== undefined || settled !== undefined || carLoan) return false
    return retryFees > 0 ? beat === 'drive' && !!retryCar && validCondition(retryCar) : retryCar === undefined
  }
  if (!lap || !validLap(lap) || retryCar !== undefined) return false
  const { outcome } = assess(state, lap)
  if (beat === 'end') return settled === undefined && outcome !== 'retry' && carLoan === (outcome === 'loan')
  if (settled === undefined) return !carLoan
  if (beat !== 'meeting') return false
  if (outcome === 'retry') return settled === 'board' && retryFees > 0 && !carLoan
  return outcome === 'fatal' ? settled === 'fall' && !carLoan : settled === 'fade' && carLoan
}

export type StorySave = { state: ChapterState; savedAt: number; slot: number; revision?: number; updatedAt?: number }
export function validSave(value: unknown, profile: string): value is StorySave {
  if (!value || typeof value !== 'object') return false
  const save = value as Partial<StorySave>
  const state = save.state
  return !!(
    Number.isFinite(save.savedAt) &&
    typeof save.slot === 'number' &&
    Number.isSafeInteger(save.slot) &&
    save.slot >= 1 &&
    save.slot <= 3 &&
    state &&
    state.profile === profile &&
    beats.includes(state.resumeBeat ?? '') &&
    state.car?.model === 'hatch' &&
    state.car.owner === 'Rulo' &&
    state.car.plate === 'RULO-001' &&
    state.cashChange === (state.funding && state.funding !== 'loan' ? -20 : 0) &&
    state.debtToDani === (state.funding === 'loan' ? 20 : 0) &&
    beats.indexOf(state.resumeBeat) >= beats.indexOf('pay') === (state.funding !== undefined) &&
    beats.indexOf(state.resumeBeat) >= beats.indexOf('reaction') === (state.answer !== undefined) &&
    (state.funding === undefined || ['first', 'second', 'loan'].includes(state.funding)) &&
    (state.answer === undefined || ['cocky', 'careful', 'nervous'].includes(state.answer)) &&
    state.complete === (state.resumeBeat === 'end') &&
    validReturn(state)
  )
}
