// Shows what the car has suffered: its shape, its lamps and its windows. Presentation only. It watches the drive and never writes it.
import * as THREE from 'three'
import type { Crush } from '../car-bodywork.ts'
import { pieceIndex, type Piece } from '../car-parts.ts'
import type { Drive } from './course.ts'
import { lamps, panes, type Dent, type LampState } from './damage.ts'
import type { Debris } from './debris.ts'
import type { GlassPebbles } from './glass-pebbles.ts'
import type { createLimpingWheels } from './limping-wheels.ts'
import type { createLooseParts } from './loose-parts.ts'
import type { createRadiatorSteam } from './radiator-steam.ts'
import type { Particles } from './particles.ts'

export type DamagedCar = {
  dent(dent: Dent): void
  crush(crush: Crush): void
  beat(): void
  skin: { poses: THREE.Matrix4[]; looks: THREE.Vector4[] }
  anchor(point: readonly [number, number, number], target: THREE.Vector3): THREE.Vector3
  group: THREE.Object3D
}

export type DamageSound = {
  glass(level: number): void
  shatter(level: number): void
  tick(level: number): void
}

type Corner = readonly [number, number, number]
// The corners of each window, in the space of the model, and the way out of the car through it.
const frames = panes.map((name): { corners: readonly Corner[]; out: Corner; count: number } => {
  if (name === 'windscreen')
    return {
      corners: [
        [-0.75, 0.93, -1.05],
        [0.75, 0.93, -1.05],
        [0.62, 1.37, -0.46],
        [-0.62, 1.37, -0.46],
      ],
      out: [0, 0.5, -0.87],
      count: 90,
    }
  if (name === 'rearWindow')
    return {
      corners: [
        [-0.75, 0.93, 1.77],
        [0.75, 0.93, 1.77],
        [0.62, 1.37, 1.36],
        [-0.62, 1.37, 1.36],
      ],
      out: [0, 0.5, 0.87],
      count: 80,
    }
  const s = name.startsWith('left') ? -1 : 1,
    z = name.endsWith('Front') ? [-0.95, -0.36, 0.42] : [0.51, 1.63, 1.25]
  return {
    corners: name.endsWith('Front')
      ? [
          [s * 0.81, 0.95, z[0]],
          [s * 0.7, 1.37, z[1]],
          [s * 0.7, 1.37, z[2]],
          [s * 0.81, 0.95, z[2]],
        ]
      : [
          [s * 0.81, 0.95, z[0]],
          [s * 0.7, 1.37, z[0]],
          [s * 0.7, 1.37, z[2]],
          [s * 0.81, 0.95, z[1]],
        ],
    out: [s, 0.15, 0],
    count: 65,
  }
})

const lampStates: readonly LampState[] = ['whole', 'cracked', 'broken', 'hanging']
// Where the wire of each lamp comes out of the body, and how long it is.
const sockets = lamps.map((name, i) => ({
  x: (i % 2 ? 1 : -1) * (i < 2 ? 0.56 : 0.58),
  y: 0.733,
  z: i < 2 ? -1.975 : 1.975,
  end: i < 2 ? -1 : 1,
  spot: i < 2 ? (name.replace('head', 'spot') as Piece) : undefined,
}))
const wire = 0.23

export function createDamageEffects(...args: ConstructorParameters<typeof DamageEffectsSession>) {
  return new DamageEffectsSession(...args).api()
}

class DamageEffectsSession {
  car
  particles
  debris
  pebbles
  loose
  wheels
  steam
  sound
  random
  dents = 0
  crushed = 0
  clean = true
  shown: LampState[]
  cracked
  swings
  spot = new THREE.Vector3()
  out = new THREE.Vector3()
  step
  turn
  quiet = 0
  before = 0
  spread
  constructor({
    car,
    particles,
    debris,
    pebbles,
    loose,
    wheels,
    steam,
    sound,
    random = Math.random,
  }: {
    car: DamagedCar
    particles: Pick<Particles, 'emit'>
    debris: Pick<Debris, 'throw'>
    pebbles: Pick<GlassPebbles, 'throw' | 'update' | 'clear'>
    loose: Pick<ReturnType<typeof createLooseParts>, 'observe' | 'render' | 'reset'>
    wheels: Pick<ReturnType<typeof createLimpingWheels>, 'observe' | 'render' | 'reset'>
    steam: Pick<ReturnType<typeof createRadiatorSteam>, 'render' | 'reset'>
    sound: DamageSound
    random?: () => number
  }) {
    this.car = car
    this.particles = particles
    this.debris = debris
    this.pebbles = pebbles
    this.loose = loose
    this.wheels = wheels
    this.steam = steam
    this.sound = sound
    this.random = random

    this.shown = lamps.map(() => 'whole')
    this.cracked = panes.map(() => 0)
    // How each hanging lamp swings, along the car and across it, in radians and rad/s.
    this.swings = lamps.map(() => ({ along: 0, across: 0, alongRate: 0, acrossRate: 0 }))

    this.step = new THREE.Matrix4()
    this.turn = new THREE.Euler()

    this.spread = (reach: number) => (random() * 2 - 1) * reach
  }

