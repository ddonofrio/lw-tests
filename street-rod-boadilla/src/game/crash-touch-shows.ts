// Shows the small things that go with a crash, except the number plate, which belongs to the loose parts. Presentation only: it watches the
// drive and never writes it.
import * as THREE from 'three'
import type { Piece } from '../car-parts.ts'
import type { Contact } from './collision.ts'
import { crashTouches, touchAt, type CrashTouchId } from './crash-touches.ts'
import type { Drive } from './course.ts'
import type { Debris } from './debris.ts'
import { endingBit } from './endings.ts'
import type { Particles } from './particles.ts'
import { createProps } from './props.ts'

export type TouchedCar = {
  group: THREE.Object3D
  skin: { poses: THREE.Matrix4[] }
  pieceOf(name: Piece): number
  anchor(point: readonly [number, number, number], target: THREE.Vector3): THREE.Vector3
}
export type TouchSound = {
  tick(level: number): void
  tube(level: number, pitch?: number): void
}

// Seconds that each lasts, or 0 for as long as it takes.
const wipes = 11,
  chirps = 5.2,
  runs = 9,
  flies = 7
const flock = 12
// The foot of the rear window, how far it leans, and how far to each side the wiper goes.
const foot = [0, 0.925, 1.803] as const,
  leans = -0.756,
  sweep = 1.15
const corners = [
  [-0.72, 0.72, 2.02],
  [0.72, 0.72, 2.02],
  [-0.76, 0.66, -2],
  [0.76, 0.66, -2],
] as const

// Two wings and no body. Its height is the flap, so it is squashed and turned over to beat them.
function wings() {
  const geometry = new THREE.BufferGeometry()
  const points = [0, 0, -0.13, 0, 0, 0.15, -0.36, 0.2, 0.06, 0, 0, 0.15, 0, 0, -0.13, 0.36, 0.2, 0.06]
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.computeVertexNormals()
  return geometry
}

export function createCrashTouchShows(...args: ConstructorParameters<typeof CrashTouchShowsSession>) {
  return new CrashTouchShowsSession(...args).api()
}

