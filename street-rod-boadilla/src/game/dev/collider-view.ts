import * as THREE from 'three'
import { footprint, type Obstacle } from '../collision.ts'
import { toWay, toWorld, type Place } from '../chassis.ts'
import type { Drive } from '../course.ts'

const sides = 16
const capacity = 6000

// Development only. Draws the outline of the car, the obstacles around it and the last contact.
export function createColliderView(...args: ConstructorParameters<typeof ColliderViewSession>) {
  return new ColliderViewSession(...args).api()
}

class ColliderViewSession {
  ground
  positions
  colors
  geometry
  lines
  found: Obstacle[] = []
  green
  white
  red
  spots: Place[]
  here: Place
  there: Place
  way: Place
  count = 0
  constructor(ground: (x: number, z: number) => number) {
    this.ground = ground

    this.positions = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3)
    this.colors = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3)
    this.geometry = new THREE.BufferGeometry()
    this.geometry.setAttribute('position', this.positions)
    this.geometry.setAttribute('color', this.colors)
    this.lines = new THREE.LineSegments(
      this.geometry,
      new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true }),
    )
    this.lines.name = 'Colliders'
    this.lines.frustumCulled = false
    this.lines.renderOrder = 900
    this.lines.visible = false

    this.green = new THREE.Color(0x40ff70)
    this.white = new THREE.Color(0xffffff)
    this.red = new THREE.Color(0xff3020)
    this.spots = Array.from({ length: 8 }, () => ({ x: 0, y: 0, z: 0 }))
    this.here = { x: 0, y: 0, z: 0 }
    this.there = { x: 0, y: 0, z: 0 }
    this.way = { x: 0, y: 0, z: 0 }
  }

  line = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, color: THREE.Color) => {
    if (this.count + 2 > capacity) return
    this.positions.setXYZ(this.count, ax, ay, az)
    this.positions.setXYZ(this.count + 1, bx, by, bz)
    for (let i = 0; i < 2; i++) this.colors.setXYZ(this.count++, color.r, color.g, color.b)
  }

  obstacleLines = ({ ax, az, bx, bz, radius, base, bottom, top }: Obstacle) => {
    for (const y of [base + bottom + 0.02, base + top]) {
      for (const [x, z] of ax === bx && az === bz
        ? [[ax, az]]
        : [
            [ax, az],
            [bx, bz],
          ])
        for (let i = 0; i < sides; i++) {
          const a = (i * 2 * Math.PI) / sides,
            b = ((i + 1) * 2 * Math.PI) / sides
          this.line(
            x + radius * Math.cos(a),
            y,
            z + radius * Math.sin(a),
            x + radius * Math.cos(b),
            y,
            z + radius * Math.sin(b),
            this.green,
          )
        }
      if (ax !== bx || az !== bz) this.line(ax, y, az, bx, y, bz, this.green)
    }
    this.line(ax, base + bottom, az, ax, base + top, az, this.green)
  }

  onShow = (on: boolean) => {
    this.lines.visible = on
  }

  onUpdate = (drive: Drive) => {
    if (!this.lines.visible) return
    this.count = 0
    const {
      point: [x, z],
    } = drive
    this.found.length = 0
    for (const obstacle of drive.obstacles.near(x, z, 40, this.found)) this.obstacleLines(obstacle)
    const { length, width, bottom, top } = footprint
    this.spots.forEach((spot, i) =>
      toWorld(drive, i % 4 === 0 || i % 4 === 3 ? -width : width, i < 4 ? bottom : top, i % 4 < 2 ? -length : length, spot),
    )
    this.spots.forEach((a, i) => {
      const b = this.spots[i % 4 === 3 ? i - 3 : i + 1]
      this.line(a.x, a.y, a.z, b.x, b.y, b.z, this.white)
    })
    const contact = drive.contacts[drive.contacts.length - 1]
    if (contact) {
      const { ahead, right, up, toAhead, toRight, normalAhead, normalRight, normalUp } = contact
      const { x: px, y, z: pz } = toWorld(drive, right, up, -ahead, this.here)
      toWorld(drive, toRight, up, -toAhead, this.there)
      toWay(drive, normalRight, normalUp, -normalAhead, this.way)
      this.line(px, y, pz, px + this.way.x, y + this.way.y, pz + this.way.z, this.red)
      this.line(px, y, pz, this.there.x, this.there.y, this.there.z, this.red)
      this.line(px, this.ground(px, pz), pz, px, y + 1, pz, this.red)
    }
    this.geometry.setDrawRange(0, this.count)
    this.positions.needsUpdate = this.colors.needsUpdate = true
  }

  onDispose = () => {
    this.lines.removeFromParent()
    this.geometry.dispose()
    this.lines.material.dispose()
  }

  api() {
    const owner = this
    return {
      lines: owner.lines,
      show: this.onShow,
      update: this.onUpdate,
      dispose: this.onDispose,
    }
  }
}
