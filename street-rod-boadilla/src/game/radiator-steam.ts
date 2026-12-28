// The steam of a burst radiator: a jet through the grille and the edges of the bonnet, then a plume that thins out over a car that has stopped.
// It belongs to the crash and shares nothing with the shows of an engine failure. Presentation only.
import * as THREE from 'three'
import type { Drive } from './course.ts'
import type { Particles } from './particles.ts'

const vents = [
  [0, 0.72, -2.02],
  [-0.55, 0.92, -1.85],
  [0.55, 0.92, -1.85],
  [0, 0.95, -1.2],
] as const

export function createRadiatorSteam(...args: ConstructorParameters<typeof RadiatorSteamSession>) {
  return new RadiatorSteamSession(...args).api()
}

class RadiatorSteamSession {
  car
  particles
  sound
  random
  spot = new THREE.Vector3()
  nose = new THREE.Vector3()
  spread
  puffs = 0
  level = 0
  burst = false
  stopped = false
  constructor({
    car,
    particles,
    sound,
    random = Math.random,
  }: {
    car: { group: THREE.Object3D; anchor(point: readonly [number, number, number], target: THREE.Vector3): THREE.Vector3 }
    particles: Pick<Particles, 'emit'>
    sound: { hold(voice: 'jet', level: number): void; pop(strength: number): void; knock(level: number): void; clang(level: number): void }
    random?: () => number
  }) {
    this.car = car
    this.particles = particles
    this.sound = sound
    this.random = random

    this.spread = (reach: number) => (random() * 2 - 1) * reach
  }

  onReset = () => {
    if (this.level) this.sound.hold('jet', 0)
    this.puffs = this.level = 0
    this.burst = this.stopped = false
  }

  onRender = (drive: Drive, seconds: number) => {
    const { steaming, life, dead } = drive.harm
    if (!steaming || seconds <= 0) return
    // Full pressure until the engine stops, and what is left boils off over half a minute.
    const force = steaming < life ? 1 : Math.max(0, 0.75 * Math.exp(-(steaming - life) / 11) - 0.03)
    if (!this.burst) {
      this.burst = true
      this.sound.pop(1.2)
      this.sound.clang(0.5)
      this.puffs = 14
    }
    if (dead && !this.stopped) {
      this.stopped = true
      this.sound.knock(0.8)
      this.sound.clang(0.35)
    }
    if (this.level !== force) this.sound.hold('jet', (this.level = force))
    this.puffs += seconds * (12 + 52 * force) * (force ? 1 : 0)
    this.nose.set(0, 0, -1).transformDirection(this.car.group.matrixWorld)
    for (; this.puffs >= 1; this.puffs--) {
      const pick = this.random(),
        vent = pick < 0.5 ? 0 : pick < 0.7 ? 1 : pick < 0.9 ? 2 : 3,
        { x, y, z } = this.car.anchor(vents[vent], this.spot)
      const jet = vent ? 0.4 : 2.6 + 2.4 * this.random(),
        up = (vent ? 2.6 : 1.5) + 1.8 * this.random(),
        white = 0.52 + 0.1 * this.random()
      this.particles.emit({
        x: x + this.spread(0.12),
        y,
        z: z + this.spread(0.12),
        vx: 0.8 * drive.vx + force * jet * this.nose.x + this.spread(0.7),
        vy: (0.4 + 0.6 * force) * up,
        vz: 0.8 * drive.vz + force * jet * this.nose.z + this.spread(0.7),
        r: white,
        g: 1.03 * white,
        b: 1.08 * white,
        alpha: 0.26 + 0.26 * force,
        size: 0.2,
        grow: 1.5 + 1.5 * this.random(),
        life: 1.1 + 1.5 * this.random(),
        drag: 1.7,
        lift: 1.3,
        spin: this.spread(0.8),
      })
    }
  }

  api() {
    return { reset: this.onReset, render: this.onRender }
  }
}
