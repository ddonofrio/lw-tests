import {
  type ShowContext,
  paint,
  type FailureCar,
  spot,
  launch,
  type Show,
  reached,
  explode,
  sparks,
  shows,
  geyserFlow,
  born,
  type FailureSound,
  burn,
} from './failure-shows.ts'
import type { Drive } from './course.ts'
import { oilFlood, silence, type ComboId } from './combos.ts'
import { anchors } from '../rally-car.ts'
import { MachineGunSession, doused, flare, smokeRings, pressureCooker, exhaustCannon, fuse, torch } from './exhaust-shows.ts'
import { debrisDrag, type Chunk } from './debris.ts'
import type { BatchedMesh } from 'three'

// A line of fuel or oil behind the car. It lights where a front of flame passes over it.
export function fuelLine(...args: ConstructorParameters<typeof FuelLineSession>) {
  return new FuelLineSession(...args).api()
}

class FuelLineSession {
  track
  half
  points: { x: number; y: number; z: number; heading: number; at: number; lit: number }[] = []
  length = 0
  constructor(track: number, half: number) {
    this.track = track
    this.half = half
  }

  // Pour at the place where the car is now. The points are close enough to join into a strip.
  onPour = ({ drive, car }: ShowContext, from: readonly [number, number, number], seconds: number) => {
    if (drive.speed < 1) return
    this.length = pourAt(this.points, this.length, drive, car, from, seconds)
  }

  // Light everything between two distances along the line, in the direction the front runs.
  onLight = ({ fire, ground }: ShowContext, from: number, to: number, age: number) => {
    const passed = this.points.filter(({ at, lit }) => lit === Infinity && at > Math.min(from, to) && at <= Math.max(from, to))
    if (to < from) passed.reverse()
    for (const point of passed) {
      point.lit = age
      paint(fire, to < from ? this.track + 1 : this.track, ground, point.heading, point.x, point.z, this.half, 1)
    }
  }

  // Flames along what burns. Most of the line is soon behind the camera, so they gather in the last metres.
  onBurn = ({ stream, random }: ShowContext, age: number, seconds: number, rate: number, reach = 14) => {
    const burning = this.points.filter(({ at, lit }) => age - lit >= 0 && age - lit < 4 && this.length - at < reach)
    if (!burning.length) return
    const spread = (amount: number) => (random() * 2 - 1) * amount
    for (let i = Math.floor(rate * seconds + random()); i > 0; i--) {
      const { x, y, z } = burning[Math.floor(random() * burning.length)]
      stream.emit({
        x: x + spread(this.half),
        y,
        z: z + spread(this.half),
        vx: spread(0.4),
        vy: 1.6 + 1.6 * random(),
        vz: spread(0.4),
        glow: 1,
        r: 1,
        g: 0.3 + 0.3 * random(),
        b: 0.06,
        alpha: 1,
        size: 0.28,
        grow: 0.55 + 0.4 * random(),
        life: 0.3 + 0.35 * random(),
        drag: 1,
        lift: 3,
      })
      if (random() < 0.12)
        stream.emit({
          x,
          y: y + 0.4,
          z,
          vx: 0,
          vy: 1.5,
          vz: 0,
          r: 0.025,
          g: 0.025,
          b: 0.025,
          alpha: 0.5,
          size: 0.5,
          grow: 2.2,
          life: 2,
          drag: 1,
          lift: 0.7,
        })
    }
  }

  // A bright head of flame at one distance along the line.
  onHead = ({ particles, random }: ShowContext, at: number, size: number) => {
    const point = this.points.find(point => point.at >= at)
    if (!point) return
    const { x, y, z } = point
    for (let i = 0; i < 3; i++)
      particles.emit({
        x,
        y: y + 0.1,
        z,
        vx: random() - 0.5,
        vy: 2 + 2 * random(),
        vz: random() - 0.5,
        glow: 1,
        r: 1,
        g: 0.5 + 0.3 * random(),
        b: 0.12,
        alpha: 1,
        size,
        grow: 1.6 * size,
        life: 0.15 + 0.15 * random(),
        lift: 3,
      })
  }

