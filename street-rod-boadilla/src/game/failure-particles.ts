import * as THREE from 'three'
import type { BangLevels } from './sound.ts'
import { type SootArea, anchors } from '../rally-car.ts'
import type { Beat } from './chase.ts'
import type { Drive } from './course.ts'
import type { Particles, Particle } from './particles.ts'
import type { Debris } from './debris.ts'
import type { GroundRibbon } from './ground-ribbon.ts'
import type { Fireballs } from './fireball.ts'
import type { GroundDecals } from './ground-decals.ts'
import type { Flash } from './flash.ts'
import type { Props } from './props.ts'
import { emitSparks } from './exhaust.ts'

export type FailureSound = {
  bang(levels: BangLevels): void
  boom(strength: number): void
  pop(strength: number): void
  clang(level: number): void
  steam(level: number): void
  tick(level: number): void
  whistle(level: number): void
  scrape(level: number): void
  fire(level: number): void
}

export type CarPart = 'bonnet' | 'engine' | 'rearBumper' | 'exhausts'

export type FailureCar = {
  outlets: THREE.Vector3[]
  tailpipe(index: number, position: THREE.Vector3, backward: THREE.Vector3): void
  anchor(point: readonly [number, number, number], target: THREE.Vector3): THREE.Vector3
  setExhaustHeat(level: number): void
  setBonnet(angle: number): void
  detach(part: CarPart): THREE.Mesh | undefined
  setExhaustDrop(angle: number): void
  carryEngine(mesh: THREE.Mesh): void // on the roof
  setSoot(area: SootArea): void
  restore(): void
}

export type FailureCamera = { direct(beat: Beat, scale?: number): void }

export type ShowContext = {
  drive: Drive
  severity: number
  param(slot: number): number // fixed detail of this outcome, 0 to 1
  particles: Pick<Particles, 'emit'> // bursts
  stream: Pick<Particles, 'emit'> // lasting smoke and fire, thinned out when the picture is full
  burnt: Map<unknown, number> // how strongly each place already burns in this frame
  debris: Pick<Debris, 'throw'>
  oil: Pick<GroundRibbon, 'lay' | 'lift'>
  fire: Pick<GroundRibbon, 'lay' | 'lift'>
  fireballs: Pick<Fireballs, 'ignite'>
  decals: Pick<GroundDecals, 'stamp'>
  flash: Pick<Flash, 'flash'>
  props: Pick<Props, 'launch' | 'release'>
  scene: THREE.Object3D // where parts that leave the car go
  ground(x: number, z: number): number
  sound: FailureSound
  car: FailureCar
  outlets: readonly THREE.Vector3[]
  backward: THREE.Vector3
  reduced: boolean
  random(): number
  beat(beat: Beat): void // move the camera, by an amount that grows with the severity
  shake(amount: number, hold?: number): void // shake the camera, whatever the severity
  side: -1 | 1 // fixed direction for lateral moves of this outcome
}

export type Show = {
  start?(context: ShowContext): void
  // Runs every frame until it returns false. `age` is the end of the frame.
  frame?(context: ShowContext, age: number, seconds: number): boolean
}

// Whether a moment of the show falls inside this frame.
export function reached(moment: number, age: number, seconds: number) {
  return moment >= age - seconds && moment < age
}

// How many of a steady stream are born in this frame, between two moments of the show.
export function born(rate: number, from: number, to: number, age: number, seconds: number) {
  const count = (time: number) => Math.floor(rate * (Math.max(from, Math.min(to, time)) - from))
  return count(age) - count(age - seconds)
}

// Births of a stream that thins out evenly from one rate to another over its duration.
export function thinning(first: number, last: number, duration: number, age: number, seconds: number) {
  const count = (time: number) => {
    const t = Math.max(0, Math.min(duration, time))
    return Math.floor(first * t - ((first - last) / (2 * duration)) * t * t)
  }
  return count(age) - count(age - seconds)
}

export type Vec = { x: number; y: number; z: number }

type Puff = Omit<Particle, 'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz'>

// Send a particle out of a pipe. `carried` is the share of the car's speed it keeps.
export function exhale(
  { drive, particles, backward, random }: Pick<ShowContext, 'drive' | 'particles' | 'backward' | 'random'>,
  outlet: THREE.Vector3,
  carried: number,
  push: number,
  jitter: number,
  look: Puff,
  age = 0,
  rise = 0,
) {
  const spread = () => (random() * 2 - 1) * jitter
  if (age >= look.life) return
  particles.emit({
    ...look,
    age,
    x: outlet.x - drive.vx * age,
    y: outlet.y,
    z: outlet.z - drive.vz * age,
    vx: carried * drive.vx + backward.x * push + spread(),
    vy: backward.y * push + rise + spread(),
    vz: carried * drive.vz + backward.z * push + spread(),
  })
}

