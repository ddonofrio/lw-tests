// Shows the big moments of a wreck: a tree or a pole that comes down across it, a wall that buries its nose, a car that rocks on its nose
// and wheels that fold out. Presentation only. The simulation moves the car, and says how far things have fallen.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Beat } from './chase.ts'
import type { Drive } from './course.ts'
import type { Debris } from './debris.ts'
import { endingBit, endings } from './endings.ts'
import type { Particles } from './particles.ts'
import { heapShape } from './wall-pieces.ts'
import { falls, felling } from './wreck.ts'

type Spot = readonly [number, number, number]
export type SetPieceSound = {
  bang(levels: { crack: number; thump: number; decay: number }): void
  thud(level: number): void
  clang(level: number): void
  knock(level: number): void
  tube(level: number): void
  glass(level: number): void
}

const at = Object.fromEntries(endings.map(({ id, index }) => [id, index])) as Record<(typeof endings)[number]['id'], number>
// Metres above the road at which the trunk breaks, just over the bonnet.
const breaks = 0.98

// What stays in the ground: a trunk with a crown of splinters. One metre high and one metre thick.
function stumpShape() {
  const parts = [new THREE.CylinderGeometry(0.96, 1.08, 1, 9, 1).translate(0, 0.5, 0).toNonIndexed()]
  for (let i = 0; i < 8; i++) {
    const turn = i * 2.4,
      out = 0.3 + (0.5 * ((i * 7) % 5)) / 5,
      tall = 0.16 + (0.2 * ((i * 3) % 4)) / 4
    parts.push(new THREE.ConeGeometry(0.22, tall, 4).translate(out * Math.cos(turn), 1 + tall / 2, out * Math.sin(turn)).toNonIndexed())
  }
  const shape = mergeGeometries(parts)!
  for (const part of parts) part.dispose()
  return shape
}

export function createSetPieces(...args: ConstructorParameters<typeof SetPiecesSession>) {
  return new SetPiecesSession(...args).api()
}

