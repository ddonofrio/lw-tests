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
  [-7.14, .87, .50, .54], [-6.60, .89, .64, .65], [-5.45, .91, .76, .76],
  [-3.70, .95, .80, .83], [-1.65, .95, .83, .86], [0, .90, .83, .90],
  [1.55, .90, .78, .85], [2.80, .91, .69, .80], [3.85, .90, .58, .65],
  [4.85, .87, .46, .49], [5.72, .85, .32, .34], [6.52, .82, .19, .20],
  [7.80, .79, 0, 0],
]

const wing: FoilSection[] = [
  [.48, 1.41, 2.07, -2.80, .28],
  [2.75, 1.34, -.01, -2.31, .15],
  [4.20, 1.28, -1.34, -1.91, .055],
]
const tailplane: FoilSection[] = [
  [.44, .88, -4.40, -7.08, .17], [2.52, .81, -6.19, -7.24, .064],
]
const fin: FoilSection[] = [
  [1.45, 0, -2.85, -7.07, .32], [2.24, 0, -4.18, -6.97, .25],
  [3.69, 0, -6.04, -6.79, .13], [3.81, 0, -6.28, -6.72, .07],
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
      const angle = arc * index / segments
      return [x + Math.cos(angle) * width, y + Math.sin(angle) * height, z]
    })
  }

  function shell(
    sections: Section[], tint: (station: number, face: number) => number,
    x = 0, segments = rings, arc = 2 * Math.PI,
  ) {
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
    const profile = sections.map(([span, height, leading, trailing, thickness]) => {
      function point(level: number, z: number): Point {
        return vertical ? [level, span, z] : [span * side, level, z]
      }
      const shoulder = THREE.MathUtils.lerp(leading, trailing, .32)
      return [point(height, leading), point(height + thickness * .60, shoulder),
        point(height, trailing), point(height - thickness * .40, shoulder)]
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

  shell(fuselage, (station, face) => {
    if (station >= 10) return face < rings / 2 ? 0x545958 : 0x454b4b
    return face < rings / 2 ? skin : lowerSkin
  })

  // Opaque display glazing, divided by a narrow windshield hoop and sill rails.
  shell([
    [1.55, 1.60, 0, 0], [1.95, 1.56, .42, .43], [2.46, 1.53, .54, .63],
    [3.23, 1.50, .52, .69], [3.31, 1.49, .52, .68], [3.87, 1.45, .41, .55],
    [4.65, 1.29, .25, .17], [4.86, 1.29, 0, 0],
  ], (station, face) => {
    if (station === 3 || station === 0 || station === 6 || face === 0 || face === 9) return 0x9eaaa9
    return face >= 3 && face <= 6 ? 0x38484e : 0x29353b
  }, 0, 10, Math.PI)

  foil(fin, 1, true)
  shell([
    [-6.91, .87, .33, .35], [-7.48, .87, .35, .37], [-7.50, .87, .46, .48],
    [-7.35, .87, .48, .51], [-7.05, .87, .51, .54],
  ], (station, face) => {
    if (station === 0) return 0x202525
    return face % 2 ? 0x585b56 : 0x696c65
  })
  shell([[-7.15, .87, 0, 0], [-7.13, .87, .40, .42]], () => 0x202525)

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
    const step = 2 * Math.PI / rings
    const low = Math.floor(Math.asin(relativeHeight) / step) * step
    const slope = Math.tan(low + step / 2)
    const x = width * (Math.cos(low) - (relativeHeight - Math.sin(low)) * slope)
    return [side * (x + .017), y, z]
  }

  for (const side of [-1, 1]) {
    foil(wing, side)
    foil(tailplane, side)
    shell([
      [-1.63, 1.00, 0, 0], [-.90, 1.00, .22, .29], [.85, 1.00, .43, .46], [2.44, 1.03, .47, .49],
      [2.70, 1.03, .46, .49], [2.73, 1.03, .36, .40], [2.31, 1.02, .32, .35],
      [2.19, 1.02, 0, 0],
    ], station => intakePaint[station], side * .84, 12)
    shell([
      [2.33, 1.02, .20, .29], [2.61, 1.02, .18, .23], [2.89, 1.03, .10, .14],
      [3.02, 1.03, 0, 0],
    ], (_, face) => face < 6 ? skin : lowerSkin, side * .75, 12)

    const roundel = (point: MarkPoint) => flank(point, side, -3.97, .96)
    for (let step = 0; step < 16; step++) {
      const angle = step * Math.PI / 8
      const next = (step + 1) * Math.PI / 8
      const at = (radius: number, theta: number) => roundel([radius * Math.cos(theta), radius * Math.sin(theta)])
      quad(at(.255, angle), at(.255, next), at(.184, next), at(.184, angle), red)
      quad(at(.184, angle), at(.184, next), at(.071, next), at(.071, angle), yellow)
      triangle(at(.071, angle), at(.071, next), roundel([0, 0]), red)
    }

    const cell = .062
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

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  const airframe = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .79 }))
  airframe.name = 'Mirage F1M airframe'
  airframe.castShadow = airframe.receiveShadow = true
  const aircraft = new THREE.Group()
  aircraft.name = 'Valenoso Mirage F1M'
  aircraft.add(airframe)
  return aircraft
}
