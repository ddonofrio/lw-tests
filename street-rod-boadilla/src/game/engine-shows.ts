import {
  type Show,
  explode,
  spot,
  launch,
  thinning,
  born,
  exhale,
  type ShowContext,
  sparks,
  reached,
  type Vec,
} from './failure-particles.ts'
import { anchors } from '../rally-car.ts'
import type { Drive } from './course.ts'
import type { Debris } from './debris.ts'
import { looseParts } from './engine-parts.ts'
import { outcomesIn, engineLife } from './failure.ts'
import { comboBit, ringsEnd, oilFlood } from './combos.ts'
import { emitGeyser } from './failure-shows.ts'

export const bonnetPop: Show = {
  start(context) {
    const { drive, severity, sound, car, particles, debris, random, side } = context
    sound.bang({ crack: 0.9, thump: 0.8, decay: 0.1 })
    sound.clang(1)
    sound.steam(1)
    explode(context, 1, { push: 0.8, look: 0.4, roll: 0.03 * side, hold: 0.3, release: 0.9 })
    const { x, y, z } = car.anchor(anchors.engine, spot)
    const spread = (reach: number) => (random() * 2 - 1) * reach
    throwParts(drive, severity, debris, random, x, y, z, spread)
    for (let i = 0; i < 20; i++)
      particles.emit({
        x,
        y,
        z,
        ...launch(drive, 0.85, spread(1.5), 3 + 3 * random() + spread(1.5), spread(1.5)),
        r: 0.9,
        g: 0.9,
        b: 0.9,
        alpha: 0.5,
        size: 0.4,
        grow: 2.2,
        life: 1.6 + 0.8 * random(),
        drag: 1.5,
        lift: 0.6,
      })
    for (let i = 0; i < 40; i++)
      particles.emit({
        x,
        y,
        z,
        ...launch(drive, 0.9, spread(2.5), 5 + 5 * random(), 0),
        shape: 1,
        r: 0.02,
        g: 0.015,
        b: 0.01,
        alpha: 0.9,
        size: 0.05,
        grow: 0.05,
        life: 1.2 + 0.6 * random(),
        drag: 0.3,
        lift: -9.8,
      })
  },
  frame({ drive, car, sound, stream: particles, reduced, random }, age, seconds) {
    // It springs against its stops, then shakes in the wind.
    const judder = reduced ? 0 : 0.07 * Math.sin(31 * age) * Math.min(1, drive.speed / 30)
    car.setBonnet(1.257 * (1 - Math.exp(-age / 0.05) * Math.cos(22 * age)) + judder)
    if (age - seconds >= 12) return true
    sound.steam(Math.max(0, 1 - age / 12))
    // Speed adds more puffs, so that they still join into a stream.
    const thicker = 1 + drive.speed / 12
    const { x, y, z } = car.anchor(anchors.engine, spot)
    for (let i = thinning(14 * thicker, 3 * thicker, 12, age, seconds); i > 0; i--) {
      const past = random() * seconds
      particles.emit({
        x: x - drive.vx * past,
        y,
        z: z - drive.vz * past,
        age: past,
        ...launch(drive, 0.9, 0, 2.2 + drive.speed / 25, 0),
        r: 0.9,
        g: 0.9,
        b: 0.9,
        alpha: 0.4,
        size: 0.3,
        grow: 1.6,
        life: 1.4,
        drag: 1.5,
        lift: 0.5,
      })
    }
    return true
  },
}

function throwParts(
  drive: Drive,
  severity: number,
  debris: Pick<Debris, 'throw'>,
  random: () => number,
  x: number,
  y: number,
  z: number,
  spread: (reach: number) => number,
) {
  for (const part of looseParts.slice(0, Math.round(10 + 14 * severity)))
    debris.throw({
      x,
      y,
      z,
      ...launch(drive, 0.85, spread(2.5), 6 + 5 * random(), spread(1.5)),
      part,
      spin: 5 + 7 * random(),
    })
}

// How long the pipes pour. The engine may have died at once from another outcome.
function pouring({ failures, failureSeed }: Drive) {
  return outcomesIn(failures).some(({ ends }) => ends === 'now') ? 4 : engineLife(failures, failureSeed)
}

