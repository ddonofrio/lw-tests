import * as THREE from 'three'
import type { Barrier, Elevation } from './corridor-profile.ts'
import type { Point } from './roads.ts'

type Box = {
  position: [number, number, number]
  size: [number, number, number]
  angle: number
  color: number
  tilt?: number
  grade?: number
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
  blocks.forEach(({ position, size, angle, color, tilt = 0, grade = 0 }, index) => {
    transform.position.set(...position)
    transform.rotation.set(tilt, angle, grade, 'YXZ')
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

function calvoStreetFaces(ground: Elevation, cube: THREE.BoxGeometry) {
  const canvas: Box[] = [], shutters: Box[] = [], trim: Box[] = []
  const balconyBoxes: Box[] = [], flowers: Box[] = []

  // Each center lies in a surveyed window bay; the edge runs with the street on its left.
  const bay = (from: Point, to: Point, fraction: number) => {
    const angle = Math.atan2(to[1] - from[1], to[0] - from[0])
    const center: Point = [
      THREE.MathUtils.lerp(from[0], to[0], fraction),
      THREE.MathUtils.lerp(from[1], to[1], fraction),
    ]
    const sill = ground(...center)
    const at = offsets(center, angle)
    return (parts: Box[], across: number, rise: number, front: number, size: Box['size'], color: number, tilt?: number) => {
      const [x, z] = at(across, front)
      parts.push({ position: [x, sill + rise, z], size, angle: -angle, color, tilt })
    }
  }

  // The outer display bay on 5733406VK2753S has room for a short striped canvas.
  const display = bay([638, -53.29], [633.78, -57.4], .75)
  const slope = Math.atan2(.36, .76)
  for (let stripe = -4; stripe <= 4; stripe++) {
    const tint = stripe % 2 === 0 ? 0xd9bfa0 : 0x9e4f3e
    display(canvas, stripe * .293, 2.93, .53, [.295, .034, .84], tint, slope)
    display(canvas, stripe * .293, 2.67, .904, [.295, .155, .036], tint)
  }
  for (const side of [-1, 1]) {
    display(trim, side * 1.31, 2.77, .52, [.034, .034, .78], iron, -.13)
    display(trim, side * 1.31, 2.72, .165, [.065, .25, .07], iron)
  }

  const leaves = [
    { put: bay([658.1, -53.53], [653.35, -48.21], .25), y: 1.47, opening: .91, height: 1.75, color: 0x59674a },
    { put: bay([649.45, -44.44], [645.9, -40.55], .75), y: 1.48, opening: .74, height: 1.67, color: 0x4f6557 },
  ]
  for (const { put, y, opening, height, color } of leaves) {
    for (const side of [-1, 1]) {
      const across = side * (opening + .19)
      put(shutters, across, y, .048, [.35, height, .064], color)
      for (let slat = -4; slat <= 4; slat++) {
        put(shutters, across, y + slat * height / 11, .087, [.275, .018, .023], 0x324339)
      }
      for (const hinge of [-.32, .32]) {
        put(shutters, across - side * .14, y + height * hinge, .092, [.073, .046, .029], iron)
      }
    }
  }

  const gardens = [
    { put: bay([645.8, -39.9], [640.96, -34.61], .75), y: 3.88, front: .245, hasRail: false },
    { put: bay([617.85, -9.22], [610.7, -3.41], .75), y: 4.06, front: .37, hasRail: true },
  ]
  for (const { put, y, front, hasRail } of gardens) {
    if (!hasRail) {
      put(balconyBoxes, 0, y - .11, .19, [1.48, .09, .36], stone)
      put(balconyBoxes, 0, y + .37, .365, [1.39, .039, .038], iron)
      for (const across of [-.65, -.325, 0, .325, .65]) {
        put(balconyBoxes, across, y + .14, .365, [.025, .45, .029], iron)
      }
    }
    put(balconyBoxes, 0, y + .06, front, [.95, .19, .22], 0xa4644b)
    put(balconyBoxes, 0, y + .15, front, [1, .045, .25], 0xc28462)
    for (const [x, height, color] of [
      [-.36, .26, 0xd6a584], [-.22, .31, 0x907854], [-.07, .29, 0xca8275],
      [.11, .32, 0xe1bc95], [.23, .25, 0x846147], [.35, .28, 0xc98978],
    ]) {
      put(flowers, x, y + .19, front + .016, [.24, .20, .25], 0x526849)
      put(flowers, x, y + height, front + .06, [.112, .12, .115], color)
    }
  }

  for (const entry of [bay([638, -53.29], [633.78, -57.4], .25),
    bay([630.24, -31.03], [634.61, -35.78], .25)]) {
    entry(trim, 0, 2.37, .17, [1.35, .13, .105], 0xd3b58b)
    for (const side of [-1, 1]) {
      entry(trim, side * .83, 1.77, .15, [.13, .31, .065], 0xab6951)
      entry(trim, side * .83, 1.77, .195, [.078, .18, .027], 0xd1ad7b)
    }
  }

  const checkpoint: Box[] = [], plinths: Box[] = []
  // The blind Calvo Sotelo corner has a narrow solid return rather than an existing glazed bay.
  const checkpointEntry = bay([642.77, -47.87], [641.66, -48.95], .5)
  checkpointEntry(checkpoint, 0, 1.24, .043, [1.35, 2.48, .088], 0xc7a482)
  checkpointEntry(checkpoint, 0, 1.07, .097, [.96, 2.14, .057], 0x3e5d56)
  checkpointEntry(checkpoint, 0, 1.68, .132, [.78, .52, .02], 0x314744)
  checkpointEntry(checkpoint, 0, .57, .131, [.77, .69, .024], 0x4b695d)
  for (const side of [-1, 1]) {
    checkpointEntry(checkpoint, side * .552, 1.08, .11, [.155, 2.16, .155], 0xd3b391)
    checkpointEntry(checkpoint, side * .552, .19, .123, [.178, .36, .16], 0xb99072)
    checkpointEntry(checkpoint, side * .19, 1.69, .148, [.027, .48, .026], iron)
  }
  checkpointEntry(checkpoint, 0, 2.21, .13, [1.32, .19, .16], stone)
  checkpointEntry(checkpoint, 0, 2.47, .08, [1.18, .30, .085], 0xcbab89)
  checkpointEntry(checkpoint, 0, 2.47, .134, [.26, .205, .04], 0x96563d)
  checkpointEntry(checkpoint, 0, 2.47, .161, [.103, .103, .027], 0xe0bd8d)
  checkpointEntry(checkpoint, .30, 1.07, .143, [.08, .044, .037], 0xb89251)

  // Complete the frame of the existing last door, whose baked upper reveal showed above the lintel.
  const lastEntry = bay([569.49, 18.38], [576.03, 12.99], .5)
  lastEntry(trim, 0, 2.79, .029, [1.77, .34, .057], 0xb89779)
  lastEntry(trim, 0, 2.96, .055, [1.83, .055, .098], 0xc7a481)

  const baseCourse = (from: Point, to: Point, height: number, color: number) => {
    const dx = to[0] - from[0], dz = to[1] - from[1]
    const length = Math.hypot(dx, dz)
    const angle = Math.atan2(dz, dx)
    const at = offsets(from, angle)
    const bays = Math.ceil(length / 1.6)
    const width = length / bays
    const blockColor = new THREE.Color(color).lerp(new THREE.Color(0xd2b293), .19).getHex()
    for (let i = 0; i < bays; i++) {
      const center = width * (i + .5)
      const base = ground(...at(center, .035))
      const grade = Math.atan2(ground(...at(center + width / 2, .035)) - ground(...at(center - width / 2, .035)), width)
      const course = (y: number, front: number, size: Box['size'], tint: number) => {
        const [x, z] = at(center, front)
        plinths.push({ position: [x, base + y, z], size, angle: -angle, grade, color: tint })
      }
      course((height - .13) / 2, .034, [width + .018, height + .13, .074], color)
      course(height - .15, .077, [width - .038, .31, .036], blockColor)
      course(height + .015, .069, [width + .018, .076, .082], 0xc5a683)
    }
  }
  // Wrap the gateside wall returns in relief, leaving the new door and the existing display open.
  baseCourse([640.69, -49.89], [639.68, -50.86], .81, 0xb79877)
  baseCourse([641.66, -48.95], [640.69, -49.89], .81, 0xb79877)
  baseCourse([641.73, -46.8], [642.77, -47.87], .81, 0xb79877)
  baseCourse([637.85, -42.78], [641.73, -46.8], .57, 0xb79877)
  // Only cover the cut lower row where it emerges from the slope.
  baseCourse([604.79, 2.25], [591.59, 13.32], .78, 0x966c54)
  baseCourse([573.72, 14.89], [576.03, 12.99], .38, 0xb78762)
  baseCourse([569.49, 18.38], [571.72, 16.54], .38, 0xb78762)

  return [
    instances('Calvo Sotelo striped canopy', cube, canvas, true),
    instances('Calvo Sotelo shutters', cube, shutters, false),
    instances('Calvo Sotelo portal trim', cube, trim, true),
    instances('Calvo Sotelo balcony boxes', cube, balconyBoxes, true),
    instances('Calvo Sotelo balcony flowers', new THREE.IcosahedronGeometry(1), flowers, false),
    instances('Calvo Sotelo checkpoint entrance', cube, checkpoint, true),
    instances('Calvo Sotelo stone plinths', cube, plinths, true),
  ]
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
    ...calvoStreetFaces(ground, cube),
  )
  return group
}
