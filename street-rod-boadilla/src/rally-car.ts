import * as THREE from 'three'
import {
  type Point,
  trim,
  cabin,
  glass,
  door,
  cream,
  gold,
  paint,
  radius,
  rubber,
  assembly,
  steel,
  body,
  rearBumperBar,
  wheel,
  cuts,
  tailpipes,
  brake,
  tyreEnd,
} from './rally-body.ts'
import { type Piece, carve, sortPieces, pieceMaterial, pieceIndex, type Cut } from './car-parts.ts'
import { refine, paintwork } from './car-paintwork.ts'
import { registerCarBody } from './car-registration.ts'
import { restOf, bodywork } from './car-bodywork.ts'

export type { Graze, Scratch, SootArea } from './car-paintwork.ts'

export function addPanels(
  hollow: boolean,
  panel: (color: number, a: Point, b: Point, c: Point, d: Point) => void,
  as: (name: Piece, draw: () => void) => void,
) {
  for (const [bottom, top, direction] of [
    [-1.12, -0.38, -1],
    [1.817, 1.3, 1],
  ]) {
    const edge = (fraction: number, out = 0.009) => THREE.MathUtils.lerp(bottom, top, fraction) + direction * out
    const outer: Point[] = [
      [-0.826, 0.88, bottom],
      [0.826, 0.88, bottom],
      [0.672, 1.43, top],
      [-0.672, 1.43, top],
    ]
    const pane = (out?: number): Point[] => [
      [-0.75, 0.935, edge(0.1, out)],
      [0.75, 0.935, edge(0.1, out)],
      [0.622, 1.375, edge(0.9, out)],
      [-0.622, 1.375, edge(0.9, out)],
    ]
    const inner = pane(0)
    const frame = () => {
      if (hollow) outer.forEach((corner, i) => panel(trim, corner, outer[(i + 1) % 4], inner[(i + 1) % 4], inner[i]))
      else panel(trim, outer[0], outer[1], outer[2], outer[3])
    }
    if (direction < 0) frame()
    else {
      as('tailgate', frame)
      // The dark hole that it closes.
      if (!hollow)
        panel(cabin, [0.8, 0.89, bottom - 0.02], [-0.8, 0.89, bottom - 0.02], [-0.66, 1.42, top - 0.02], [0.66, 1.42, top - 0.02])
    }
    // A dark cabin behind the glass, unless there is a real one.
    const [a, b, c, d] = pane(0.004),
      [e, f, g, h] = pane()
    if (!hollow) panel(cabin, a, b, c, d)
    as(direction < 0 ? 'windscreen' : 'rearWindow', () => panel(glass, e, f, g, h))
  }
}

