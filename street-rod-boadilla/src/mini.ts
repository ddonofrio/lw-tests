import { assembly, cockpit, mountCar, tyreAssembly } from './rally-car.ts'
import type { Piece } from './car-parts.ts'

type Builder = ReturnType<typeof assembly>
type Point = [number, number, number]
type Quad = [Point, Point, Point, Point]
const sides = [-1, 1] as const
const green = 0x006246,
  light = 0x108060,
  shade = 0x004431,
  ivory = 0xfff3d9
const chrome = 0xd4e1ec,
  steel = 0x788898,
  rubber = 0x1c2026,
  black = 0x0d1016,
  leather = 0x582e1d

function band({ panel }: Builder, color: number, a: Point[], b: Point[]) {
  for (let i = 1; i < a.length; i++) panel(color, a[i - 1], a[i], b[i], b[i - 1])
}

// Skin the front and rear wings around the tyre openings, with a rolled black flare and a polished lip.
function sidesAndDoors(parts: Builder) {
  const { as, panel, box, disc } = parts
  for (const s of sides) {
    const suffix = s < 0 ? 'Left' : 'Right'
    const at = (x: number, y: number, z: number): Point => [s * x, y, z]
    const section = (z: number, bottom = 0.25) => {
      const w = 0.881 - Math.max(0, Math.abs(z) - 1.59) * 0.27
      return [
        at(w - 0.032, bottom, z),
        at(w, Math.max(bottom + 0.005, 0.42), z),
        at(w, 0.813, z),
        at(w - 0.009, 0.877, z),
        at(0.823, 0.904, z),
      ]
    }
    const skin = (a: Point[], b: Point[]) => {
      for (const [i, color] of [shade, green, green, light].entries()) panel(color, a[i], a[i + 1], b[i + 1], b[i])
    }
    for (const axle of [-1.22, 1.22]) {
      const flare = (angle: number, r: number, w: number) => at(w, 0.34 + r * Math.cos(angle), axle + r * Math.sin(angle))
      const arch = (r: number, w: number) => Array.from({ length: 19 }, (_, i) => flare(((i - 9) * Math.PI) / 18, r, w))
      const edge = arch(0.39, 0.882)
      const curve = edge.map(([, y, z]) => section(z, y))
      for (let i = 1; i < curve.length; i++) skin(curve[i - 1], curve[i])
      const inner = arch(0.374, 0.924),
        lip = arch(0.379, 0.936)
      const well = arch(0.374, 0.61)
      band(parts, black, well, inner)
      band(
        parts,
        black,
        well,
        well.map(([x, , z]) => [x, 0.254, z]),
      )
      band(parts, chrome, inner, lip)
      band(parts, rubber, lip, arch(0.42, 0.91))
      band(parts, rubber, arch(0.42, 0.91), arch(0.434, 0.879))
    }
    drawFrame(as, box, disc, s, suffix, at, section, skin)
  }
}

function drawFrame(
  as: (name: Piece, draw: () => void) => void,
  box: (color: number, center: Point, size: Point, bevel?: number, tilt?: number) => void,
  disc: (color: number, center: Point, r: number, depth: number, axis?: 'x' | 'y' | 'z', sides?: number) => void,
  s: 1 | -1,
  suffix: 'Left' | 'Right',
  at: (x: number, y: number, z: number) => Point,
  section: (z: number, bottom?: number) => Point[],
  skin: (a: Point[], b: Point[]) => void,
) {
  for (const [a, b] of [
    [-1.756, -1.61],
    [-0.83, -0.727],
    [0.65, 0.83],
    [1.61, 1.756],
  ])
    skin(section(a), section(b))
  box(rubber, at(0.777, 0.266, 0), [0.18, 0.056, 1.67])
  box(chrome, at(0.871, 0.282, 0), [0.026, 0.021, 1.672])
  box(black, at(0.754, 0.572, -0.042), [0.024, 0.632, 1.41])
  as(`door${suffix}`, () => {
    skin(section(-0.727), section(0.65))
    for (const z of [-0.727, 0.65]) box(shade, at(0.882, 0.59, z), [0.007, 0.561, 0.011])
    for (const y of [0.426, 0.765]) {
      box(light, at(0.893, y, -0.716), [0.038, 0.048, 0.11], 0.012)
      disc(chrome, at(0.913, y, -0.731), 0.014, 0.062, 'y', 8)
    }
    box(shade, at(0.889, 0.777, 0.447), [0.019, 0.046, 0.211], 0.009)
    box(chrome, at(0.911, 0.785, 0.452), [0.041, 0.023, 0.176], 0.007)
    disc(chrome, at(0.901, 0.716, 0.497), 0.018, 0.013, 'x', 12)
  })
  box(chrome, at(0.876, 0.872, 0.434), [0.015, 0.016, 2.353])
  as(`mirror${suffix}`, () => {
    box(steel, at(0.915, 0.928, -0.549), [0.193, 0.023, 0.04], 0.009)
    disc(chrome, at(0.991, 0.985, -0.551), 0.077, 0.064, 'z', 18)
    disc(rubber, at(0.991, 0.985, -0.515), 0.066, 0.012, 'z', 18)
    disc(0xacc7d8, at(0.991, 0.985, -0.506), 0.06, 0.008, 'z', 18)
  })
  if (s < 0) {
    disc(black, at(0.896, 0.8, 1.435), 0.057, 0.038, 'x', 16)
    disc(chrome, at(0.919, 0.8, 1.435), 0.046, 0.022, 'x', 16)
    box(steel, at(0.933, 0.8, 1.435), [0.012, 0.016, 0.075])
  }
}

