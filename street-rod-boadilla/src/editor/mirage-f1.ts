import * as THREE from 'three'

type Point = [x: number, y: number, z: number]
type Section = [z: number, y: number, width: number, height: number]
type FoilSection = [span: number, height: number, leading: number, trailing: number, thickness: number]
type MarkPoint = [across: number, up: number]

const skin = 0xc6c8c4
const lightSkin = 0xcdd0cd
const lowerSkin = 0xadb2b1
const darkMetal = 0x424644
const red = 0xb72b26
const yellow = 0xf2bb38
const intakePaint = [skin, skin, skin, lightSkin, 0x9ea5a2, darkMetal, 0x252a29]
const rings = 16

// Stations run from the nozzle collar to the radome tip. All dimensions are metres.
const fuselage: Section[] = [
  [-7.14, 0.87, 0.5, 0.54],
  [-6.6, 0.89, 0.64, 0.65],
  [-5.45, 0.91, 0.76, 0.76],
  [-3.7, 0.95, 0.8, 0.83],
  [-1.65, 0.95, 0.83, 0.86],
  [0, 0.9, 0.83, 0.9],
  [1.55, 0.9, 0.78, 0.85],
  [2.8, 0.91, 0.69, 0.8],
  [3.85, 0.9, 0.58, 0.65],
  [4.85, 0.87, 0.46, 0.49],
  [5.72, 0.85, 0.32, 0.34],
  [6.52, 0.82, 0.19, 0.2],
  [7.8, 0.79, 0, 0],
]

const wing: FoilSection[] = [
  [0.48, 1.41, 2.07, -2.8, 0.28],
  [2.75, 1.34, -0.01, -2.31, 0.15],
  [4.2, 1.28, -1.34, -1.91, 0.055],
]
const tailplane: FoilSection[] = [
  [0.44, 0.88, -4.4, -7.08, 0.17],
  [2.52, 0.81, -6.19, -7.24, 0.064],
]
const fin: FoilSection[] = [
  [1.45, 0, -2.85, -7.07, 0.32],
  [2.24, 0, -4.18, -6.97, 0.25],
  [3.69, 0, -6.04, -6.79, 0.13],
  [3.81, 0, -6.28, -6.72, 0.07],
]

const numeral = [
  ['010', '110', '010', '010', '111'],
  ['101', '101', '111', '001', '001'],
  ['000', '000', '111', '000', '000'],
  ['111', '101', '101', '101', '111'],
  ['111', '101', '111', '101', '111'],
]

/** Build the display airframe with its belly mount at the origin and its nose along +Z. */
export function createMirageF1() {
  const positions: number[] = []
  const colors: number[] = []
  const color = new THREE.Color()

  function triangle(a: Point, b: Point, c: Point, tint: number) {
    positions.push(...a, ...b, ...c)
    color.setHex(tint)
    for (let i = 0; i < 3; i++) colors.push(color.r, color.g, color.b)
  }

  function quad(a: Point, b: Point, c: Point, d: Point, tint: number, reverse = false) {
    if (reverse) {
      triangle(a, c, b, tint)
      triangle(a, d, c, tint)
    } else {
      triangle(a, b, c, tint)
      triangle(a, c, d, tint)
    }
  }

  function ellipse([z, y, width, height]: Section, x: number, segments: number, arc: number) {
    return Array.from({ length: segments + 1 }, (_, index): Point => {
      const angle = (arc * index) / segments
      return [x + Math.cos(angle) * width, y + Math.sin(angle) * height, z]
    })
  }

  shellBuilder(triangle, quad, ellipse)

  return buildGeometry(positions, colors)
}

