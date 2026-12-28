import * as THREE from 'three'
import { endings, endingBit } from './endings.ts'
import type { Beat } from './chase.ts'
import type { Obstacle } from './collision.ts'
import type { Particles } from './particles.ts'
import type { GroundDecals } from './ground-decals.ts'
import type { Ball } from './fireball.ts'
import type { Debris } from './debris.ts'
import type { SootMarks } from './soot-marks.ts'
import { flames, smoke, scorch, explode, fuel, throwFuel, raiseDust, throwDebris } from './wreck-flames.ts'
import type { Drive } from './course.ts'

type Spot = readonly [number, number, number]

export type BurningCar = {
  group: THREE.Object3D
  char(nose: number, all: number): void
  anchor(point: Spot, target: THREE.Vector3): THREE.Vector3
}

export type FireSound = {
  boom(strength: number): void
  bang(levels: { crack: number; thump: number; decay: number }): void
  fire(level: number): void
  tick(level: number): void
}

const at = Object.fromEntries(endings.map(({ id, index }) => [id, index])) as Record<(typeof endings)[number]['id'], number>

export const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))

const ramp = (value: number, from: number, to: number) => {
  const t = clamp((value - from) / (to - from))
  return t * t * (3 - 2 * t)
}

// Where it burns, in the space of the car, and how far the flames spread to each side.
export const seats: Record<'bay' | 'cabin' | 'tail', { at: Spot; wide: number; long: number }> = {
  bay: { at: [0, 0.82, -1.45], wide: 0.55, long: 0.4 },
  cabin: { at: [0, 0.95, 0.2], wide: 0.6, long: 0.7 },
  tail: { at: [0, 0.5, 1.6], wide: 0.6, long: 0.35 },
}

const places = Object.keys(seats) as (keyof typeof seats)[]

// Seconds after the fuel begins to drip: the spark, and the flames at the car. The trail is this long, in metres.
export const spark = 2.7,
  arrives = 3.9,
  trail = 4.6,
  puddles = 7

export const forever = 1e5

export function createWreckFire(...args: ConstructorParameters<typeof WreckFireSession>) {
  return new WreckFireSession(...args).api()
}

export class WreckFireSession {
  car
  view
  ground
  particles
  decals
  lights
  fireballs
  flash
  debris
  soot
  front
  sound
  camera!: { direct(beat: Beat): void }
  random!: () => number
  spot = new THREE.Vector3()
  tank = new THREE.Vector3()
  way = new THREE.Vector3()
  spread!: (reach: number) => number
  heat!: { bay: number; cabin: number; tail: number }
  blasts = 0
  since!: number
  touched = false
  loud = 0
  black = 0
  tarred = false
  scorched = false
  dripping = false
  lit = false
  drops = 0
  owed!: { flames: number; smoke: number; sparks: number }
  near: Obstacle[] = []
  along!: (share: number) => [number, number]
  constructor({
    car,
    scene,
    view,
    ground,
    particles,
    decals,
    lights,
    fireballs,
    flash,
    debris,
    soot,
    front = () => undefined,
    sound,
    camera,
    random = Math.random,
  }: {
    car: BurningCar
    scene: THREE.Object3D
    view: THREE.Vector3 // where the camera is
    ground(x: number, z: number): number
    particles: Pick<Particles, 'emit'>
    decals: Pick<GroundDecals, 'stamp'> // the marks that stay
    lights: Pick<GroundDecals, 'stamp'> // the ones that do not
    fireballs: { ignite(ball: Ball): void; advance(seconds: number): void; clear(): void }
    flash: { flash(strength: number): void }
    debris: Pick<Debris, 'throw'>
    soot: SootMarks
    front?(wall: number): number | undefined // metres from the line of a wall to its face
    sound: FireSound
    camera: { direct(beat: Beat): void }
    random?: () => number
  }) {
    this.car = car
    this.view = view
    this.ground = ground
    this.particles = particles
    this.decals = decals
    this.lights = lights
    this.fireballs = fireballs
    this.flash = flash
    this.debris = debris
    this.soot = soot
    this.front = front
    this.sound = sound
    this.prepareScene(scene, soot, camera, random)
  }
  flames = flames.bind(this)

