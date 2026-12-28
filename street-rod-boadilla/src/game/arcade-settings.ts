import type { GaragePlan } from './garage.ts'
import type { RacePlan } from './race-control.ts'

export const returnSeconds = 0.28

export const orbitRadius = 5.5

export const orbitHeight = 1.65

export const chaseRadius = 6.15

export const chaseHeight = 2.6

export const raceMusicUrls = [
  new URL('../../game/assets/audio/magical-sound-shower-cover.mp3', import.meta.url).href,
  new URL('../../game/assets/audio/bad-times-cover.mp3', import.meta.url).href,
] as const

export const radioTitles = ['Magical Sound Shower', 'Bad Times', null] as const

export type Phase = 'menu' | 'party' | 'track' | 'garage' | 'pullout' | 'driving' | 'finish' | 'home' | 'returning' | 'photo' | 'cinematic'

export type Catalogue = { active: string; tracks: { id: string; name: string; difficulty: string; garage: GaragePlan; race: RacePlan }[] }

export function formatTime(seconds: number) {
  const total = Math.floor(seconds * 1000)
  const minutes = Math.floor(total / 60000)
  const remainder = String(Math.floor(total / 1000) % 60).padStart(2, '0')
  const millis = String(total % 1000).padStart(3, '0')
  return `${minutes}:${remainder}.${millis}`
}
