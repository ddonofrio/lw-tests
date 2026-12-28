import {
  type ShowContext,
  reached,
  type FailureCar,
  flameJet,
  exhale,
  type Show,
  shows,
  geyserFlow,
  spot,
  launch,
  paint,
  type FailureSound,
  explode,
  fling,
  torch as burnPiece,
  sparks,
} from './failure-shows.ts'
import { emitSparks } from './exhaust.ts'
import type { Vector3 } from 'three'
import { ringsEnd } from './combos.ts'
import { fuelLine } from './combo-shows.ts'
import { failureMoment } from './failure.ts'
import { anchors } from '../rally-car.ts'
import type { Flying } from './props.ts'

export class MachineGunSession {
  flames
  open = false
  rest = 0
  volley: number[] = []
  hop = 0
  heat = 0
  constructor() {
    this.flames = [0, 0] // seconds that the flame of each pipe still lasts
  }

  onFrame = (context: ShowContext, age: number, seconds: number) => {
    const { drive, sound, car, particles, outlets, backward, reduced, random, param, shake } = context
    if (drive.engineFailed) {
      car.setExhaustHeat((this.heat = Math.max(0, this.heat - seconds / 6)))
      return this.heat > 0
    }
    this.rest -= seconds
    const lifted = this.open && drive.throttle < 0.1
    this.open = drive.throttle > 0.4
    // The first volley comes with the failure, so nobody has to find out how.
    const first = reached(0.45, age, seconds)
    if (first || (lifted && this.rest <= 0 && drive.rpm > 2200)) {
      const shots = first ? 9 : 5 + Math.floor(5 * random())
      this.volley = Array.from({ length: shots }, (_, i) => i * (0.075 + 0.02 * param(1)) + 0.012 * random())
      this.rest = 0.6
    }
    const due = this.volley.filter(delay => delay <= 0).length
    this.volley = this.volley.filter(delay => delay > 0).map(delay => delay - seconds)
    for (let i = 0; i < due; i++) {
      const pipe = (this.volley.length + i) % outlets.length,
        outlet = outlets[pipe]
      this.flames[pipe] = 0.09
      sound.pop(0.65)
      shake(0.16)
      emitSparks(particles, random, outlet, backward, drive.vx, drive.vz, 5)
      emitSmoke(context, outlet)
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
          alpha: 0.35,
          size: 2.6,
          grow: 2.6,
          life: 0.06,
        })
      this.hop = 1
      this.heat = Math.min(1, this.heat + 0.12)
    }
    return this.fadeFlames(context, seconds, car, outlets)
  }

  api() {
    return { frame: this.onFrame }
  }

  recoil(seconds: number, car: FailureCar) {
    // The recoil throws the loose pipes up off the road.
    if (this.hop > 0.02) {
      car.setExhaustDrop(0.43 - 0.2 * this.hop)
      this.hop *= Math.exp(-seconds / 0.05)
    }
    this.heat = Math.max(0, this.heat - seconds / 14)
    car.setExhaustHeat(this.heat)
    return true
  }

  fadeFlames(context: ShowContext, seconds: number, car: FailureCar, outlets: readonly Vector3[]) {
    this.flames.forEach((left, pipe) => {
      if (left <= 0) return
      this.flames[pipe] -= seconds
      flameJet(context, outlets[pipe], Math.ceil(420 * seconds), seconds)
    })
    return this.recoil(seconds, car)
  }
}

function emitSmoke(context: ShowContext, outlet: Vector3) {
  exhale(context, outlet, 0.6, 2, 0.4, { r: 0.03, g: 0.03, b: 0.03, alpha: 0.4, size: 0.2, grow: 1.1, life: 1, drag: 1.5, lift: 0.5 }, 0, 1)
}

// The bang blows the white smoke out in big rings, and the camera flies through them.
export const smokeRings: Show = {
  start(context) {
    context.beat({ push: -1.5, look: 0.5, attack: 0.2, hold: 1.8, release: 1.2 })
  },
  frame(context, age, seconds) {
    const { drive, sound, outlets, backward, particles, param } = context
    const [left, right = left] = outlets
    for (let ring = 0; ring < 3 + Math.floor(3 * param(1)); ring++) {
      if (!reached(0.15 + 0.3 * ring, age, seconds)) continue
      sound.bang({ crack: 0, thump: 0.6, decay: 0.07 })
      context.shake(0.2)
      const level = Math.hypot(backward.x, backward.z) || 1
      const sx = -backward.z / level,
        sz = backward.x / level
      for (let i = 0; i < 30; i++) {
        const angle = (i * Math.PI) / 15,
          aside = Math.cos(angle),
          up = Math.sin(angle)
        particles.emit({
          x: (left.x + right.x) / 2 + sx * aside * 0.45,
          y: left.y + 0.45 + up * 0.45,
          z: (left.z + right.z) / 2 + sz * aside * 0.45,
          vx: drive.vx + backward.x * 6 + sx * aside * 1.7,
          vy: 1.7 + up * 1.7,
          vz: drive.vz + backward.z * 6 + sz * aside * 1.7,
          r: 0.95,
          g: 0.95,
          b: 0.95,
          alpha: 0.85,
          size: 0.3,
          grow: 0.85,
          life: 1.7,
          drag: 0.08,
        })
      }
    }
    return age < ringsEnd
  },
}

