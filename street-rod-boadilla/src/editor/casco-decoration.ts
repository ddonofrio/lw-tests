import * as THREE from 'three'
import type { Barrier, Elevation } from './corridor-profile.ts'
import type { Point } from './roads.ts'

type Box = {
  position: [number, number, number]
  size: [number, number, number]
  angle: number
  color: number
}

const iron = 0x383e38
const wood = 0x9e6946
const stone = 0xcbaf91

export type TimberBench = { point: Point; angle: number }

const benches: TimberBench[] = [
  { point: [766.8, -9.15], angle: -.45 },
  { point: [737.05, -16.95], angle: -.34 },
]

// Each fraction centers a portal on a baked window bay of the cadastral face.
const portals: { from: Point; to: Point; fraction: number; wall: number; door: number }[] = [
  { from: [599.65, -6.5], to: [587.98, 3.13], fraction: .1, wall: 0xb49b7e, door: 0x3d5750 },
  { from: [599.65, -6.5], to: [587.98, 3.13], fraction: .9, wall: 0xb49b7e, door: 0x614132 },
  { from: [587.98, 3.13], to: [576.03, 12.99], fraction: .1, wall: 0xc1a991, door: 0x425360 },
  { from: [587.98, 3.13], to: [576.03, 12.99], fraction: .9, wall: 0xc1a991, door: 0x745142 },
  { from: [576.03, 12.99], to: [569.49, 18.38], fraction: .5, wall: 0xb89779, door: 0x4c6052 },
]

function instances(name: string, geometry: THREE.BufferGeometry, blocks: Box[], shadows: boolean) {
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial(), blocks.length)
  mesh.name = name
  mesh.castShadow = shadows
  mesh.receiveShadow = true
  const transform = new THREE.Object3D(), tint = new THREE.Color()
  blocks.forEach(({ position, size, angle, color }, index) => {
    transform.position.set(...position)
    transform.rotation.y = angle
    transform.scale.set(...size)
    transform.updateMatrix()
    mesh.setMatrixAt(index, transform.matrix)
    mesh.setColorAt(index, tint.setHex(color))
  })
  return mesh
}

function offsets([x, z]: Point, angle: number) {
  const dx = Math.cos(angle), dz = Math.sin(angle)
  return (across: number, forward: number): Point => [x + dx * across - dz * forward, z + dz * across + dx * forward]
}

export function createTimberBenches(name: string, benches: TimberBench[], ground: Elevation, barriers?: Barrier[]) {
  const length = 1.76
  const width = .47
  const boxes: Box[] = []
  for (const { point, angle } of benches) {
    const at = offsets(point, angle)
    const supports = [-.62, .62].map(across => ({
      across, front: ground(...at(across, .17)), back: ground(...at(across, -.19)),
    }))
    const seat = Math.max(...supports.flatMap(({ front, back }) => [front, back])) + .43
    const box = (across: number, forward: number, y: number, size: Box['size'], color: number) => {
      const [x, z] = at(across, forward)
      boxes.push({ position: [x, y, z], size, angle: -angle, color })
    }
    for (const { across, front, back } of supports) {
      box(across, .17, (front + seat - .04) / 2, [.072, seat - front + .04, .07], iron)
      box(across, -.19, (back + seat + .36) / 2, [.072, seat + .44 - back, .066], iron)
      box(across, -.012, seat - .04, [.085, .075, width], iron)
      box(across, .025, seat + .19, [.07, .055, .37], iron)
      box(across, .18, seat + .07, [.06, .235, .06], iron)
    }
    for (const forward of [-.16, -.05, .06, .17]) box(0, forward, seat, [length, .046, .091], wood)
    for (const height of [.135, .23, .325]) box(0, -.19, seat + height, [length, .076, .043], wood)

    // The low fixed obstacle follows the seat and back, including the supported rise on a slope.
    const halfSpan = (length - width) / 2
    const from = at(-halfSpan, -.012), to = at(halfSpan, -.012)
    const base = (ground(...from) + ground(...to)) / 2
    barriers?.push({ kind: 'parapet', from, to, width, height: seat + .363 - base })
  }
  return instances(name, new THREE.BoxGeometry(), boxes, true)
}

function frontage(ground: Elevation) {
  const boxes: Box[] = []
  for (const { from, to, fraction, wall, door } of portals) {
    const dx = to[0] - from[0], dz = to[1] - from[1]
    const angle = Math.atan2(dz, dx)
    const along = Math.hypot(dx, dz) * fraction
    const at = offsets(from, angle)
    // These apertures cover the baked ground-floor motif, with no step or canopy.
    const sill = Math.max(ground(...at(along - .9, 0)), ground(...at(along + .9, 0)))
    const base = Math.min(ground(...at(along - .9, 0)), ground(...at(along + .9, 0))) - .06
    const box = (across: number, height: number, depth: number, size: Box['size'], color: number) => {
      const [x, z] = at(along + across, -depth)
      boxes.push({ position: [x, sill + height, z], size, angle: -angle, color })
    }
    box(0, (2.76 + base - sill) / 2, .018, [2.02, 2.76 + sill - base, .042], wall)
    box(0, 1.13, .045, [1.3, 2.26, .04], stone)
    box(0, 1.09, .061, [1.12, 2.11, .04], door)
    box(0, 1.87, .082, [.83, .36, .022], 0x6a7b76)
    box(0, 1.87, .095, [.038, .36, .016], door)
    box(0, 2.28, .05, [1.48, .085, .085], stone)
    box(.4, 1.02, .093, [.085, .034, .026], 0xb59460)
  }
  return boxes
}

export function createCascoDecoration(ground: Elevation) {
  const group = new THREE.Group()
  group.name = 'Historic center decoration'
  const cube = new THREE.BoxGeometry()
  const pots: Box[] = [], leaves: Box[] = []
  for (const [x, z] of [[615.81, -19.52], [614.33, -18.31]]) {
    const y = ground(x, z)
    pots.push({ position: [x, y + .17, z], size: [.32, .34, .26], angle: .69, color: 0x9b573a })
    pots.push({ position: [x, y + .33, z], size: [.36, .07, .3], angle: .69, color: 0xb57850 })
    leaves.push({ position: [x, y + .43, z], size: [.23, .19, .19], angle: .49, color: 0x637847 })
    leaves.push({ position: [x - .07, y + .48, z], size: [.17, .17, .15], angle: .9, color: 0x506944 })
  }
  group.add(
    createTimberBenches('María Piedad benches', benches, ground),
    instances('Calvo Sotelo portals', cube, frontage(ground), false),
    instances('Calvo Sotelo planters', cube, pots, true),
    instances('Calvo Sotelo planter foliage', new THREE.IcosahedronGeometry(1), leaves, false),
  )
  return group
}