  glint = (x: number, y: number, z: number, vx: number, vy: number, vz: number, r = 1, g = 1, b = 0.95) => {
    this.particles.emit({
      x,
      y,
      z,
      vx,
      vy,
      vz,
      shape: 1,
      glow: 1,
      r,
      g,
      b,
      alpha: 0.9,
      size: 0.028,
      grow: 0.02,
      life: 0.25 + 0.35 * this.random(),
      drag: 0.8,
      lift: -9,
    })
  }

  // The pane leaves its frame as a shower of lumps, out of the car and on with it.
  shower = (drive: Drive, index: number) => {
    const {
      corners: [a, b, c, d],
      out: way,
      count,
    } = frames[index]
    this.out.set(...way).transformDirection(this.car.group.matrixWorld)
    for (let i = 0; i < count; i++) {
      const u = this.random(),
        v = this.random(),
        corner = (k: 0 | 1 | 2) => (a[k] * (1 - u) + b[k] * u) * (1 - v) + (d[k] * (1 - u) + c[k] * u) * v
      const { x, y, z } = this.car.anchor([corner(0), corner(1), corner(2)], this.spot)
      const burst = 1 + 4.5 * this.random() ** 2,
        keep = 0.55 + 0.35 * this.random()
      const vx = keep * drive.vx + burst * this.out.x + this.spread(1),
        vy = 0.6 * drive.verticalSpeed + burst * this.out.y + 1.6 * this.random(),
        vz = keep * drive.vz + burst * this.out.z + this.spread(1)
      this.pebbles.throw(x, y, z, vx, vy, vz)
      if (i % 3 === 0) this.glint(x, y, z, 1.3 * vx, vy + 1, 1.3 * vz)
      if (i % 9 === 0)
        this.particles.emit({
          x,
          y,
          z,
          vx: vx * 0.8,
          vy: 0.4,
          vz: vz * 0.8,
          r: 0.9,
          g: 0.95,
          b: 0.95,
          alpha: 0.35,
          size: 0.25,
          grow: 0.9,
          life: 0.5 + 0.4 * this.random(),
          drag: 2.5,
        })
    }
    if (this.quiet > 0) return this.sound.glass(0.6)
    this.quiet = 0.05
    this.sound.shatter(1)
  }

  showLamp = (drive: Drive, lamp: number, state: LampState, restoring: boolean) => {
    const name = lamps[lamp],
      { x, y, z, spot: round } = sockets[lamp],
      look = this.car.skin.looks[pieceIndex[name]],
      level = lampStates.indexOf(state)
    const crack = level ? 1 : 0,
      dark = state === 'broken' ? 1 : 0
    look.set(crack, dark, x + 0.05, y + 0.02)
    if (round) this.car.skin.looks[pieceIndex[round]].set(crack, dark, 0.42 * x, 0.62)
    Object.assign(this.swings[lamp], { along: 0.5, across: this.spread(0.6), alongRate: 5, acrossRate: this.spread(4) })
    if (restoring || state === 'whole') return
    if (state === 'cracked') return this.sound.tick(1)
    this.sound.glass(0.75)
    const place = this.car.anchor([x, y, 1.07 * z], this.spot)
    const tail = lamp > 1
    for (let i = 0; i < 9; i++)
      this.glint(
        place.x,
        place.y,
        place.z,
        0.8 * drive.vx + this.spread(3),
        1 + 2 * this.random(),
        0.8 * drive.vz + this.spread(3),
        1,
        tail ? 0.25 : 0.95,
        tail ? 0.12 : 0.75,
      )
    for (let i = 0; i < 4; i++)
      this.debris.throw({
        x: place.x + this.spread(0.12),
        y: place.y,
        z: place.z + this.spread(0.12),
        vx: 0.7 * drive.vx + this.spread(1.6),
        vy: 1 + 1.4 * this.random(),
        vz: 0.7 * drive.vz + this.spread(1.6),
        part: tail ? 'redShard' : 'glassShard',
        spin: 14,
        life: 14,
      })
  }