function cabin(parts: Builder) {
  const { box, panel, as, disc, ring } = parts
  // The pane remains a single tagged quad for the crack shader. The surrounds belong to their frames.
  function window(name: Piece, corners: Quad, inset: number, tint: number) {
    const mid = [0, 1, 2].map(i => corners.reduce((sum, p) => sum + p[i], 0) / 4)
    let previous = corners
    for (const [amount, color] of [
      [inset, green],
      [inset + 0.023, chrome],
      [inset + 0.059, rubber],
    ]) {
      const frame = corners.map(p => p.map((c, i) => c + (mid[i] - c) * amount) as Point) as Quad
      band(parts, color, [...previous, previous[0]], [...frame, frame[0]])
      previous = frame
    }
    as(name, () => panel(tint, ...previous))
  }
  addDoors(panel, as, window)
  as('roof', () => {
    box(chrome, [0, 1.475, 0.538], [1.581, 0.04, 2.058], 0.019)
    box(ivory, [0, 1.495, 0.538], [1.55, 0.058, 2.034], 0.028)
    const row = (z: number, h: number, w: number) =>
      [-1, -0.92, -0.73, 0, 0.73, 0.92, 1].map((x, i): Point => [x * w, 1.516 + [0, 0.61, 0.83, 1, 0.83, 0.61, 0][i] * h, z])
    const rows = [
      row(-0.479, 0, 0.737),
      row(-0.396, 0.053, 0.771),
      row(0.37, 0.088, 0.771),
      row(1.296, 0.064, 0.771),
      row(1.477, 0.04, 0.765),
      row(1.555, 0, 0.737),
    ]
    for (let i = 1; i < rows.length; i++) band(parts, ivory, rows[i], rows[i - 1])
  })
  addInterior(box, as, disc, ring)
}

function addInterior(
  box: (color: number, center: Point, size: Point, bevel?: number, tilt?: number) => void,
  as: (name: Piece, draw: () => void) => void,
  disc: (color: number, center: Point, r: number, depth: number, axis?: 'x' | 'y' | 'z', sides?: number) => void,
  ring: (color: number, center: Point, r: number, thickness: number, tilt?: number) => void,
) {
  as('interior', () => {
    box(rubber, [0, 0.811, -0.433], [1.578, 0.171, 0.551], 0.04)
    box(0x844826, [0, 0.815, -0.148], [1.43, 0.148, 0.04], 0.013)
    for (const x of [-0.157, 0, 0.157]) {
      const r = x ? 0.057 : 0.083
      disc(chrome, [x, 0.839, -0.109], r, 0.054)
      disc(ivory, [x, 0.839, -0.079], r - 0.01, 0.012)
      box(black, [x, 0.86, -0.066], [0.006, 0.042, 0.006])
    }
    box(leather, [0, 0.734, 1.481], [1.495, 0.351, 0.288], 0.063)
    for (const s of sides) {
      box(leather, [s * 0.36, 0.366, 0.557], [0.538, 0.126, 0.491], 0.048)
      box(leather, [s * 0.36, 0.669, 0.857], [0.514, 0.577, 0.144], 0.061, 0.139)
      for (let i = -2; i < 3; i++) box(0x76452c, [s * 0.36 + 0.077 * i, 0.671, 0.779], [0.069, 0.462, 0.014], 0, 0.139)
    }
    box(rubber, [0, 1.347, -0.417], [0.235, 0.079, 0.032], 0.012)
  })
  as('steeringWheel', () => {
    const {
      at: [x, y, z],
      radius,
      tilt,
    } = cockpit.wheel
    ring(leather, [x, y, z], radius, 0.016, tilt)
    box(chrome, [x, y, z], [0.297, 0.019, 0.036], 0, tilt)
    box(steel, [x, y - 0.067, z + 0.03], [0.024, 0.016, 0.147], 0, tilt)
    disc(black, [x, y, z], 0.036, 0.039)
  })
}

