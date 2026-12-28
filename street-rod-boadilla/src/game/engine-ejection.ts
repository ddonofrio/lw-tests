import type { Flying } from './props.ts'
import {
  type ShowContext,
  reached,
  explode,
  spot,
  sparks,
  launch,
  type Show,
  flameJet,
  born,
  type FailureSound,
  lockUp,
  tyreSmoke,
} from './failure-particles.ts'
import { failureMoment, bit, broadsideThrow } from './failure.ts'
import { anchors } from '../rally-car.ts'
import { fling, type LayFireInput } from './failure-shows.ts'
import { comboBit, engineClimb, returnMoment } from './combos.ts'
import { burn, torch } from './fire-shows.ts'
import type { Particles } from './particles.ts'
import { paint } from './engine-shows.ts'

export class EngineEjectSession {
  engine!: Flying | undefined
  landedAt
  constructor() {
    this.landedAt = Infinity
  }
  onFrame = (context: ShowContext, age: number, seconds: number) => {
    const { drive, sound, car, particles, debris, random, side } = context
    const start = failureMoment(drive.failures, drive.failureSeed, 'engineEject')
    const now = (moment: number) => reached(moment, age, seconds)
    const spread = (reach: number) => (random() * 2 - 1) * reach
    if (now(start)) {
      explode(context, 1.5, { push: -1.5, look: 2.5, attack: 0.2, hold: 1.5, release: 1.5 })
      const { x, y, z } = car.anchor(anchors.engine, spot)
      context.fireballs.ignite({ x, y: y + 0.3, z, radius: 1.1, life: 0.8, vx: drive.vx, vz: drive.vz })
      sparks(drive, particles, random, { x, y, z }, 20)
      for (const part of ['sparkPlug', 'valve', 'sparkPlug', 'valve', 'sparkPlug', 'valve', 'sparkPlug', 'valve'] as const)
        debris.throw({
          x,
          y,
          z,
          ...launch(drive, 0.9, spread(4), 4 + 5 * random(), spread(3)),
          part,
          spin: 8 + 8 * random(),
        })
      fling(context, 'bonnet', { vy: 7, spin: [5, 2, 3], radius: 0.4 }, 3, 2 * side)
      const back = drive.combos & comboBit.returnToSender ? { behind: 0.35, side: 0 } : { behind: 3.6, side: -0.8 * side }
      this.engine = fling(context, 'engine', { vy: engineClimb(drive.failureSeed), spin: [3, 4, 1], radius: 0.3 }, back.behind, back.side)
    }
    if (this.engine && drive.combos & comboBit.returnToSender) {
      const comes = returnMoment(drive.failures, drive.failureSeed)
      if (now(comes)) {
        context.props.release(this.engine.mesh)
        car.carryEngine(this.engine.mesh)
        explode(context, 1, { rise: -0.6, push: 1.2, roll: 0.08 * side, attack: 0.05, hold: 0.7, release: 1.2 })
        sound.clang(1)
        sparks(drive, particles, random, car.anchor(anchors.roof, spot), 35)
      }
      if (age >= comes) {
        // It rides on the roof and goes on burning.
        const heat = age < comes + 14 ? 0.6 : 0.15
        burn(context, heat, seconds, [anchors.roof])
        sound.fire(heat)
        return true
      }
    }
    return this.followEngine(context, age, seconds, start, now, spread)
  }
  api() {
    return { frame: this.onFrame }
  }
  followEngine(
    context: ShowContext,
    age: number,
    seconds: number,
    start: number,
    now: (moment: number) => boolean,
    spread: (reach: number) => number,
  ) {
    const { drive, sound, debris, decals, random, beat, shake } = context
    if (this.engine) {
      if (this.engine.landed && this.landedAt === Infinity) {
        this.landedAt = age
        const { x, y, z } = this.engine.at
        decals.stamp('scorch', x, z, 1, 600)
        shake(0.5)
        beat({ rise: -0.3, hold: 0.3, release: 0.8 })
        for (const part of ['piston', 'rod', 'piston', 'rod'] as const)
          debris.throw({
            x,
            y,
            z,
            vx: 0.9 * this.engine.velocity.x + spread(3),
            vy: 2 + 2 * random(),
            vz: 0.9 * this.engine.velocity.z + spread(3),
            part,
          })
      }
      if (!this.engine.landed) {
        torch(context, this.engine, 160, 35, seconds)
        // The explosion under the bonnet would already have taken these.
        if (!(drive.failures & bit.bonnetBlast))
          (['rockerCover', 'carburettor', 'airFilter'] as const).forEach((part, i) => {
            if (!now(start + 0.4 * (i + 1))) return
            const {
              at: { x, y, z },
              velocity,
            } = this.engine!
            const aside = (2 + random()) * (i % 2 ? -1 : 1)
            debris.throw({ x, y, z, ...launch(drive, 0.9, aside, velocity.y, 0), part })
          })
      } else if (age < this.landedAt + 15) torch(context, this.engine, 40, 14, seconds)
    }
    if (age > start + 0.2) {
      const heat = age < start + 10 ? 0.3 : 0.08
      burn(context, heat, seconds, [anchors.engine])
      sound.fire(heat)
    }
    return true
  }
}