function shellBuilder(
  triangle: (a: Point, b: Point, c: Point, tint: number) => void,
  quad: (a: Point, b: Point, c: Point, d: Point, tint: number, reverse?: boolean) => void,
  ellipse: ([z, y, width, height]: Section, x: number, segments: number, arc: number) => Point[],
) {
  function shell(sections: Section[], tint: (station: number, face: number) => number, x = 0, segments = rings, arc = 2 * Math.PI) {
    const contours = sections.map(section => ellipse(section, x, segments, arc))
    for (let station = 0; station < sections.length - 1; station++) {
      const a = contours[station]
      const b = contours[station + 1]
      for (let face = 0; face < segments; face++) {
        const paint = tint(station, face)
        if (!sections[station][2]) triangle(a[face], b[face + 1], b[face], paint)
        else if (!sections[station + 1][2]) triangle(a[face], a[face + 1], b[face], paint)
        else quad(a[face], a[face + 1], b[face + 1], b[face], paint)
      }
    }
  }

  function foil(sections: FoilSection[], side: number, vertical = false) {
    wingProfile(quad, sections, side, vertical)
  }

  shell(fuselage, (station, face) => {
    if (station >= 10) return face < rings / 2 ? 0x545958 : 0x454b4b
    return face < rings / 2 ? skin : lowerSkin
  })
  addGlazing(shell, foil)

  // Markings are raised only enough to clear the faceted skin.
  function flank([across, up]: MarkPoint, side: number, z: number, y: number): Point {
    z -= across * side
    y += up
    const next = fuselage.findIndex(station => station[0] >= z)
    const [startZ, startY, startWidth, startHeight] = fuselage[next - 1]
    const [endZ, endY, endWidth, endHeight] = fuselage[next]
    const t = (z - startZ) / (endZ - startZ)
    const center = THREE.MathUtils.lerp(startY, endY, t)
    const width = THREE.MathUtils.lerp(startWidth, endWidth, t)
    const height = THREE.MathUtils.lerp(startHeight, endHeight, t)
    const relativeHeight = (y - center) / height
    const step = (2 * Math.PI) / rings
    const low = Math.floor(Math.asin(relativeHeight) / step) * step
    const slope = Math.tan(low + step / 2)
    const x = width * (Math.cos(low) - (relativeHeight - Math.sin(low)) * slope)
    return [side * (x + 0.017), y, z]
  }

  addWings(triangle, quad, shell, foil, flank)
}

function addWings(
  triangle: (a: Point, b: Point, c: Point, tint: number) => void,
  quad: (a: Point, b: Point, c: Point, d: Point, tint: number, reverse?: boolean) => void,
  shell: (sections: Section[], tint: (station: number, face: number) => number, x?: number, segments?: number, arc?: number) => void,
  foil: (sections: FoilSection[], side: number, vertical?: boolean) => void,
  flank: ([across, up]: MarkPoint, side: number, z: number, y: number) => Point,
) {
  for (const side of [-1, 1]) {
    foil(wing, side)
    foil(tailplane, side)
    addHull(shell, side)

    const roundel = (point: MarkPoint) => flank(point, side, -3.97, 0.96)
    for (let step = 0; step < 16; step++) {
      const angle = (step * Math.PI) / 8
      const next = ((step + 1) * Math.PI) / 8
      const at = (radius: number, theta: number) => roundel([radius * Math.cos(theta), radius * Math.sin(theta)])
      quad(at(0.255, angle), at(0.255, next), at(0.184, next), at(0.184, angle), red)
      quad(at(0.184, angle), at(0.184, next), at(0.071, next), at(0.071, angle), yellow)
      triangle(at(0.071, angle), at(0.071, next), roundel([0, 0]), red)
    }

    const cell = 0.062
    for (const [glyph, rows] of numeral.entries()) {
      for (const [row, pixels] of rows.entries()) {
        for (const [column, pixel] of [...pixels].entries()) {
          if (pixel === '0') continue
          const u = (glyph * 4 + column - 9.5) * cell
          const v = (1.5 - row) * cell
          const digit = (x: number, y: number) => flank([x, y], side, 4.52, 1.07)
          quad(digit(u, v), digit(u + cell, v), digit(u + cell, v + cell), digit(u, v + cell), 0x2e3331)
        }
      }
    }
  }
}