  smoke = smoke.bind(this)

  scorch = scorch.bind(this)

  explode = explode.bind(this)

  fuel = fuel.bind(this)

  onReset = () => {
    if (!this.touched) return
    if (this.loud) this.sound.fire(0)
    this.soot.clear()
    this.fireballs.clear()
    this.car.char(0, 0)
    this.touched = this.tarred = this.scorched = this.dripping = this.lit = false
    this.blasts = this.loud = this.black = this.drops = this.owed.flames = this.owed.smoke = this.owed.sparks = 0
    this.since = Infinity
  }

  onDispose = () => {
    this.soot.dispose()
  }

  // Once per tick.
  onObserve = (drive: Drive) => {
    if (drive.wreck.blasts === this.blasts) return
    this.blasts = drive.wreck.blasts
    this.touched = true
    this.explode(drive)
  }

  onRender = (drive: Drive, seconds: number) => {
    const { endings: now, ages } = drive.wreck
    if (!(now & (endingBit.bonnetFire | endingBit.fuelFire | endingBit.rollingFire | endingBit.burntShell)) && !this.blasts) return
    this.touched = true
    this.since += seconds
    this.fireballs.advance(seconds)
    const small = now & endingBit.bonnetFire ? ages[at.bonnetFire] : -1,
      rolling = now & endingBit.rollingFire ? ages[at.rollingFire] : -1,
      shell = now & endingBit.burntShell ? ages[at.burntShell] : -1,
      leaking = now & endingBit.fuelFire ? ages[at.fuelFire] : -1
    if (leaking >= 0) this.fuel(drive, leaking, seconds)
    // A burnt-out shell has burnt everywhere first.
    const consumed = shell < 0 ? 0 : ramp(shell, 0, 3) * (1 - ramp(shell, 8, 17)),
      blown = this.blasts ? 1 - ramp(this.since, 5, 14) : 0
    const nose = small < 0 ? 0 : (0.1 + 0.9 * ramp(small, 0.3, 7)) * (1 - ramp(small, 9, 12.5)),
      carried = rolling < 0 ? 0 : (0.35 + 0.75 * ramp(rolling, 0, 3)) * (1 - ramp(rolling, 13, 20))
    this.heat.bay = Math.max(nose, carried, consumed, 0.75 * blown)
    this.heat.cabin = Math.max(0.9 * consumed, blown, 0.5 * carried)
    this.heat.tail = Math.max(0.6 * consumed, blown, leaking < 0 || this.blasts ? 0 : 0.9 * ramp(leaking, arrives, arrives + 0.5))
    this.updateHeat(drive, seconds, small, rolling, shell)
    // In steps, so that a frame rarely repaints the car.
    const sixteenth = (value: number) => Math.round(16 * value) / 16
    if (this.blasts) this.black = Math.max(this.black, 0.72 + 0.28 * ramp(this.since, 0, 6))
    this.black = Math.max(this.black, ramp(shell, 0, 6))
    this.car.char(sixteenth(Math.max(this.black, ramp(small, 2, 8), ramp(rolling, 1, 8))), sixteenth(this.black))
    if (shell > 1.5 && !this.tarred) {
      this.tarred = true
      if (!this.blasts) {
        const { x, z } = this.car.anchor(seats.cabin.at, this.spot)
        this.decals.stamp('scorch', x, z, 3.2, forever)
      }
      if (!this.scorched) this.scorch(drive)
    }
    if (this.tarred || this.scorched)
      this.soot.darken(Math.max(this.blasts ? 0.5 + 0.4 * ramp(this.since, 0, 6) : 0, 0.9 * ramp(shell, 1.5, 9)))
  }

  api() {
    return { reset: this.onReset, dispose: this.onDispose, observe: this.onObserve, render: this.onRender }
  }

