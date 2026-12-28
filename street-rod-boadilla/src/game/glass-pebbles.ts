import * as THREE from 'three'

// Safety glass breaks into small lumps. They fly, bounce on the road, glitter in the sun and stay where they stop.
// One draw call for all of them. A full pool takes the oldest ones again.
export function createGlassPebbles(...args: ConstructorParameters<typeof GlassPebblesSession>) {
  return new GlassPebblesSession(...args).api()
}

class GlassPebblesSession {
  ground
  capacity
  geometry
  material
  mesh
  at
  speed
  turn
  spin
  size
  moving
  axis
  matrix
  scale = new THREE.Vector3()
  place = new THREE.Vector3()
  quaternion = new THREE.Quaternion()
  next = 0
  awake = 0
  constructor(ground: (x: number, z: number) => number, capacity = 420) {
    this.ground = ground
    this.capacity = capacity

    this.geometry = new THREE.BoxGeometry(1, 0.8, 0.9)
    this.material = new THREE.MeshPhongMaterial({ color: 0xffffff, flatShading: true, shininess: 90, specular: 0xffffff })
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, capacity)
    this.mesh.name = 'Glass pebbles'
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    this.mesh.visible = false
    this.at = new Float32Array(3 * capacity)
    this.speed = new Float32Array(3 * capacity)
    this.turn = new Float32Array(capacity)
    this.spin = new Float32Array(capacity)
    this.size = new Float32Array(capacity)
    this.moving = new Uint8Array(capacity)
    this.axis = new THREE.Vector3(1, 0.6, -0.4).normalize()
    this.matrix = new THREE.Matrix4()

    const tints = [0xf4fbf4, 0xcfe4da, 0xaccbc4, 0xffffff].map(color => new THREE.Color(color))
    for (let i = 0; i < capacity; i++) this.mesh.setColorAt(i, tints[i % tints.length])
  }

  draw = (i: number) => {
    this.place.fromArray(this.at, 3 * i)
    this.mesh.setMatrixAt(
      i,
      this.matrix.compose(this.place, this.quaternion.setFromAxisAngle(this.axis, this.turn[i]), this.scale.setScalar(this.size[i])),
    )
  }

  onThrow = (x: number, y: number, z: number, vx: number, vy: number, vz: number) => {
    const i = this.next,
      k = 3 * i
    this.next = (this.next + 1) % this.capacity
    this.mesh.count = Math.max(this.mesh.count, i + 1)
    this.mesh.visible = true
    if (!this.moving[i]) this.awake++
    this.moving[i] = 1
    this.at[k] = x
    this.at[k + 1] = y
    this.at[k + 2] = z
    this.speed[k] = vx
    this.speed[k + 1] = vy
    this.speed[k + 2] = vz
    this.turn[i] = 6 * Math.random()
    this.spin[i] = 24 * (Math.random() - 0.5)
    // Larger than life, or nobody would see them.
    this.size[i] = 0.022 + 0.028 * Math.random()
    this.draw(i)
    this.mesh.instanceMatrix.needsUpdate = true
  }

  onUpdate = (seconds: number) => {
    if (!this.awake || seconds <= 0) return
    for (let i = 0; i < this.mesh.count; i++) {
      if (!this.moving[i]) continue
      const k = 3 * i,
        slow = 1 - 0.5 * seconds
      this.speed[k + 1] -= 9.81 * seconds
      this.at[k] += this.speed[k] * seconds
      this.at[k + 1] += this.speed[k + 1] * seconds
      this.at[k + 2] += this.speed[k + 2] * seconds
      this.speed[k] *= slow
      this.speed[k + 2] *= slow
      this.turn[i] += this.spin[i] * seconds
      const height = this.ground(this.at[k], this.at[k + 2])
      const floor = (Number.isFinite(height) && height !== -50 ? height : this.at[k + 1] - 1) + 0.35 * this.size[i]
      if (this.at[k + 1] < floor) {
        this.at[k + 1] = floor
        this.speed[k] *= 0.55
        this.speed[k + 2] *= 0.55
        this.spin[i] *= 0.6
        this.speed[k + 1] = this.speed[k + 1] < -0.8 ? -0.32 * this.speed[k + 1] : 0
        if (!this.speed[k + 1] && Math.hypot(this.speed[k], this.speed[k + 2]) < 0.15) {
          this.moving[i] = 0
          this.awake--
        }
      }
      this.draw(i)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }

  onClear = () => {
    this.next = this.awake = 0
    this.moving.fill(0)
    this.mesh.count = 0
    this.mesh.visible = false
  }

  onDispose = () => {
    this.mesh.removeFromParent()
    this.mesh.dispose()
    this.geometry.dispose()
    this.material.dispose()
  }

  api() {
    const owner = this
    return {
      mesh: owner.mesh,
      throw: this.onThrow,
      update: this.onUpdate,
      clear: this.onClear,
      get live() {
        return owner.mesh.count
      },
      dispose: this.onDispose,
    }
  }
}

export type GlassPebbles = ReturnType<typeof createGlassPebbles>
