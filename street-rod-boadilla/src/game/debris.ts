import * as THREE from 'three'
import { enginePartShapes, type EnginePart } from './engine-parts.ts'
import { stonePartShapes, type StonePart } from './stone-parts.ts'

export type Chunk = {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  part: EnginePart | StonePart
  spin?: number // rad/s
  life?: number // seconds
}

// Share of its speed that a part loses to the air per second.
export const debrisDrag = 0.15

// Outside the loaded map the ground answers -50 or NaN.
const missing = -50

// Loose parts that fall, bounce and come to rest. The pool is fixed, and a full one reuses its oldest piece.
export function createDebris(...args: ConstructorParameters<typeof DebrisSession>) {
  return new DebrisSession(...args).api()
}

class DebrisSession {
  ground
  capacity
  mesh
  kinds
  position
  velocity
  axis
  rest
  floor
  yaw
  angle
  spin
  life
  age
  matrix
  place = new THREE.Vector3()
  scale = new THREE.Vector3()
  turn = new THREE.Quaternion()
  tumble = new THREE.Quaternion()
  up
  about = new THREE.Vector3()
  asleep
  quiet
  live = 0
  constructor(ground: (x: number, z: number) => number, capacity = 96) {
    this.ground = ground
    this.capacity = capacity

    const stones = stonePartShapes()
    const shapes: [Chunk['part'], THREE.BufferGeometry][] = [...enginePartShapes(), ...stones]
    const silent = new Set<Chunk['part']>(stones.map(([name]) => name))
    const vertices = shapes.reduce((sum, [, geometry]) => sum + geometry.attributes.position.count, 0)
    // One batch draws every kind of part in one go.
    this.mesh = new THREE.BatchedMesh(
      capacity,
      vertices,
      0,
      new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }),
    )
    this.mesh.sortObjects = this.mesh.perObjectFrustumCulled = false
    this.kinds = new Map(
      shapes.map(([name, geometry]) => {
        geometry.computeBoundingBox()
        const kind = { id: this.mesh.addGeometry(geometry), rest: -geometry.boundingBox!.min.y, silent: silent.has(name) }
        geometry.dispose()
        return [name, kind] as const
      }),
    )
    const first = this.kinds.get(shapes[0][0])!.id
    for (let i = 0; i < capacity; i++) this.mesh.addInstance(first)
    this.mesh.name = 'Debris'
    this.mesh.frustumCulled = false
    this.position = new Float32Array(capacity * 3)
    this.velocity = new Float32Array(capacity * 3)
    this.axis = new Float32Array(capacity * 3)
    this.rest = new Float32Array(capacity)
    this.floor = new Float32Array(capacity)
    this.yaw = new Float32Array(capacity)
    this.angle = new Float32Array(capacity)
    this.spin = new Float32Array(capacity)
    this.life = new Float32Array(capacity)
    this.age = new Float32Array(capacity)
    this.matrix = new THREE.Matrix4()

    this.up = new THREE.Vector3(0, 1, 0)

    this.asleep = new Uint8Array(capacity)
    this.quiet = new Uint8Array(capacity)

    this.clear()
  }

  sample = (i: number) => {
    const height = this.ground(this.position[i * 3], this.position[i * 3 + 2])
    if (Number.isFinite(height) && height !== missing) this.floor[i] = height + this.rest[i]
  }

  draw = (i: number) => {
    const shrink = Math.max(0, Math.min(1, this.life[i] - this.age[i]))
    this.place.fromArray(this.position, i * 3)
    this.turn
      .setFromAxisAngle(this.up, this.yaw[i])
      .multiply(this.tumble.setFromAxisAngle(this.about.fromArray(this.axis, i * 3), this.angle[i]))
    this.scale.setScalar(shrink)
    this.mesh.setMatrixAt(i, this.matrix.compose(this.place, this.turn, this.scale))
  }

  step = (i: number, dt: number, onBounce?: (x: number, y: number, z: number, speed: number) => void) => {
    const x = i * 3,
      y = x + 1,
      z = x + 2
    this.velocity[y] -= 9.81 * dt
    const drag = 1 - debrisDrag * dt
    for (let k = x; k <= z; k++) {
      this.velocity[k] *= drag
      this.position[k] += this.velocity[k] * dt
    }
    this.angle[i] += this.spin[i] * dt
    this.sample(i)
    if (this.position[y] > this.floor[i]) return
    this.position[y] = this.floor[i]
    if (this.velocity[y] >= 0) return
    const speed = -this.velocity[y]
    if (speed > 1.2) {
      this.velocity[x] *= 0.7
      this.velocity[y] = 0.35 * speed
      this.velocity[z] *= 0.7
      this.spin[i] *= 0.6
      // Only metal strikes sparks from the road.
      if (!this.quiet[i]) onBounce?.(this.position[x], this.position[y], this.position[z], speed)
    } else {
      const slide = Math.max(0, 1 - 4 * dt)
      this.velocity[x] *= slide
      this.velocity[y] = 0
      this.velocity[z] *= slide
      this.spin[i] *= Math.max(0, 1 - 5 * dt)
      // Settle into the pose in which the part lies flat.
      const flat = Math.round(this.angle[i] / (2 * Math.PI)) * 2 * Math.PI
      this.angle[i] += (flat - this.angle[i]) * (1 - Math.exp(-9 * dt))
      // A piece that lies still needs no more steps.
      if (Math.hypot(this.velocity[x], this.velocity[z]) < 0.05 && Math.abs(this.spin[i]) < 0.05 && Math.abs(flat - this.angle[i]) < 0.01) {
        this.asleep[i] = 1
        this.angle[i] = flat
      }
    }
  }

  clear = () => {
    this.live = 0
    this.life.fill(0)
    this.age.fill(0)
    this.mesh.visible = false
    for (let i = 0; i < this.capacity; i++) this.mesh.setVisibleAt(i, false)
  }

  onThrow = (chunk: Chunk) => {
    let slot = 0
    for (let i = 0; i < this.capacity; i++) {
      if (!this.life[i]) {
        slot = i
        break
      }
      if (this.age[i] > this.age[slot]) slot = i
    }
    if (!this.life[slot]) this.live++
    const at = slot * 3
    this.position[at] = chunk.x
    this.position[at + 1] = chunk.y
    this.position[at + 2] = chunk.z
    this.velocity[at] = chunk.vx
    this.velocity[at + 1] = chunk.vy
    this.velocity[at + 2] = chunk.vz
    this.about.randomDirection().toArray(this.axis, at)
    const kind = this.kinds.get(chunk.part)!
    this.mesh.setGeometryIdAt(slot, kind.id)
    this.rest[slot] = kind.rest
    this.quiet[slot] = kind.silent ? 1 : 0
    this.yaw[slot] = Math.random() * 2 * Math.PI
    this.spin[slot] = chunk.spin ?? 10
    this.life[slot] = chunk.life ?? 8
    this.angle[slot] = this.age[slot] = 0
    this.floor[slot] = -Infinity
    this.asleep[slot] = 0
    this.sample(slot)
    this.draw(slot)
    this.mesh.setVisibleAt(slot, true)
    this.mesh.visible = true
  }

  onUpdate = (seconds: number, onBounce?: (x: number, y: number, z: number, speed: number) => void) => {
    if (!this.live || seconds <= 0) return
    const steps = Math.ceil(seconds * 30)
    for (let i = 0; i < this.capacity; i++) {
      if (!this.life[i]) continue
      for (let n = 0; n < steps && !this.asleep[i]; n++) this.step(i, seconds / steps, onBounce)
      this.age[i] += seconds
      this.draw(i)
      if (this.age[i] < this.life[i]) continue
      this.life[i] = 0
      this.live--
      this.mesh.setVisibleAt(i, false)
    }
    this.mesh.visible = this.live > 0
  }

  onStats = () => {
    return { capacity: this.capacity, live: this.live }
  }

  onDispose = () => {
    this.mesh.removeFromParent()
    ;(this.mesh.material as THREE.Material).dispose()
    this.mesh.dispose()
  }

  api() {
    const owner = this
    return {
      mesh: owner.mesh,
      clear: owner.clear,
      throw: this.onThrow,
      update: this.onUpdate,
      stats: this.onStats,
      dispose: this.onDispose,
    }
  }
}

export type Debris = ReturnType<typeof createDebris>
