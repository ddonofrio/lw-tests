import type { Profile } from '../player.ts'
import type { ChapterState } from './chapter.ts'

export type StorySave = { state: ChapterState; savedAt: number; slot: number; revision?: number; updatedAt?: string }
const pending = new Map<string, Promise<void>>()

export async function readStorySave(profile: Profile): Promise<StorySave | undefined> {
  const result = await exchange(profile, { action: 'load' })
  return result.saves.find((save: unknown) => validSave(save, profile.id))
}

export async function listStorySaves(profile: Profile): Promise<StorySave[]> {
  const result = await exchange(profile, { action: 'load' })
  return result.saves.filter((save: unknown) => validSave(save, profile.id))
}

export function writeStorySave(profile: Profile, state: ChapterState, slot: number) {
  const previous = pending.get(profile.id) ?? Promise.resolve()
  const next = previous
    .catch(() => {})
    .then(() => exchange(profile, { action: 'save', slot, save: { state: structuredClone(state), savedAt: Date.now() } }))
    .then(() => {})
  pending.set(profile.id, next)
  const clear = () => {
    if (pending.get(profile.id) === next) pending.delete(profile.id)
  }
  void next.then(clear, clear)
  return next
}

export async function deleteStorySave(profile: Profile, slot: number) {
  await pending.get(profile.id)?.catch(() => {})
  const result = await exchange(profile, { action: 'delete', slot })
  return result.deleted === true
}

export function validSave(value: unknown, profile: string): value is StorySave {
  if (!value || typeof value !== 'object') return false
  const save = value as Partial<StorySave>
  const state = save.state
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
    typeof state.cashChange === 'number' &&
    Number.isFinite(state.cashChange) &&
    typeof state.debtToDani === 'number' &&
    Number.isFinite(state.debtToDani) &&
    typeof state.complete === 'boolean'
  )
}

async function exchange(profile: Profile, body: object) {
  const response = await fetch('./api/story-save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    mode: 'same-origin',
    cache: 'no-store',
    keepalive: true,
    signal: AbortSignal.timeout(6000),
    body: JSON.stringify({ profile, ...body }),
  })
  const result = await response.json()
  if (!response.ok) throw Error(result.error || 'Story save unavailable')
  return result
}
