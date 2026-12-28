import * as THREE from 'three'
import type { Piece, Cut } from './car-parts.ts'
import { addPiece, addPanels, cabinLining } from './rally-car.ts'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const radius = 0.34

export const paint = 0x13899b,
  highlight = 0x35afb7,
  cream = 0xffedc4,
  gold = 0xffa634

export const rubber = 0x20212a,
  trim = 0x303443,
  glass = 0x365568,
  cabin = 0x0b0c11,
  steel = 0x989baa

export type Point = [number, number, number]

// Places on the car where failure effects start.
export const anchors = {
  engine: [0, 0.72, -1.5],
  grille: [0, 0.72, -2],
  nose: [0, 0.95, -1.9],
  sump: [0, 0.2, -1.45],
  cowl: [0, 0.95, -1.14],
  arches: [
    [-0.9, 0.55, -1.22],
    [0.9, 0.55, -1.22],
  ],
  frontContacts: [
    [-0.754, 0.03, -1.22],
    [0.754, 0.03, -1.22],
  ],
  rearContacts: [
    [-0.754, 0.03, 1.22],
    [0.754, 0.03, 1.22],
  ],
  tank: [0, 0.5, 1.75],
  roof: [0, 1.75, 0.35],
  rearArches: [
    [-0.9, 0.55, 1.22],
    [0.9, 0.55, 1.22],
  ],
} as const satisfies Record<string, Point | readonly Point[]>

// Outlet centres in car space. Smoke and flames leave along +Z.
export const tailpipes: readonly Point[] = [
  [-0.42, 0.205, 2.14],
  [0.42, 0.205, 2.14],
]

// Bake rigid pieces together. The shell and each spinning wheel need one draw apiece.
export function assembly(tagged = false) {
  const parts: THREE.BufferGeometry[] = []
  let piece: Piece = 'body'
  const add = (shape: THREE.BufferGeometry, color: number) => addPiece(shape, color, parts, piece, tagged)
  function box(color: number, center: Point, size: Point, bevel = 0, tilt = 0) {
    const part = bevel ? new RoundedBoxGeometry(...size, 1, bevel) : new THREE.BoxGeometry(...size)
    add(part, color)
      .rotateX(tilt)
      .translate(...center)
  }
  function disc(color: number, center: Point, r: number, depth: number, axis: 'x' | 'y' | 'z' = 'z', sides = 24) {
    const part = new THREE.CylinderGeometry(r, r, depth, sides)
    if (axis === 'x') part.rotateZ(Math.PI / 2)
    else if (axis === 'z') part.rotateX(Math.PI / 2)
    add(part, color).translate(...center)
  }
  // Lies flat unless it is tilted.
  function ring(color: number, center: Point, r: number, thickness: number, tilt = 0) {
    add(new THREE.TorusGeometry(r, thickness, 5, 12).rotateX(Math.PI / 2 + tilt), color).translate(...center)
  }
  function panel(color: number, a: Point, b: Point, c: Point, d: Point) {
    const shape = new THREE.BufferGeometry()
    shape.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...c, ...d, ...a], 3))
    shape.computeVertexNormals()
    add(shape, color)
  }
  function finish() {
    return new THREE.Mesh(
      mergeGeometries(parts),
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        flatShading: true,
        side: THREE.DoubleSide,
      }),
    )
  }
  // Everything that `draw` adds belongs to a piece that can move on its own.
  function as(name: Piece, draw: () => void) {
    const previous = piece
    piece = name
    draw()
    piece = previous
  }
  return { box, disc, ring, panel, finish, as }
}

// Both cars share the tyre and its damage boundary. Each builds its own rim after the tread.
export function tyreAssembly() {
  const parts = assembly(),
    { box, disc } = parts
  disc(rubber, [0, 0, 0], radius - 0.012, 0.235, 'x')
  for (let i = 0; i < 32; i++) {
    const a = (i * Math.PI) / 16
    box(0x292931, [0, 0.33 * Math.cos(a), 0.33 * Math.sin(a)], [0.217, 0.02, 0.052], 0, a)
  }
  return parts
}

