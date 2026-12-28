import {
  type Show,
  reached,
  explode,
  spot,
  launch,
  type ShowContext,
  type FailureSound,
  type CarPart,
  puff,
  limp,
  backfireBlast,
  seize,
  type FailureCar,
  born,
} from './failure-particles.ts'
import { failureMoment, type OutcomeId } from './failure.ts'
import { comboBit } from './combos.ts'
import { anchors } from '../rally-car.ts'
import { burn, engineFire, hollywood, bonnetBlast, engineEject } from './fire-shows.ts'
import type { Flight } from './props.ts'
import { smokeScreen, geyser, bonnetPop, rodThrow, exhaustDrop } from './engine-shows.ts'
import { broadside, fireTrails } from './engine-ejection.ts'
import type { Particles } from './particles.ts'
import type { Drive } from './course.ts'

// Fire creeps back under the car to the fuel tank, which goes off in front of the camera.
const tankBlast: Show = {
  start(context) {
    const fuse = failureMoment(context.drive.failures, context.drive.failureSeed, 'tankBlast')
    context.beat({ push: 1.5, attack: fuse, hold: fuse, release: 0.3 })
  },
  frame(context, age, seconds) {
    const { drive, severity, sound, car, particles, fireballs, decals, flash, random, side } = context
    const blast = failureMoment(drive.failures, drive.failureSeed, 'tankBlast')
    if (age < blast) {
      // As a combo, the fire comes up the road instead.
      if (drive.combos & comboBit.fuse && drive.speed > 3) return true
      showBlast(context, age, seconds, sound, blast)
      return true
    }
    if (reached(blast, age, seconds)) {
      sound.steam(0)
      explode(context, 2, { push: -2.5, fov: 5, roll: 0.1 * side, attack: 0.05, hold: 0.4, release: 1.5 })
      flash.flash(1)
      const { x, y, z } = car.anchor(anchors.tank, spot)
      fireballs.ignite({ x, y: y + 0.4, z, radius: 1.5 + 0.5 * severity, life: 1.2, vx: drive.vx, vz: drive.vz })
      decals.stamp('scorch', x, z, 2.5, 600)
      decals.stamp('glow', x, z, 7, 0.25)
      decals.stamp('ring', x, z, 8, 0.35)
      tankSparks(random, particles, x, y, z, drive)
      car.setSoot('rear')
      car.setExhaustDrop(0.43)
      const bumper = car.detach('rearBumper')
      if (bumper) context.props.launch(bumper, context.scene, { ...launch(drive, 1, 1.2 * side, 5, -6), spin: [8, 3, 2], radius: 0.15 })
    }
    if (age > blast + 0.2) {
      const heat = age < blast + 15 ? 0.7 : 0.12
      burn(context, heat, seconds, [anchors.tank, ...anchors.rearArches])
      sound.fire(heat)
    }
    return true
  },
}

function showBlast(context: ShowContext, age: number, seconds: number, sound: FailureSound, blast: number) {
  const along = age / blast
  const [, low, front] = anchors.sump,
    [, high, back] = anchors.tank
  burn(context, 0.2, seconds, [[0, low + (high - low) * along, front + (back - front) * along]])
  burn(context, 0.3 * along, seconds, [anchors.tank])
  sound.steam(along)
  sound.fire(0.5 * along)
}

// Send a part of the car flying. It comes down behind the car, in view. Nothing happens if the car has already lost it.
export function fling(context: ShowContext, part: CarPart, flight: Omit<Flight, 'guide'>, back: number, side: number) {
  const mesh = context.car.detach(part)
  return (
    mesh &&
    context.props.launch(mesh, context.scene, {
      ...flight,
      guide: {
        back,
        side,
        carrier: () => {
          const {
            point: [x, z],
            heading,
            vx,
            vz,
          } = context.drive
          return { x, z, heading, vx, vz }
        },
      },
    })
  )
}

export const shows: Partial<Record<OutcomeId, Show>> = {
  puff,
  limp,
  backfireBlast,
  smokeScreen,
  geyser,
  bonnetPop,
  seize,
  rodThrow,
  exhaustDrop,
  engineFire,
  hollywood,
  bonnetBlast,
  broadside,
  tankBlast,
  // These remember what they left on the road, so every failure gets its own.
  get engineEject() {
    return engineEject()
  },
  get fireTrails() {
    return fireTrails()
  },
}

type EmitGeyserInput = {
  age: number
  seconds: number
  particles: Pick<Particles, 'emit'>
  from: (point: readonly [number, number, number]) => { x: number; y: number; z: number; age: number }
  drive: Drive
  spread: (reach: number) => number
  random: () => number
  force: number
  pressure: number
}

type EmitFlamesInput = {
  births: (rate: number) => number
  particles: Pick<Particles, 'emit'>
  from: (
    [across, up, along]: readonly [number, number, number],
    raised?: number,
    width?: number,
  ) => { x: number; y: number; z: number; age: number }
  source: () => readonly [number, number, number]
  drive: Drive
  fast: number
  spread: (reach: number) => number
  random: () => number
  severity: number
  thicker: number
  main: readonly [number, number, number]
}