class CrashTouchShowsSession {
  car
  particles
  debris
  sound
  random
  spread
  nut
  wiper
  birds
  props
  each
  counts
  hole = new THREE.Vector3()
  nest = new THREE.Vector3()
  out = new THREE.Vector3()
  spot = new THREE.Vector3()
  matrix
  step
  turn
  face = new THREE.Quaternion()
  size = new THREE.Vector3()
  busy = false
  blinks = 0
  strokes = 0
  grit = 0
  hops = 0
  begin!: Record<CrashTouchId, (drive: Drive, from: Contact) => void>
  constructor({
    car,
    scene,
    ground,
    particles,
    debris,
    sound,
    random = Math.random,
  }: {
    car: TouchedCar
    scene: THREE.Object3D
    ground(x: number, z: number): number
    particles: Pick<Particles, 'emit'>
    debris: Pick<Debris, 'throw'>
    sound: TouchSound
    random?: () => number
  }) {
    const owner = this
    this.car = car
    this.particles = particles
    this.debris = debris
    this.sound = sound
    this.random = random

    this.spread = (reach: number) => (random() * 2 - 1) * reach
    const steel = new THREE.MeshStandardMaterial({ color: 0xd9dee2, flatShading: true, roughness: 0.35, metalness: 0.3 })
    this.nut = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.1, 6).rotateZ(Math.PI / 2), steel)
    this.wiper = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.42, 0.03).translate(0, 0.2, 0),
      new THREE.MeshLambertMaterial({ color: 0x14181b }),
    )
    this.birds = new THREE.InstancedMesh(wings(), new THREE.MeshBasicMaterial({ color: 0x23272c, side: THREE.DoubleSide }), flock)
    this.props = createProps(ground, 1)
    this.wiper.matrixAutoUpdate = false
    this.birds.frustumCulled = false
    this.nut.castShadow = true
    this.nut.visible = this.wiper.visible = this.birds.visible = false
    car.group.add(this.wiper)
    scene.add(this.birds, this.nut)
    this.each = Array.from({ length: flock }, () => ({ way: 0, wide: 0, climb: 0, wait: 0, beat: 0 }))
    this.counts = crashTouches.map(() => 0)

    this.matrix = new THREE.Matrix4()
    this.step = new THREE.Matrix4()
    this.turn = new THREE.Euler(0, 0, 0, 'YXZ')

    this.bindActions(car, scene, random, owner)
  }

  wipe = ({ harm }: Drive, age: number) => {
    this.wiper.visible = harm.parts.tailgate.state !== 'gone' && !!this.wiper.visible
    if (!this.wiper.visible) return
    // Two speeds: too fast at first, and slower and slower until it stops half way.
    const left = Math.max(0, 1 - age / wipes),
      phase = 1.5 * wipes * (1 - left ** 1.7),
      stroke = Math.floor(phase / 1)
    if (stroke !== this.strokes && left > 0) this.sound.tube(0.14, stroke % 2 ? 2.1 : 1.8)
    this.strokes = stroke
    this.wiper.matrix
      .copy(this.car.skin.poses[this.car.pieceOf('rearWindow')])
      .multiply(this.matrix.makeTranslation(...foot))
      .multiply(this.step.makeRotationX(leans))
      .multiply(this.matrix.makeRotationZ(sweep * Math.cos(Math.PI * phase)))
    this.wiper.matrixWorldNeedsUpdate = true
  }

  chirp = ({ wreck }: Drive, age: number) => {
    if (age > chirps || wreck.blasts || wreck.endings & (endingBit.horn | endingBit.flicker)) return
    const beat = Math.floor(age / 0.42) + 1
    if (beat === this.blinks) return
    this.blinks = beat
    this.sound.tube(0.4, 2.6)
    this.sound.tube(0.3, beat % 2 ? 3.4 : 3)
    for (const corner of corners) {
      const { x, y, z } = this.car.anchor(corner, this.spot)
      this.particles.emit({
        x,
        y,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        shape: 2,
        glow: 1,
        r: 1,
        g: 0.42,
        b: 0.04,
        alpha: 0.95,
        size: 0.95,
        grow: 0.5,
        life: 0.3,
      })
    }
  }

  fly = (age: number, seconds: number) => {
    if (!this.birds.visible) return
    this.birds.visible = age < flies
    // Out of the branches, round and round what they sat on, wider and higher, where the chase camera sees them, and off in the end.
    this.each.forEach((bird, i) => {
      const since = Math.max(0, age - bird.wait),
        round = bird.way + 2.1 * since,
        wide = 0.3 + bird.wide * (1 - Math.exp(-1.6 * since)) + 0.7 * Math.max(0, since - 3) ** 2
      bird.beat += 19 * seconds
      if (since > 0 && since < 1.6 && this.random() < 2.2 * seconds) this.sound.tube(0.13, 3 + this.random())
      const big = Math.min(1, 5 * since, 2 * (flies - age)) * 1.7
      this.face.setFromEuler(this.turn.set(0, -round - Math.PI, 0.35))
      this.spot.set(
        this.nest.x + wide * Math.cos(round),
        this.nest.y + bird.climb * since * (1 + 0.3 * since),
        this.nest.z + wide * Math.sin(round),
      )
      this.birds.setMatrixAt(i, this.matrix.compose(this.spot, this.face, this.size.set(big, big * (0.3 + 1.2 * Math.sin(bird.beat)), big)))
    })
    this.birds.instanceMatrix.needsUpdate = true
  }

  run = (age: number, seconds: number) => {
    if (age > runs || age < 0.5) return
    // In fits and starts, and less and less.
    const flow = (1 - age / runs) * Math.max(0, 0.55 + Math.sin(2.6 * age) + 0.5 * Math.sin(7.1 * age))
    this.grit += 110 * flow * seconds
    for (; this.grit >= 1; this.grit--) {
      const pale = 0.3 + 0.14 * this.random(),
        speck = this.random() < 0.7
      this.particles.emit({
        x: this.hole.x + this.spread(0.09),
        y: this.hole.y + this.spread(0.05),
        z: this.hole.z + this.spread(0.09),
        vx: 0.35 * this.out.x + this.spread(0.12),
        vy: -0.2,
        vz: 0.35 * this.out.z + this.spread(0.12),
        r: pale,
        g: 0.62 * pale,
        b: 0.45 * pale,
        alpha: speck ? 1 : 0.55,
        shape: speck ? 1 : 0,
        size: speck ? 0.07 : 0.16,
        grow: speck ? 0.06 : 0.7,
        life: speck ? 0.62 : 1.1,
        lift: speck ? -9 : -2.5,
        drag: speck ? 0 : 0.8,
      })
      if (this.random() < 0.035) {
        this.debris.throw({
          x: this.hole.x,
          y: this.hole.y,
          z: this.hole.z,
          vx: (0.5 + this.random()) * this.out.x + this.spread(0.3),
          vy: 0,
          vz: (0.5 + this.random()) * this.out.z + this.spread(0.3),
          part: 'graniteChip',
          spin: 9,
          life: 20,
        })
        this.sound.tick(0.35)
      }
    }
  }

  reset = () => {
    this.counts.fill(0)
    this.busy = false
    this.props.clear()
    this.nut.visible = this.wiper.visible = this.birds.visible = false
  }

  onDispose = () => {
    this.reset()
    for (const mesh of [this.nut, this.wiper, this.birds]) {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      ;(mesh.material as THREE.Material).dispose()
    }
    this.birds.dispose()
  }

  // Once per tick.
  onObserve = (drive: Drive) => {
    const { counts: now, from } = drive.crashTouches
    for (const { id, index } of crashTouches) {
      if (now[index] === this.counts[index]) continue
      this.counts[index] = now[index]
      if (!now[index] || !from) continue
      this.busy = true
      this.begin[id](drive, from)
    }
  }

  onRender = (drive: Drive, seconds: number) => {
    if (!this.busy || seconds <= 0) return
    const { ages } = drive.crashTouches
    this.wipe(drive, ages[touchAt.wiper])
    this.chirp(drive, ages[touchAt.alarm])
    this.fly(ages[touchAt.birds], seconds)
    this.run(ages[touchAt.trickle], seconds)
    if (this.nut.visible)
      this.props.update(seconds, (x, y, z, speed) => {
        this.hops++
        this.sound.tube(Math.min(0.55, 0.12 * speed), 2.2 + 0.16 * this.hops)
        this.particles.emit({
          x,
          y: y + 0.05,
          z,
          vx: 0,
          vy: 0,
          vz: 0,
          shape: 2,
          glow: 1,
          r: 1,
          g: 0.95,
          b: 0.8,
          alpha: 0.8,
          size: 0.3,
          grow: 0.1,
          life: 0.14,
        })
      })
  }

  api() {
    const owner = this
    return {
      reset: owner.reset,
      dispose: this.onDispose,
      observe: this.onObserve,
      render: this.onRender,
    }
  }

  launchBirds(random: () => number, owner: this) {
    owner.each.forEach((bird, i) =>
      Object.assign(bird, {
        way: (2 * Math.PI * (i + random())) / flock,
        wide: 3.4 + 2.2 * random(),
        climb: 0.35 + 0.5 * random(),
        wait: 0.05 + 0.5 * random(),
        beat: 6 * random(),
      }),
    )
  }

  bindActions(car: TouchedCar, scene: THREE.Object3D<THREE.Object3DEventMap>, random: () => number, owner: this) {
    this.begin = {
      plate() {},
      wiper() {
        owner.strokes = 0
        if (owner.wiper.parent !== car.group) car.group.add(owner.wiper)
        owner.wiper.visible = true
      },
      alarm() {
        owner.blinks = 0
      },
      birds({ obstacles, bodyY }, { obstacle, x, z }) {
        const from = obstacles.get(obstacle)
        owner.nest.set(from?.ax ?? x, (from?.base ?? bodyY) + Math.min(from ? 0.7 * from.top : 3, 3.4), from?.az ?? z)
        owner.launchBirds(random, owner)
        owner.birds.visible = true
      },
      nut(drive, { ahead, right }) {
        // Off the wheel next to the blow, and out to that side.
        const { x, y, z } = car.anchor([right < 0 ? -0.9 : 0.9, 0.4, ahead < 0 ? 1.2 : -1.2], owner.spot),
          [atX, atZ] = drive.point,
          far = Math.hypot(x - atX, z - atZ) || 1
        owner.props.clear()
        owner.nut.position.set(x, y, z)
        owner.nut.rotation.set(0, random() * 6, 0)
        owner.hops = 0
        owner.nut.visible = true
        owner.props.launch(owner.nut, scene, {
          vx: 0.3 * drive.vx - 2.7 * Math.cos(drive.heading) + (1.9 * (x - atX)) / far,
          vy: 5.2,
          vz: 0.3 * drive.vz - 2.7 * Math.sin(drive.heading) + (1.9 * (z - atZ)) / far,
          spin: [9, 4, 7],
          radius: 0.1,
          rolls: 6,
          flat: { axis: [1, 0, 0], half: 0.05 },
        })
      },
      trickle({ bodyY, obstacles }, { x, z, faceX, faceZ, obstacle }) {
        const top = (obstacles.get(obstacle)?.top ?? 2) + (obstacles.get(obstacle)?.base ?? bodyY)
        owner.hole.set(x + 0.12 * faceX, Math.min(top - 0.05, bodyY + 2.3), z + 0.12 * faceZ)
        owner.out.set(faceX, 0, faceZ)
        owner.grit = 0
      },
    }
  }
}
