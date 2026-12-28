// Shows what is wrong with the wheels: the smoke of a wing on a tyre, a flat that goes to pieces, sparks from a bare rim or a brake disc,
// and the wheel that rolls away. Presentation only. The simulation decides all of it.
import * as THREE from 'three'
import type { LineOfSight } from './collision.ts'
import type { Drive } from './course.ts'
import type { Limb } from './damage.ts'
import type { Debris } from './debris.ts'
import { createGroundRibbon } from './ground-ribbon.ts'
import type { Particles } from './particles.ts'
import { createProps } from './props.ts'

export type WheelState = 'whole' | 'flat' | 'rim' | 'lost'
export type LimpingCar = {
  group: THREE.Object3D
  anchor(point: readonly [number, number, number], target: THREE.Vector3): THREE.Vector3
  setWheel(index: number, state: WheelState): void
  copyWheel(index: number): THREE.Mesh
  mendWheels(): void
}
export type WheelSound = {
  clang(level: number): void
  knock(level: number): void
  thud(level: number): void
  pop(strength: number): void
  hold(voice: 'howl' | 'rim', level: number): void
}

// The road where bare metal has ploughed it: a pale scar with a dark middle, for the rest of the run.
const createGouge = () =>
  createGroundRibbon({
    capacity: 1400,
    lifetime: 900,
    fade: 5,
    fragment: `
      float side = abs(tread.x);
      float line = fract(sin(floor((tread.x + 1.0) * 5.0) * 12.9898) * 43758.5453);
      float grain = fract(sin(dot(floor(road * 28.0), vec2(12.9898, 78.233))) * 43758.5453);
      float alpha = tread.y * (1.0 - smoothstep(0.6, 1.0, side)) * (0.45 + 0.4 * line) * (0.75 + 0.25 * grain);
      gl_FragColor = vec4(mix(vec3(0.03, 0.028, 0.026), vec3(0.42, 0.39, 0.35), smoothstep(0.1, 0.5, line)), alpha);`,
  })

const stateOf = ({ lost, rim, flat }: Limb): WheelState => (lost ? 'lost' : rim ? 'rim' : flat ? 'flat' : 'whole')
const places = [-1.22, 1.22].flatMap(z => [-0.754, 0.754].map(x => ({ x, z })))

export function createLimpingWheels(...args: ConstructorParameters<typeof LimpingWheelsSession>) {
  return new LimpingWheelsSession(...args).api()
}

class LimpingWheelsSession {
  car
  scene
  ground
  particles
  debris
  sound
  random
  props
  thrown: THREE.Mesh[] = []
  spot = new THREE.Vector3()
  way = new THREE.Vector3()
  shown: WheelState[]
  beats
  gouge
  levels
  runaway!: THREE.Mesh | undefined
  hops = 0
  falling = 0
  smoke = 0
  sparks = 0
  shreds = 0
  touched = false
  spread
  constructor({
    car,
    scene,
    ground,
    particles,
    debris,
    sound,
    sight,
    random = Math.random,
  }: {
    car: LimpingCar
    scene: THREE.Object3D
    ground(x: number, z: number): number
    particles: Pick<Particles, 'emit'>
    debris: Pick<Debris, 'throw'>
    sound: WheelSound
    sight?: LineOfSight // what a thrown part cannot pass
    random?: () => number
  }) {
    this.car = car
    this.scene = scene
    this.ground = ground
    this.particles = particles
    this.debris = debris
    this.sound = sound
    this.random = random

    this.props = createProps(ground, 4, sight)

    this.shown = places.map(() => 'whole')
    this.beats = places.map(() => 0)
    this.gouge = createGouge()
    this.levels = { howl: 0, rim: 0 }

    this.spread = (reach: number) => (random() * 2 - 1) * reach
  }

  hold = (voice: 'howl' | 'rim', level: number) => {
    if (level || this.levels[voice]) this.sound.hold(voice, level)
    this.levels[voice] = level
  }

  strips = (drive: Drive, index: number, count: number) => {
    const { x, z } = places[index],
      at = this.car.anchor([x, 0.2, z], this.spot)
    for (let i = 0; i < count; i++) {
      this.debris.throw({
        x: at.x + this.spread(0.15),
        y: at.y + 0.1 * this.random(),
        z: at.z + this.spread(0.15),
        vx: 0.5 * drive.vx + this.spread(2),
        vy: 1.5 + 3 * this.random(),
        vz: 0.5 * drive.vz + this.spread(2),
        part: 'treadStrip',
        spin: 16,
        life: 20,
      })
    }
  }

