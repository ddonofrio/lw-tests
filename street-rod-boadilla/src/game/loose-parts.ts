import * as THREE from 'three'
import { type Wind, type PartedCar, type Swing, rows } from './detachable-parts.ts'
import type { Particles } from './particles.ts'
import type { LineOfSight } from './collision.ts'
import { createProps } from './props.ts'
import { parts, type PartId, type PartState } from './damage.ts'
import type { Drive } from './course.ts'
import { touchAt } from './crash-touches.ts'
import { comboAt, boomerang } from './crash-combos.ts'

export type PartSound = {
  clang(level: number): void
  knock(level: number): void
  tube(level: number): void
  tick(level: number): void
  hold(voice: 'rasp', level: number): void
}

export function createLooseParts(...args: ConstructorParameters<typeof LoosePartsSession>) {
  return new LoosePartsSession(...args).api()
}

class LoosePartsSession {
  car
  scene
  ground
  particles
  sound
  random
  props
  thrown: THREE.Mesh[] = []
  shown
  swings
  poses
  wind: Wind
  euler
  step
  spot = new THREE.Vector3()
  way = new THREE.Vector3()
  spread
  hanging = 0
  dragging = false
  sparks = 0
  before = 0
  flyer
  leaf
  plateAt = new THREE.Vector3()
  lies
  tumble = new THREE.Quaternion()
  flat = new THREE.Quaternion()
  nowhere
  constructor({
    car,
    scene,
    ground,
    particles,
    sound,
    sight,
    random = Math.random,
  }: {
    car: PartedCar
    scene: THREE.Object3D
    ground(x: number, z: number): number
    particles: Pick<Particles, 'emit'>
    sound: PartSound
    sight?: LineOfSight // what a thrown part cannot pass
    random?: () => number
  }) {
    this.car = car
    this.scene = scene
    this.ground = ground
    this.particles = particles
    this.sound = sound
    this.random = random

    this.props = createProps(ground, parts.length, sight)

    this.shown = Object.fromEntries(parts.map(id => [id, 'fixed'])) as Record<PartId, PartState>
    this.swings = Object.fromEntries(parts.map(id => [id, { a: 0, b: 0, aRate: 0, bRate: 0 }])) as Record<PartId, Swing>
    this.poses = Object.fromEntries(parts.map(id => [id, new THREE.Matrix4()])) as Record<PartId, THREE.Matrix4>
    this.wind = { speed: 0, push: 0, lateral: 0, shake: 0, open: 0 }
    this.euler = new THREE.Euler(0, 0, 0, 'YXZ')
    this.step = new THREE.Matrix4()

    this.spread = (reach: number) => (random() * 2 - 1) * reach

    // The part that comes back down on the roof, and where and how it left.
    this.flyer = {
      mesh: undefined as THREE.Mesh | undefined,
      from: new THREE.Vector3(),
      turn: new THREE.Quaternion(),
      middle: new THREE.Vector3(),
      down: false,
    }
    // The number plate that comes down like a leaf: where it is, its own drift, and the seconds since it left.
    this.leaf = { mesh: undefined as THREE.Mesh | undefined, x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, age: 0, way: 0 }

    this.lies = new THREE.Vector3(0.12, 1.56, 0.5)

    this.nowhere = new THREE.Matrix4().makeScale(0, 0, 0)
  }

  place = (id: PartId) => {
    const { pieces, panel } = rows[id],
      pose = this.shown[id] === 'gone' ? this.nowhere : this.poses[id]
    if (pieces) for (const name of pieces) this.car.skin.poses[this.car.pieceOf(name)].copy(pose)
    else if (panel && this.shown[id] !== 'gone') this.car.hang(panel, this.shown[id] === 'loose' ? pose : undefined)
  }