// Steam builds up under a bonnet that will not open, until it does.
const cooked = 1.5

export const pressureCooker: Show = {
  start(context) {
    context.sound.whistle(0.7)
    context.beat({ push: 1.4, look: 0.5, attack: 0.6, hold: cooked, release: 0.2 })
  },
  frame(context, age, seconds) {
    const { drive, sound, car, stream, reduced, random } = context
    if (reached(cooked, age, seconds)) {
      shows.bonnetPop!.start!(context)
      sound.whistle(1)
      context.shake(0.3, 0.15)
      context.beat({ push: -2.2, look: 2.4, fov: 4, attack: 0.12, hold: 2.4, release: 1.5 })
    }
    if (age >= cooked) {
      const since = age - cooked
      geyserFlow(context, since, seconds, 1.9)
      return shows.bonnetPop!.frame!(context, since, seconds)
    }
    const along = age / cooked
    sound.steam(along)
    if (!reduced) car.setBonnet((0.03 + 0.16 * along ** 2) * Math.abs(Math.sin(38 * age)))
    // The catch rattles faster and faster.
    const beats = (time: number) => Math.floor(4 * time + 5 * Math.max(0, time) ** 2)
    if (beats(age) > beats(age - seconds)) sound.tick(0.5 + 0.5 * along)
    context.shake(0.7 * along * seconds)
    // Jets of steam from the seams, longer and longer.
    for (let i = Math.floor((40 + 130 * along) * seconds + random()); i > 0; i--) {
      const at = random() < 0.5 ? -1 : 1,
        past = random() * seconds
      const { x, y, z } = car.anchor([at * 0.8, 0.85, -1.9 + 0.8 * random()], spot)
      stream.emit({
        x: x - drive.vx * past,
        y,
        z: z - drive.vz * past,
        age: past,
        ...launch(drive, 0.93, at * (2 + 5 * along), 1.2 + 2 * along * random(), 0),
        r: 0.95,
        g: 0.95,
        b: 0.95,
        alpha: 0.5,
        size: 0.15,
        grow: 0.9 + 0.6 * along,
        life: 0.5 + 0.4 * random(),
        drag: 1.5,
        lift: 0.5,
      })
    }
    return true
  },
}

// Fuel dribbles from the tank, lights far behind and burns up the road until it reaches the car.
const fuseRun = 1

export function fuse(): Show {
  const line = fuelLine(4, 0.22)
  let front = 0
  return {
    start({ beat }) {
      beat({ rise: 1.2, push: -2.5, attack: 0.3, hold: 1.2, release: 0.3 })
    },
    frame(context, age, seconds) {
      const { drive, oil, ground, car, sound, beat } = context
      const blast = failureMoment(drive.failures, drive.failureSeed, 'tankBlast'),
        lights = blast - fuseRun
      if (age < blast) {
        const before = line.length
        line.pour(context, anchors.tank, seconds)
        const { x, z } = car.anchor(anchors.tank, spot)
        if (line.length > before) {
          const steps = Math.max(1, Math.ceil((drive.speed * seconds) / 0.6))
          for (let i = steps - 1; i >= 0; i--) {
            const past = (seconds * i) / steps
            paint(oil, 2, ground, Math.atan2(drive.vz, drive.vx), x - drive.vx * past, z - drive.vz * past, 0.1, 0.8)
          }
        }
      }
      if (age < lights) return true
      if (reached(lights, age, seconds)) {
        front = Math.max(0, line.length - 16)
        beat({ rise: 1.2, push: -2.5, look: 0, attack: 0.25, hold: fuseRun, release: 0.3 })
      }
      if (age < blast) {
        // It gains on the car at a steady pace, however fast the car goes.
        const next = Math.max(front, line.length - (Math.min(16, line.length) * (blast - age)) / fuseRun)
        line.light(context, front, next, age)
        front = next
        line.head(context, front, 0.45)
        const along = 1 - (blast - age) / fuseRun
        sound.fire(0.3 + 0.5 * along)
        sound.steam(0.3 + 0.7 * along)
      } else line.light(context, front, line.length, age)
      line.burn(context, age, seconds, 120, 20)
      return age < blast + 5
    },
  }
}