  api() {
    const owner = this
    return {
      get length() {
        return owner.length
      },
      pour: this.onPour,
      light: this.onLight,
      burn: this.onBurn,
      head: this.onHead,
    }
  }
}

function pourAt(
  points: { x: number; y: number; z: number; heading: number; at: number; lit: number }[],
  length: number,
  drive: Drive,
  car: FailureCar,
  from: readonly [number, number, number],
  seconds: number,
) {
  const { x, y, z } = car.anchor(from, spot)
  const steps = Math.max(1, Math.ceil((drive.speed * seconds) / 0.6))
  for (let i = steps - 1; i >= 0; i--) {
    const past = (seconds * i) / steps
    length += (drive.speed * seconds) / steps
    appendFuel(points, length, drive, x, y, z, past)
  }
  if (points.length > 512) points.splice(0, points.length - 512)
  return length
}

function appendFuel(
  points: { x: number; y: number; z: number; heading: number; at: number; lit: number }[],
  length: number,
  drive: Drive,
  x: number,
  y: number,
  z: number,
  past: number,
) {
  points.push({
    x: x - drive.vx * past,
    y,
    z: z - drive.vz * past,
    heading: Math.atan2(drive.vz, drive.vx),
    at: length,
    lit: Infinity,
  })
}

// Flames that come out from under the car on both sides and behind it.
function lick({ drive, car, stream, random }: ShowContext, heat: number, seconds: number) {
  const spread = (reach: number) => (random() * 2 - 1) * reach
  for (let i = Math.floor(260 * heat * seconds + random()); i > 0; i--) {
    const side = random() < 0.5 ? -1 : 1,
      behind = random() < 0.4,
      past = random() * seconds
    const { x, y, z } = car.anchor(behind ? [spread(0.7), 0.15, 2] : [0.95 * side, 0.15, -1.4 + 3 * random()], spot)
    stream.emit({
      x: x - drive.vx * past,
      y,
      z: z - drive.vz * past,
      age: past,
      ...launch(drive, 0.85, behind ? spread(0.5) : side * (0.4 + 0.6 * random()), 1.4 + 1.8 * random(), 0),
      glow: 1,
      r: 1,
      g: 0.3 + 0.3 * random(),
      b: 0.06,
      alpha: 1,
      size: 0.25,
      grow: 0.6 + 0.4 * random(),
      life: 0.25 + 0.35 * random(),
      drag: 1.2,
      lift: 3,
    })
    if (random() < 0.1)
      stream.emit({
        x,
        y: y + 0.5,
        z,
        ...launch(drive, 0.6, 0, 2, 0),
        r: 0.025,
        g: 0.025,
        b: 0.025,
        alpha: 0.5,
        size: 0.5,
        grow: 2.2,
        life: 1.8,
        drag: 1.2,
        lift: 0.8,
      })
  }
}

// The oil on the road catches fire behind the car. One front runs back under the camera and the other chases the car.
function oilFire(): Show {
  const line = fuelLine(2, 0.42)
  let ahead = 0,
    behind = 0,
    caught = Infinity
  return {
    frame(context, age, seconds) {
      const { drive, sound, side, random } = context
      const start = 0.8
      if (age < oilFlood) line.pour(context, anchors.sump, seconds)
      if (age < start) return true
      if (reached(start, age, seconds)) {
        ahead = behind = Math.max(0, line.length - 7)
        sound.bang({ crack: 0.2, thump: 0.7, decay: 0.2 })
        context.beat({ rise: 1.1, push: -2, attack: 0.35, hold: 2.5, release: 2 })
      }
      const further = Math.min(line.length, ahead + (drive.speed + 8) * seconds)
      line.light(context, ahead, further, age)
      line.light(context, behind, behind - 14 * seconds, age)
      ahead = further
      behind -= 14 * seconds
      if (caught === Infinity) {
        line.head(context, ahead, 0.5)
        if (line.length - ahead < 0.7) {
          caught = age
          explode(context, 0.7, { fov: 3, roll: 0.04 * side, attack: 0.05, hold: 0.3, release: 0.8 })
          const { x, y, z } = context.car.anchor(anchors.sump, spot)
          sparks(drive, context.particles, random, { x, y, z }, 15)
        }
      }
      line.burn(context, age, seconds, 340)
      const heat = caught === Infinity ? 0 : age < caught + 12 ? 0.55 : 0.1
      if (heat) lick(context, heat, seconds)
      sound.fire(Math.max(heat, 0.35))
      return true
    },
  }
}