  leave = (drive: Drive, id: PartId, side: number) => {
    const {
      pieces,
      panel,
      throw: { up, out, radius, flat },
    } = rows[id]
    // The parts that fall off a wreck at rest drop beside it, and an explosion throws them.
    const fling = drive.wreck?.fling ?? 1
    const mesh = this.car.copyPiece(panel ?? pieces![0])
    // A door takes the frame of its window along.
    const frame = pieces?.find(name => name === 'frameLeft' || name === 'frameRight')
    if (frame) mesh.add(this.car.copyPiece(frame))
    this.thrown.push(mesh)
    // A panel hangs from the car already, and a piece takes the pose that it had.
    if (panel) this.car.hide(panel, true)
    else mesh.matrix.multiplyMatrices(this.car.group.matrixWorld, this.poses[id]).decompose(mesh.position, mesh.quaternion, mesh.scale)
    this.scene.add(mesh)
    this.sound.clang(0.9)
    this.sound.tube(0.6)
    if (drive.crashCombos?.flyer === id && !this.flyer.mesh) {
      Object.assign(this.flyer, { mesh, down: false })
      mesh.geometry.computeBoundingBox()
      mesh.geometry.boundingBox!.getCenter(this.flyer.middle)
      this.flyer.from.copy(this.flyer.middle).applyQuaternion(mesh.quaternion).add(mesh.position)
      this.flyer.turn.copy(mesh.quaternion)
      return
    }
    if (id === 'plate' && drive.crashTouches?.ages[touchAt.plate] < 0.05) {
      Object.assign(this.leaf, { mesh, vx: 0.5 * drive.vx, vz: 0.5 * drive.vz, vy: 8.6, age: 0, way: this.random() * 6 })
      // It turns about its own middle from now on.
      mesh.geometry.computeBoundingBox()
      mesh.geometry.boundingBox!.getCenter(this.plateAt)
      this.spot.copy(this.plateAt).applyQuaternion(mesh.quaternion).add(mesh.position)
      Object.assign(this.leaf, { x: this.spot.x, y: this.spot.y, z: this.spot.z })
      return
    }
    const aside = pieces && id.match(/^(door|mirror)/) ? out : out * side
    this.way
      .set(aside + this.spread(0.6), 0, 0)
      .transformDirection(this.car.group.matrixWorld)
      .multiplyScalar(fling * (Math.abs(aside) + 0.3))
    const keep = 0.82 + 0.08 * this.random()
    this.launchPart(drive, up, radius, flat, fling, mesh, keep)
  }

  swing = (id: PartId, side: number, seconds: number) => {
    const {
        rest,
        stiff,
        damp,
        loose,
        range: [low, high],
      } = rows[id],
      state = this.swings[id],
      [a, b] = rest(this.wind, side)
    for (let left = Math.min(seconds, 0.1); left > 0; left -= 0.01) {
      const dt = Math.min(0.01, left)
      state.aRate += (stiff * (a - state.a) - damp * state.aRate + loose * this.wind.shake * this.spread(90)) * dt
      state.bRate += (stiff * (b - state.b) - damp * state.bRate + loose * this.wind.shake * this.spread(25)) * dt
      state.a += state.aRate * dt
      state.b += state.bRate * dt
      if (state.a >= low && state.a <= high) continue
      // It strikes the car or the road and comes back.
      state.a = state.a < low ? low : high
      if (Math.abs(state.aRate) > 2.5 && this.random() < 0.2) this.sound.knock(Math.min(0.5, 0.07 * Math.abs(state.aRate)))
      state.aRate *= -0.45
    }
    state.b = Math.max(b - 0.25, Math.min(b + 0.25, state.b))
  }

  pose = (id: PartId, side: number) => {
    const { pivot, turn, carrier } = rows[id],
      [x, y, z] = pivot(side)
    const out = this.poses[id].makeTranslation(x, y, z)
    if (this.shown[id] === 'loose') out.multiply(this.step.makeRotationFromEuler(turn(this.swings[id], side, this.euler)))
    out.multiply(this.step.makeTranslation(-x, -y, -z))
    if (carrier && this.shown[carrier] === 'loose') out.premultiply(this.poses[carrier])
  }

  drag = (drive: Drive, id: PartId, side: number, seconds: number) => {
    const { drags } = rows[id]
    if (!drags || drive.speed < 2 || drive.airborne || drive.flight.flying) return
    this.dragging = true
    this.way.set(...drags(side)).applyMatrix4(this.poses[id])
    this.way.y = Math.max(0.02, this.way.y)
    const { x, y, z } = this.spot.copy(this.way).applyMatrix4(this.car.group.matrixWorld)
    this.sparks += seconds * Math.min(140, 7 * drive.speed)
    for (; this.sparks >= 1; this.sparks--) {
      const hot = this.random()
      this.particles.emit({
        x: x + this.spread(0.06),
        y: y + 0.02,
        z: z + this.spread(0.06),
        vx: (0.35 + 0.4 * this.random()) * drive.vx + this.spread(1.3),
        vy: 0.6 + 2.2 * this.random() ** 2,
        vz: (0.35 + 0.4 * this.random()) * drive.vz + this.spread(1.3),
        shape: 1,
        glow: 1,
        r: 1,
        g: 0.5 + 0.4 * hot,
        b: 0.12 + 0.3 * hot,
        alpha: 1,
        size: 0.035,
        grow: 0.012,
        life: 0.2 + 0.5 * this.random(),
        lift: -8,
        drag: 0.6,
      })
    }
    if (this.random() < seconds * 3) this.sound.tick(0.6)
  }