export function cabinLining(
  box: (color: number, center: Point, size: Point, bevel?: number, tilt?: number) => void,
  disc: (color: number, center: Point, r: number, depth: number, axis?: 'x' | 'y' | 'z', sides?: number) => void,
  panel: (color: number, a: Point, b: Point, c: Point, d: Point) => void,
  as: (name: Piece, draw: () => void) => void,
  s: number,
) {
  // The dark inside of the car, behind the door.
  const [low, high, front, back] = [door.y[0], door.y[1], door.z[0], door.z[1]],
    deep = s * 0.63,
    out = s * 0.84
  panel(cabin, [deep, low, front], [deep, low, back], [deep, high, back], [deep, high, front])
  for (const z of [front, back]) panel(cabin, [deep, low, z], [out, low, z], [out, high, z], [deep, high, z])
  for (const y of [low, high]) panel(cabin, [deep, y, front], [out, y, front], [out, y, back], [deep, y, back])
  box(trim, [s * 0.861, 0.29, 0], [0.067, 0.105, 1.66])
  box(cream, [s * 0.862, 0.465, 0], [0.019, 0.168, 1.64])
  panel(gold, [s * 0.878, 0.382, 0.06], [s * 0.878, 0.382, 0.39], [s * 0.878, 0.881, 0.924], [s * 0.878, 0.881, 0.594])

  // Flared wheel arches follow the tyre, leaving the underside open.
  for (const z of [-1.22, 1.22]) {
    for (let i = -4; i <= 4; i++) {
      const a = (i * Math.PI) / 9
      box(paint, [s * 0.78, radius + 0.438 * Math.cos(a), z + 0.438 * Math.sin(a)], [0.265, 0.104, 0.174], 0.016, a)
      box(trim, [s * 0.9, radius + 0.403 * Math.cos(a), z + 0.403 * Math.sin(a)], [0.042, 0.048, 0.154], 0, a)
    }
  }
  box(rubber, [s * 0.749, 0.266, 1.597], [0.283, 0.346, 0.035])
  box(paint, [s * 0.775, 0.814, -1.54], [0.19, 0.216, 0.84], 0.06)
  as('roof', () => box(cream, [s * 0.46, 1.486, 0.47], [0.118, 0.013, 1.686]))
  box(trim, [s * 0.58, 0.724, -1.958], [0.461, 0.203, 0.055], 0.026)
  const lit = s < 0 ? 'Left' : 'Right'
  // Each unit has its wire behind it, hidden until it comes out.
  as(`head${lit}`, () => {
    box(cream, [s * 0.521, 0.73, -1.988], [0.284, 0.144, 0.033], 0.016)
    box(gold, [s * 0.732, 0.73, -1.988], [0.097, 0.144, 0.032], 0.013)
    box(cabin, [s * 0.56, 0.73, -1.86], [0.016, 0.016, 0.23])
  })
  as('frontBumper', () => disc(trim, [s * 0.235, 0.594, -2.03], 0.144, 0.126))
  as(`spot${lit}`, () => disc(0xffda7c, [s * 0.235, 0.594, -2.098], 0.113, 0.018))
  box(trim, [s * 0.589, 0.722, 1.953], [0.455, 0.21, 0.061], 0.025)
  as(`tail${lit}`, () => {
    box(0xe63c26, [s * 0.539, 0.734, 1.986], [0.294, 0.139, 0.031], 0.013)
    box(gold, [s * 0.743, 0.734, 1.986], [0.088, 0.139, 0.031])
    box(cabin, [s * 0.58, 0.734, 1.86], [0.016, 0.016, 0.23])
  })
  as('spoiler', () => {
    box(trim, [s * 0.546, 1.053, 1.834], [0.065, 0.383, 0.117], 0.016, 0.19)
    box(paint, [s * 0.792, 1.249, 1.847], [0.041, 0.154, 0.342], 0.017, -0.12)
  })
}

function exhausts(outlets: readonly Point[]) {
  const { disc, finish } = assembly()
  for (const [x, y, z] of outlets) {
    disc(steel, [x, y, z - 0.21], 0.05, 0.42)
    disc(0xd7d9e2, [x, y, z - 0.05], 0.058, 0.1)
    disc(0x08080a, [x, y, z + 0.001], 0.045, 0.004)
  }
  const mesh = finish()
  mesh.name = 'Exhausts'
  // Put the origin at the front hanger so the pipes can hang from it.
  const [, height, tip] = outlets[0],
    hanger = (100 * tip - 42) / 100
  mesh.geometry.translate(0, -height, -hanger)
  mesh.position.set(0, height, hanger)
  return mesh
}

// The silencer that joins both pipes. The body hides it, so it only shows on an exhaust that has left the car.
function silencer() {
  const { box, disc, finish } = assembly()
  box(0x6f727b, [0, 0.02, -0.1], [1.02, 0.13, 0.34])
  disc(steel, [0, 0, -0.5], 0.05, 0.5)
  const mesh = finish()
  mesh.name = 'Silencer'
  mesh.visible = false
  return mesh
}

// Built around its hinge line under the windscreen. A positive turn about X lifts the front edge.
function bonnetPanel() {
  const { box, finish } = assembly()
  box(paint, [0, 0.005, -0.4], [1.52, 0.04, 0.8], 0.018)
  box(trim, [0, -0.018, -0.4], [1.44, 0.012, 0.74])
  for (const s of [-1, 1]) box(cream, [s * 0.46, 0.028, -0.4], [0.118, 0.012, 0.78])
  const mesh = finish()
  mesh.name = 'Bonnet'
  mesh.position.set(0, 0.905, -1.13)
  return mesh
}

