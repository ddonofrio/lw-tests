// What ties the parts of a crash combo together on the screen, where no other show does it already. Presentation only: it watches the drive
// and never writes it.
import { comboAt, crashComboBit, encore } from './crash-combos.ts'
import type { Drive } from './course.ts'
import * as THREE from 'three'
import type { Piece } from '../car-parts.ts'
import type { Beat } from './chase.ts'
import type { Debris } from './debris.ts'
import type { Cast } from './driver-show.ts'
import type { Particles } from './particles.ts'
import { createProps } from './props.ts'

export type OpenCar = {
  group: THREE.Object3D
  skin: { poses: THREE.Matrix4[] }
  pieceOf(name: Piece): number
  copyPiece(name: Piece): THREE.Mesh
}

export type ComboSound = {
  knock(level: number): void
  thud(level: number): void
  clang(level: number): void
  tube(level: number, pitch?: number): void
  boom(strength: number): void
  grate?(level: number, seconds?: number): void
}

// Every rebound rings a third higher than the last one.
const bells = [1, 1.26, 1.5, 2, 2.52, 3]

export function createCrashComboShows(...args: ConstructorParameters<typeof CrashComboShowsSession>) {
  return new CrashComboShowsSession(...args).api()
}

class CrashComboShowsSession {
  car
  scene
  particles
  debris
  sound
  camera
  random
  cast: Cast
  spread
  props
  pose
  hinge
  way = new THREE.Vector3()
  rebounds = 0
  after = 0
  skin!: THREE.Mesh | undefined
  opened = false
  bricks = 0
  sparks = 0
  hangs = 0.42
  lastBrick = 1.6
  constructor({
    car,
    scene,
    ground,
    particles,
    debris,
    sound,
    camera,
    random = Math.random,
  }: {
    car: OpenCar
    scene: THREE.Object3D
    ground(x: number, z: number): number
    debris: Pick<Debris, 'throw'>
    particles: Pick<Particles, 'emit'>
    sound: ComboSound
    camera: { direct(beat: Beat, scale?: number): void }
    random?: () => number
  }) {
    this.car = car
    this.scene = scene
    this.particles = particles
    this.debris = debris
    this.sound = sound
    this.camera = camera
    this.random = random

    this.cast = { x: 0, y: 0, z: 0, wayX: 1, wayZ: 0, scenes: 0.5, busy: false }
    this.spread = (reach: number) => (random() * 2 - 1) * reach
    this.props = createProps(ground, 1)
    this.pose = new THREE.Matrix4()
    this.hinge = new THREE.Matrix4()

    // Seconds for which the roof still hangs on by its rear edge.

    // One last brick makes up its mind.
  }

  // The road pulls the skin of the roof back, and then it is off.
  peel = (drive: Drive, age: number, seconds: number) => {
    if (this.skin) return
    const held = this.car.skin.poses[this.car.pieceOf('roof')],
      share = Math.min(1, age / this.hangs)
    if (!this.opened) {
      this.opened = true
      this.sound.grate?.(1, 0.5)
      this.sound.clang(1)
      this.camera.direct({ shake: 1, push: 0.6, hold: 0.3, attack: 0.05, release: 0.6 })
    }
    // Its front edge comes away from the car, which lies on it, and it slides out behind.
    held
      .makeTranslation(0, 1.42 - 0.06 * share, 1.3 + 0.9 * share * share)
      .multiply(this.hinge.makeRotationX(-0.32 * share))
      .multiply(this.pose.makeTranslation(0, -1.42, -1.3))
    this.sparks += 420 * seconds
    this.emitSparks(drive)
    if (share < 1) return
    this.skin = this.car.copyPiece('roof')
    this.skin.castShadow = true
    this.skin.matrix.multiplyMatrices(this.car.group.matrixWorld, held).decompose(this.skin.position, this.skin.quaternion, this.skin.scale)
    held.makeScale(0, 0, 0)
    // It stays behind, rocks and lies there.
    this.props.launch(this.skin, this.scene, {
      vx: 0.3 * drive.vx,
      vy: 2.4,
      vz: 0.3 * drive.vz,
      spin: [1.6, 0.7, 0.4],
      radius: 0.16,
      flat: { axis: [0, 1, 0], half: 0.05 },
    })
    this.sound.clang(1)
    this.sound.tube(0.7, 0.6)
  }

  clear = () => {
    this.props.clear()
    if (this.skin) {
      this.skin.removeFromParent()
      this.skin.geometry.dispose()
    }
    if (this.opened) this.car.skin.poses[this.car.pieceOf('roof')].identity()
    this.skin = undefined
    this.opened = false
  }

  brick = (drive: Drive, age: number) => {
    if (this.bricks === 0 && age > this.lastBrick) {
      this.bricks = 1
      this.way.set(0.25, 3.6, 1.35).applyMatrix4(this.car.group.matrixWorld)
      this.debris.throw({ x: this.way.x, y: this.way.y, z: this.way.z, vx: 0, vy: 0, vz: 0, part: 'halfBrick', spin: 6, life: 120 })
    } else if (this.bricks === 1 && age > this.lastBrick + 0.72) {
      this.bricks = 2
      this.sound.clang(0.5)
      this.sound.knock(0.8)
      this.sound.tube(0.5, 1.2)
      this.way.set(0.25, 1, 1.5).applyMatrix4(this.car.group.matrixWorld)
      this.debris.throw({
        x: this.way.x,
        y: this.way.y,
        z: this.way.z,
        vx: -1.3 * Math.cos(drive.heading),
        vy: 2.2,
        vz: -1.3 * Math.sin(drive.heading),
        part: 'halfBrick',
        spin: 9,
        life: 120,
      })
      for (let i = 0; i < 6; i++)
        this.particles.emit({
          x: this.way.x,
          y: this.way.y,
          z: this.way.z,
          vx: this.spread(0.8),
          vy: 0.5 + 0.5 * this.random(),
          vz: this.spread(0.8),
          r: 0.7,
          g: 0.55,
          b: 0.42,
          alpha: 0.6,
          size: 0.2,
          grow: 0.7,
          life: 0.8,
          drag: 2,
        })
    }
  }