  // Up over the car, end over end, and down on its roof, where it stays.
  bringBack = (drive: Drive) => {
    const { mesh, from, turn, middle } = this.flyer
    if (!mesh || this.flyer.down) return
    const share = Math.min(1, drive.crashCombos.ages[comboAt.boomerang] / boomerang)
    this.flat.copy(this.car.group.getWorldQuaternion(this.tumble)).multiply(this.tumble.setFromEuler(this.euler.set(0.07, 0.5, 0.05)))
    this.spot.copy(this.lies).applyMatrix4(this.car.group.matrixWorld)
    this.way.copy(from).lerp(this.spot, share)
    this.way.y += ((17.2 * boomerang * boomerang) / 4) * 0.72 * share * (1 - share)
    // Two turns on the way, the last bit of which lays it flat.
    const left = 1 - share
    mesh.quaternion
      .copy(turn)
      .slerp(this.flat, share)
      .multiply(this.tumble.setFromEuler(this.euler.set(-4 * Math.PI * left, 2.2 * Math.sin(Math.PI * share), 0)))
    mesh.position.copy(this.way).sub(this.spot.copy(middle).applyQuaternion(mesh.quaternion))
    if (share < 1) return
    this.flyer.down = true
    this.car.group.attach(mesh)
    this.sound.clang(1)
    this.sound.tube(1)
    this.sound.knock(1)
    for (let i = 0; i < 26; i++)
      this.particles.emit({
        x: this.way.x + this.spread(0.5),
        y: this.way.y,
        z: this.way.z + this.spread(0.5),
        vx: this.spread(3.5),
        vy: 1.5 + 2.5 * this.random(),
        vz: this.spread(3.5),
        shape: 1,
        glow: 1,
        r: 1,
        g: 0.7,
        b: 0.3,
        alpha: 0.9,
        size: 0.05,
        grow: 0.01,
        life: 0.4 + 0.4 * this.random(),
        lift: -9,
      })
  }

  // Up edge over edge, and then from side to side all the way down.
  flutter = (seconds: number) => {
    const { mesh } = this.leaf
    if (!mesh) return
    const dt = Math.min(seconds, 0.1),
      floor = this.ground(this.leaf.x, this.leaf.z) + 0.03
    this.leaf.age += dt
    const falls = this.leaf.vy < 0,
      sway = 3.4 * this.leaf.age,
      slow = Math.exp(-1.1 * dt)
    this.leaf.vx *= slow
    this.leaf.vz *= slow
    this.leaf.vy = Math.max(falls ? -1.25 + 0.7 * Math.cos(2 * sway) : -99, this.leaf.vy - 9.81 * dt)
    const side = falls ? 1.5 * Math.cos(sway) : 0
    this.leaf.x += (this.leaf.vx + side * Math.cos(this.leaf.way)) * dt
    this.leaf.z += (this.leaf.vz + side * Math.sin(this.leaf.way)) * dt
    this.leaf.y += this.leaf.vy * dt
    if (falls)
      this.tumble
        .setFromEuler(this.euler.set(-Math.PI / 2, -this.leaf.way, 0))
        .multiply(this.flat.setFromEuler(this.euler.set(0, 0.75 * Math.sin(sway), 0)))
    else this.tumble.setFromEuler(this.euler.set(-11 * this.leaf.age, -this.leaf.way, 0))
    mesh.quaternion.slerp(this.tumble, 1 - Math.exp(-9 * dt))
    if (this.leaf.y <= floor) {
      this.leaf.y = floor
      mesh.quaternion.setFromEuler(this.euler.set(-Math.PI / 2, -this.leaf.way, 0))
      this.sound.tube(0.5)
      this.sound.tick(0.8)
      this.leaf.mesh = undefined
    }
    mesh.position.set(this.leaf.x, this.leaf.y, this.leaf.z).sub(this.spot.copy(this.plateAt).applyQuaternion(mesh.quaternion))
  }

  clearThrown = () => {
    this.leaf.mesh = undefined
    this.flyer.mesh = undefined
    this.props.clear()
    for (const mesh of this.thrown) {
      mesh.removeFromParent()
      for (const one of [mesh, ...(mesh.children as THREE.Mesh[])]) if (one.userData.own) one.geometry.dispose()
    }
    this.thrown.length = 0
  }