function addDoors(
  panel: (color: number, a: Point, b: Point, c: Point, d: Point) => void,
  as: (name: Piece, draw: () => void) => void,
  window: (name: Piece, corners: Quad, inset: number, tint: number) => void,
) {
  addCabinSides(panel, as, window)
  window(
    'windscreen',
    [
      [-0.823, 0.904, -0.732],
      [0.823, 0.904, -0.732],
      [0.747, 1.472, -0.453],
      [-0.747, 1.472, -0.453],
    ],
    0.052,
    0x42606f,
  )
  window(
    'rearWindow',
    [
      [-0.823, 0.904, 1.713],
      [0.823, 0.904, 1.713],
      [0.747, 1.472, 1.529],
      [-0.747, 1.472, 1.529],
    ],
    0.091,
    0x385361,
  )
  for (const x of [-0.631, 0.022]) {
    const wipe = (dx: number, dy: number): Point => [x + dx, 0.934 + dy, -0.73 + dy * 0.49]
    panel(black, wipe(0, 0.04), wipe(0.573, 0.067), wipe(0.573, 0.084), wipe(0, 0.057))
    panel(steel, wipe(0.175, -0.012), wipe(0.191, -0.012), wipe(0.312, 0.06), wipe(0.278, 0.06))
  }
}

function addCabinSides(
  panel: (color: number, a: Point, b: Point, c: Point, d: Point) => void,
  as: (name: Piece, draw: () => void) => void,
  window: (name: Piece, corners: Quad, inset: number, tint: number) => void,
) {
  for (const s of sides) {
    const low = (z: number): Point => [s * 0.823, 0.904, z]
    const high = (z: number): Point => [s * 0.747, 1.472, z]
    as(s < 0 ? 'frameLeft' : 'frameRight', () => {
      window(s < 0 ? 'leftFront' : 'rightFront', [low(-0.732), low(0.65), high(0.65), high(-0.453)], 0.055, 0x426371)
      const vent = ([x, y, z]: Point): Point => [x + 0.006 * s, y, z]
      panel(chrome, vent(low(-0.386)), vent(low(-0.37)), vent(high(-0.241)), vent(high(-0.257)))
    })
    window(s < 0 ? 'leftRear' : 'rightRear', [low(0.65), low(1.536), high(1.416), high(0.65)], 0.073, 0x345260)
    panel(green, low(1.536), low(1.713), high(1.529), high(1.416))
    // The seams of the pressed body run up the windscreen posts and rear pillars.
    for (const [base, top] of [
      [-0.732, -0.453],
      [1.682, 1.5],
    ]) {
      panel(light, [s * 0.835, 0.904, base], [s * 0.835, 0.904, base + 0.023], [s * 0.759, 1.472, top + 0.023], [s * 0.759, 1.472, top])
    }
  }
}

// The painted stripes converge toward the chrome grille. Each stripe is part of the hinged panel.
function bonnet() {
  const parts = assembly(),
    { panel, box, disc } = parts
  for (const s of sides) {
    const row = (z: number, y: number, offset: number) =>
      [0, offset, offset + 0.157, 0.498, 0.531].map((x, i): Point => [x * s, y - [0, 0.003, 0.011, 0.019, 0.031][i], z])
    const rows = [
      row(-1.781, 0.835, 0.122),
      row(-1.726, 0.871, 0.132),
      row(-1.556, 0.907, 0.148),
      row(-1.143, 0.937, 0.191),
      row(-0.738, 0.938, 0.234),
    ]
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1],
        b = rows[i]
      for (let j = 0; j < a.length - 1; j++) panel(j === 1 ? ivory : green, a[j], b[j], b[j + 1], a[j + 1])
    }
    const edge = rows.map(r => r.at(-1)!)
    band(
      parts,
      shade,
      edge,
      edge.map(([x, y, z]) => [x, y - 0.052, z]),
    )
    box(chrome, [s * 0.079, 0.864, -1.751], [0.097, 0.019, 0.033], 0.007, -0.46)
  }
  disc(chrome, [0, 0.873, -1.751], 0.046, 0.016, 'y', 16)
  disc(black, [0, 0.882, -1.751], 0.036, 0.01, 'y', 16)
  const mesh = parts.finish()
  mesh.name = 'Bonnet'
  mesh.position.set(0, 0.911, -0.738)
  mesh.geometry.translate(0, -0.911, 0.738)
  mesh.material.roughness = 0.33
  return mesh
}

