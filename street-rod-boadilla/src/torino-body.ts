import { assembly } from './rally-car.ts'
import { MathUtils } from 'three'
import type { Piece } from './car-parts.ts'
import { addInterior } from './torino.ts'

export type Builder = ReturnType<typeof assembly>

export type Point = [number, number, number]

type Quad = [Point, Point, Point, Point]

export const sides = [-1, 1] as const

export const red = 0xce1a24,
  shoulder = 0xe7292c,
  edge = 0xf64b45,
  shadow = 0x9d101d

export const chrome = 0xd7e3ed,
  silver = 0x95a3b6,
  glint = 0xf8fbff,
  steel = 0x465269

export const rubber = 0x1b1b23,
  recess = 0x0d0e17,
  leather = 0x292131

const lerp = MathUtils.lerp

export function bridge({ panel }: Builder, color: number, a: Point[], b: Point[], reverse = false) {
  for (let i = 1; i < a.length; i++) {
    if (reverse) panel(color, a[i - 1], b[i - 1], b[i], a[i])
    else panel(color, a[i - 1], a[i], b[i], b[i - 1])
  }
}

// Chrome TORINO lettering. Each pair of digits locates one point on a 4 by 6 grid.
function badge({ panel }: Builder, point: (x: number, y: number) => Point) {
  const letters = [
    [
      [6, 46],
      [26, 20],
    ],
    [[0, 6, 46, 40, 0]],
    [
      [0, 6, 46, 43, 3],
      [23, 40],
    ],
    [[20, 26]],
    [[0, 6, 40, 46]],
    [[0, 6, 46, 40, 0]],
  ]
  letters.forEach((letter, i) => {
    for (const stroke of letter) {
      for (let j = 1; j < stroke.length; j++) {
        const [a, b] = [stroke[j - 1], stroke[j]].map(p => [i * 6 + Math.floor(p / 10), p % 10])
        const angle = Math.atan2(b[1] - a[1], b[0] - a[0])
        const corner = ([x, y]: number[], s: number) => point(x - s * 0.55 * Math.sin(angle), y + s * 0.55 * Math.cos(angle))
        panel(chrome, corner(a, -1), corner(b, -1), corner(b, 1), corner(a, 1))
      }
    }
  })
}

// The wheel openings are real cutouts in the side, including a return into each wheel housing.
export function flanks(parts: Builder) {
  const { as, panel, box, disc } = parts
  const doorFront = -0.755,
    doorBack = 0.712
  const arch = 0.398,
    sill = 0.263
  for (const s of sides) {
    const flank = s < 0 ? 'Left' : 'Right'
    const side = (width: number, y: number, z: number): Point => [s * width, y, z]
    const strip = (a: Point[], b: Point[], colors: number[]) => {
      for (let i = 1; i < a.length; i++) {
        const quad: Quad = [a[i - 1], a[i], b[i], b[i - 1]]
        panel(colors[i - 1], ...(s > 0 ? quad : (quad.reverse() as Quad)))
      }
    }
    const station = buildFlanks(sill, side)
    const colors = [shadow, red, red, shoulder, edge]
    const section = (start: number, end: number) => strip(station(start), station(end), colors)
    section(-2.093, -1.77)
    section(-1.77, -1.22 - arch)
    section(-1.22 + arch, doorFront)
    as(`door${flank}`, () => {
      section(doorFront, doorBack)
      box(shadow, side(0.921, 0.791, 0.528), [0.01, 0.042, 0.204], 0.005)
      box(chrome, side(0.932, 0.799, 0.53), [0.025, 0.024, 0.176], 0.007)
      disc(chrome, side(0.924, 0.744, 0.595), 0.014, 0.01, 'x', 10)
      box(chrome, side(0.865, 0.284, -0.021), [0.026, 0.019, 1.46])
      for (const z of [doorFront, doorBack]) {
        const seam = (dz: number) => station(z + dz).map(([x, y, depth]): Point => [x + s * 0.003, y, depth])
        bridge(parts, 0x640d18, seam(-0.004), seam(0.004))
      }
    })
    section(doorBack, 1.22 - arch)
    section(1.22 + arch, 1.77)
    section(1.77, 2.094)
    // Door jambs, the dark inner sill and a metal strip on the rocker panel.
    panel(leather, side(0.726, sill, doorFront), side(0.726, sill, doorBack), side(0.726, 0.923, doorBack), side(0.726, 0.923, doorFront))
    for (const z of [doorFront, doorBack]) {
      panel(shadow, side(0.72, sill, z), side(0.85, sill, z), side(0.87, 0.92, z), side(0.72, 0.92, z))
    }
    box(shadow, side(0.79, 0.258, 0), [0.13, 0.046, 1.66])
    addWheels(panel, arch, sill, side, strip, station, colors)
    addMirrors(as, box, disc, flank, side)
    badge(parts, (x, y) => side(0.926, 0.686 + y * 0.0057, -1.566 - s * (x - 17) * 0.0054))
  }
}