export function wheel() {
  const { box, disc, finish } = tyreAssembly()
  for (const side of [-1, 1]) {
    disc(cream, [0.12 * side, 0, 0], 0.213, 0.013, 'x')
    disc(trim, [0.13 * side, 0, 0], 0.181, 0.011, 'x')
    for (let i = 0; i < 5; i++) {
      box(cream, [0.139 * side, 0, 0], [0.016, 0.39, 0.041], 0, (i * Math.PI) / 5)
    }
    disc(steel, [0.15 * side, 0, 0], 0.073, 0.021, 'x')
    disc(gold, [0.162 * side, 0, 0], 0.042, 0.01, 'x')
  }
  return finish()
}

// The vertices of the tyre and its tread come first.
export const tyreEnd = 288 + 32 * 36

// What is left at a corner that has lost its wheel.
export function brake() {
  const { box, disc, finish } = assembly()
  disc(0x8b8e97, [0, 0, 0], 0.15, 0.024, 'x')
  disc(trim, [0, 0, 0], 0.07, 0.07, 'x')
  box(0xb8322a, [0, 0.07, 0.09], [0.075, 0.11, 0.07])
  return finish()
}

function bumper(box: ReturnType<typeof assembly>['box'], end: -1 | 1) {
  box(trim, [0, 0.44, end * 1.919], [1.76, 0.269, 0.21], 0.066)
  box(highlight, [0, 0.302, end * 1.917], [1.735, 0.106, 0.201], 0.036)
  box(rubber, [0, 0.452, end * 2.021], [0.95, 0.15, 0.023])
}

export function rearBumperBar() {
  const { box, finish } = assembly()
  bumper(box, 1)
  const mesh = finish()
  mesh.name = 'RearBumper'
  mesh.geometry.translate(0, -0.44, -1.92)
  mesh.position.set(0, 0.44, 1.92)
  return mesh
}

// The doors are cut out of the flanks. What the bumpers, the grille and the plate cover is dark, for the day when they are gone.
export const door = { y: [0.345, 0.925], z: [-0.7, 0.46] } as const

const end = (nose: boolean) => (_: number, nz: number) => (nose ? nz < -0.5 : nz > 0.5)

const level = (nx: number, nz: number) => Math.abs(nx) < 0.3 && Math.abs(nz) < 0.3

// The seats of the car hang in a tub below the windows, so that one sees the driver down to his chest.
const tub = { x: 0.63, y: [0.245, 0.925], z: [-0.86, 1.12] } as const

export const cuts: readonly Cut[] = [
  {
    x: [-tub.x + 0.005, tub.x - 0.005],
    y: [tub.y[0] + 0.005, 0.93],
    z: [tub.z[0] + 0.005, tub.z[1] - 0.005],
    open: true,
    faces: () => true,
  },
  { ...door, x: [0.77, 0.9], piece: 'doorRight', faces: (nx, _, x) => nx > 0.3 || x > 0.85 },
  { ...door, x: [-0.9, -0.77], piece: 'doorLeft', faces: (nx, _, x) => nx < -0.3 || x < -0.85 },
  // The edges of the two boxes that the flank is made of.
  { ...door, x: [0.65, 0.9], piece: 'doorRight', faces: level },
  { ...door, x: [-0.9, -0.65], piece: 'doorLeft', faces: level },
  { x: [-0.9, 0.9], y: [0.2, 0.575], z: [-2, -1.9], color: cabin, faces: end(true) },
  { x: [-0.9, 0.9], y: [0.2, 0.575], z: [1.9, 1.9595], color: cabin, faces: end(false) },
  { x: [-0.35, 0.35], y: [0.61, 0.83], z: [-1.965, -1.9], color: cabin, faces: end(true) },
  { x: [-0.205, 0.205], y: [0.635, 0.757], z: [1.9, 1.9595], color: cabin, faces: end(false) },
]