function bumper({ box }: Builder, end: number) {
  box(steel, [0, 0.365, end * 1.808], [1.759, 0.105, 0.122], 0.044)
  box(chrome, [0, 0.387, end * 1.82], [1.746, 0.055, 0.12], 0.026)
  for (const s of sides) {
    box(chrome, [s * 0.835, 0.375, end * 1.723], [0.102, 0.092, 0.197], 0.038)
    box(chrome, [s * 0.496, 0.381, end * 1.869], [0.069, 0.168, 0.083], 0.028)
    box(steel, [s * 0.496, 0.378, end * 1.91], [0.047, 0.107, 0.008])
  }
}

function nose(parts: Builder) {
  const { as, disc, box } = parts
  box(shade, [0, 0.369, -1.685], [1.631, 0.236, 0.181], 0.052)
  box(green, [0, 0.626, -1.69], [1.664, 0.421, 0.17], 0.067)
  as('frontBumper', () => bumper(parts, -1))
  as('grille', () => {
    box(chrome, [0, 0.625, -1.776], [1.013, 0.432, 0.078], 0.038)
    box(black, [0, 0.626, -1.812], [0.966, 0.38, 0.027], 0.013)
    for (let i = 0; i < 9; i++) {
      const y = 0.462 + i * 0.041
      box(chrome, [0, y, -1.831], [0.966 - 0.008 * Math.abs(i - 4), 0.014, 0.016])
    }
    box(chrome, [0, 0.831, -1.789], [1.039, 0.026, 0.085], 0.013)
  })
  for (const s of sides) {
    const suffix = s < 0 ? 'Left' : 'Right'
    // Round, proud headlamp nacelles with a rolled shoulder flowing back to the scuttle.
    const crown = (z: number, r: number) =>
      Array.from({ length: 11 }, (_, i): Point => [
        s * (0.675 - 0.153 * Math.cos((i * Math.PI) / 10)),
        0.892 + r * Math.sin((i * Math.PI) / 10),
        z,
      ])
    const rows = [crown(-1.731, 0.032), crown(-1.36, 0.053), crown(-0.732, 0.014)]
    for (let i = 1; i < rows.length; i++) band(parts, light, rows[i], rows[i - 1])
    box(green, [s * 0.672, 0.829, -1.232], [0.319, 0.147, 1.012], 0.033)
    disc(green, [s * 0.673, 0.748, -1.711], 0.176, 0.158)
    const lamp = (piece: Piece, x: number, y: number, z: number, r: number, tint: number) =>
      as(piece, () => {
        disc(black, [s * x, y, z + 0.039], r + 0.005, 0.103)
        disc(chrome, [s * x, y, z - 0.013], r, 0.047)
        disc(steel, [s * x, y, z - 0.041], r - 0.014, 0.013)
        disc(tint, [s * x, y, z - 0.05], r - 0.023, 0.012)
        disc(0xfff9df, [s * x, y, z - 0.058], r * 0.616, 0.008)
        for (let i = -2; i <= 2; i++) {
          box(tint, [s * x + i * r * 0.218, y - r * 0.259, z - 0.066], [0.007, (0.71 - Math.abs(i) * 0.132) * r, 0.006])
        }
        box(0xfffffa, [s * x, y + r * 0.383, z - 0.064], [r * 0.773, 0.012, 0.008])
      })
    lamp(`head${suffix}`, 0.673, 0.748, -1.792, 0.158, 0xbecfdb)
    box(black, [s * 0.309, 0.471, -1.848], [0.048, 0.196, 0.044])
    lamp(`spot${suffix}`, 0.309, 0.556, -1.862, 0.101, 0xffc15e)
    disc(chrome, [s * 0.67, 0.5, -1.774], 0.062, 0.046)
    disc(0xff932d, [s * 0.67, 0.5, -1.802], 0.048, 0.018)
  }
}