// Every lift of the throttle fires a volley through the broken exhaust.
function machineGun(...args: ConstructorParameters<typeof MachineGunSession>): Show {
  return new MachineGunSession(...args).api()
}

const fireOut: Show = {
  start(context) {
    shows.engineFire!.start!(context)
  },
  frame(context, age, seconds) {
    const { drive, sound, car, particles, stream, random, param, side } = context
    const returns = param(1) < 0.5
    const spread = (reach: number) => (random() * 2 - 1) * reach
    if (reached(1.6, age, seconds)) car.setSoot('front')
    if (reached(doused, age, seconds)) {
      shows.geyser!.start!(context)
      const { x, y, z } = car.anchor(anchors.engine, spot)
      for (let i = 0; i < 55; i++)
        particles.emit({
          x: x + spread(0.8),
          y,
          z: z + spread(0.8),
          ...launch(drive, 0.9, spread(4), 1 + 4 * random(), spread(3)),
          r: 0.95,
          g: 0.95,
          b: 0.95,
          alpha: 0.6,
          size: 0.6,
          grow: 3.2 + random(),
          life: 1.6 + random(),
          drag: 1.8,
          lift: 0.5,
        })
    }
    igniteReturn(context, age, seconds, drive, sound, car, side, returns)
    if (age >= doused && !(returns && age > flare)) {
      const since = age - doused
      geyserFlow(context, since, seconds, 1.4)
      sound.steam(Math.max(0.15, 1 - since / 10))
      // The wet, hot nose goes on steaming at both sides.
      for (let i = born(26, 0.3, 14, since, seconds); i > 0; i--)
        stream.emit({
          ...car.anchor([spread(0.9), 0.9, -1.4], spot),
          ...launch(drive, 0.9, spread(1), 1.6 + random(), 0),
          r: 0.9,
          g: 0.9,
          b: 0.9,
          alpha: 0.4,
          size: 0.4,
          grow: 2,
          life: 1.6,
          drag: 1.4,
          lift: 0.5,
        })
    } else if (age > flare) sound.steam(0)
    return true
  },
}

function igniteReturn(
  context: ShowContext,
  age: number,
  seconds: number,
  drive: Drive,
  sound: FailureSound,
  car: FailureCar,
  side: 1 | -1,
  returns: boolean,
) {
  if (returns && reached(flare, age, seconds)) {
    explode(context, 1, { push: -1.2, fov: 4, roll: 0.05 * side, attack: 0.05, hold: 0.5, release: 1 })
    const { x, y, z } = car.anchor(anchors.engine, spot)
    context.fireballs.ignite({ x, y: y + 0.4, z, radius: 1.2, life: 0.9, vx: drive.vx, vz: drive.vz })
  }
  const heat = age < doused ? Math.min(1, age / 1.4) : returns && age > flare ? Math.max(0.15, 1 - (age - flare) / 14) : 0
  if (heat) {
    burn(context, heat, seconds, [anchors.cowl, ...anchors.arches])
    sound.fire(heat)
  } else sound.fire(0)
}

// One piston leaves through the bonnet, straight up. The camera follows it, and a while later it is back.
const fired = 0.55,
  climb = 17

// Loose parts lose speed to the air, and the trail has to stay on the piston.
const reachOf = (t: number) => (1 - Math.exp(-debrisDrag * t)) / debrisDrag

const heightOf = (t: number) => (climb + 9.81 / debrisDrag) * reachOf(t) - (9.81 / debrisDrag) * t

const lands = 3.25

// seconds from the shot to the road
function pistonShot(...args: ConstructorParameters<typeof PistonShotSession>): Show {
  return new PistonShotSession(...args).api()
}

class PistonShotSession {
  from!: Drive | undefined
  x = 0
  y = 0
  z = 0
  vx = 0
  vz = 0
  constructor() {}