// Where the driver sits and what he holds, in the space of the car: his hips, and the middle, the radius and the tilt of the steering wheel.
export const cockpit = {
  hips: [-0.36, 0.425, 0.62],
  wheel: { at: [-0.36, 0.945, 0.02], radius: 0.15, tilt: (65 * Math.PI) / 180 },
} as const

// The inside of a car with see-through windows.
function cabinet({ box, ring, panel, as }: ReturnType<typeof assembly>) {
  const {
      x,
      y: [low, high],
      z: [front, back],
    } = tub,
    lining = 0x191b22
  panel(cabin, [-x, low, front], [x, low, front], [x, low, back], [-x, low, back])
  for (const s of [-x, x]) panel(cabin, [s, low, front], [s, low, back], [s, high, back], [s, high, front])
  for (const z of [front, back]) panel(cabin, [-x, low, z], [x, low, z], [x, high, z], [-x, high, z])
  // The sills beside the tub, the shelf behind it and the lining of the roof.
  for (const s of [-1, 1]) panel(lining, [s * x, high, -1.05], [s * 0.8, high, -1.05], [s * 0.8, high, 1.78], [s * x, high, 1.78])
  panel(lining, [-x, high, back], [x, high, back], [x, high, 1.78], [-x, high, 1.78])
  panel(lining, [-x, high, -1.05], [x, high, -1.05], [x, high, front], [-x, high, front])
  as('roof', () => panel(lining, [-0.66, 1.38, -0.36], [0.66, 1.38, -0.36], [0.66, 1.38, 1.3], [-0.66, 1.38, 1.3]))
  as('interior', () => {
    box(trim, [0, 0.905, -0.72], [1.24, 0.13, 0.3])
    box(cabin, [-0.36, 0.985, -0.66], [0.34, 0.07, 0.16])
    for (const s of [-1, 1]) {
      box(0x3a3d49, [s * 0.36, 0.36, 0.56], [0.44, 0.14, 0.46])
      box(0x3a3d49, [s * 0.36, 0.6, 0.86], [0.44, 0.56, 0.1], 0, 0.16)
      box(0xb4501f, [s * 0.36, 0.6, 0.806], [0.12, 0.5, 0.014], 0, 0.16)
    }
  })
  const { at, radius, tilt } = cockpit.wheel,
    [wx, wy, wz] = at
  as('steeringWheel', () => {
    ring(0x24252c, [wx, wy, wz], radius, 0.016, tilt)
    const along = (up: number, right: number): Point => [wx + right, wy + up * Math.sin(tilt), wz - up * Math.cos(tilt)]
    for (const [up, right, wide, tall] of [
      [0, 0, 2 * radius, 0.026],
      [-0.07, 0, 0.028, 0.14],
    ])
      box(steel, along(up, right), [wide, 0.012, tall], 0, tilt)
    box(gold, along(0, 0), [0.06, 0.02, 0.06], 0, tilt)
  })
}