// Fuel burns in two lines behind the rear tyres.
export function fireTrails(...args: ConstructorParameters<typeof FireTrailsSession>): Show {
  return new FireTrailsSession(...args).api()
}

class FireTrailsSession {
  laid: { x: number; y: number; z: number; age: number }[] = []
  constructor() {}
  onStart = (context: ShowContext) => {
    explode(context, 1.2, { rise: 1.2, push: -1.5, fov: 3, attack: 0.5, hold: 3 + 2 * context.param(0), release: 2 })
  }
  onFrame = (context: ShowContext, age: number, seconds: number) => {
    const { drive, sound, car, stream: particles, fire, ground, outlets, random, param } = context
    const end = 3 + 2 * param(0)
    const spread = (reach: number) => (random() * 2 - 1) * reach
    const births = (rate: number) => Math.floor(rate * seconds + random())
    const pouring = age < end && drive.speed > 1 && !drive.airborne
    this.layFire({ pouring, fire, car, drive, seconds, ground, age, births, random, particles, spread })
    if (age < end) for (const outlet of outlets) flameJet(context, outlet, births(80), seconds)
    this.burnTrail(age, random, spread, births, particles, sound)
    // The hot tyres smoke on.
    for (let i = born(10, end, end + 10, age, seconds); i > 0; i--)
      for (const contact of anchors.rearContacts) {
        const { x, y, z } = car.anchor(contact, spot)
        particles.emit({
          x,
          y,
          z,
          ...launch(drive, 0.8, 0, 0.5, 0),
          r: 0.7,
          g: 0.7,
          b: 0.7,
          alpha: 0.4,
          size: 0.45,
          grow: 1.6,
          life: 1.5,
          drag: 2,
          lift: 0.4,
        })
      }
    return age < end + 10
  }
  api() {
    return { start: this.onStart, frame: this.onFrame }
  }
  burnTrail(
    age: number,
    random: () => number,
    spread: (reach: number) => number,
    births: (rate: number) => number,
    particles: Pick<Particles, 'emit'>,
    sound: FailureSound,
  ) {
    const burning = this.laid.filter(point => age - point.age < 5)
    if (burning.length) {
      const place = () => {
        const { x, y, z } = burning[Math.floor(random() * burning.length)]
        return { x: x + spread(0.2), y, z: z + spread(0.2) }
      }
      for (let i = births(60); i > 0; i--)
        particles.emit({
          ...place(),
          vx: 0,
          vy: 1.5 + random(),
          vz: 0,
          glow: 1,
          r: 1,
          g: 0.3 + 0.3 * random(),
          b: 0.06,
          alpha: 1,
          size: 0.35,
          grow: 0.9,
          life: 0.3 + 0.3 * random(),
          lift: 3,
        })
      for (let i = births(10); i > 0; i--)
        particles.emit({
          ...place(),
          vx: 0,
          vy: 1.2,
          vz: 0,
          r: 0.025,
          g: 0.025,
          b: 0.025,
          alpha: 0.5,
          size: 0.4,
          grow: 2,
          life: 2.5,
          drag: 1,
          lift: 0.6,
        })
      sound.fire(0.25)
    } else sound.fire(0)
  }
  layFire(inputData: LayFireInput) {
    const { pouring, fire, car, drive, seconds, ground, age, births, random, particles, spread } = inputData

    anchors.rearContacts.forEach((contact, track) => {
      if (!pouring) return fire.lift(track)
      const { x, y, z } = car.anchor(contact, spot)
      const steps = Math.max(1, Math.ceil((drive.speed * seconds) / 0.6))
      for (let i = steps - 1; i >= 0; i--) {
        const past = (seconds * i) / steps
        paint(fire, track, ground, Math.atan2(drive.vz, drive.vx), x - drive.vx * past, z - drive.vz * past, 0.3, 1)
      }
      this.laid.push({ x, y, z, age })
      if (this.laid.length > 128) this.laid.shift()
      // Most of the road on fire is behind the camera at speed, so the flames gather at the tyres.
      for (let i = births(110); i > 0; i--) {
        const past = random() * seconds
        particles.emit({
          x: x - drive.vx * past + spread(0.12),
          y,
          z: z - drive.vz * past + spread(0.12),
          age: past,
          ...launch(drive, 0.9, spread(0.4), 1.6 + 1.8 * random(), 0),
          glow: 1,
          r: 1,
          g: 0.3 + 0.3 * random(),
          b: 0.06,
          alpha: 1,
          size: 0.35,
          grow: 0.8,
          life: 0.3 + 0.35 * random(),
          drag: 1,
          lift: 3,
        })
      }
    })
  }
}

// The drivetrain locks and throws the car sideways. The slide itself belongs to the drive.
export const broadside: Show = {
  start(context) {
    const { side, seconds } = broadsideThrow(context.drive.failureSeed)
    lockUp(context, { yaw: -0.25 * side, roll: 0.07 * side, push: 0.8, attack: 0.3, hold: seconds, release: 1.2 })
  },
  frame(context, _age, seconds) {
    const { drive } = context
    if (Math.abs(drive.sideslip) > 0.3 && drive.speed > 3)
      tyreSmoke(context, [...anchors.frontContacts, ...anchors.rearContacts], 0.8, seconds)
    else if (drive.seized && drive.speed > 2) tyreSmoke(context, anchors.frontContacts, 0.3, seconds)
    return true
  },
}
