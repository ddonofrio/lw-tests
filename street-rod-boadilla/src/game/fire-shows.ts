import type * as THREE from 'three'
import { type ShowContext, spot, type Show, explode, reached, type Vec, launch, type FailureSound, born } from './failure-particles.ts'
import { emitFlames, emitSmoke, sprayFragments, fling } from './failure-shows.ts'
import { anchors } from '../rally-car.ts'
import { type EnginePart, lowerParts, blastParts, topParts } from './engine-parts.ts'
import type { Drive } from './course.ts'
import type { Debris } from './debris.ts'
import { failureMoment, bit } from './failure.ts'
import { grind } from './engine-shows.ts'
import type { Flying } from './props.ts'
import { EngineEjectSession } from './engine-ejection.ts'

// A lasting fire. The first source gives half of the flames and all of the smoke.
export function burn(
  { drive, severity, car, stream: particles, burnt, reduced, random }: ShowContext,
  wanted: number,
  seconds: number,
  sources: readonly (readonly [number, number, number])[],
) {
  // Two shows that burn in the same place give the stronger fire, not the sum.
  const already = burnt.get(sources[0]) ?? 0
  const intensity = Math.max(0, wanted - already)
  burnt.set(sources[0], already + intensity)
  const spread = (reach: number) => (random() * 2 - 1) * reach
  const births = (rate: number) => Math.floor(rate * intensity * seconds + random())
  // Fire spreads across the width of its source.
  function from([across, up, along]: readonly [number, number, number], raised = 0, width = 0) {
    const { x, y, z } = car.anchor([across + spread(width), up, along], spot)
    const past = random() * seconds
    return { x: x - drive.vx * past, y: y + raised, z: z - drive.vz * past, age: past }
  }
  const [main, ...others] = sources
  const source = () => (!others.length || random() < 0.5 ? main : others[Math.floor(random() * others.length)])
  const fast = Math.min(1, drive.speed / 15),
    thicker = 1 + drive.speed / 12
  emitFlames({ births, particles, from, source, drive, fast, spread, random, severity, thicker, main })
  emitSmoke({ births, particles, from, source, drive, spread, random })
  if (!reduced && intensity > 0)
    particles.emit({
      ...from(main),
      vx: drive.vx,
      vy: 0,
      vz: drive.vz,
      age: 0,
      shape: 2,
      glow: 1,
      r: 1,
      g: 0.5,
      b: 0.15,
      alpha: 0.12 * intensity,
      size: 2.5,
      grow: 2.5,
      life: 0.05,
    })
}

// It builds for 3 s, burns until 25 s and settles to a smoulder.
export function fireIntensity(age: number) {
  if (age < 3) return Math.max(0, age / 3)
  return Math.max(0.12, 1 - (0.88 * Math.max(0, age - 25)) / 6)
}

export const engineFire: Show = {
  start(context) {
    context.sound.bang({ crack: 0, thump: 0.6, decay: 0.25 })
    explode(context, 0.6, { yaw: 0.35 * context.side, push: -0.5, attack: 1.2, hold: 4, release: 2 })
  },
  frame(context, age, seconds) {
    const intensity = fireIntensity(age)
    burn(context, intensity, seconds, [anchors.cowl, ...anchors.arches])
    context.sound.fire(intensity)
    if (reached(2, age, seconds)) context.car.setSoot('front')
    return true
  },
}

