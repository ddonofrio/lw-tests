// A hubcap that comes off a wreck, rolls away on its edge in a bend that gets tighter, and falls flat like a coin on a table.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const radius = 0.215,
  thick = 0.012
// Seconds of rolling and of ringing round on its edge.
const freely = 2.7,
  settling = 1.5

function dish() {
  const paint = (geometry: THREE.BufferGeometry, color: number) => {
    const tint = new THREE.Color(color),
      flat = geometry.toNonIndexed(),
      colors = new Float32Array(3 * flat.attributes.position.count)
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i)
    flat.deleteAttribute('uv')
    return flat.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  }
  // Its axis is its own Y.
  const parts = [
    paint(new THREE.CylinderGeometry(radius * 0.82, radius, 2 * thick, 18), 0xffedc4),
    paint(new THREE.CylinderGeometry(0.05, 0.06, 3.4 * thick, 10), 0x24303a),
  ]
  for (let i = 0; i < 5; i++)
    parts.push(paint(new THREE.BoxGeometry(0.05, 2.4 * thick, 0.075).translate(0, 0, 0.13).rotateY(i * Math.PI * 0.4), 0x24303a))
  return mergeGeometries(parts)
}

export function createHubcap(...args: ConstructorParameters<typeof HubcapSession>) {
  return new HubcapSession(...args).api()
}

class HubcapSession {
  ground
  sound
  mesh
  axis = new THREE.Vector3()
  up
  turn = new THREE.Quaternion()
  age
  x = 0
  z = 0
  way = 0
  bend = 1
  pace = 0
  wheel = 0
  round = 0
  beat = 0
  rolling
  goal!: { x: number; z: number; overX: number; overZ: number; fromX: number; fromZ: number } | undefined
  constructor(
    ground: (x: number, z: number) => number,
    sound: { tube(level: number, pitch?: number): void; tick(level: number): void; clang(level: number): void },
  ) {
    this.ground = ground
    this.sound = sound

    this.mesh = new THREE.Mesh(
      dish(),
      new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.45, metalness: 0.25 }),
    )
    this.mesh.castShadow = true
    this.mesh.visible = false

    this.up = new THREE.Vector3(0, 1, 0)

    this.age = Infinity

    // Where it goes when it has a goal, by which way, and how long it takes.
    this.rolling = freely
  }

  // It leaves a point along a heading, in radians, and turns off to one side.
  onRoll = (fromX: number, fromZ: number, heading: number, side: -1 | 1, speed: number) => {
    this.age = this.wheel = this.beat = 0
    this.x = fromX
    this.z = fromZ
    this.way = heading
    this.bend = side
    this.pace = speed
    this.rolling = freely
    this.goal = undefined
    this.mesh.visible = true
  }

  // It leaves a point for another one, `seconds` away, in a bend past a third one, and falls over when it has touched it.
  onRollTo = (fromX: number, fromZ: number, toX: number, toZ: number, overX: number, overZ: number, seconds: number) => {
    this.onRoll(fromX, fromZ, Math.atan2(overZ - fromZ, overX - fromX), 1, 0)
    this.goal = { x: toX, z: toZ, overX, overZ, fromX, fromZ }
    this.rolling = seconds
  }

  onClear = () => {
    this.age = Infinity
    this.mesh.visible = false
  }

  onUpdate = (seconds: number) => {
    if (this.age > this.rolling + settling) return
    this.age += seconds
    const t = Math.min(1, this.age / this.rolling),
      end = Math.max(0, Math.min(1, (this.age - this.rolling) / settling))
    let lean: number, height: number
    if (end === 0 && this.goal) {
      this.followGoal(t)
      lean = 0.05 + 0.3 * t ** 4 + 0.05 * Math.sin(9 * this.age) * t
      this.round = this.way + (this.bend * Math.PI) / 2
      height = radius * Math.cos(lean)
    } else if (end === 0) {
      const speed = this.pace * (1 - 0.82 * t)
      this.way += this.bend * (0.25 + 4.2 * t * t) * seconds
      this.x += speed * Math.cos(this.way) * seconds
      this.z += speed * Math.sin(this.way) * seconds
      this.wheel += (speed / radius) * seconds
      // It leans into the bend.
      lean = 0.06 + 0.62 * t * t
      this.round = this.way + (this.bend * Math.PI) / 2
      height = radius * Math.cos(lean)
    } else {
      this.rollToGoal(seconds, end)
      // The edge runs round and round, faster and lower.
      lean = Math.min(Math.PI / 2, 0.68 + 0.89 * end ** 0.55)
      this.round += this.bend * (6 + 30 * end * end) * seconds
      height = radius * Math.cos(lean) + thick
      this.beat += ((6 + 30 * end * end) * seconds) / Math.PI
      if (this.beat >= 1) {
        this.beat %= 1
        this.sound.tube(0.3 * (1 - 0.75 * end))
        this.sound.tick(0.7)
      }
      if (this.age >= this.rolling + settling) this.sound.clang(0.22)
    }
    const floor = this.ground(this.x, this.z)
    this.mesh.position.set(this.x, (Number.isFinite(floor) ? floor : 0) + height, this.z)
    this.axis.set(Math.cos(lean) * Math.cos(this.round), Math.sin(lean), Math.cos(lean) * Math.sin(this.round))
    this.mesh.quaternion.setFromUnitVectors(this.up, this.axis).multiply(this.turn.setFromAxisAngle(this.up, -this.bend * this.wheel))
  }

  onDispose = () => {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }

  api() {
    const owner = this
    return {
      mesh: owner.mesh,
      roll: this.onRoll,
      rollTo: this.onRollTo,
      clear: this.onClear,
      get still() {
        return owner.age > owner.rolling + settling
      },
      update: this.onUpdate,
      dispose: this.onDispose,
    }
  }

  rollToGoal(seconds: number, end: number) {
    if (this.goal) {
      // It has touched it, and backs off.
      this.sound.tube(0.75, 1.3)
      this.sound.tick(1)
      this.goal = undefined
      this.pace = 0.5
    } else if (this.rolling !== freely) {
      this.x -= this.pace * (1 - end) * Math.cos(this.way) * seconds
      this.z -= this.pace * (1 - end) * Math.sin(this.way) * seconds
    }
  }

  followGoal(t: number) {
    // Slower and slower, and it just gets there.
    const s = 1 - (1 - t) ** 1.45,
      a = (1 - s) ** 2,
      b = 2 * s * (1 - s),
      c = s * s,
      nextX = a * this.goal!.fromX + b * this.goal!.overX + c * this.goal!.x,
      nextZ = a * this.goal!.fromZ + b * this.goal!.overZ + c * this.goal!.z
    const step = Math.hypot(nextX - this.x, nextZ - this.z)
    if (step > 1e-4) this.way = Math.atan2(nextZ - this.z, nextX - this.x)
    this.wheel += step / radius
    this.x = nextX
    this.z = nextZ
  }
}
