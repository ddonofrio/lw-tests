import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { type CrashTier, type Contact, outcomeOf, type OutcomeId } from './collision.ts'
import type { Scratch, Graze } from '../rally-car.ts'
import { grazeAt, type FlightSound } from './flight-effects.ts'
import type { PostSound } from './post-effects.ts'
import type { BangLevels } from './sound.ts'
import type { Beat } from './chase.ts'
import type { StonePart } from './stone-parts.ts'
import { CrashEffectsSession } from './crash-effects.ts'

export const up = new THREE.Vector3(0, 1, 0)

export const streaksPerModel = 3

// Paint that the car leaves on a round granite shaft: three uneven smears that hug the stone.
export function smears() {
  const parts = [
    [0.33, 0.1, 0.62, 0],
    [0.43, 0.055, 0.95, 0.18],
    [0.22, 0.045, 0.5, -0.2],
  ].map(([y, height, wide, turn]) => {
    const radius = (at: number) => 0.1555 - 0.068 * at
    return new THREE.CylinderGeometry(radius(y + height), radius(y), height, 5, 1, true, turn - wide / 2, wide).translate(
      0,
      y + height / 2,
      0,
    )
  })
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}

// Something of the map that a crash has moved, with the way back to its place.
export type Moved = {
  model: THREE.Object3D
  position: THREE.Vector3
  quaternion: THREE.Quaternion
  turn: THREE.Quaternion // where it stands or flies now
  target?: THREE.Quaternion
  age: number // of a leaning one, and the seconds since it was pushed over
  half: number
  bounces: number
  knocks: number // seen so far
  out: boolean // it has left the ground
}

// Every next one of a row that falls rings two semitones higher.
export const rung = (order: number) => 1.1225 ** (order - 1)

// How deep and how high up a contact marks the car. `slid` metres of the slide are still unknown when it begins.
// A tap leaves none.
const wounds: Record<Exclude<CrashTier, 'tap'>, { depth: number; height: number }> = {
  scrape: { depth: 0.62, height: 0.17 },
  hit: { depth: 0.78, height: 0.3 },
  crash: { depth: 0.95, height: 0.48 },
  wreck: { depth: 1.1, height: 0.58 },
}

export function scratchOf(contact: Contact, ahead: number, right: number, toAhead: number, toRight: number, slid = 0): Scratch {
  const { normalAhead, normalRight, slideAhead, slideRight, tier, top, seed } = contact
  const { depth, height } = wounds[tier === 'tap' ? 'scrape' : tier]
  // Car space of the model: x to the right and the nose along -z.
  const normalX = normalRight,
    normalZ = -normalAhead
  const along = (a: number, r: number) => -a * normalX - r * normalZ
  const end = along(toAhead - ahead, toRight - right) + slid * along(slideAhead, slideRight)
  // A hard blow pushes the stone up into the bodywork.
  const high = Math.min(top + (depth > 0.9 ? 0.1 : 0.03), 0.78)
  return {
    x: right,
    z: -ahead,
    normalX,
    normalZ,
    from: 0,
    to: end,
    low: Math.max(0.16, high - height),
    high,
    spread: 0.1 + 0.13 * depth,
    depth,
    seed: seed % 997,
  }
}

// The same from the air, where the stone may lie on any side of the car and pass it in any direction.
export function grazeOf(contact: Contact): Graze {
  const { ahead, right, up, normalAhead, normalRight, normalUp, slideAhead, slideRight, slideUp, tier, sliding, seed } = contact
  const { depth, height } = wounds[tier === 'tap' ? 'scrape' : tier]
  const long = Math.max(0.5 * height, Math.min(0.8, 0.02 * sliding + 0.12)),
    lid = Math.abs(normalUp) > 0.7
  return grazeAt(
    // The paint ends at the belt line. What strikes the glass or its frame marks the panel below or the roof above.
    right + long * slideRight,
    lid ? up : Math.min(up, 0.72),
    -ahead - long * slideAhead,
    normalRight,
    normalUp,
    -normalAhead,
    slideRight,
    slideUp,
    -slideAhead,
    long,
    lid ? 0.08 + 0.2 * depth : 0.5 * height,
    depth,
    seed % 997,
  )
}

export type CrashSound = FlightSound &
  PostSound & {
    grate(level: number, seconds?: number): void
    boom(strength: number): void
  }

// What each tier sounds like, how far it moves the camera and how much it breaks.
// The camera amounts are those of a head-on blow in the middle of the tier.
type Impact = {
  knock: number
  thud: number
  clang: number
  boom: number
  bang?: BangLevels
  grate: readonly [level: number, seconds: number]
  beat: Beat
  puffs: number
  chips: number
  sparks: number
}