// Parts, sparks and shreds of fire in every upward direction.
function shower(
  { drive, particles, debris, random }: ShowContext,
  { x, y, z }: Vec,
  parts: readonly EnginePart[],
  sparkCount: number,
  fireCount: number,
) {
  const angle = () => random() * 2 * Math.PI
  scatterParts(drive, debris, random, x, y, z, parts, angle)
  for (let i = 0; i < sparkCount; i++) {
    const a = angle(),
      climb = random(),
      out = Math.sqrt(1 - climb ** 2),
      speed = 8 + 10 * random()
    particles.emit({
      x,
      y,
      z,
      ...launch(drive, 0.85, Math.sin(a) * out * speed, climb * speed, Math.cos(a) * out * speed),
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
  sprayFragments({ fireCount, angle, random, particles, x, y, z, drive })
}

function scatterParts(
  drive: Drive,
  debris: Pick<Debris, 'throw'>,
  random: () => number,
  x: number,
  y: number,
  z: number,
  parts: readonly EnginePart[],
  angle: () => number,
) {
  parts.forEach((part, i) => {
    const a = angle(),
      out = 3 + 6 * random()
    // The big parts that everybody knows go highest, so they are seen above the roof.
    const rise = i < 4 ? 8 + 3 * random() : 4 + 6 * random()
    debris.throw({ x, y, z, ...launch(drive, 0.85, Math.sin(a) * out, rise, Math.cos(a) * out), part, spin: 6 + 14 * random() })
  })
}

// A black column that keeps climbing out of an explosion.
function mushroom({ drive, particles, random }: ShowContext, { x, y, z }: Vec, count: number) {
  for (let i = 0; i < count; i++)
    particles.emit({
      x: x + random() - 0.5,
      y,
      z: z + random() - 0.5,
      ...launch(drive, 0.8, random() - 0.5, 2 + 1.5 * random(), random() - 0.5),
      r: 0.025,
      g: 0.025,
      b: 0.025,
      alpha: 0.75,
      size: 1,
      grow: 4,
      life: 3 + 1.5 * random(),
      drag: 1,
      lift: 0.9,
    })
}

export const hollywood: Show = {
  frame(context, age, seconds) {
    const { drive, severity, car, particles, fireballs, decals, flash, sound, random, side } = context
    const start = failureMoment(drive.failures, drive.failureSeed, 'hollywood'),
      blast = start + 0.05
    const { x, z } = car.anchor(anchors.sump, spot),
      y = spot.y + 0.3
    const now = (moment: number) => reached(moment, age, seconds)
    if (now(start)) {
      sound.bang({ crack: 0.6, thump: 0.3, decay: 0.03 })
      for (let i = 0; i < 6; i++)
        particles.emit({
          x,
          y,
          z,
          ...launch(drive, 0.9, random() * 4 - 2, random(), random() * 2),
          r: 0.6,
          g: 0.6,
          b: 0.6,
          alpha: 0.5,
          size: 0.3,
          grow: 1.2,
          life: 0.6,
          drag: 2,
        })
    }
    if (now(blast)) {
      explode(context, 2, { fov: 5, push: -2, look: 1.5, roll: 0.08 * side, attack: 0.05, hold: 1.2, release: 1.5 })
      // Ahead of the engine, so the flying car shows in front of the fire.
      const ahead = { x: x + Math.cos(drive.heading), z: z + Math.sin(drive.heading) }
      fireballs.ignite({ ...ahead, y, radius: 2 + severity, vx: drive.vx, vz: drive.vz })
      flash.flash(1)
      decals.stamp('scorch', x, z, 3, 600)
      decals.stamp('glow', x, z, 8, 0.25)
      decals.stamp('ring', x, z, 9, 0.35)
      car.setSoot('front')
      shower(context, { x, y, z }, drive.failures & (bit.bonnetBlast | bit.engineEject) ? lowerParts : blastParts, 60, 30)
      fling(context, 'bonnet', { vy: 9, spin: [7, 1, 2], radius: 0.4 }, 3.4, 1.5 * side)
    }
    if (now(start + 0.17)) {
      const { x, z } = car.anchor([anchors.sump[0], anchors.sump[1], anchors.sump[2] - 1], spot)
      fireballs.ignite({ x, y: spot.y + 1.3, z, radius: 1.4, vx: drive.vx, vz: drive.vz })
      sound.boom(0.5)
    }
    return burstCloud(context, age, seconds, sound, start, x, z, y)
  },
}

function burstCloud(
  context: ShowContext,
  age: number,
  seconds: number,
  sound: FailureSound,
  start: number,
  x: number,
  z: number,
  y: number,
) {
  mushroom(context, { x, y: y + 1, z }, born(33, start + 0.2, start + 1.4, age, seconds))
  if (age > start + 0.3) {
    const heat = age < start + 20 ? 0.6 : 0.12
    burn(context, heat, seconds, [anchors.cowl, ...anchors.arches])
    sound.fire(heat)
  }
  return true
}

// The bonnet goes straight up with the top of the engine, and the front wheels fold outward.
export const bonnetBlast: Show = {
  start(context) {
    const { drive, sound, car, particles, debris, fireballs, decals, random, side, param } = context
    sound.clang(1)
    explode(context, 1.4, { look: 2, push: -1, roll: 0.05 * side, attack: 0.15, hold: 0.8, release: 1.8 })
    const { x, y, z } = car.anchor(anchors.engine, spot)
    fireballs.ignite({ x, y: y + 0.4, z, radius: 1.4, life: 0.9, vx: drive.vx, vz: drive.vz })
    decals.stamp('glow', x, z, 5, 0.2)
    const spread = (reach: number) => (random() * 2 - 1) * reach
    topParts.forEach((part, i) =>
      debris.throw({
        x,
        y,
        z,
        ...launch(drive, 0.9, spread(2.5), i < 3 ? 9 + 3 * random() : 6 + 5 * random(), spread(1.5)),
        part,
        spin: 5 + 7 * random(),
      }),
    )
    for (let i = 0; i < 30; i++)
      particles.emit({
        x,
        y,
        z,
        ...launch(drive, 0.85, spread(6), 4 + 8 * random(), spread(4)),
        shape: 1,
        glow: 1,
        r: 1,
        g: 0.7,
        b: 0.3,
        alpha: 1,
        size: 0.04,
        grow: 0.04,
        life: 0.5 + 0.5 * random(),
        drag: 0.6,
        lift: -9.8,
      })
    fling(context, 'bonnet', { vy: 12 + 4 * param(0), spin: [9, 1, 2], radius: 0.4 }, 3.4, 0.8 * side)
  },
  frame(context, age, seconds) {
    const { drive, sound, car, stream: particles, random } = context
    const thicker = 1 + drive.speed / 12
    const { x, y, z } = car.anchor(anchors.engine, spot)
    for (let i = born(10 * thicker, 0, 12, age, seconds); i > 0; i--) {
      const past = random() * seconds
      particles.emit({
        x: x - drive.vx * past,
        y,
        z: z - drive.vz * past,
        age: past,
        ...launch(drive, 0.9, 0, 2 + drive.speed / 12, 0),
        r: 0.025,
        g: 0.025,
        b: 0.025,
        alpha: 0.5,
        size: 0.4,
        grow: 2,
        life: 2,
        drag: 1.2,
        lift: 0.6,
      })
    }
    const dragging = drive.frontDrop > 0 && drive.speed > 2 && !drive.airborne
    sound.scrape(dragging ? Math.min(1, drive.speed / 25) : 0)
    // The car hides its own nose, so the sparks come from the folded wheels on both sides.
    if (dragging) for (const across of [-1.6, 1.6]) grind(context, car.anchor([across, 0.05, -1.3], spot), 60, seconds)
    return true
  },
}

// Fire and smoke on a piece that has left the car.
export function torch(
  { stream: particles, random }: ShowContext,
  { at, velocity, landed }: Flying,
  flames: number,
  smoke: number,
  seconds: number,
) {
  const births = (rate: number) => Math.floor(rate * seconds + random())
  const spread = (reach: number) => (random() * 2 - 1) * reach
  const place = placement(random, at, velocity, seconds, spread)
  const carried = landed ? 0 : 0.8
  for (let i = births(flames); i > 0; i--)
    particles.emit({
      ...place(),
      vx: carried * velocity.x + spread(0.4),
      vy: carried * velocity.y + 1.5 + random(),
      vz: carried * velocity.z + spread(0.4),
      glow: 1,
      r: 1,
      g: 0.25 + 0.3 * random(),
      b: 0.04,
      alpha: 0.8,
      size: 0.35,
      grow: 0.9,
      life: 0.3 + 0.4 * random(),
      drag: 1.2,
      lift: 3,
    })
  for (let i = births(smoke); i > 0; i--)
    particles.emit({
      ...place(),
      vx: carried * velocity.x,
      vy: carried * velocity.y + 1.5,
      vz: carried * velocity.z,
      r: 0.025,
      g: 0.025,
      b: 0.025,
      alpha: 0.7,
      size: 0.4,
      grow: 2,
      life: 1.8 + random(),
      drag: 1.2,
      lift: 0.8,
    })
}

function placement(random: () => number, at: THREE.Vector3, velocity: THREE.Vector3, seconds: number, spread: (reach: number) => number) {
  const place = () => {
    const past = random() * seconds
    return {
      x: at.x + spread(0.2) - velocity.x * past,
      y: at.y + spread(0.15) - velocity.y * past,
      z: at.z + spread(0.2) - velocity.z * past,
      age: past,
    }
  }
  return place
}

// The engine leaves the car, burning, and sheds its top on the way.
export function engineEject(...args: ConstructorParameters<typeof EngineEjectSession>): Show {
  return new EngineEjectSession(...args).api()
}