function addMirrors(
  as: (name: Piece, draw: () => void) => void,
  box: (color: number, center: Point, size: Point, bevel?: number, tilt?: number) => void,
  disc: (color: number, center: Point, r: number, depth: number, axis?: 'x' | 'y' | 'z', sides?: number) => void,
  flank: 'Left' | 'Right',
  side: (width: number, y: number, z: number) => Point,
) {
  // A round stalk mirror and a small tri-colour badge behind the front lamps.
  as(`mirror${flank}`, () => {
    box(silver, side(0.915, 0.957, -0.574), [0.16, 0.026, 0.045], 0.009)
    disc(chrome, side(0.992, 0.998, -0.578), 0.067, 0.055, 'z', 16)
    disc(steel, side(0.992, 0.998, -0.547), 0.059, 0.01, 'z', 16)
    disc(0x9db9ca, side(0.992, 0.998, -0.541), 0.053, 0.007, 'z', 16)
  })
  for (const [i, color] of [0x58a5d6, glint, 0x58a5d6].entries()) {
    box(color, side(0.912, 0.703, -1.757 + i * 0.028), [0.018, 0.035, 0.028])
  }
}

function buildFlanks(sill: 0.263, side: (width: number, y: number, z: number) => Point) {
  const station = (z: number, bottom: number = sill) => {
    const taper = Math.max(0, Math.abs(z) - 1.77)
    const width = 0.91 - 0.13 * taper
    const top = 0.924 - 0.09 * Math.max(0, -z - 1.5) + 0.022 * Math.max(0, z - 0.74)
    return [
      side(width - (0.054 * Math.max(0, 0.51 - bottom)) / 0.247, bottom, z),
      side(width, Math.max(bottom + 0.005, 0.51), z),
      side(width + 0.008, 0.783, z),
      side(width - 0.001, top - 0.049, z),
      side(width - 0.027, top - 0.009, z),
      side(0.814, top, z),
    ]
  }
  return station
}

function addWheels(
  panel: (color: number, a: Point, b: Point, c: Point, d: Point) => void,
  arch: 0.398,
  sill: 0.263,
  side: (width: number, y: number, z: number) => Point,
  strip: (a: Point[], b: Point[], colors: number[]) => void,
  station: (z: number, bottom?: number) => Point[],
  colors: number[],
) {
  for (const axle of [-1.22, 1.22]) {
    const lip = (a: number) => {
      const point = (r: number, w: number) => side(w, 0.34 + r * Math.cos(a), axle + r * Math.sin(a))
      return [point(arch, 0.643), point(arch, 0.926), point(arch + 0.012, 0.931), point(arch + 0.028, 0.915)]
    }
    const sideAt = (a: number) => station(axle + arch * Math.sin(a), 0.34 + arch * Math.cos(a))
    const rim = [rubber, chrome, edge]
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 16 - Math.PI / 2,
        b = a + Math.PI / 16
      strip(sideAt(a), sideAt(b), colors)
      strip(lip(a), lip(b), rim)
    }
    for (const end of sides) {
      const z = axle + end * arch
      panel(shadow, side(0.66, sill, z), side(0.88, sill, z), side(0.92, 0.34, z), side(0.66, 0.34, z))
    }
  }
}

export function bonnetPanel() {
  const parts = assembly(),
    { finish, panel } = parts
  // The bonnet falls towards the grille and has two raised creases running its length.
  const stations = [
    [-2.096, 0.842],
    [-2.025, 0.886],
    [-1.83, 0.91],
    [-1.11, 0.934],
    [-0.812, 0.94],
  ]
  for (const s of sides) {
    const rows = stations.map(([z, y]) =>
      [0, 0.45, 0.49, 0.505, 0.665].map((x, i): Point => [s * x, y + [0.011, 0, 0.009, 0.004, -0.012][i], z]),
    )
    for (let i = 1; i < rows.length; i++) {
      for (let j = 1; j < rows[i].length; j++) {
        const a = rows[i - 1],
          b = rows[i]
        const quad: Quad = [a[j - 1], a[j], b[j], b[j - 1]]
        panel([red, shoulder, edge, red][j - 1], ...(s < 0 ? quad : (quad.reverse() as Quad)))
      }
    }
    for (const cut of [rows[0], rows.at(-1)!]) {
      bridge(
        parts,
        shadow,
        cut,
        cut.map(([x, y, z]): Point => [x, y - 0.035, z]),
      )
    }
    const outer = rows.map(row => row.at(-1)!)
    bridge(
      parts,
      shadow,
      outer,
      outer.map(([x, y, z]): Point => [x, y - 0.035, z]),
    )
  }
  const mesh = finish()
  mesh.name = 'Bonnet'
  mesh.position.set(0, 0.925, -0.812)
  mesh.geometry.translate(0, -0.925, 0.812)
  mesh.material.roughness = 0.36
  return mesh
}