  change = (drive: Drive, index: number, state: WheelState) => {
    const { x, z } = places[index],
      at = this.car.anchor([x, 0.25, z], this.spot)
    if (state === 'flat') {
      this.sound.pop(1.4)
      this.emitFragments(drive, at)
    } else if (state === 'rim') {
      this.strips(drive, index, 9)
      this.sound.thud(0.6)
      this.sound.clang(0.5)
    } else if (state === 'lost') {
      const mesh = this.car.copyWheel(index),
        side = Math.sign(x)
      this.thrown.push(mesh)
      this.scene.add(mesh)
      if (drive.crashCombos?.wheel.index === index) {
        // The simulation knows where this one goes.
        this.runaway = mesh
        mesh.quaternion.identity()
        this.sound.clang(1)
        this.sound.thud(1)
        this.car.setWheel(index, state)
        return
      }
      this.way.set(side, 0, 0).transformDirection(this.car.group.matrixWorld)
      // An explosion throws it further.
      const fling = Math.min(1.7, Math.max(1, drive.wreck?.fling ?? 1)),
        out = fling * (2.2 + 1.6 * this.random()),
        keep = 0.96
      this.props.launch(mesh, this.scene, {
        vx: keep * drive.vx + out * this.way.x,
        vy: fling * (3 + 2 * this.random()),
        vz: keep * drive.vz + out * this.way.z,
        spin: [-drive.forwardSpeed / 0.34, 0, 0],
        radius: 0.34,
        rolls: 3 + 2 * this.random(),
        flat: { axis: [1, 0, 0], half: 0.14 },
      })
      this.sound.clang(1)
      this.sound.thud(1)
    }
    this.car.setWheel(index, state)
  }

  clearThrown = () => {
    this.props.clear()
    this.runaway = undefined
    this.hops = this.falling = 0
    for (const mesh of this.thrown) mesh.removeFromParent()
    this.thrown.length = 0
  }

  // The wheel that goes its own way, with a puff wherever it touches down.
  chase = ({
    crashCombos: {
      wheel: { x, y, z, vx, vy, vz, way: heading, tilt, turned },
    },
  }: Drive) => {
    if (!this.runaway) return
    this.runaway.position.set(x, y, z)
    // Its axle is its own X, across the way that it rolls.
    this.runaway.rotation.set(-turned, -Math.PI / 2 - heading, tilt, 'YZX')
    if (this.falling < -1 && vy >= 0) {
      const force = Math.min(1, -this.falling / 5)
      if (++this.hops < 12) this.sound.thud(0.15 + 0.5 * force)
      for (let i = 0; i < 3 + 6 * force; i++)
        this.particles.emit({
          x,
          y: y - 0.3,
          z,
          vx: 0.3 * vx + this.spread(1),
          vy: 0.4 + 0.7 * this.random(),
          vz: 0.3 * vz + this.spread(1),
          r: 0.62,
          g: 0.55,
          b: 0.44,
          alpha: 0.6,
          size: 0.2,
          grow: 0.8 + 0.6 * this.random(),
          life: 0.6 + 0.4 * this.random(),
          drag: 2.4,
        })
    }
    this.falling = vy
  }

  // Sparks from metal on the road, thrown back and up by the speed.
  grind = (drive: Drive, index: number, fan: number, rate: number, seconds: number) => {
    const { x, z } = places[index],
      at = this.car.anchor([x, 0.03, z + 0.1], this.spot),
      { speed } = drive
    this.sparks += seconds * rate * Math.min(1, speed / 14)
    for (; this.sparks >= 1; this.sparks--) {
      const hot = this.random(),
        back = 0.15 + 0.5 * this.random()
      this.particles.emit({
        x: at.x + this.spread(0.08),
        y: at.y,
        z: at.z + this.spread(0.08),
        vx: back * drive.vx + this.spread(fan),
        vy: 0.5 + fan * 1.5 * this.random() ** 2,
        vz: back * drive.vz + this.spread(fan),
        shape: 1,
        glow: 1,
        r: 1,
        g: 0.5 + 0.4 * hot,
        b: 0.12 + 0.35 * hot,
        alpha: 1,
        size: 0.05,
        grow: 0.015,
        life: 0.3 + 0.6 * this.random(),
        lift: -8,
        drag: 0.5,
      })
    }
  }

  // Metal on the road leaves a scar behind the wheel that is gone.
  plough = (drive: Drive, index: number, wide: number) => {
    const { x, z } = places[index],
      at = this.car.anchor([x, 0.03, z + 0.1], this.spot),
      side = wide / (drive.speed || 1),
      wx = -drive.vz * side,
      wz = drive.vx * side
    const left = this.ground(at.x - wx, at.z - wz),
      right = this.ground(at.x + wx, at.z + wz)
    if (!Number.isFinite(left + right) || left === -50 || right === -50) return this.gouge.lift(index)
    this.gouge.lay(index, at.x - wx, left + 0.016, at.z - wz, at.x + wx, right + 0.016, at.z + wz, 0.9)
  }
  // the scars, for the scene
  onDispose = () => {
    this.clearThrown()
    this.gouge.dispose()
  }