function engineBlock() {
  const { box, disc, finish } = assembly()
  box(0x5b5e6b, [0, -0.06, 0], [0.62, 0.34, 0.46])
  box(0xb8322a, [0, 0.16, 0], [0.5, 0.1, 0.28], 0.03)
  for (let i = 0; i < 4; i++) box(gold, [-0.18 + 0.12 * i, 0.22, 0], [0.05, 0.04, 0.05])
  disc(steel, [0.2, 0.18, 0.17], 0.09, 0.07)
  box(trim, [-0.42, -0.1, 0], [0.24, 0.26, 0.34])
  const mesh = finish()
  mesh.name = 'Engine'
  mesh.position.set(0, 0.66, -1.5)
  mesh.visible = false
  return mesh
}

// Local forward is -Z. Steering is yaw in radians, positive to the driver's left.
// `fine` cuts the lower bodywork and the tops finely, so that it can show scratches, and opens the cabin for a driver behind glass that one sees through.
export function createRallyCar(fine = false) {
  return mountCar(fine, {
    name: 'Rally hatch',
    shell: body(fine),
    bonnet: bonnetPanel(),
    rearBumper: rearBumperBar(),
    tyre: wheel(),
    cuts,
  })
}

type Panel = ReturnType<ReturnType<typeof assembly>['finish']>

// Keep moving parts, plate registration and damage handling identical across body styles.
export function mountCar(fine: boolean, options: CarOptions) {
  const { name, shell, bonnet, rearBumper, tyre, cuts, engine = engineBlock(), glazed = fine, outlets = tailpipes } = options
  const group = new THREE.Group()
  group.name = name
  const pipes = exhausts(outlets),
    muffler = silencer()
  pipes.add(muffler)
  if (fine) for (const mesh of [shell, bonnet, rearBumper]) mesh.geometry = refine(mesh.geometry, mesh.position)
  if (fine && cuts) carve(shell.geometry, cuts)
  const ranges = sortPieces(shell.geometry),
    skin = glazed ? pieceMaterial(shell.material) : undefined
  registerCarBody(group, shell, ranges[pieceIndex.plate], glazed)
  group.add(shell, pipes, bonnet, engine, rearBumper)
  const wheels = buildWheels(tyre, group)
  const { colours, dent, crush, beat, rim, stump, stumps } = prepareBodywork(shell, bonnet, rearBumper, tyre, fine, wheels)
  return {
    // Show a wheel whole, with a flat tyre, without its tyre or not at all.
    setWheel(index: number, state: 'whole' | 'flat' | 'rim' | 'lost') {
      updateWheel(tyre, wheels, rim, stump, stumps, index, state)
    },
    group,
    wheels,
    outlets,
    parts: { exhausts: pipes, bonnet, engine, rearBumper },
    silencer: muffler,
    ...colours,
    // The pipes and the wheels have colours of their own, and they burn too.
    char(nose: number, all: number) {
      colours.char(nose, all)
      ;(pipes.material as THREE.MeshStandardMaterial).color.setScalar(1 - 0.93 * all)
      ;(tyre.material as THREE.MeshStandardMaterial).color.setScalar(1 - 0.85 * all)
    },
    dent,
    crush,
    beat,
    skin,
    ranges,
    // Radians from shut. The engine only shows while something uncovers it.
    setBonnet(angle: number) {
      bonnet.rotation.x = angle
      engine.visible = angle > 0.02 || bonnet.parent !== group || !bonnet.visible
    },
    setSteering(radians: number) {
      for (const { pivot } of wheels) if (pivot.position.z < 0) pivot.rotation.y = radians
    },
    roll(metres: number) {
      for (const { axle } of wheels) axle.rotation.x -= metres / (radius * group.scale.x)
    },
  }
}