  // The unit hangs from its socket on its wire and swings with the car.
  dangle = (drive: Drive, lamp: number, seconds: number, push: number) => {
    const { x, y, z, end } = sockets[lamp],
      swing = this.swings[lamp]
    const lateral = Math.max(-12, Math.min(12, drive.yawRate * drive.forwardSpeed)),
      rattle = Math.min(1, drive.speed / 25)
    for (let left = Math.min(seconds, 0.1); left > 0; left -= 0.01) {
      const dt = Math.min(0.01, left)
      swing.alongRate += (-34 * swing.along - 1.6 * swing.alongRate + end * push * 1.4 + this.spread(60) * rattle) * dt
      swing.acrossRate += (-34 * swing.across - 1.6 * swing.acrossRate - 3 * lateral + this.spread(60) * rattle) * dt
      swing.along += swing.alongRate * dt
      swing.across += swing.acrossRate * dt
    }
    swing.along = Math.max(-0.5, Math.min(1.1, swing.along))
    swing.across = Math.max(-1, Math.min(1, swing.across))
    const inward = end < 0 ? drive.harm.noseCrush : drive.harm.tailCrush,
      at = z - end * 0.95 * inward
    // The wire bends down over the edge of the socket.
    this.car.skin.poses[pieceIndex[lamps[lamp]]]
      .makeTranslation(x, y - 0.04, at + end * 0.02)
      .multiply(this.step.makeRotationFromEuler(this.turn.set(end * (1.28 - swing.along), 0, swing.across, 'ZXY')))
      .multiply(this.step.makeTranslation(-x, -y, -(at - end * wire)))
  }

  reset = () => {
    if (this.dents || this.crushed) this.car.beat()
    this.dents = this.crushed = this.quiet = this.before = 0
    if (this.clean) return
    this.clean = true
    this.loose.reset()
    this.wheels.reset()
    this.steam.reset()
    this.shown = lamps.map(() => 'whole')
    this.cracked.fill(0)
    for (const name of lamps) this.car.skin.poses[pieceIndex[name]].identity()
    for (const look of this.car.skin.looks) look.set(0, 0, 0, 0)
    this.pebbles.clear()
  }

  // Once per tick.
  onObserve = (drive: Drive, restoring = false) => {
    const { harm } = drive
    if (harm.dentCount < this.dents) this.reset()
    if (harm.dentCount !== this.dents) {
      for (const dent of harm.dents.slice(-Math.min(harm.dents.length, harm.dentCount - this.dents))) this.car.dent(dent)
      this.dents = harm.dentCount
    }
    const sum = harm.noseCrush + harm.tailCrush + harm.roofLeft + harm.roofRight
    if (sum !== this.crushed) this.car.crush(harm)
    this.crushed = sum
    if (!restoring && !harm.outcomes && this.clean && !harm.slams && !drive.wreck?.rest) return
    this.clean = false
    for (let i = 0; i < this.shown.length; i++)
      if (harm.lamps[i] !== this.shown[i]) {
        this.shown[i] = harm.lamps[i]
        this.showLamp(drive, i, this.shown[i], restoring)
      }
    for (let i = 0; i < this.cracked.length; i++) {
      const pane = harm.panes[i],
        amount = pane.burst ? 2 : pane.crack
      if (amount === this.cracked[i]) continue
      this.cracked[i] = amount
      this.car.skin.looks[pieceIndex[panes[i]]].set(
        amount,
        0,
        i < 2 ? pane.right : -pane.ahead,
        Math.max(0.95, Math.min(1.3, pane.up + 0.3)),
      )
      if (restoring) continue
      if (pane.burst) this.shower(drive, i)
      else this.sound.glass(0.45)
    }
    this.loose.observe(drive, restoring)
    this.wheels.observe(drive, restoring)
  }

  onRender = (drive: Drive, seconds: number) => {
    this.quiet -= seconds
    this.pebbles.update(seconds)
    if (this.clean || seconds <= 0) return
    const push = Math.max(-20, Math.min(20, (drive.forwardSpeed - this.before) / seconds))
    this.before = drive.forwardSpeed
    for (let i = 0; i < this.shown.length; i++) if (this.shown[i] === 'hanging') this.dangle(drive, i, seconds, push)
    this.loose.render(drive, seconds)
    this.wheels.render(drive, seconds)
    this.steam.render(drive, seconds)
  }

  api() {
    const owner = this
    return {
      reset: owner.reset,
      observe: this.onObserve,
      render: this.onRender,
    }
  }
}
