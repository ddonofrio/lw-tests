import type { ChapterState } from './chapter.ts'
import { parts, type Harm } from '../damage.ts'

function validDamage(harm: Harm) {
  return (
    harm &&
    Array.isArray(harm.dents) &&
    harm.dents.length <= 64 &&
    harm.dents.every(d => d && [d.x, d.y, d.z, d.inX, d.inY, d.inZ, d.depth, d.tall, d.wide, d.seed].every(Number.isFinite)) &&
    [harm.noseCrush, harm.tailCrush, harm.roofLeft, harm.roofRight, harm.dentCount].every(Number.isFinite) &&
    Array.isArray(harm.panes) &&
    harm.panes.length === 6 &&
    harm.panes.every(p => p && [p.crack, p.ahead, p.right, p.up].every(Number.isFinite)) &&
    Array.isArray(harm.limbs) &&
    harm.limbs.length === 4 &&
    harm.limbs.every(limb => limb && typeof limb.flat === 'boolean') &&
    Array.isArray(harm.lamps) &&
    harm.lamps.length === 4 &&
    harm.lamps.every(state => ['whole', 'cracked', 'broken', 'hanging'].includes(state)) &&
    parts.every(id => ['fixed', 'loose', 'gone'].includes(harm.parts?.[id]?.state))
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
  'end',
]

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
    Math.abs(state.cashChange) <= 1_000_000 &&
    Number.isFinite(state.cashChange) &&
    state.debtToDani >= 0 &&
    state.debtToDani <= 1_000_000 &&
    Number.isFinite(state.debtToDani) &&
    (state.funding === undefined || ['first', 'second', 'loan'].includes(state.funding)) &&
    (state.answer === undefined || ['cocky', 'careful', 'nervous'].includes(state.answer)) &&
    state.complete === (state.resumeBeat === 'end') &&
    (state.resumeBeat !== 'reaction' || state.answer !== undefined) &&
    (!['return', 'outside', 'end'].includes(state.resumeBeat ?? '') ||
      (state.lap &&
        validDamage(state.lap.harm) &&
        Array.isArray(state.lap.splits) &&
        state.lap.splits.length === 4 &&
        state.lap.splits.every(Number.isFinite) &&
        Number.isFinite(state.lap.elapsed) &&
        Number.isFinite(state.lap.distance) &&
        Number.isFinite(state.lap.topSpeed)))
  )
}