export const impacts: Record<CrashTier, Impact> = {
  // Bodywork that leans on a stone: a dull knock and a breath of dust.
  tap: {
    knock: 0.28,
    thud: 0.12,
    clang: 0,
    boom: 0,
    grate: [0, 0],
    beat: { shake: 0.2 },
    puffs: 3,
    chips: 0,
    sparks: 0,
  },
  scrape: {
    knock: 0.5,
    thud: 0,
    clang: 0,
    boom: 0,
    grate: [0.3, 0.25],
    beat: { shake: 0.42 },
    puffs: 18,
    chips: 4,
    sparks: 20,
  },
  hit: {
    knock: 0.85,
    thud: 0.35,
    clang: 0.25,
    boom: 0,
    bang: { crack: 0.55, thump: 0.5, decay: 0.05 },
    grate: [0.5, 0.3],
    beat: { shake: 0.72, push: 0.5, hold: 0.12, attack: 0.04, release: 0.45 },
    puffs: 20,
    chips: 6,
    sparks: 20,
  },
  crash: {
    knock: 1,
    thud: 0.8,
    clang: 0.6,
    boom: 0,
    bang: { crack: 1.1, thump: 1, decay: 0.1, hold: 0.02 },
    grate: [0.8, 0.4],
    beat: { shake: 1, push: 1, roll: 0.05, rise: -0.15, hold: 0.2, attack: 0.04, release: 0.7 },
    puffs: 24,
    chips: 9,
    sparks: 24,
  },
  wreck: {
    knock: 1,
    thud: 1,
    clang: 0.9,
    boom: 0.6,
    bang: { crack: 1.4, thump: 1.2, decay: 0.14, hold: 0.03 },
    grate: [1, 0.55],
    beat: { shake: 1.25, shakeHold: 0.12, push: 1.4, roll: 0.09, rise: -0.3, fov: 3, hold: 0.28, attack: 0.04, release: 0.9 },
    puffs: 30,
    chips: 15,
    sparks: 32,
  },
}

// What a blow against each thing throws about, as shares of the amounts above. Granite is what they were made for.
export type Stuff = {
  dust: number
  tint: readonly [number, number, number]
  part?: StonePart
  chips: number
  sparks: number
  camera: number
  most?: CrashTier
}

export const granite: Stuff = { dust: 1, tint: [0.95, 0.8, 0.58], part: 'graniteChip', chips: 1, sparks: 1, camera: 1 }

const steel: Stuff = { dust: 0.2, tint: [0.6, 0.52, 0.42], chips: 0, sparks: 0.9, camera: 0.5, most: 'hit' }

const iron: Stuff = { dust: 0.35, tint: [0.6, 0.52, 0.42], chips: 0, sparks: 1.5, camera: 1 }

const wood: Stuff = { dust: 0.6, tint: [0.55, 0.43, 0.3], part: 'barkSlab', chips: 0.9, sparks: 0.12, camera: 1 }

export const stuffs: Partial<Record<Contact['kind'], Stuff>> = {
  sign: steel,
  fallenSign: steel,
  plate: steel,
  lamppost: iron,
  tallLamp: iron,
  mast: iron,
  fallenPole: iron,
  lantern: steel,
  tree: wood,
  youngTree: wood,
  fallenTree: wood,
  branch: wood,
  rival: { dust: 0.08, tint: [0.5, 0.5, 0.5], chips: 0, sparks: 0.7, camera: 0.8 },
}

// What comes out of the ground is a crash to look at, however little speed it took.
export function showOf(contact: Contact): CrashTier {
  const outcome = outcomeOf(contact),
    most = stuffs[contact.kind]?.most
  if (most && (contact.tier === 'crash' || contact.tier === 'wreck')) return most
  return contact.tier === 'hit' && (outcome === 'tear' || outcome === 'launch' || outcome === 'overhead') ? 'crash' : contact.tier
}

// The rare flights take the eye with them: up after the stone, and back to where it lands.
export const flights: Partial<Record<OutcomeId, Beat>> = {
  launch: { look: 2.2, push: -1.2, hold: 1.5, attack: 0.3, release: 0.7 },
  overhead: { look: 1.2, push: -2, rise: 0.7, hold: 1.7, attack: 0.35, release: 0.8 },
}

// Presentation only. It watches the drive for new contacts and shows what each did. It never writes the drive.
export function createCrashEffects(...args: ConstructorParameters<typeof CrashEffectsSession>) {
  return new CrashEffectsSession(...args).api()
}