export const smokeScreen: Show = {
  start({ drive, sound, beat }) {
    sound.bang({ crack: 0.2, thump: 0.3, decay: 0.05 })
    beat({ rise: 0.6, push: -0.8, attack: 0.8, hold: pouring(drive), release: 2 })
  },
  frame(context, age, seconds) {
    const { drive, sound, outlets, stream, backward, random } = context
    const thin = { drive, particles: stream, backward, random }
    // After smoke rings the screen comes later, so that they are seen.
    const start = drive.combos & comboBit.smokeRings ? ringsEnd : 0,
      end = pouring(drive) + start
    // At speed the car drags its smoke along. Otherwise the camera would pass it before it spreads.
    const fast = Math.min(1, drive.speed / 15)
    const carried = 0.2 + 0.7 * fast
    const white = { r: 0.92, g: 0.92, b: 0.92, size: 0.3 + 0.6 * fast, life: 3.2, drag: 2 - fast, lift: 0.25 }
    for (const outlet of outlets) {
      for (let i = born(45, start, end, age, seconds); i > 0; i--) {
        exhale(
          thin,
          outlet,
          carried,
          2 + 2 * random(),
          0,
          { ...white, alpha: 0.5, grow: 2.6 + 1.2 * fast + 0.6 * random() },
          random() * seconds,
          0.4 + 0.8 * fast,
        )
      }
      for (let i = born(6, end, end + 8, age, seconds); i > 0; i--) {
        exhale(thin, outlet, carried, 2 + 2 * random(), 0, { ...white, alpha: 0.35, grow: 1.2 }, random() * seconds, 0.4 + 0.8 * fast)
      }
    }
    sound.steam(0.5 * Math.max(0, Math.min(1, 1 - (age - end) / 8)))
    return age < end + 8
  },
}

// The column of steam and water from the radiator. `force` makes it taller and thicker.
export function geyserFlow({ drive, car, particles, stream, random }: ShowContext, age: number, seconds: number, force = 1) {
  const spread = (reach: number) => (random() * 2 - 1) * reach
  // Where the anchor was at a random moment of the frame.
  function from(point: readonly [number, number, number]) {
    const { x, y, z } = car.anchor(point, spot)
    const past = random() * seconds
    return { x: x - drive.vx * past, y, z: z - drive.vz * past, age: past }
  }
  const pressure = Math.max(0, 1 - age / 3.5)
  emitGeyser({ age, seconds, particles, from, drive, spread, random, force, pressure })
  for (let i = born(30, 0, 2.5, age, seconds); i > 0; i--)
    particles.emit({
      ...from(anchors.nose),
      ...launch(drive, 0.8, spread(1.5), (8 + 3 * random()) * force, 0),
      shape: 1,
      r: 0.8,
      g: 0.9,
      b: 1,
      alpha: 0.6,
      size: 0.04,
      grow: 0.04,
      life: 1.4,
      drag: 0.2,
      lift: -9.8,
    })
  const thicker = 1 + drive.speed / 12
  for (let i = thinning(8 * thicker, 2 * thicker, 19.5, age - 2.5, seconds); i > 0; i--)
    stream.emit({
      ...from(anchors.grille),
      ...launch(drive, 0.9, 0, 1.5 + drive.speed / 20, 0),
      r: 0.95,
      g: 0.95,
      b: 0.95,
      alpha: 0.35,
      size: 0.25,
      grow: 1.4,
      life: 1.4,
      drag: 1.6,
      lift: 0.3,
    })
  return age < 22
}

export const geyser: Show = {
  start(context) {
    const { sound } = context
    sound.bang({ crack: 0.5, thump: 0.4, decay: 0.05 })
    sound.whistle(1)
    explode(context, 0.5, { push: -1, look: 1.2, attack: 0.3, hold: 2.5, release: 1.5 })
  },
  frame: geyserFlow,
}

// Lay one cross-section of a strip on the road. Where there is no road, the strip breaks.
export function paint(
  ribbon: ShowContext['oil'],
  track: number,
  ground: ShowContext['ground'],
  heading: number,
  x: number,
  z: number,
  half: number,
  strength: number,
) {
  const wx = -Math.sin(heading) * half,
    wz = Math.cos(heading) * half
  const left = ground(x - wx, z - wz),
    right = ground(x + wx, z + wz)
  if (!Number.isFinite(left + right) || left === -50 || right === -50) ribbon.lift(track)
  else ribbon.lay(track, x - wx, left + 0.014, z - wz, x + wx, right + 0.014, z + wz, strength)
}

// Paint oil between the last two places of the sump, in steps short enough to join at any speed.
function drip({ drive, car, oil, ground }: ShowContext, age: number, seconds: number) {
  const { x, z } = car.anchor(anchors.sump, spot)
  const flood = drive.combos & comboBit.oilFire ? oilFlood : 1.2
  const steps = Math.max(1, Math.ceil((drive.speed * seconds) / 0.6))
  for (let i = steps - 1; i >= 0; i--) {
    const past = (seconds * i) / steps,
      time = age - past
    const pouring = time < flood,
      dripping = !pouring && time < 21 && (time - 1.2) % 0.25 < 0.05
    const track = pouring ? 0 : 1
    const half = pouring ? 0.25 : 0.04
    if (drive.speed <= 1 || !(pouring || dripping)) oil.lift(track)
    else paint(oil, track, ground, drive.heading, x - drive.vx * past, z - drive.vz * past, half, pouring ? 1 : 0.8)
  }
}

