// Shows what happens to a wreck once the crash is over. Presentation only: which ending begins and when comes from the simulation.
// It uses the generic blocks and none of the shows of an engine failure.
import * as THREE from 'three'
import { pieceIndex, type Piece } from '../car-parts.ts'
import { comboAt, crashComboBit, encore, jingle } from './crash-combos.ts'
import type { Drive } from './course.ts'
import { lamps } from './damage.ts'
import { endingBit, endings } from './endings.ts'
import type { GroundDecals } from './ground-decals.ts'
import { createHubcap } from './hubcap.ts'
import type { Particles } from './particles.ts'
import { detail } from './random.ts'
import type { createSetPieces } from './set-pieces.ts'
import type { createWreckFire } from './wreck-fire.ts'

export type WreckedCar = {
  group: THREE.Object3D
  skin: { looks: THREE.Vector4[] }
  anchor(point: readonly [number, number, number], target: THREE.Vector3): THREE.Vector3
}
export type WreckSound = {
  tick(level: number): void
  tube(level: number, pitch?: number): void
  clang(level: number): void
  knock(level: number): void
  horn(level: number, pitch?: number): void
}

const at = Object.fromEntries(endings.map(({ id, index }) => [id, index])) as Record<(typeof endings)[number]['id'], number>
// Seconds that the horn blares before the battery gives in, that the lamps flicker, and that hot metal ticks. The first is the least, the second comes on top.
const blares = [3.2, 3],
  dying = 1.1,
  flickers = [2.2, 2],
  cools = 16
// What runs out stays for the rest of the run.
const forever = 1e5

export function createWreckEffects(...args: ConstructorParameters<typeof WreckEffectsSession>) {
  return new WreckEffectsSession(...args).api()
}

class WreckEffectsSession {
  car
  view
  particles
  decals
  fire
  pieces
  sound
  random
  hubcap
  spot = new THREE.Vector3()
  way = new THREE.Vector3()
  spread
  shown = 0
  blaring = false
  dimmed = false
  ticks = 0
  puffs = 0
  constructor({
    car,
    scene,
    view,
    ground,
    particles,
    decals,
    fire,
    pieces,
    sound,
    random = Math.random,
  }: {
    car: WreckedCar
    scene: THREE.Object3D
    view: THREE.Vector3 // where the camera is
    ground(x: number, z: number): number
    particles: Pick<Particles, 'emit'>
    decals: Pick<GroundDecals, 'stamp' | 'advance' | 'clear'>
    fire: Pick<ReturnType<typeof createWreckFire>, 'observe' | 'render' | 'reset' | 'dispose'>
    pieces: Pick<ReturnType<typeof createSetPieces>, 'render' | 'reset' | 'dispose'>
    sound: WreckSound
    random?: () => number
  }) {
    this.car = car
    this.view = view
    this.particles = particles
    this.decals = decals
    this.fire = fire
    this.pieces = pieces
    this.sound = sound
    this.random = random

    this.hubcap = createHubcap(ground, sound)

    scene.add(this.hubcap.mesh)
    this.spread = (reach: number) => (random() * 2 - 1) * reach
  }

  dim = (level: number) => {
    this.dimmed = level > 0
    for (const name of [...lamps, 'spotLeft', 'spotRight'] as Piece[]) this.car.skin.looks[pieceIndex[name]].y = Math.max(level, 0)
  }

  begin = ({ wreck, harm, wheels, crashCombos, obstacles, point }: Drive, bit: number) => {
    const chance = (slot: number) => detail(wreck.seed, 90, slot)
    if (bit === endingBit.hubcap) {
      // From the wheel that the camera sees best, across the picture and away from what the car struck.
      let nearest = Infinity
      wheels.forEach(({ right, ahead }, i) => {
        const { x, z } = this.car.anchor([1.35 * right, 0.34, -ahead], this.spot),
          far = Math.hypot(x - this.view.x, z - this.view.z)
        if (harm.limbs[i].lost || far >= nearest) return
        nearest = far
        this.way.copy(this.spot)
      })
      if (nearest === Infinity) return
      const goal = crashCombos?.goal && obstacles.get(crashCombos.goal)
      if (goal) {
        // Round the car, not through it.
        const [atX, atZ] = point,
          alongX = goal.ax - this.way.x,
          alongZ = goal.az - this.way.z,
          long = Math.hypot(alongX, alongZ) || 1,
          side = Math.sign(alongX * (this.way.z - atZ) - alongZ * (this.way.x - atX)) || 1
        const short = 1 - (goal.radius + 0.23) / long
        this.hubcap.rollTo(
          this.way.x,
          this.way.z,
          this.way.x + short * alongX,
          this.way.z + short * alongZ,
          this.way.x + 0.5 * alongX - side * 0.7 * alongZ,
          this.way.z + 0.5 * alongZ + side * 0.7 * alongX,
          encore.rolls,
        )
        this.sound.tube(0.5)
        this.sound.clang(0.3)
        return
      }
      const towards = Math.atan2(this.view.z - this.way.z, this.view.x - this.way.x),
        side = Math.sin(towards) * wreck.wayX - Math.cos(towards) * wreck.wayZ > 0 ? 1 : -1
      this.hubcap.roll(this.way.x, this.way.z, towards + side * (1 + 0.3 * chance(0)), side, 2.3 + 0.7 * chance(2))
      this.sound.tube(0.5)
      this.sound.clang(0.3)
    } else if (bit === endingBit.puddle) {
      const { x, z } = this.car.anchor([chance(4) < 0.5 ? -0.7 : 0.7, 0.4, wreck.rest === 'embedded' ? 0.4 : -0.4], this.spot)
      this.decals.stamp('pool', x, z, 2.1 + 0.5 * chance(3), forever)
    } else if (bit === endingBit.dropOpen) this.sound.knock(0.8)
  }

