import type { Profile } from '../player.ts'
import type { ChapterState } from './chapter.ts'

import { validSave, type StorySave } from './checkpoint.ts'
export { validSave, type StorySave }

const pending = new Map<string, Promise<void>>()

export async function readStorySave(profile: Profile): Promise<StorySave | undefined> {
  return (await listStorySaves(profile))[0]
}

export async function listStorySaves(profile: Profile): Promise<StorySave[]> {
  await pending.get(profile.id)?.catch(() => {})
  const result = await exchange(profile, { action: 'load' })
  return result.saves.filter((save: unknown) => validSave(save, profile.id))
}

export async function activateStorySave(profile: Profile, slot: number) {
  await pending.get(profile.id)
  const { save } = await exchange(profile, { action: 'activate', slot })
  if (!validSave(save, profile.id) || save.slot !== slot) throw Error('Campaign unavailable')
  return save
}

export function writeStorySave(profile: Profile, state: ChapterState, slot: number, expectedRevision?: number) {
  const save = { state: structuredClone(state), savedAt: Date.now() }
  const previous = pending.get(profile.id) ?? Promise.resolve()
  const next = previous
    .catch(() => {})
    .then(() => exchange(profile, { action: 'save', slot, save, expectedRevision }))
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

async function exchange(profile: Profile, body: object) {
  const payload = JSON.stringify({ profile, ...body })
  const response = await fetch('./api/story-save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    mode: 'same-origin',
    cache: 'no-store',
    keepalive: new TextEncoder().encode(payload).length < 65536,
    signal: AbortSignal.timeout(6000),
    body: payload,
  })
  const result = await response.json()
  if (!response.ok) throw Error(result.error || 'Story save unavailable')
  return result
}