function wingProfile(
  quad: (a: Point, b: Point, c: Point, d: Point, tint: number, reverse?: boolean) => void,
  sections: FoilSection[],
  side: number,
  vertical: boolean,
) {
  const profile = sections.map(([span, height, leading, trailing, thickness]) => {
    function point(level: number, z: number): Point {
      return vertical ? [level, span, z] : [span * side, level, z]
    }
    const shoulder = THREE.MathUtils.lerp(leading, trailing, 0.32)
    return [
      point(height, leading),
      point(height + thickness * 0.6, shoulder),
      point(height, trailing),
      point(height - thickness * 0.4, shoulder),
    ]
  })
  const reverse = vertical ? false : side > 0
  const paint = [lightSkin, skin, lowerSkin, lowerSkin]
  for (let station = 0; station < profile.length - 1; station++) {
    const a = profile[station]
    const b = profile[station + 1]
    for (let face = 0; face < 4; face++) {
      const next = (face + 1) % 4
      quad(a[face], a[next], b[next], b[face], paint[face], reverse)
    }
  }
  const tip = profile[profile.length - 1]
  quad(tip[0], tip[3], tip[2], tip[1], skin, !reverse)
}

function addHull(
  shell: (sections: Section[], tint: (station: number, face: number) => number, x?: number, segments?: number, arc?: number) => void,
  side: number,
) {
  shell(
    [
      [-1.63, 1.0, 0, 0],
      [-0.9, 1.0, 0.22, 0.29],
      [0.85, 1.0, 0.43, 0.46],
      [2.44, 1.03, 0.47, 0.49],
      [2.7, 1.03, 0.46, 0.49],
      [2.73, 1.03, 0.36, 0.4],
      [2.31, 1.02, 0.32, 0.35],
      [2.19, 1.02, 0, 0],
    ],
    station => intakePaint[station],
    side * 0.84,
    12,
  )
  shell(
    [
      [2.33, 1.02, 0.2, 0.29],
      [2.61, 1.02, 0.18, 0.23],
      [2.89, 1.03, 0.1, 0.14],
      [3.02, 1.03, 0, 0],
    ],
    (_, face) => (face < 6 ? skin : lowerSkin),
    side * 0.75,
    12,
  )
}

function buildGeometry(positions: number[], colors: number[]) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  const airframe = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.79 }))
  airframe.name = 'Mirage F1M airframe'
  airframe.castShadow = airframe.receiveShadow = true
  const aircraft = new THREE.Group()
  aircraft.name = 'Valenoso Mirage F1M'
  aircraft.add(airframe)
  return aircraft
}

function addGlazing(
  shell: (sections: Section[], tint: (station: number, face: number) => number, x?: number, segments?: number, arc?: number) => void,
  foil: (sections: FoilSection[], side: number, vertical?: boolean) => void,
) {
  // Opaque display glazing, divided by a narrow windshield hoop and sill rails.
  shell(
    [
      [1.55, 1.6, 0, 0],
      [1.95, 1.56, 0.42, 0.43],
      [2.46, 1.53, 0.54, 0.63],
      [3.23, 1.5, 0.52, 0.69],
      [3.31, 1.49, 0.52, 0.68],
      [3.87, 1.45, 0.41, 0.55],
      [4.65, 1.29, 0.25, 0.17],
      [4.86, 1.29, 0, 0],
    ],
    (station, face) => {
      if (station === 3 || station === 0 || station === 6 || face === 0 || face === 9) return 0x9eaaa9
      return face >= 3 && face <= 6 ? 0x38484e : 0x29353b
    },
    0,
    10,
    Math.PI,
  )

  foil(fin, 1, true)
  shell(
    [
      [-6.91, 0.87, 0.33, 0.35],
      [-7.48, 0.87, 0.35, 0.37],
      [-7.5, 0.87, 0.46, 0.48],
      [-7.35, 0.87, 0.48, 0.51],
      [-7.05, 0.87, 0.51, 0.54],
    ],
    (station, face) => {
      if (station === 0) return 0x202525
      return face % 2 ? 0x585b56 : 0x696c65
    },
  )
  shell(
    [
      [-7.15, 0.87, 0, 0],
      [-7.13, 0.87, 0.4, 0.42],
    ],
    () => 0x202525,
  )
}
