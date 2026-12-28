import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { detail } from './random.ts'

const plaster = 0xd9c7a8,
  cement = 0xa99a86,
  clay = [0xa4532f, 0x8f4527, 0xb5643c, 0x7d3a22] as const
export const cornice = { half: 0.85, radius: 0.22 } // metres of a piece that falls off a house

type Point = readonly [number, number, number]

// Blocks that lie every which way, in one mesh.
function blocks() {
  const parts: THREE.BufferGeometry[] = [],
    turn = new THREE.Euler(),
    matrix = new THREE.Matrix4(),
    at = new THREE.Vector3(),
    one = new THREE.Vector3(1, 1, 1),
    tilt = new THREE.Quaternion()
  return {
    add(color: number, center: Point, size: Point, turned: Point = [0, 0, 0]) {
      const part = new THREE.BoxGeometry(...size).toNonIndexed(),
        tint = new THREE.Color(color)
      part.deleteAttribute('uv')
      part.applyMatrix4(matrix.compose(at.set(...center), tilt.setFromEuler(turn.set(...turned)), one))
      part.setAttribute(
        'color',
        new THREE.BufferAttribute(
          new Float32Array(part.attributes.position.count * 3).map((_, i) => tint.toArray()[i % 3]),
          3,
        ),
      )
      parts.push(part)
    },
    finish() {
      const merged = mergeGeometries(parts)
      for (const part of parts) part.dispose()
      return merged
    },
  }
}

// Broken bricks round a hole of one metre, with z out of the wall. They stand out unevenly.
export function rimShape() {
  const { add, finish } = blocks()
  for (let i = 0; i < 26; i++) {
    const h = (slot: number) => detail(77, i, slot),
      a = (2 * Math.PI * (i + 0.5 * h(0))) / 26,
      r = 0.93 + 0.13 * h(1)
    add(
      i % 6 ? clay[Math.floor(4 * h(2))] : cement,
      [r * Math.cos(a), 0.92 * r * Math.sin(a), -0.015 + 0.06 * h(3)],
      [0.17 + 0.1 * h(4), 0.085, 0.1 + 0.07 * h(5)],
      [0.25 * (h(6) - 0.5), 0.7 * (h(7) - 0.5), 0.35 * (h(8) - 0.5)],
    )
  }
  return finish()
}

// A heap at the foot of a wall, about two metres wide, with z out of the wall.
export function heapShape() {
  const { add, finish } = blocks()
  for (let i = 0; i < 74; i++) {
    const h = (slot: number) => detail(191, i, slot),
      a = Math.PI * h(0),
      r = Math.sqrt(h(1)),
      high = 0.34 * (1 - r) * (0.35 + 0.65 * h(2))
    const slab = i % 4 === 0
    add(
      slab ? plaster : i % 9 === 1 ? cement : clay[Math.floor(4 * h(3))],
      [1.1 * r * Math.cos(a), high + 0.035, 0.85 * r * Math.sin(a) + 0.05],
      slab ? [0.22 + 0.22 * h(4), 0.045, 0.18 + 0.16 * h(5)] : [h(4) < 0.3 ? 0.13 : 0.25, 0.08, 0.12],
      [1.1 * (h(6) - 0.5), Math.PI * h(7), 1.1 * (h(8) - 0.5)],
    )
  }
  return finish()
}

// What is left of a metre of low wall along x, with its broken top.
export function stubShape() {
  const { add, finish } = blocks()
  for (let i = 0; i < 9; i++) {
    const h = (slot: number) => detail(311, i, slot),
      low = Math.abs(i - 4) < 3
    const high = (low ? 0.16 : 0.36) + 0.16 * h(0)
    add(
      i % 3 ? 0xa7967f : 0x8f7f6a,
      [(i - 4) / 9, high / 2 - 0.05, 0.02 * (h(1) - 0.5)],
      [0.125, high + 0.1, 0.42 - 0.05 * h(2)],
      [0, 0, 0.12 * (h(3) - 0.5)],
    )
    if (i % 2)
      add(
        clay[Math.floor(4 * h(4))],
        [(i - 4) / 9, high + 0.01, 0.12 * (h(5) - 0.5)],
        [0.2, 0.07, 0.13],
        [0.5 * (h(6) - 0.5), h(7), 0.4 * (h(8) - 0.5)],
      )
  }
  for (let i = 0; i < 14; i++) {
    const h = (slot: number) => detail(313, i, slot)
    add(
      i % 3 ? 0xb9aa94 : clay[i % 4],
      [1.3 * (h(0) - 0.5), 0.05, (h(1) < 0.5 ? -1 : 1) * (0.28 + 0.4 * h(2))],
      [0.08 + 0.2 * h(3), 0.07 + 0.07 * h(4), 0.08 + 0.12 * h(5)],
      [h(6), 3 * h(7), h(8)],
    )
  }
  return finish()
}

// Trampled leaves and twigs where a piece of hedge stood.
export function litterShape() {
  const { add, finish } = blocks(),
    greens = [0x5d7342, 0x667845, 0x71834d, 0x4b5f36] as const
  for (let i = 0; i < 34; i++) {
    const h = (slot: number) => detail(401, i, slot)
    if (i % 4)
      add(
        greens[i % 4],
        [0.95 * (h(0) - 0.5), 0.2 + 0.05 * h(1), 0.95 * (h(2) - 0.5)],
        [0.09 + 0.1 * h(3), 0.02, 0.06 + 0.07 * h(4)],
        [0.7 * (h(5) - 0.5), 6 * h(6), 0.7 * (h(7) - 0.5)],
      )
    else
      add(
        0x4a3626,
        [0.8 * (h(0) - 0.5), 0.24 + 0.06 * h(1), 0.4 * (h(2) - 0.5)],
        [0.02, 0.12 + 0.2 * h(3), 0.02],
        [1.6 * (h(5) - 0.5), 0, 1.6 * (h(7) - 0.5)],
      )
  }
  return finish()
}

// A length of cornice. It lies along y, with its foot at the origin.
export function corniceShape() {
  const { add, finish } = blocks(),
    long = 2 * cornice.half
  add(0x5f564a, [0, long / 2, 0], [0.4, long, 0.28])
  add(0xb8a88c, [0.14, long / 2 + 0.03, 0.13], [0.3, long - 0.12, 0.12])
  for (let i = 0; i < 5; i++) add(clay[i % 4], [-0.1, 0.2 + 0.31 * i, 0.15], [0.16, 0.25, 0.1], [0, 0.1 * (i % 3), 0])
  add(0x6f6558, [-0.04, long - 0.03, 0], [0.28, 0.16, 0.22], [0.2, 0.3, 0.15])
  add(clay[0], [0.02, 0.04, -0.03], [0.32, 0.18, 0.2], [-0.2, 0.2, -0.1])
  add(clay[1], [-0.18, long * 0.4, -0.06], [0.16, 0.32, 0.18], [0, 0.15, 0.1])
  add(clay[2], [-0.17, long * 0.68, -0.04], [0.15, 0.28, 0.18], [0.1, -0.2, 0.1])
  return finish()
}