  rebound = (drive: Drive, n: number) => {
    const { x = 0, z = 0, faceX = 1, faceZ = 0 } = drive.contacts[drive.contacts.length - 1] ?? {},
      force = Math.min(5, n)
    this.sound.tube(1, bells[force])
    this.sound.clang(0.5 + 0.1 * force)
    this.sound.boom(0.25 * force)
    // It kicks away from the wall, harder every time.
    const side = faceZ * Math.cos(drive.heading) - faceX * Math.sin(drive.heading) > 0 ? 1 : -1
    this.camera.direct({
      shake: 0.5 + 0.3 * force,
      slide: 0.45 * force * side,
      roll: 0.035 * force * side,
      push: 0.5 * force,
      fov: 1.6 * force,
      hold: 0.16,
      attack: 0.04,
      release: 0.7,
    })
    for (let i = 0; i < 16 * force; i++) {
      const hot = this.random()
      this.particles.emit({
        x,
        y: drive.bodyY + 0.3 + 0.5 * this.random(),
        z,
        vx: 0.7 * drive.vx + 5 * faceX * this.random() + this.spread(4),
        vy: 1 + 5 * this.random(),
        vz: 0.7 * drive.vz + 5 * faceZ * this.random() + this.spread(4),
        shape: 1,
        glow: 1,
        r: 1,
        g: 0.5 + 0.4 * hot,
        b: 0.15 + 0.4 * hot,
        alpha: 1,
        size: 0.07,
        grow: 0.02,
        life: 0.4 + 0.6 * this.random(),
        lift: -8,
        drag: 0.5,
      })
    }
  }

  onReset = () => {
    this.rebounds = this.after = this.bricks = this.sparks = 0
    this.cast.busy = false
    this.clear()
  }

  // Once per tick.
  onObserve = (drive: Drive) => {
    const { rebounds: now } = drive.crashCombos
    if (now === this.rebounds) return
    if (now > this.rebounds && now > 1) this.rebound(drive, now)
    this.rebounds = now
  }

  onRender = (drive: Drive, seconds: number) => {
    const {
      crashCombos: { wheel, begun, ages, goal },
      obstacles,
      point: [x, z],
      bodyY,
    } = drive
    if (begun & crashComboBit.convertible && seconds > 0) this.peel(drive, ages[comboAt.convertible], seconds)
    if (this.skin && seconds > 0)
      this.props.update(seconds, (_x, _y, _z, speed) => {
        this.sound.clang(Math.min(1, 0.2 * speed))
        this.sound.tube(Math.min(0.8, 0.15 * speed), 0.6)
      })
    if (begun & crashComboBit.buriedTwice) this.brick(drive, ages[comboAt.buriedTwice])
    // Both of them, until what leans has come down.
    const leans = begun & crashComboBit.encore && ages[comboAt.encore] < encore.falls + 1.3 ? obstacles.get(goal) : undefined
    if (leans) {
      const dx = leans.ax - x,
        dz = leans.az - z,
        long = Math.hypot(dx, dz) || 1
      return void Object.assign(this.cast, {
        busy: true,
        x: leans.ax - (0.4 * dx) / long,
        y: bodyY + 0.7,
        z: leans.az - (0.4 * dz) / long,
        wayX: dx / long,
        wayZ: dz / long,
      })
    }
    if (wheel.index < 0) return void (this.cast.busy = false)
    this.after = wheel.target ? 0 : this.after + seconds
    this.cast.busy = this.after < 1.3
    const long = Math.hypot(wheel.vx, wheel.vz)
    Object.assign(this.cast, { x: wheel.x, y: wheel.y, z: wheel.z })
    // From behind it, so that one sees where it goes.
    if (long > 1 && wheel.target) Object.assign(this.cast, { wayX: -wheel.vx / long, wayZ: -wheel.vz / long })
  }

  api() {
    const owner = this
    return {
      // The wheel that overtakes the car has the picture for a while.
      get cast() {
        return owner.cast.busy ? owner.cast : undefined
      },
      reset: this.onReset,
      observe: this.onObserve,
      dispose: owner.clear,
      render: this.onRender,
    }
  }

  emitSparks(drive: Drive) {
    for (; this.sparks >= 1; this.sparks--) {
      const hot = this.random()
      this.way.set(this.spread(0.7), 1.5, this.spread(0.8) + 0.5).applyMatrix4(this.car.group.matrixWorld)
      this.particles.emit({
        x: this.way.x,
        y: this.way.y + 0.05,
        z: this.way.z,
        vx: (0.2 + 0.5 * this.random()) * drive.vx + this.spread(3),
        vy: 0.8 + 3 * this.random(),
        vz: (0.2 + 0.5 * this.random()) * drive.vz + this.spread(3),
        shape: 1,
        glow: 1,
        r: 1,
        g: 0.5 + 0.4 * hot,
        b: 0.15 + 0.35 * hot,
        alpha: 1,
        size: 0.06,
        grow: 0.015,
        life: 0.4 + 0.6 * this.random(),
        lift: -8,
        drag: 0.5,
      })
    }
  }
}
