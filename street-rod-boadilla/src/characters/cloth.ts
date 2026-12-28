import * as THREE from 'three'
import { createVerlet } from './verlet.ts'

export type Garment = {
  size: readonly [width: number, length: number]
  grid: readonly [columns: number, rows: number]
  grip: readonly number[] // columns of the collar held in the hand
  sleeve: { width: number; length: number; rows: number }
  colors: { outside: number; inside: number; trim: number }
  tone: number
}
// The same garment for a taller or shorter character.
export const sized = (garment: Garment, scale: number): Garment => ({
  ...garment,
  size: [garment.size[0] * scale, garment.size[1] * scale],
  sleeve: { ...garment.sleeve, width: garment.sleeve.width * scale, length: garment.sleeve.length * scale },
})
export type Capsule = { x: number; z: number; low: number; high: number; radius: number }

// A jacket held by its collar: a body panel and two sleeves that hang free.
export function createGarment(...args: ConstructorParameters<typeof GarmentSession>) {
  return new GarmentSession(...args).api()
}

class GarmentSession {
  links: [number, number, number][] = []
  quads: [number, number, number, number, 'cloth' | 'trim'][] = []
  rest: [number, number][] = []
  cloth
  pins!: THREE.Vector3[]
  geometry!: THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>
  positions!: THREE.BufferAttribute<THREE.BufferAttributeEventMap>
  corners!: number[]
  normals!: THREE.BufferAttribute<THREE.BufferAttributeEventMap>
  mesh!: THREE.Mesh<
    THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>,
    THREE.MeshStandardMaterial,
    THREE.Object3DEventMap
  >
  seated = false
  time = 0
  facing!: THREE.Vector3[]
  one = new THREE.Vector3()
  two = new THREE.Vector3()
  last = new THREE.Vector3()
  constructor({ size: [width, length], grid: [columns, rows], grip, sleeve, colors, tone }: Garment) {
    this.panel(
      columns,
      rows,
      width,
      length,
      -width / 2,
      0,
      (c, r) => r * columns + c,
      r => r === 0 || r === rows - 2,
    )
    let count = columns * rows
    for (const side of [0, 1]) {
      const first = count,
        edge = side ? columns - 2 : 0
      // The top of a sleeve is two points of the shoulder.
      const index = (c: number, r: number) => (r === 0 ? columns + edge + c : first + (r - 1) * 2 + c)
      this.panel(
        2,
        sleeve.rows,
        sleeve.width,
        sleeve.length,
        side ? width / 2 - sleeve.width : -width / 2,
        length / (rows - 1),
        index,
        r => r === sleeve.rows - 2,
      )
      count += (sleeve.rows - 1) * 2
    }

    this.cloth = createVerlet(count, this.links, { drag: 0.97, rounds: 4 })
    this.attachCloth(grip, colors, tone)
  }

  panel = (
    cols: number,
    count: number,
    w: number,
    h: number,
    x: number,
    y: number,
    index: (c: number, r: number) => number,
    trims: (r: number) => boolean,
  ) => {
    const dx = w / (cols - 1),
      dy = h / (count - 1)
    for (let r = 0; r < count; r++)
      for (let c = 0; c < cols; c++) {
        const i = index(c, r)
        this.rest[i] ??= [x + c * dx, y + r * dy]
        const join = (cc: number, rr: number) => {
          if (cc < 0 || cc >= cols || rr >= count) return
          const j = index(cc, rr)
          this.links.push([i, j, Math.hypot((cc - c) * dx, (rr - r) * dy)])
        }
        join(c + 1, r)
        join(c, r + 1)
        join(c + 1, r + 1)
        join(c - 1, r + 1)
        if (c + 1 < cols && r + 1 < count)
          this.quads.push([i, index(c + 1, r), index(c + 1, r + 1), index(c, r + 1), trims(r) ? 'trim' : 'cloth'])
      }
  }

  draw = () => {
    const { at } = this.cloth
    for (const normal of this.facing) normal.set(0, 0, 0)
    for (const [a, b, c, d] of this.quads) {
      this.one.set(at[3 * c] - at[3 * a], at[3 * c + 1] - at[3 * a + 1], at[3 * c + 2] - at[3 * a + 2])
      this.two.set(at[3 * b] - at[3 * d], at[3 * b + 1] - at[3 * d + 1], at[3 * b + 2] - at[3 * d + 2])
      this.one.cross(this.two)
      for (const point of [a, b, c, d]) this.facing[point].add(this.one)
    }
    for (const normal of this.facing) normal.normalize()
    this.corners.forEach((point, i) => {
      const { x, y, z } = this.facing[point],
        side = i % 12 < 6 ? 1 : -1
      this.positions.setXYZ(i, at[3 * point], at[3 * point + 1], at[3 * point + 2])
      this.normals.setXYZ(i, side * x, side * y, side * z)
    })
    this.positions.needsUpdate = this.normals.needsUpdate = true
  }