export function cabin(parts: Builder) {
  const { as, panel, box, ring, disc } = parts
  // Each pane is a single tagged quad. Trim surrounds the glass, never covering the driver.
  function window(name: Piece, corners: Quad, color: number, inner: number, chromed: number) {
    const centre = [0, 1, 2].map(i => corners.reduce((sum, p) => sum + p[i], 0) / 4)
    function inset(t: number) {
      return corners.map(p => p.map((c, i) => lerp(c, centre[i], t)) as Point) as Quad
    }
    function frame(outer: Quad, inside: Quad, tint: number) {
      bridge(parts, tint, [...outer, outer[0]], [...inside, inside[0]])
    }
    const bright = inset(chromed),
      seal = inset(inner),
      glass = inset(inner + 0.032)
    frame(corners, bright, red)
    frame(bright, seal, chrome)
    frame(seal, glass, rubber)
    as(name, () => panel(color, ...glass))
  }
  addWindows(as, panel, box, window)
  // Two overlapping wipers, just above the chrome windscreen surround.
  for (const x of [-0.61, 0.056]) {
    const blade = (dx: number, dy: number): Point => [x + dx, 0.967 + dy, -0.762 + dy * 1.06]
    panel(rubber, blade(0, 0.012), blade(0.588, 0.043), blade(0.588, 0.056), blade(0, 0.025))
    panel(steel, blade(0.17, -0.02), blade(0.32, 0.03), blade(0.29, 0.032), blade(0.14, -0.018))
  }
  as('roof', () => {
    const row = (z: number, height: number) =>
      [-0.667, -0.602, 0, 0.602, 0.667].map((x, i): Point => [x, 1.415 + [0, 0.72, 1, 0.72, 0][i] * height, z])
    const rows = [row(-0.277, 0), row(-0.19, 0.035), row(0.18, 0.053), row(0.69, 0.05), row(0.97, 0.035), row(1.052, 0)]
    for (let i = 1; i < rows.length; i++) bridge(parts, i === 1 ? shoulder : red, rows[i - 1], rows[i], true)
  })
  addInterior(as, box, ring, disc)
}

function addWindows(
  as: (name: Piece, draw: () => void) => void,
  panel: (color: number, a: Point, b: Point, c: Point, d: Point) => void,
  box: (color: number, center: Point, size: Point, bevel?: number, tilt?: number) => void,
  window: (name: Piece, corners: Quad, color: number, inner: number, chromed: number) => void,
) {
  for (const s of sides) {
    // The daylight opening is long and almost pillarless, with a swept C-pillar.
    const bottom = (z: number): Point => [s * 0.814, 0.924 + 0.022 * Math.max(0, z - 0.74), z]
    const top = (z: number): Point => [s * 0.667, 1.415, z]
    as(`frame${s < 0 ? 'Left' : 'Right'}`, () => {
      window(s < 0 ? 'leftFront' : 'rightFront', [bottom(-0.797), bottom(0.72), top(0.666), top(-0.277)], 0x345268, 0.068, 0.031)
      const vent = (p: Point): Point => [p[0] + s * 0.006, p[1], p[2]]
      panel(silver, vent(bottom(-0.438)), vent(top(-0.21)), vent(top(-0.191)), vent(bottom(-0.42)))
    })
    window(s < 0 ? 'leftRear' : 'rightRear', [bottom(0.72), bottom(1.37), top(0.889), top(0.666)], 0x2d4559, 0.084, 0.046)
    panel(shoulder, bottom(1.37), bottom(1.568), top(1.052), top(0.889))
    panel(chrome, bottom(-0.81), bottom(1.565), [s * 0.821, 0.93, 1.565], [s * 0.821, 0.91, -0.81])
    box(chrome, [s * 0.67, 1.415, 0.39], [0.025, 0.018, 1.346])
  }
  window(
    'windscreen',
    [
      [-0.814, 0.924, -0.797],
      [0.814, 0.924, -0.797],
      [0.667, 1.415, -0.277],
      [-0.667, 1.415, -0.277],
    ],
    0x38596b,
    0.076,
    0.033,
  )
  window(
    'rearWindow',
    [
      [-0.814, 0.942, 1.568],
      [0.814, 0.942, 1.568],
      [0.667, 1.415, 1.052],
      [-0.667, 1.415, 1.052],
    ],
    0x314d60,
    0.12,
    0.078,
  )
}