function smokeBall(context: ShowContext) {
  const { outlets, random } = context
  for (const outlet of outlets)
    for (let i = 0; i < 6; i++) {
      exhale(
        context,
        outlet,
        0.25,
        2.5 + 1.5 * random(),
        0.5,
        {
          r: 0.02,
          g: 0.02,
          b: 0.02,
          alpha: 0.7,
          size: 0.25,
          grow: 1.1 + 0.3 * random(),
          life: 2.2 + 0.5 * random(),
          drag: 2.5,
          lift: 0.5,
        },
        0,
        0.6 + 0.4 * random(),
      )
    }
}

// Every outcome that blows something up goes through here, so none goes off without
// its boom and a shake of the camera. `move` adds the outcome's own camera move.
export function explode(
  { sound, beat, shake }: Pick<ShowContext, 'sound' | 'beat' | 'shake'>,
  strength: number,
  move: Omit<Beat, 'shake' | 'shakeHold'> = {},
) {
  sound.boom(strength)
  shake(0.7 + 0.3 * strength, 0.25 * Math.max(0, strength - 1))
  beat(move)
}

export const puff: Show = {
  start({ sound, beat }) {
    sound.bang({ crack: 0, thump: 0.5, decay: 0.09 })
    beat({ push: 0.4, hold: 0.5, attack: 0.25, release: 1.2 })
  },
  frame(context, age, seconds) {
    for (const moment of [0, 0.12, 0.26]) if (reached(moment, age, seconds)) smokeBall(context)
    for (let i = born(4, 0.4, 5.4, age, seconds); i > 0; i--)
      for (const outlet of context.outlets) {
        exhale(context, outlet, 0.2, 1, 0, { r: 0.6, g: 0.6, b: 0.6, alpha: 0.3, size: 0.14, grow: 0.5, life: 1.5, drag: 3, lift: 0.35 })
      }
    return age < 5.4
  },
}

// The lasting look of a limping engine belongs to the exhaust.
export const limp: Show = {
  start(context) {
    const { drive, sound, particles, outlets, backward, random } = context
    sound.bang({ crack: 0.6, thump: 0.5, decay: 0.06 })
    explode(context, 0.45, { rise: -0.15, hold: 0.4, release: 0.8 })
    smokeBall(context)
    for (const outlet of outlets) emitSparks(particles, random, outlet, backward, drive.vx, drive.vz, 8)
  },
}

// A long flame out of a pipe.
export function flameJet(context: ShowContext, outlet: THREE.Vector3, count: number, seconds: number) {
  const { severity, random } = context
  for (let i = 0; i < count; i++)
    exhale(
      context,
      outlet,
      1,
      (10 + 8 * random()) * (0.8 + 0.4 * severity),
      1,
      {
        glow: 1,
        r: 1,
        g: 0.5 + 0.3 * random(),
        b: 0.12,
        alpha: 1,
        size: 0.16,
        grow: 0.5 + 0.2 * random(),
        life: 0.12 + 0.1 * random(),
      },
      random() * seconds,
    )
}

export const backfireBlast: Show = {
  start(context) {
    const { drive, sound, car, particles, outlets, backward, reduced, random } = context
    sound.bang({ crack: 1.1, thump: 0.9, decay: 0.12, hold: 0.03 })
    explode(context, 0.8, { push: -0.5, fov: 2, hold: 0.15, attack: 0.04, release: 0.5 })
    car.setExhaustHeat(1)
    for (const outlet of outlets) {
      emitSparks(particles, random, outlet, backward, drive.vx, drive.vz, 15)
      if (!reduced)
        particles.emit({
          x: outlet.x,
          y: outlet.y,
          z: outlet.z,
          vx: drive.vx,
          vy: 0,
          vz: drive.vz,
          shape: 2,
          glow: 1,
          r: 1,
          g: 0.6,
          b: 0.25,
          alpha: 0.5,
          size: 3.2,
          grow: 3.2,
          life: 0.12,
        })
    }
  },
  frame(context, age, seconds) {
    const { drive, param, sound, car, particles, outlets, backward, random } = context
    const jet = born(110, 0, 0.35, age, seconds),
      afterburn = born(20, 0.35, 1.85, age, seconds)
    for (const outlet of outlets) {
      flameJet(context, outlet, jet, seconds)
      for (let i = 0; i < afterburn; i++) {
        emitPlume(context, seconds, random, outlet)
      }
      for (const moment of [0.1, 0.3]) {
        if (!reached(moment, age, seconds)) continue
        // A ring across the pipe. Its two axes are level and square to the pipe.
        const level = Math.hypot(backward.x, backward.z) || 1
        const sx = -backward.z / level,
          sz = backward.x / level
        for (let i = 0; i < 10; i++) {
          const angle = (i * Math.PI) / 5,
            side = Math.cos(angle),
            up = Math.sin(angle)
          const dx = sx * side - sz * backward.y * up,
            dy = level * up,
            dz = sz * side + sx * backward.y * up
          particles.emit({
            x: outlet.x + dx * 0.25,
            y: outlet.y + dy * 0.25,
            z: outlet.z + dz * 0.25,
            vx: 0.2 * drive.vx + backward.x * 3 + dx * 1.5,
            vy: backward.y * 3 + dy * 1.5,
            vz: 0.2 * drive.vz + backward.z * 3 + dz * 1.5,
            r: 0.025,
            g: 0.025,
            b: 0.025,
            alpha: 0.6,
            size: 0.2,
            grow: 0.8,
            life: 1.6,
            drag: 2,
          })
        }
      }
    }
    for (let i = 0; i < 3; i++) if (reached(0.35 + 1.5 * param(i), age, seconds)) sound.pop(0.3)
    car.setExhaustHeat(Math.max(0, 1 - age / 4))
    return age < 4
  },
}