  onReset = () => {
    this.seated = false
  }

  // Hangs from `hand`, spread along `across`. The figure pushes it away.
  onUpdate = (
    seconds: number,
    hand: THREE.Vector3,
    across: THREE.Vector3,
    breeze: THREE.Vector3,
    ground: number,
    capsules: readonly Capsule[],
  ) => {
    if (this.seated && this.last.distanceTo(hand) > 1) this.seated = false
    this.last.copy(hand)
    this.pins.forEach((pin, i) => pin.copy(hand).addScaledVector(across, (i - (this.pins.length - 1) / 2) * 0.035))
    const settle = !this.seated
    if (settle) {
      // Start gathered in the hand with a little depth, so the folds fall both ways.
      this.cloth.seat(i => {
        const [x, y] = this.rest[i]
        const fold = 0.03 * Math.sin(i * 2.4)
        return [hand.x + across.x * x * 0.5 - across.z * fold, hand.y - y, hand.z + across.z * x * 0.5 + across.x * fold]
      })
      this.seated = true
    }
    const wind = (i: number) => {
      const gust = 1 + 0.6 * Math.sin(1.7 * this.time + i * 0.35) + 0.3 * Math.sin(4.1 * this.time + i)
      return [breeze.x * gust, breeze.y * gust, breeze.z * gust] as const
    }
    const collide = (at: Float32Array, i: number) => {
      const x = 3 * i,
        y = x + 1,
        z = x + 2
      at[y] = Math.max(at[y], ground + 0.012)
      for (const { x: cx, z: cz, low, high, radius } of capsules) {
        if (at[y] < low || at[y] > high) continue
        const dx = at[x] - cx,
          dz = at[z] - cz,
          gap = Math.hypot(dx, dz)
        if (gap >= radius || gap < 1e-6) continue
        at[x] = cx + (dx * radius) / gap
        at[z] = cz + (dz * radius) / gap
      }
    }
    for (let i = settle ? 240 : 1; i--;) {
      const slice = settle ? 1 / 120 : seconds
      this.time += slice
      this.cloth.advance(slice, wind, collide)
    }
    this.draw()
  }

  onDispose = () => {
    this.mesh.removeFromParent()
    this.geometry.dispose()
    this.mesh.material.dispose()
  }

  api() {
    const owner = this
    return {
      mesh: owner.mesh,
      triangles: owner.corners.length / 3,
      reset: this.onReset,
      update: this.onUpdate,
      dispose: this.onDispose,
    }
  }

  attachCloth(grip: readonly number[], colors: { outside: number; inside: number; trim: number }, tone: number) {
    this.pins = grip.map(column => {
      const pin = new THREE.Vector3()
      this.cloth.pins.set(column, pin)
      return pin
    })
    this.geometry = new THREE.BufferGeometry()
    this.positions = new THREE.BufferAttribute(new Float32Array(this.quads.length * 36), 3)
    this.positions.setUsage(THREE.DynamicDrawUsage)
    const tint = new THREE.BufferAttribute(new Float32Array(this.quads.length * 36), 3)
    const paint = (hex: number) => new THREE.Color(hex).multiplyScalar(tone)
    const outside = paint(colors.outside)
    const inside = paint(colors.inside)
    const trim = paint(colors.trim)
    // Each quad twice, so the lining has its own colour.
    this.corners = this.quads.flatMap(([a, b, c, d]) => [a, d, c, c, b, a, a, b, c, c, d, a])
    this.quads.forEach(([, , , , kind], q) => {
      for (let i = 0; i < 12; i++) {
        const { r, g, b } = kind === 'trim' ? trim : i < 6 ? outside : inside
        tint.setXYZ(q * 12 + i, r, g, b)
      }
    })
    this.normals = new THREE.BufferAttribute(new Float32Array(this.quads.length * 36), 3)
    this.normals.setUsage(THREE.DynamicDrawUsage)
    this.geometry.setAttribute('position', this.positions)
    this.geometry.setAttribute('normal', this.normals)
    this.geometry.setAttribute('color', tint)
    this.mesh = new THREE.Mesh(this.geometry, new THREE.MeshStandardMaterial({ vertexColors: true }))
    this.mesh.name = 'Jacket'
    this.mesh.frustumCulled = false

    // Every point shares one normal between its quads, so the folds look soft.
    this.facing = this.rest.map(() => new THREE.Vector3())
  }
}