class SetPiecesSession {
  car
  models
  ground
  particles
  debris
  sound
  camera
  random
  stump
  heap
  spread
  spot = new THREE.Vector3()
  hinge = new THREE.Vector3()
  axis = new THREE.Vector3()
  turn = new THREE.Quaternion()
  foot = new THREE.Vector3()
  stood = new THREE.Quaternion()
  model!: THREE.Object3D | undefined
  leafy = false
  lots = 0
  creaks = 0
  folds = 0
  touched = false
  before = 0
  owed = 0
  casts
  constructor({
    car,
    scene,
    models,
    ground,
    particles,
    debris,
    sound,
    camera,
    refreshShadows = () => {},
    random = Math.random,
  }: {
    car: { group: THREE.Object3D; anchor(point: Spot, target: THREE.Vector3): THREE.Vector3 }
    scene: THREE.Object3D
    models: Pick<ReadonlyMap<number, THREE.Object3D>, 'get'>
    ground(x: number, z: number): number
    particles: Pick<Particles, 'emit'>
    debris: Pick<Debris, 'throw'>
    sound: SetPieceSound
    camera: { direct(beat: Beat): void }
    refreshShadows?(): void
    random?: () => number
  }) {
    this.car = car
    this.models = models
    this.ground = ground
    this.particles = particles
    this.debris = debris
    this.sound = sound
    this.camera = camera
    this.random = random

    this.stump = new THREE.Mesh(stumpShape(), new THREE.MeshLambertMaterial({ color: 0x6b4c36, flatShading: true }))
    this.heap = new THREE.Mesh(heapShape(), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true }))
    this.stump.visible = this.heap.visible = false
    this.heap.receiveShadow = this.stump.receiveShadow = true
    scene.add(this.stump, this.heap)
    this.spread = (reach: number) => (random() * 2 - 1) * reach

    this.casts = (on: boolean) => {
      this.model?.traverse(part => {
        part.castShadow = on
      })
      refreshShadows()
    }
  }

  dust = (x: number, y: number, z: number, count: number, reach: number, size: number, shade = 0.5) => {
    for (let i = 0; i < count; i++)
      this.particles.emit({
        x: x + this.spread(reach),
        y: y + this.spread(0.2),
        z: z + this.spread(reach),
        vx: this.spread(2.4),
        vy: 0.4 + 1.6 * this.random(),
        vz: this.spread(2.4),
        r: shade,
        g: 0.84 * shade,
        b: 0.68 * shade,
        alpha: 0.55,
        size: 0.5 * size,
        grow: (1.4 + this.random()) * size,
        life: 1.3 + 1.4 * this.random(),
        drag: 2.1,
        lift: -0.08,
      })
  }

  leaves = (count: number) => {
    if (!this.model || !this.leafy) return
    for (let i = 0; i < count; i++) {
      this.spot
        .set(this.spread(1.8), 2.4 + 2.6 * this.random(), this.spread(1.8))
        .applyQuaternion(this.model.quaternion)
        .add(this.model.position)
      const shade = 0.8 + 0.8 * this.random()
      this.particles.emit({
        x: this.spot.x,
        y: Math.max(0.3, this.spot.y),
        z: this.spot.z,
        vx: this.spread(1.8),
        vy: this.spread(1),
        vz: this.spread(1.8),
        shape: 3,
        spin: this.spread(3),
        r: 0.15 * shade,
        g: 0.22 * shade,
        b: 0.08 * shade,
        alpha: 1,
        size: 0.26 + 0.14 * this.random(),
        grow: 0.24,
        life: 1.9 + 1.7 * this.random(),
        drag: 1.5,
        lift: -3.4 - 2 * this.random(),
      })
    }
  }

  crack = ({ wreck, obstacles }: Drive) => {
    const post = obstacles.get(wreck.obstacle)
    this.model = this.models.get(wreck.obstacle)
    if (!post || !this.model) return
    this.leafy = Boolean(post.crown)
    this.foot.copy(this.model.position)
    this.stood.copy(this.model.quaternion)
    this.hinge.set(this.foot.x, this.foot.y + breaks, this.foot.z)
    this.axis.set(Math.sin(wreck.fellWay), 0, -Math.cos(wreck.fellWay))
    this.stump.position.copy(this.foot)
    this.stump.scale.set(1.06 * post.radius, breaks, 1.06 * post.radius)
    ;(this.stump.material as THREE.MeshLambertMaterial).color.set(this.leafy ? 0x6b4c36 : 0x2c2f33)
    this.stump.visible = true
    this.casts(false)
    this.sound.bang({ crack: 1.1, thump: 0.5, decay: 0.12 })
    this.sound.knock(1)
    for (let i = 0; i < 9 && this.leafy; i++)
      this.debris.throw({
        x: this.hinge.x,
        y: this.hinge.y,
        z: this.hinge.z,
        vx: this.spread(3.4),
        vy: 1.5 + 3 * this.random(),
        vz: this.spread(3.4),
        part: i % 3 ? 'splinter' : 'barkSlab',
        spin: 8 + 9 * this.random(),
        life: 40,
      })
    this.leaves(14)
    this.camera.direct({ shake: 0.35 })
  }

  land = () => {
    this.casts(true)
    const { x, y, z } = this.car.anchor([0, 1.35, 0.1], this.spot)
    this.sound.thud(1)
    this.sound.clang(1)
    this.sound.glass(0.8)
    this.sound.bang({ crack: 0.5, thump: 1.3, decay: 0.22 })
    this.camera.direct({ shake: 0.95, push: -0.5, attack: 0.05, hold: 0.2, release: 0.8 })
    this.dust(x, y - 0.8, z, 26, 1.6, 1.3)
    this.leaves(70)
    for (let i = 0; i < 9 && this.leafy; i++)
      this.debris.throw({
        x: x + this.spread(1.5),
        y: y + 0.3,
        z: z + this.spread(1.5),
        vx: this.spread(3),
        vy: 1 + 3 * this.random(),
        vz: this.spread(3),
        part: i % 2 ? 'twig' : 'leafClump',
        spin: 5 + 8 * this.random(),
        life: 40,
      })
  }

  // One lot of masonry from above, on to the nose.
  rain = (drive: Drive, lot: number) => {
    const { x, y, z } = this.car.anchor([0, 1, -1.35], this.spot),
      { wayX, wayZ } = drive.wreck
    for (let i = 0; i < (lot ? 13 : 20); i++) {
      const kind = this.random()
      this.debris.throw({
        x: x + this.spread(0.9) + 0.2 * wayX,
        y: y + 0.9 + 1.6 * this.random(),
        z: z + this.spread(0.9) + 0.2 * wayZ,
        vx: -wayX * 1.8 * this.random() + this.spread(0.9),
        vy: -1.5 - 2 * this.random(),
        vz: -wayZ * 1.8 * this.random() + this.spread(0.9),
        part: kind < 0.34 ? 'masonryBlock' : kind < 0.7 ? 'brick' : kind < 0.85 ? 'halfBrick' : 'plasterSlab',
        spin: 3 + 6 * this.random(),
        life: 120,
      })
    }
    this.dust(x, y + 0.3, z, lot ? 22 : 34, 1.1, 1.7, 0.6)
    this.sound.bang({ crack: 0.6, thump: 1.4, decay: 0.28 })
    this.sound.thud(1)
    this.sound.clang(0.8)
    if (!lot) this.sound.glass(1)
    this.camera.direct({ shake: lot ? 0.6 : 0.9, push: -0.4, attack: 0.05, hold: 0.2, release: 0.8 })
  }

  onReset = () => {
    if (!this.touched) return
    if (this.model) {
      this.model.position.copy(this.foot)
      this.model.quaternion.copy(this.stood)
      this.casts(true)
    }
    this.model = undefined
    this.stump.visible = this.heap.visible = this.touched = false
    this.lots = this.creaks = this.folds = this.before = this.owed = 0
  }

  onDispose = () => {
    for (const mesh of [this.stump, this.heap]) {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      ;(mesh.material as THREE.Material).dispose()
    }
  }

  onRender = (drive: Drive, seconds: number) => {
    const { wreck } = drive,
      { endings: now, ages } = wreck
    if (!(now & (endingBit.wrapAround | endingBit.buried | endingBit.teeterOver | endingBit.splay))) return
    this.touched = true
    if (now & endingBit.wrapAround && wreck.felled) {
      if (!this.model) this.crack(drive)
      if (this.model) {
        // It gives a little when it lands.
        const down = ages[at.wrapAround] - felling.cracks - felling.seconds,
          settle = down > 0 ? 0.05 * Math.exp(-7 * down) * Math.sin(22 * down) : 0
        this.turn.setFromAxisAngle(this.axis, wreck.felled - settle)
        this.model.quaternion.copy(this.turn).multiply(this.stood)
        this.model.position.copy(this.foot).sub(this.hinge).applyQuaternion(this.turn).add(this.hinge)
        if (down > 0 && !this.before) this.land()
        this.before = down > 0 ? 1 : 0
        this.owed += seconds * (down > 1 ? 0 : 24)
        this.leaves(Math.floor(this.owed))
        this.owed %= 1
      }
    }
    if (now & endingBit.buried) {
      const age = ages[at.buried]
      while (this.lots < falls.length && age >= falls[this.lots]) this.rain(drive, this.lots++)
      if (this.lots) {
        // Only rain() drops masonry. Let the pile settle between and after the blows.
        const share = Math.min(1, (age - falls[0]) / 2.4),
          grown = share * (2 - share),
          { x, z } = this.car.anchor([0, 0.4, -1.05], this.spot),
          floor = this.ground(x, z)
        this.heap.visible = true
        this.heap.position.set(x, (Number.isFinite(floor) ? floor : 0) - 0.05, z)
        this.heap.rotation.y = Math.atan2(-wreck.wayX, -wreck.wayZ)
        this.heap.scale.set(1.2 + 0.5 * grown, 4.1 * grown + 0.01, 1.2 + 0.5 * grown)
      }
    }
    if (now & endingBit.teeterOver && ages[at.teeterOver] < 3) {
      // The metal of the nose groans at the end of every swing.
      const swing = Math.floor(((ages[at.teeterOver] - 0.75) * 5.2) / Math.PI)
      if (swing > this.creaks) {
        this.creaks = swing
        this.sound.tube(0.5)
        this.sound.knock(0.35)
      }
    }
    this.showSplay(drive, now)
  }

  api() {
    return { reset: this.onReset, dispose: this.onDispose, render: this.onRender }
  }

  showSplay(drive: Drive, now: number) {
    if (now & endingBit.splay) {
      const out = drive.harm.limbs.filter(({ bent }) => Math.abs(bent) > 0.8).length
      if (out > this.folds) {
        this.folds = out
        this.sound.clang(0.9)
        this.sound.thud(0.8)
        const { x, y, z } = this.car.anchor([0, 0.2, 0], this.spot)
        this.dust(x, y, z, 8, 1.2, 0.8)
        this.camera.direct({ shake: this.folds === 4 ? 0.5 : 0.22 })
      }
    }
  }
}