  onReset = () => {
    if (!this.touched) return
    this.touched = false
    this.clearThrown()
    this.gouge.clear()
    this.shown.fill('whole')
    this.car.mendWheels()
    this.hold('howl', 0)
    this.hold('rim', 0)
    this.smoke = this.sparks = this.shreds = 0
  }

  // Once per tick.
  onObserve = (drive: Drive, restoring = false) => {
    if (!drive.harm.lame) return
    this.touched = true
    for (let i = 0; i < 4; i++) {
      const state = stateOf(drive.harm.limbs[i])
      if (state === this.shown[i]) continue
      this.shown[i] = state
      if (restoring) this.car.setWheel(i, state)
      else this.change(drive, i, state)
    }
  }

  onRender = (drive: Drive, seconds: number) => {
    if (seconds <= 0 || !this.touched) return
    if (this.thrown.length) this.props.update(seconds, (_x, _y, _z, speed) => this.sound.thud(Math.min(0.8, 0.14 * speed)))
    this.chase(drive)
    const {
        harm: { limbs },
        speed,
      } = drive,
      rolling = !drive.airborne && !drive.flight.flying && speed > 1
    let howl = 0,
      rim = 0
    this.gouge.advance(seconds)
    for (let i = 0; i < 4 && rolling; i++) {
      const { jam, flat, rim: bare, lost } = limbs[i],
        { x, z } = places[i],
        pace = Math.min(1, speed / 16)
      if (lost || bare) {
        rim = Math.max(rim, (lost ? 1 : 0.6) * (0.2 + 0.8 * pace))
        this.grind(drive, i, lost ? 3 : 1.4, lost ? 420 : 110, seconds)
        this.plough(drive, i, lost ? 0.1 : 0.06)
        continue
      }
      if (jam) {
        howl = Math.max(howl, 0.25 + 0.75 * pace)
        this.smoke += seconds * (12 + 34 * pace)
        const at = this.car.anchor([1.08 * x, 0.7, z + 0.12], this.spot)
        for (; this.smoke >= 1; this.smoke--) {
          this.emitDust(drive, at)
        }
        if (this.random() < seconds * 3) this.strips(drive, i, 1)
      }
      if (!flat) continue
      // The slack tyre slaps the road once a turn, and leaves bits of itself.
      this.beats[i] += (seconds * speed) / 2.1
      if (this.beats[i] >= 1) {
        this.beats[i] %= 1
        if (speed < 24 || this.random() < 0.5) this.sound.thud(0.12 + 0.1 * pace)
      }
      this.shreds += seconds * 2.5 * pace
      for (; this.shreds >= 1; this.shreds--) this.strips(drive, i, 1)
    }
    if (!rolling) for (let i = 0; i < 4; i++) this.gouge.lift(i)
    this.hold('howl', howl)
    this.hold('rim', rim)
  }

  api() {
    const owner = this
    return {
      marks: owner.gouge.mesh,
      dispose: this.onDispose,
      reset: this.onReset,
      observe: this.onObserve,
      render: this.onRender,
    }
  }

  emitDust(drive: Drive, at: THREE.Vector3) {
    const grey = 0.34 + 0.16 * this.random()
    this.particles.emit({
      x: at.x + this.spread(0.1),
      y: at.y + this.spread(0.05),
      z: at.z + this.spread(0.16),
      vx: 0.55 * drive.vx + this.spread(0.5),
      vy: 0.7 + 0.8 * this.random(),
      vz: 0.55 * drive.vz + this.spread(0.5),
      r: grey,
      g: grey,
      b: 1.12 * grey,
      alpha: 0.6,
      size: 0.24,
      grow: 1.5 + 0.8 * this.random(),
      life: 1 + 0.8 * this.random(),
      drag: 1.8,
      lift: 0.7,
      spin: this.spread(1),
    })
  }

  emitFragments(drive: Drive, at: THREE.Vector3) {
    for (let i = 0; i < 12; i++)
      this.particles.emit({
        x: at.x,
        y: at.y,
        z: at.z,
        vx: 0.7 * drive.vx + this.spread(3),
        vy: 0.4 + this.random(),
        vz: 0.7 * drive.vz + this.spread(3),
        r: 0.7,
        g: 0.68,
        b: 0.64,
        alpha: 0.5,
        size: 0.2,
        grow: 0.9,
        life: 0.5 + 0.5 * this.random(),
        drag: 3,
      })
  }
}