function tail(parts: Builder) {
  const { as, disc, box } = parts
  box(shade, [0, 0.384, 1.677], [1.656, 0.253, 0.218], 0.044)
  box(green, [0, 0.677, 1.678], [1.683, 0.452, 0.202], 0.063)
  box(black, [0, 0.663, 1.772], [1.206, 0.452, 0.041], 0.019)
  as('tailgate', () => {
    box(green, [0, 0.665, 1.787], [1.18, 0.429, 0.046], 0.022)
    box(chrome, [0, 0.76, 1.816], [0.527, 0.044, 0.079], 0.015)
    disc(steel, [0, 0.82, 1.826], 0.029, 0.045, 'z', 12)
    box(chrome, [0, 0.82, 1.852], [0.137, 0.019, 0.018], 0.008)
    for (const s of sides) box(chrome, [s * 0.418, 0.451, 1.835], [0.049, 0.079, 0.031], 0.009)
  })
  as('spoiler', () => box(chrome, [0, 0.898, 1.76], [1.53, 0.021, 0.04], 0.009))
  box(chrome, [0, 0.621, 1.814], [0.541, 0.191, 0.036], 0.016)
  box(black, [0, 0.621, 1.837], [0.515, 0.169, 0.02])
  as('plate', () => box(ivory, [0, 0.621, 1.85], [0.479, 0.15, 0.017]))
  for (const s of sides) {
    box(chrome, [s * 0.723, 0.626, 1.778], [0.187, 0.367, 0.067], 0.032)
    box(black, [s * 0.723, 0.626, 1.808], [0.163, 0.337, 0.041], 0.02)
    as(s < 0 ? 'tailLeft' : 'tailRight', () => {
      for (const [y, h, color] of [
        [0.729, 0.101, 0xff881a],
        [0.608, 0.126, 0xef1530],
        [0.506, 0.059, 0xf6f2e4],
      ]) {
        box(color, [s * 0.723, y, 1.837], [0.143, h, 0.046], 0.017)
        box(0xffddbc, [s * 0.723, y + h * 0.23, 1.861], [0.112, 0.007, 0.005])
      }
    })
  }
  const bar = assembly()
  bumper(bar, 1)
  const mesh = bar.finish()
  mesh.name = 'RearBumper'
  mesh.position.set(0, 0.365, 1.808)
  mesh.geometry.translate(0, -0.365, -1.808)
  return mesh
}

function wheel() {
  const { box, disc, finish } = tyreAssembly()
  for (const s of sides) {
    disc(chrome, [s * 0.123, 0, 0], 0.205, 0.019, 'x')
    disc(black, [s * 0.135, 0, 0], 0.185, 0.015, 'x')
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      box(steel, [s * 0.145, 0.109 * Math.cos(a), 0.109 * Math.sin(a)], [0.037, 0.167, 0.053], 0.012, a)
      if (i % 2 === 0) disc(chrome, [s * 0.17, 0.053 * Math.cos(a), 0.053 * Math.sin(a)], 0.011, 0.023, 'x', 6)
    }
    disc(chrome, [s * 0.151, 0, 0], 0.061, 0.041, 'x', 16)
    disc(black, [s * 0.178, 0, 0], 0.037, 0.016, 'x', 12)
  }
  return finish()
}

export function createMini(fine = false) {
  const parts = assembly(true)
  parts.box(black, [0, 0.404, 0], [1.255, 0.351, 3.435], 0.032)
  parts.box(rubber, [0, 0.573, -1.178], [1.34, 0.058, 1.135])
  parts.box(green, [0, 0.886, -0.734], [1.638, 0.054, 0.05])
  sidesAndDoors(parts)
  cabin(parts)
  nose(parts)
  const rearBumper = tail(parts),
    shell = parts.finish()
  shell.material.roughness = 0.34
  const car = mountCar(fine, {
    name: 'Mini Cooper',
    shell,
    bonnet: bonnet(),
    rearBumper,
    tyre: wheel(),
    glazed: true,
    outlets: [[-0.42, 0.205, 1.88]],
  })
  car.parts.engine.position.z = -1.212
  car.parts.engine.scale.set(0.93, 0.93, 0.797)
  car.group.scale.setScalar(0.943)
  return car
}