export function body(hollow: boolean) {
  const parts = assembly(true),
    { box, disc, panel, finish, as } = parts
  if (hollow) cabinet(parts)
  box(rubber, [0, 0.44, 0], [1.29, 0.45, 3.73], 0.07)
  // The shell stays open above the engine, between the wing tops. The bonnet covers it.
  box(paint, [0, 0.814, 0.42], [1.74, 0.216, 3.08], 0.092)
  box(paint, [0, 0.814, -1.905], [1.74, 0.216, 0.11], 0.05)
  box(trim, [0, 0.72, -1.49], [1.36, 0.03, 0.74])
  box(paint, [0, 0.508, 0], [1.71, 0.537, 1.65], 0.055)
  for (const end of [-1, 1]) {
    box(paint, [0, 0.54, end * 1.79], [1.684, 0.5, 0.338], 0.045)
  }
  as('frontBumper', () => bumper(box, -1))

  // Tapered cabin, separate panes and pillars.
  as('roof', () => box(highlight, [0, 1.432, 0.47], [1.394, 0.102, 1.762], 0.048))
  addPanels(hollow, panel, as)
  for (const s of [-1, 1]) {
    const flank = sideProfile(hollow, panel, as, s)
    as(`mirror${flank}`, () => {
      box(trim, [s * 0.848, 0.997, -0.741], [0.202, 0.065, 0.088])
      box(paint, [s * 0.929, 1.021, -0.739], [0.174, 0.124, 0.169], 0.047)
      box(steel, [s * 0.929, 1.021, -0.654], [0.139, 0.079, 0.013])
    })
    as(`door${flank}`, () => box(trim, [s * 0.872, 0.814, 0.281], [0.025, 0.042, 0.185]))
    cabinLining(box, disc, panel, as, s)
  }
  as('spoiler', () => box(highlight, [0, 1.246, 1.847], [1.584, 0.078, 0.315], 0.027, -0.12))
  as('grille', () => {
    box(trim, [0, 0.719, -1.959], [0.706, 0.224, 0.055])
    for (const y of [0.68, 0.74, 0.8]) box(steel, [0, y, -1.99], [0.637, 0.012, 0.014])
  })
  as('plate', () => box(cream, [0, 0.696, 1.969], [0.418, 0.128, 0.02]))
  as('roof', () => {
    box(paint, [0, 1.506, -0.026], [0.503, 0.084, 0.338], 0.035)
    box(trim, [0, 1.517, -0.194], [0.412, 0.04, 0.013])
  })
  return finish()
}

function sideProfile(
  hollow: boolean,
  panel: (color: number, a: Point, b: Point, c: Point, d: Point) => void,
  as: (name: Piece, draw: () => void) => void,
  s: number,
) {
  const side = (y: number, z: number, offset = 0): Point => [s * (0.82 - (y - 0.9) * 0.28 + offset), y, z]
  const flank = s < 0 ? 'Left' : 'Right'
  if (hollow) {
    const strip = (...corners: [number, number][]) => {
      const [a, b, c, d] = corners.map(([y, z]) => side(y, z))
      panel(trim, a, b, c, d)
    }
    strip([0.88, -1.12], [1.43, -0.38], [1.37, -0.357], [0.95, -0.958])
    strip([1.43, -0.38], [1.43, 1.3], [1.37, 1.256], [1.37, -0.357])
    strip([1.43, 1.3], [0.88, 1.817], [0.95, 1.632], [1.37, 1.256])
    strip([0.88, 1.817], [0.88, 0.46], [0.95, 0.46], [0.95, 1.632])
    strip([0.88, 0.46], [1.37, 0.46], [1.37, 0.507], [0.88, 0.507])
    // This part swings with the door.
    as(`frame${flank}`, () => {
      strip([0.88, 0.46], [0.88, -1.12], [0.95, -0.958], [0.95, 0.46])
      strip([0.95, 0.426], [1.37, 0.426], [1.37, 0.46], [0.95, 0.46])
    })
  } else panel(trim, side(0.88, -1.12), side(1.43, -0.38), side(1.43, 1.3), side(0.88, 1.817))
  const windows = [
    [
      [0.95, -0.958],
      [1.37, -0.357],
      [1.37, 0.426],
      [0.95, 0.426],
    ],
    [
      [0.95, 0.507],
      [1.37, 0.507],
      [1.37, 1.256],
      [0.95, 1.632],
    ],
  ]
  windows.forEach((corners, i) => {
    const pane = (color: number, out: number) => {
      const [a, b, c, d] = corners.map(([y, z]) => side(y, z, out))
      panel(color, a, b, c, d)
    }
    if (!hollow) pane(cabin, 0.004)
    as(`${s < 0 ? 'left' : 'right'}${i ? 'Rear' : 'Front'}`, () => pane(glass, 0.008))
  })
  return flank
}