function emitPlume(context: ShowContext, seconds: number, random: () => number, outlet: THREE.Vector3) {
  exhale(
    context,
    outlet,
    1,
    3,
    0,
    {
      glow: 1,
      r: 1,
      g: 0.5 + 0.3 * random(),
      b: 0.12,
      alpha: 1,
      size: 0.06,
      grow: 0.16,
      life: 0.1,
    },
    random() * seconds,
  )
}

export const spot = new THREE.Vector3()

// A velocity in car axes on top of a share of the car's own.
export function launch({ vx, vz, heading }: Drive, carried: number, aside: number, up: number, ahead: number) {
  const dx = Math.cos(heading),
    dz = Math.sin(heading)
  return { vx: carried * vx + dx * ahead - dz * aside, vy: up, vz: carried * vz + dz * ahead + dx * aside }
}

// Metal scraping under the car.
export function sparks(
  drive: Drive,
  particles: ShowContext['particles'],
  random: () => number,
  at: { x: number; y: number; z: number },
  count: number,
) {
  for (let i = 0; i < count; i++)
    particles.emit({
      ...at,
      ...launch(drive, 0.8, (random() * 2 - 1) * 3, 2 * random(), 0),
      shape: 1,
      glow: 1,
      r: 1,
      g: 0.7,
      b: 0.3,
      alpha: 1,
      size: 0.03,
      grow: 0.03,
      life: 0.3 + 0.4 * random(),
      drag: 0.6,
      lift: -9.8,
    })
}

// Smoke from sliding tyres. The puffs follow the distance covered, so that they join into a trail at any speed.
export function tyreSmoke(
  { drive, car, stream: particles, random }: ShowContext,
  contacts: readonly (readonly [number, number, number])[],
  carried: number,
  seconds: number,
) {
  const jitter = () => (random() * 2 - 1) * 0.4
  const count = Math.floor(Math.min(110, 30 + 2.5 * drive.speed) * seconds + random())
  for (let i = 0; i < count; i++)
    for (const contact of contacts) {
      const { x, y, z } = car.anchor(contact, spot)
      const past = random() * seconds
      particles.emit({
        x: x - drive.vx * past,
        y,
        z: z - drive.vz * past,
        age: past,
        vx: carried * drive.vx + jitter(),
        vy: 0.5 + jitter(),
        vz: carried * drive.vz + jitter(),
        r: 0.8,
        g: 0.8,
        b: 0.8,
        alpha: 0.3,
        size: 0.45,
        grow: 1.6 + 0.6 * random(),
        life: 1.2 + 0.6 * random(),
        drag: 2,
        lift: 0.4,
      })
    }
}

// The blow of an engine that locks solid.
export function lockUp(context: ShowContext, move: Parameters<typeof explode>[2]) {
  const { drive, sound, car, particles, random } = context
  sound.bang({ crack: 0.3, thump: 1, decay: 0.1 })
  explode(context, 0.5, move)
  const { x, y, z } = car.anchor(anchors.sump, spot)
  sparks(drive, particles, random, { x, y, z }, 20)
}

// The front tyres smoke for as long as they stay locked. The marks and the squeal follow from the drive itself.
export const seize: Show = {
  start(context) {
    lockUp(context, { push: 1.2, rise: -0.2, hold: 0.35, attack: 0.1, release: 0.8 })
  },
  frame(context, _age, seconds) {
    const { drive } = context
    if (drive.seized && drive.speed > 2) tyreSmoke(context, anchors.frontContacts, 0.3, seconds)
    return true
  },
}