// What falls through the hole in the block.
const rodParts = ['rod', 'piston', 'valve', 'rod', 'valve', 'piston', 'valve', 'valve'] as const

export const rodThrow: Show = {
  start(context) {
    const { drive, severity, sound, car, particles, debris, random, side } = context
    sound.bang({ crack: 1, thump: 0.7, decay: 0.07 })
    explode(context, 0.9, { roll: 0.05 * side, rise: -0.3, hold: 1.5, release: 1.2 })
    const { x, y, z } = car.anchor(anchors.sump, spot)
    for (const part of rodParts.slice(0, Math.round(4 + 4 * severity))) {
      const aside = (3 + 3 * random()) * (random() < 0.5 ? -1 : 1)
      debris.throw({ x, y, z, ...launch(drive, 0.9, aside, 1.5 * random(), 0), part })
    }
    sparks(drive, particles, random, { x, y, z }, 15)
  },
  frame(context, age, seconds) {
    const { drive, sound, car, stream: particles, random } = context
    // The broken rod clatters slower and slower.
    let moment = 0
    for (let i = 0, gap = 0.03; i < 10; i++, gap *= 1.25) {
      moment += gap
      if (reached(moment, age, seconds)) sound.tick(0.8)
    }
    drip(context, age, seconds)
    const jitter = () => (random() * 2 - 1) * 0.5
    const { x, z } = car.anchor(anchors.sump, spot),
      y = spot.y - 0.05
    // Thinner puffs at speed leave the oil on the road in sight.
    const thicker = 1 + drive.speed / 20,
      carried = 0.25 + 0.45 * Math.min(1, drive.speed / 40)
    for (let i = born(40 * thicker, 0, 3, age, seconds) + born(10 * thicker, 3, 18, age, seconds); i > 0; i--) {
      const past = random() * seconds
      particles.emit({
        x: x - drive.vx * past,
        y,
        z: z - drive.vz * past,
        age: past,
        ...launch(drive, carried, jitter(), jitter(), jitter()),
        r: 0.42,
        g: 0.45,
        b: 0.52,
        alpha: 0.7 / thicker,
        size: 0.4,
        grow: 2,
        life: 1.8,
        drag: 2.5,
        lift: 0.5,
      })
    }
    return age < 21
  },
}

// A steady fan of sparks from metal that drags along the road.
export function grind({ drive, particles, random }: ShowContext, { x, y, z }: Vec, rate: number, seconds: number) {
  for (let i = Math.floor(rate * seconds + random()); i > 0; i--) {
    const past = random() * seconds
    particles.emit({
      x: x - drive.vx * past,
      y,
      z: z - drive.vz * past,
      age: past,
      ...launch(drive, 0.8, (random() * 2 - 1) * 3, 1 + 3.5 * random(), 0),
      shape: 1,
      glow: 1,
      r: 1,
      g: 0.75,
      b: 0.35,
      alpha: 1,
      size: 0.035,
      grow: 0.035,
      life: 0.35 + 0.5 * random(),
      drag: 0.5,
      lift: -9.8,
    })
  }
}

export const exhaustDrop: Show = {
  start({ sound, beat, shake }) {
    sound.clang(0.7)
    sound.bang({ crack: 0.3, thump: 0.4, decay: 0.05 })
    shake(0.5)
    beat({ rise: -0.5, push: 0.6, attack: 0.25, hold: 1.2, release: 1.5 })
  },
  frame(context, age, seconds) {
    const { drive, car, sound, particles, outlets, reduced } = context
    const bounce = 0.43 * (1 - Math.exp(-age / 0.06) * Math.cos(18 * age))
    car.setExhaustDrop(Math.min(0.47, bounce + 0.03 * Math.sin(40 * age) * Math.min(1, drive.speed / 20)))
    const dragging = drive.speed > 3 && !drive.airborne
    sound.scrape(dragging ? Math.min(1, drive.speed / 25) : 0)
    if (!dragging) return true
    for (const { x, y, z } of outlets) {
      grind(context, { x, y, z }, 40 + 110 * Math.min(1, drive.speed / 30), seconds)
      // A steady light where the metal touches the road.
      if (!reduced)
        particles.emit({
          x,
          y,
          z,
          vx: drive.vx,
          vy: 0,
          vz: drive.vz,
          shape: 2,
          glow: 1,
          r: 1,
          g: 0.6,
          b: 0.25,
          alpha: 0.2,
          size: 0.4,
          grow: 0.4,
          life: 0.05,
        })
    }
    return true
  },
}