  updateHeat(drive: Drive, seconds: number, small: number, rolling: number, shell: number) {
    let hot = 0
    for (const name of places) {
      const force = this.heat[name],
        { at: seat, wide, long } = seats[name]
      hot = Math.max(hot, force)
      if (force < 0.02) continue
      const { x, y, z } = this.car.anchor(seat, this.spot),
        floor = this.ground(x, z)
      this.flames(x, Math.max(y, Number.isFinite(floor) ? floor + 0.15 : y), z, wide, long, force, seconds, drive)
    }
    // The car as it cools: black, and it smokes for good.
    const over = Math.max(
        this.blasts ? ramp(this.since, 4, 12) : 0,
        ramp(shell, 3, 10),
        0.5 * ramp(small, 9, 12),
        0.5 * ramp(rolling, 13, 18),
      ),
      dull = 0.3 * over,
      smoking = Math.max(hot, dull)
    if (smoking > 0.02) {
      const { x, y, z } = this.car.anchor(this.heat.bay > this.heat.cabin ? seats.bay.at : seats.cabin.at, this.spot)
      this.smoke(x, y + 0.4 + 0.5 * hot, z, 0.45, smoking, hot > 0.25 ? 0.028 : 0.028 + 0.14 * (1 - hot / 0.25) * over, seconds, drive)
      if (hot > 0.15)
        this.particles.emit({
          x,
          y: y + 0.3,
          z,
          vx: drive.vx,
          vy: 0,
          vz: drive.vz,
          shape: 2,
          glow: 1,
          r: 1,
          g: 0.5,
          b: 0.15,
          alpha: 0.13 * hot * (0.8 + 0.4 * this.random()),
          size: 3.4,
          grow: 3.4,
          life: 0.05,
        })
    }
    const level = Math.min(1, 1.1 * hot + (this.lit && !this.blasts ? 0.4 : 0))
    if (level || this.loud) this.sound.fire(level)
    this.loud = level
  }

  ignite() {
    if (!this.lit) {
      this.lit = true
      const [x, z] = this.along(1),
        y = this.ground(x, z)
      this.sound.bang({ crack: 0.1, thump: 0.5, decay: 0.3 })
      for (let i = 0; i < 26; i++)
        this.particles.emit({
          x,
          y: y + 0.05,
          z,
          vx: this.spread(3),
          vy: 1 + 3 * this.random(),
          vz: this.spread(3),
          shape: 1,
          glow: 1,
          r: 1,
          g: 0.8,
          b: 0.4,
          alpha: 1,
          size: 0.035,
          grow: 0.02,
          life: 0.3 + 0.4 * this.random(),
          lift: -9.8,
        })
    }
  }
  throwFuel = throwFuel.bind(this)

  raiseDust = raiseDust.bind(this)

  throwDebris = throwDebris.bind(this)

  prepareFire(random: () => number) {
    this.spread = (reach: number) => (random() * 2 - 1) * reach
    this.heat = { bay: 0, cabin: 0, tail: 0 }

    this.since = Infinity

    // What a slow frame still owes, by the thing that burns.
    this.owed = { flames: 0, smoke: 0, sparks: 0 }

    // The wall, the trunk or the pole beside it takes the soot.

    this.along = (share: number): [number, number] => [
      this.tank.x + this.way.x * trail * share + 0.45 * Math.sin(4 * share) * this.way.z,
      this.tank.z + this.way.z * trail * share - 0.45 * Math.sin(4 * share) * this.way.x,
    ]
  }

  prepareScene(
    scene: THREE.Object3D<THREE.Object3DEventMap>,
    soot: {
      group: THREE.Group<THREE.Object3DEventMap>
      wall(x: number, y: number, z: number, outX: number, outZ: number, wide: number, tall: number): void
      post(x: number, y: number, z: number, radius: number, tall: number): void
      darken(level: number): void
      clear(): void
      dispose(): void
    },
    camera: { direct(beat: Beat): void },
    random: () => number,
  ) {
    this.camera = camera
    this.random = random

    scene.add(soot.group)

    this.prepareFire(random)
  }
}