// The wind feeds the fire through the open bonnet. The flame streams over the roof until the bonnet tears off.
const tear = 3.6

export function torch(...args: ConstructorParameters<typeof TorchSession>): Show {
  return new TorchSession(...args).api()
}

class TorchSession {
  bonnet!: Flying | undefined
  constructor() {}

  onStart = (context: ShowContext) => {
    shows.bonnetPop!.start!(context)
  }

  onFrame = (context: ShowContext, age: number, seconds: number) => {
    const { drive, car, stream, sound, side, random } = context
    this.animateBonnet(context, age, seconds, sound, side)
    const strength = Math.min(1, Math.max(0, age - 0.7) / 0.8) * (age < 9 ? 1 : Math.max(0.15, 1 - (age - 9) / 5))
    sound.fire(strength)
    const spread = (reach: number) => (random() * 2 - 1) * reach
    const fast = Math.min(1, drive.speed / 20)
    for (let i = Math.floor(330 * strength * seconds + random()); i > 0; i--) {
      const { x, y, z } = car.anchor([spread(0.5), 0.95, -1.5 + spread(0.3)], spot),
        past = random() * seconds
      stream.emit({
        x: x - drive.vx * past,
        y,
        z: z - drive.vz * past,
        age: past,
        // Up first and then back over the roof.
        ...launch(drive, 1 - 0.1 * fast, spread(0.7), 3.4 + 1.6 * random(), -5 * fast * random()),
        glow: 1,
        r: 1,
        g: 0.32 + 0.3 * random(),
        b: 0.06,
        alpha: 1,
        size: 0.35,
        grow: 1.1 + 0.7 * random(),
        life: 0.35 + 0.4 * random(),
        drag: 0.9,
        lift: 1.5,
      })
      if (random() < 0.07)
        stream.emit({
          x,
          y: y + 1.6,
          z,
          ...launch(drive, 0.75, 0, 3, 0),
          r: 0.025,
          g: 0.025,
          b: 0.025,
          alpha: 0.6,
          size: 0.8,
          grow: 3,
          life: 2,
          drag: 1,
          lift: 0.8,
        })
    }
    return true
  }

  api() {
    return { start: this.onStart, frame: this.onFrame }
  }

  animateBonnet(context: ShowContext, age: number, seconds: number, sound: FailureSound, side: 1 | -1) {
    if (age < tear) shows.bonnetPop!.frame!(context, age, seconds)
    else sound.steam(0)
    if (reached(0.7, age, seconds)) {
      sound.bang({ crack: 0, thump: 0.9, decay: 0.3 })
      context.beat({ push: -1.8, rise: 0.8, look: 1, attack: 0.5, hold: tear, release: 1.5 })
    }
    if (reached(tear, age, seconds)) {
      sound.clang(1)
      explode(context, 0.8, { look: 2, roll: 0.06 * side, attack: 0.1, hold: 0.9, release: 1.2 })
      this.bonnet = fling(context, 'bonnet', { vy: 9, spin: [8, 2, 3], radius: 0.4 }, 3.4, 1.3 * side)
    }
    if (this.bonnet && age < tear + 12) burnPiece(context, this.bonnet, 110, 25, seconds)
  }
}

// The bang shoots the loose exhaust out past the camera. What is left breathes fire under the car.
const shot = 0.3

export const exhaustCannon: Show = {
  start({ sound, car }) {
    sound.clang(0.7)
    car.setExhaustDrop(0.2)
  },
  frame(context, age, seconds) {
    const { drive, sound, car, outlets, particles, side, random } = context
    if (reached(shot, age, seconds)) {
      const { x, y, z } = outlets[0]
      const pipes = car.detach('exhausts')
      if (pipes) context.props.launch(pipes, context.scene, { ...launch(drive, 1, 1.1 * side, 5.6, -8.5), spin: [7, 2, 4], radius: 0.12 })
      explode(context, 1, { fov: 6, push: -1, roll: 0.06 * side, attack: 0.04, hold: 0.4, release: 0.9 })
      sound.clang(1)
      sparks(drive, particles, random, { x, y, z }, 30)
    }
    if (age > shot && age < shot + 0.5) for (const outlet of outlets) flameJet(context, outlet, Math.ceil(260 * seconds), seconds)
    return age < 1
  },
}

// The fire bursts the radiator, and the steam puts it out. Sometimes it does not.
export const doused = 3.6,
  flare = 7