  // An explosion ends the noise and the light.
  hush = () => {
    if (this.blaring) this.sound.horn(0)
    if (this.dimmed) this.dim(0)
    this.blaring = this.dimmed = false
  }

  // The horn and the lamps in turns with the lantern on the roof.
  concert = (age: number) => {
    const on = jingle(age)
    this.dim(on > 0 ? 0 : 1)
    const honks = on > 0
    if (honks !== this.blaring) this.sound.horn(honks ? 0.9 : 0, 1 - 0.12 * Math.max(0, age - 5))
    this.blaring = honks
  }

  show = ({ wreck, crashCombos }: Drive, seconds: number) => {
    const festive = crashCombos && (crashCombos.begun & crashComboBit.christmasTree) !== 0
    if (festive) this.concert(crashCombos.ages[comboAt.christmasTree])
    const { endings: now, ages, seed } = wreck,
      chance = (slot: number) => detail(seed, 91, slot)
    if (now & endingBit.horn && !festive) {
      // The battery holds for a while, and then the note sags and dies.
      const left = ages[at.horn] - blares[0] - blares[1] * chance(0),
        on = left < dying
      if (on || this.blaring) this.sound.horn(on ? (left < 0 ? 1 : 1 - (0.8 * left) / dying) : 0, left < 0 ? 1 : 1 - (0.3 * left) / dying)
      this.blaring = on
    }
    if (now & endingBit.flicker && !festive) {
      const age = ages[at.flicker],
        end = flickers[0] + flickers[1] * chance(1)
      const step = Math.floor(age * 13)
      this.dim(age > end ? 1 : detail(seed, step, 92) < 0.25 + (0.6 * age) / end ? 0.95 : 0)
      if (age > end - 0.1 && age < end) this.sound.tick(0.5)
    }
    if (now & endingBit.ticking) {
      const age = ages[at.ticking],
        left = 1 - age / cools
      if (left > 0) {
        // Slower and slower as it cools.
        this.ticks -= seconds
        if (this.ticks <= 0) {
          this.ticks = (0.14 + 0.1 * age) * (0.5 + this.random())
          this.sound.tick(0.35 + 0.5 * this.random())
        }
        this.puffs += seconds * 16 * left
        this.emitPuffs(left)
      }
    }
  }

  api() {
    const owner = this
    return {
      reset() {
        owner.fire.reset()
        owner.pieces.reset()
        if (!owner.shown) return
        owner.hush()
        owner.hubcap.clear()
        owner.decals.clear()
        owner.shown = owner.ticks = owner.puffs = 0
      },
      dispose() {
        owner.hubcap.dispose()
        owner.fire.dispose()
        owner.pieces.dispose()
      },
      // Once per tick.
      observe(drive: Drive) {
        const { endings: now } = drive.wreck
        owner.fire.observe(drive)
        if (now === owner.shown) return
        for (const { bit } of endings) if (now & bit && !(owner.shown & bit)) owner.begin(drive, bit)
        owner.shown = now
      },
      render(drive: Drive, seconds: number) {
        if (!owner.shown || seconds <= 0) return
        owner.hubcap.update(seconds)
        owner.decals.advance(seconds)
        owner.fire.render(drive, seconds)
        owner.pieces.render(drive, seconds)
        if (drive.wreck.blasts) owner.hush()
        else owner.show(drive, seconds)
      },
    }
  }

  emitPuffs(left: number) {
    for (; this.puffs >= 1; this.puffs--) {
      const { x, y, z } = this.car.anchor([this.spread(0.6), 0.95, -1.5 + this.spread(0.35)], this.spot),
        white = 0.6 + 0.1 * this.random()
      this.particles.emit({
        x,
        y,
        z,
        vx: this.spread(0.25),
        vy: 0.5 + 0.5 * this.random(),
        vz: this.spread(0.25),
        r: white,
        g: white,
        b: 1.04 * white,
        alpha: 0.2 + 0.16 * left,
        size: 0.16,
        grow: 0.8 + 0.5 * this.random(),
        life: 1.3 + this.random(),
        drag: 1,
        lift: 0.7,
        spin: this.spread(0.8),
      })
    }
  }
}