function updateWheel(
  tyre: THREE.Mesh<
    THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>,
    THREE.MeshStandardMaterial,
    THREE.Object3DEventMap
  >,
  wheels: {
    pivot: THREE.Group<THREE.Object3DEventMap>
    axle: THREE.Mesh<
      THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>,
      THREE.MeshStandardMaterial,
      THREE.Object3DEventMap
    >
  }[],
  rim: THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>,
  stump:
    | THREE.Mesh<
        THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>,
        THREE.MeshStandardMaterial,
        THREE.Object3DEventMap
      >
    | undefined,
  stumps: (
    | THREE.Mesh<
        THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>,
        THREE.Material<THREE.MaterialEventMap> | THREE.Material<THREE.MaterialEventMap>[],
        THREE.Object3DEventMap
      >
    | undefined
  )[],
  index: number,
  state: 'flat' | 'whole' | 'rim' | 'lost',
) {
  const { pivot, axle } = wheels[index],
    lost = state === 'lost'
  axle.geometry = state === 'rim' ? rim : tyre.geometry
  axle.visible = !lost
  // The tyre bulges out where it is squashed.
  pivot.scale.set(state === 'flat' ? 1.22 : 1, state === 'flat' ? 0.8 : 1, 1)
  if (lost && !stumps[index]) {
    // The spring gives in further than the disc needs to touch the road.
    const mesh = (stumps[index] = stump!.clone())
    mesh.position.y = 0.075
    pivot.add(mesh)
  }
  if (stumps[index]) stumps[index]!.visible = lost
}

function buildWheels(
  tyre: THREE.Mesh<
    THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>,
    THREE.MeshStandardMaterial,
    THREE.Object3DEventMap
  >,
  group: THREE.Group<THREE.Object3DEventMap>,
) {
  const wheels = [-1.22, 1.22].flatMap(z =>
    [-0.754, 0.754].map(x => {
      const pivot = new THREE.Group()
      pivot.position.set(x, radius, z)
      const axle = tyre.clone()
      pivot.add(axle)
      group.add(pivot)
      return { pivot, axle }
    }),
  )
  return wheels
}

export function addPiece(shape: THREE.BufferGeometry, color: number, parts: THREE.BufferGeometry[], piece: Piece, tagged: boolean) {
  const part = shape.index ? shape.toNonIndexed() : shape
  part.deleteAttribute('uv')
  const rgb = new THREE.Color(color)
  const colors = new THREE.BufferAttribute(new Float32Array(part.attributes.position.count * 3), 3)
  for (let i = 0; i < colors.count; i++) colors.setXYZ(i, rgb.r, rgb.g, rgb.b)
  part.setAttribute('color', colors)
  if (tagged) {
    // Where a corner lies on a pane, and the piece that it belongs to.
    const tags = new THREE.BufferAttribute(new Float32Array(3 * colors.count), 3)
    for (let i = 0; i < colors.count; i++) tags.setXYZ(i, [0, 1, 1, 1, 0, 0][i % 6], [0, 0, 1, 1, 1, 0][i % 6], pieceIndex[piece])
    part.setAttribute('tag', tags)
  }
  parts.push(part)
  return part
}

type CarOptions = {
  name: string
  shell: Panel
  bonnet: Panel
  rearBumper: Panel
  tyre: Panel
  cuts?: readonly Cut[]
  engine?: Panel
  glazed?: boolean
  outlets?: readonly Point[]
}

function prepareBodywork(
  shell: Panel,
  bonnet: Panel,
  rearBumper: Panel,
  tyre: Panel,
  fine: boolean,
  wheels: ReturnType<typeof buildWheels>,
) {
  const panels = [shell, bonnet, rearBumper],
    rests = panels.map(restOf),
    colours = paintwork(panels, rests),
    { dent, crush, beat } = bodywork(panels, rests, colours.shade)
  const rim = new THREE.BufferGeometry(),
    stump = fine ? brake() : undefined
  for (const [name, attribute] of Object.entries(tyre.geometry.attributes)) rim.setAttribute(name, attribute)
  rim.setDrawRange(tyreEnd, Infinity)
  const stumps = wheels.map(() => undefined as THREE.Mesh | undefined)
  return { colours, dent, crush, beat, rim, stump, stumps }
}

export { anchors, tailpipes, assembly, tyreAssembly, cockpit } from './rally-body.ts'