  reset = () => {
    this.clearThrown()
    if (this.dragging) this.sound.hold('rasp', 0)
    this.dragging = false
    this.hanging = this.sparks = this.before = 0
    for (const id of parts) {
      if (this.shown[id] === 'fixed') continue
      this.shown[id] = 'fixed'
      this.poses[id].identity()
      const { panel } = rows[id]
      if (panel) this.car.hide(panel, false)
      this.place(id)
    }
  }

  // Once per tick.
  onObserve = (drive: Drive, restoring = false) => {
    const { harm } = drive
    for (const id of parts) {
      const { state, side } = harm.parts[id]
      if (state === this.shown[id]) continue
      if (restoring) {
        const { panel } = rows[id]
        if (panel) this.car.hide(panel, state === 'gone')
      } else if (state === 'loose') {
        Object.assign(this.swings[id], { a: 0, b: 0, aRate: 4, bRate: 0 })
        this.sound.clang(0.55)
        this.sound.knock(0.5)
      } else if (state === 'gone') {
        this.pose(id, side)
        this.leave(drive, id, side)
      }
      this.shown[id] = state
      this.place(id)
    }
    this.hanging = harm.hanging
  }

  onRender = (drive: Drive, seconds: number) => {
    if (seconds <= 0) return
    this.trimThrown(drive, seconds)
    if (this.flyer.mesh) this.bringBack(drive)
    this.flutter(seconds)
    const was = this.dragging
    this.dragging = false
    if (this.hanging) {
      this.wind.speed = Math.max(0, drive.forwardSpeed)
      this.wind.push = Math.max(-20, Math.min(20, (drive.forwardSpeed - this.before) / seconds))
      this.wind.lateral = Math.max(-14, Math.min(14, drive.yawRate * drive.forwardSpeed))
      this.wind.shake = Math.min(1, drive.speed / 28)
      for (const id of parts) {
        const { carrier, panel } = rows[id],
          carried = carrier && this.shown[carrier] === 'loose'
        if (this.shown[id] !== 'loose' && !(carried && this.shown[id] === 'fixed')) continue
        // A failed engine blows its own parts about.
        if (panel && drive.failures) continue
        const { side } = drive.harm.parts[id]
        this.wind.open = drive.wreck?.opened === id || drive.pilot?.door === id ? 1 : 0
        if (this.shown[id] === 'loose') this.swing(id, side, seconds)
        this.pose(id, side)
        this.place(id)
        if (this.shown[id] === 'loose') this.drag(drive, id, side, seconds)
      }
    }
    this.before = drive.forwardSpeed
    if (this.dragging || was) this.sound.hold('rasp', this.dragging ? Math.min(1, 0.25 + drive.speed / 22) : 0)
  }

  api() {
    const owner = this
    return {
      reset: owner.reset,
      dispose: owner.clearThrown,
      observe: this.onObserve,
      render: this.onRender,
    }
  }

  trimThrown(drive: Drive, seconds: number) {
    if (this.thrown.length)
      this.props.update(seconds, (x, y, z, speed) => {
        this.sound.tube(Math.min(1, 0.16 * speed))
        this.sound.clang(Math.min(0.7, 0.1 * speed))
        for (let i = 0; i < 6; i++)
          this.particles.emit({
            x,
            y: y + 0.02,
            z,
            vx: 0.5 * drive.vx + this.spread(2),
            vy: 1 + 2 * this.random(),
            vz: 0.5 * drive.vz + this.spread(2),
            shape: 1,
            glow: 1,
            r: 1,
            g: 0.7,
            b: 0.3,
            alpha: 0.9,
            size: 0.03,
            grow: 0.01,
            life: 0.3 + 0.3 * this.random(),
            lift: -9,
          })
      })
  }

  launchPart(
    drive: Drive,
    up: number,
    radius: number,
    flat: { axis: readonly [number, number, number]; half: number } | undefined,
    fling: number,
    mesh: THREE.Mesh<
      THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>,
      THREE.Material<THREE.MaterialEventMap> | THREE.Material<THREE.MaterialEventMap>[],
      THREE.Object3DEventMap
    >,
    keep: number,
  ) {
    this.props.launch(mesh, this.scene, {
      vx: keep * drive.vx + this.way.x + this.spread(0.6),
      vy: Math.max(0, drive.verticalSpeed) + fling * up * (0.8 + 0.4 * this.random()),
      vz: keep * drive.vz + this.way.z + this.spread(0.6),
      spin: [fling * (this.spread(3) + 3 * Math.sign(this.spread(1))), fling * this.spread(4), fling * this.spread(4)],
      radius,
      flat,
    })
  }
}

export { type Panel, type PartedCar } from './detachable-parts.ts'