type EmitSmokeInput = {
  births: (rate: number) => number
  particles: Pick<Particles, 'emit'>
  from: (
    [across, up, along]: readonly [number, number, number],
    raised?: number,
    width?: number,
  ) => { x: number; y: number; z: number; age: number }
  source: () => readonly [number, number, number]
  drive: Drive
  spread: (reach: number) => number
  random: () => number
}

type SprayFragmentsInput = {
  fireCount: number
  angle: () => number
  random: () => number
  particles: Pick<Particles, 'emit'>
  x: number
  y: number
  z: number
  drive: Drive
}

export type LayFireInput = {
  pouring: boolean
  fire: ShowContext['fire']
  car: FailureCar
  drive: Drive
  seconds: number
  ground: (x: number, z: number) => number
  age: number
  births: (rate: number) => number
  random: () => number
  particles: Pick<Particles, 'emit'>
  spread: (reach: number) => number
}

export function emitGeyser(inputData: EmitGeyserInput) {
  const { age, seconds, particles, from, drive, spread, random, force, pressure } = inputData

  for (let i = born(50, 0, 2.5, age, seconds); i > 0; i--)
    particles.emit({
      ...from(anchors.nose),
      ...launch(drive, 0.85, spread(0.8), (7 + 2.5 * random()) * force * pressure + spread(0.8), spread(0.8)),
      r: 0.95,
      g: 0.95,
      b: 0.95,
      alpha: 0.55,
      size: 0.25 * force,
      grow: (1.8 + 0.8 * random()) * force,
      life: 1.3 + 0.5 * random(),
      drag: 1.6,
      lift: 0.3,
    })
}

export function emitFlames(inputData: EmitFlamesInput) {
  const { births, particles, from, source, drive, fast, spread, random, severity, thicker, main } = inputData

  for (let i = births(150); i > 0; i--)
    particles.emit({
      ...from(source(), 0, 0.35),
      ...launch(drive, 0.85 + 0.1 * fast, spread(0.5), 2.2 + 2.6 * random(), spread(0.5)),
      glow: 1,
      r: 1,
      g: 0.3 + 0.3 * random(),
      b: 0.06,
      alpha: 1,
      size: 0.4,
      grow: (0.7 + 0.5 * random()) * (0.7 + 0.4 * severity),
      life: 0.3 + 0.4 * random(),
      drag: 1.2,
      lift: 3,
    })
  for (let i = births(25 * Math.min(3, thicker)); i > 0; i--)
    particles.emit({
      ...from(main, 0.5, 0.4),
      ...launch(drive, 0.3 + 0.6 * fast, 0, 2 + random() + drive.speed / 12, 0),
      r: 0.025,
      g: 0.025,
      b: 0.025,
      alpha: 0.7,
      size: 0.5 + 0.4 * fast,
      grow: 3 + random(),
      life: 3.5 - 1.7 * fast + random(),
      drag: 1.2,
      lift: 0.8,
    })
}

export function emitSmoke(inputData: EmitSmokeInput) {
  const { births, particles, from, source, drive, spread, random } = inputData

  for (let i = births(6); i > 0; i--)
    particles.emit({
      ...from(source()),
      ...launch(drive, 0.5, spread(2), 3 + 2 * random(), spread(2)),
      shape: 1,
      glow: 1,
      r: 1,
      g: 0.6,
      b: 0.2,
      alpha: 1,
      size: 0.02,
      grow: 0.02,
      life: 1 + random(),
      drag: 0.8,
      lift: -2,
    })
}

export function sprayFragments(inputData: SprayFragmentsInput) {
  const { fireCount, angle, random, particles, x, y, z, drive } = inputData

  for (let i = 0; i < fireCount; i++) {
    const a = angle(),
      out = 5 * random()
    particles.emit({
      x,
      y,
      z,
      ...launch(drive, 0.8, Math.sin(a) * out, 1 + 4 * random(), Math.cos(a) * out),
      glow: 1,
      r: 1,
      g: 0.3 + 0.3 * random(),
      b: 0.06,
      alpha: 1,
      size: 0.6,
      grow: 1.8,
      life: 0.4 + 0.3 * random(),
      drag: 1,
    })
  }
}

function tankSparks(random: () => number, particles: Pick<Particles, 'emit'>, x: number, y: number, z: number, drive: Drive) {
  for (let i = 0; i < 40; i++) {
    const a = (random() - 0.5) * Math.PI,
      out = 4 + 6 * random()
    particles.emit({
      x,
      y,
      z,
      ...launch(drive, 0.9, Math.sin(a) * out, 3 + 5 * random(), -Math.cos(a) * out),
      shape: 1,
      glow: 1,
      r: 1,
      g: 0.7,
      b: 0.3,
      alpha: 1,
      size: 0.045,
      grow: 0.045,
      life: 0.5 + 0.6 * random(),
      drag: 0.6,
      lift: -9.8,
    })
  }
}

export {
  type FailureSound,
  type FailureCar,
  type FailureCamera,
  type ShowContext,
  type Show,
  reached,
  born,
  exhale,
  explode,
  flameJet,
  spot,
  launch,
  sparks,
} from './failure-particles.ts'

export { geyserFlow, paint } from './engine-shows.ts'

export { burn, fireIntensity, torch } from './fire-shows.ts'