  onFrame = (context: ShowContext, age: number, seconds: number) => {
    const { drive, sound, car, debris, particles, random, reduced } = context
    if (reached(fired, age, seconds)) {
      const at = this.beginShot(context, drive, car, debris)
      sound.whistle(0.5)
      sparks(drive, particles, random, at, 25)
    }
    const flown = age - fired
    if (!this.from || flown > lands + 0.2) return !this.from
    const since = Math.min(flown, lands),
      slowed = Math.exp(-debrisDrag * since)
    const place = (t: number) => ({ x: this.x + this.vx * reachOf(t), y: this.y + heightOf(t), z: this.z + this.vz * reachOf(t) })
    // A thick white trail, laid point by point so that it is a line in the sky.
    for (let i = Math.floor(120 * seconds + random()); i > 0 && flown < lands; i--) {
      const past = random() * seconds
      particles.emit({
        ...place(Math.max(0, since - past)),
        vx: 0.9 * this.vx,
        vy: 0,
        vz: 0.9 * this.vz,
        r: 0.93,
        g: 0.93,
        b: 0.93,
        alpha: 0.65,
        size: 0.22,
        grow: 0.7,
        life: 1.5,
        drag: 0.1,
      })
    }
    if (!reduced && flown < lands)
      particles.emit({
        ...place(since),
        vx: this.vx * slowed,
        vy: (climb + 9.81 / debrisDrag) * slowed - 9.81 / debrisDrag,
        vz: this.vz * slowed,
        glow: 1,
        r: 1,
        g: 0.55,
        b: 0.15,
        alpha: 1,
        size: 0.3,
        grow: 0.3,
        life: 0.05,
      })
    return this.landPiston(context, age, seconds, sound)
  }

  api() {
    return { frame: this.onFrame }
  }

  landPiston(context: ShowContext, age: number, seconds: number, sound: FailureSound) {
    if (reached(fired + lands, age, seconds)) {
      sound.clang(1)
      sound.tick(1)
      context.shake(0.35)
    }
    return true
  }

  beginShot(
    context: ShowContext,
    drive: Drive,
    car: FailureCar,
    debris: Pick<
      {
        mesh: BatchedMesh
        clear: () => void
        throw: (chunk: Chunk) => void
        update: (seconds: number, onBounce?: (x: number, y: number, z: number, speed: number) => void) => void
        stats: () => { capacity: number; live: number }
        dispose: () => void
      },
      'throw'
    >,
  ) {
    this.from = drive
    const at = car.anchor(anchors.engine, spot)
    ;({ x: this.x, y: this.y, z: this.z } = at)
    // It keeps a little less than the speed of the car, so it stays in the picture on its way up.
    ;({ vx: this.vx, vz: this.vz } = launch(drive, 0.95, 0.6 * context.side, 0, 0))
    debris.throw({ x: this.x, y: this.y, z: this.z, vx: this.vx, vy: climb, vz: this.vz, part: 'piston', spin: 16, life: 12 })
    explode(context, 0.9, { look: 2.5, push: -2.5, fov: 5, attack: 0.12, hold: 1.7, release: 1 })
    return at
  }
}

// A puff, a dead engine and nothing else, while the camera leans in. The real failure follows.
const falseAlarm: Show = {
  start(context) {
    shows.puff!.start!(context)
    context.beat({ push: 1.5, look: 0.3, roll: 0.02 * context.side, attack: 0.7, hold: silence - 0.1, release: 0.15 })
  },
  frame(context, age, seconds) {
    if (age >= silence) return false
    // Metal that cools down, slower and slower.
    for (const moment of [0.7, 0.95, 1.3, 1.8]) if (reached(moment, age, seconds)) context.sound.tick(0.35)
    return shows.puff!.frame!(context, age, seconds)
  },
}

// A combo without a show of its own is played by the show of its outcome.
export const comboShows: Partial<Record<ComboId, Show>> = {
  smokeRings,
  pressureCooker,
  exhaustCannon,
  fireOut,
  falseAlarm,
  // These remember what they did, so every failure gets its own.
  get oilFire() {
    return oilFire()
  },
  get machineGun() {
    return machineGun()
  },
  get fuse() {
    return fuse()
  },
  get torch() {
    return torch()
  },
  get pistonShot() {
    return pistonShot()
  },
}
