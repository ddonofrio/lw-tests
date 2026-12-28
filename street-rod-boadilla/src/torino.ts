import type { Piece } from './car-parts.ts'
import {
  type Point,
  rubber,
  silver,
  recess,
  sides,
  leather,
  steel,
  type Builder,
  chrome,
  shadow,
  red,
  glint,
  bridge,
  shoulder,
  flanks,
  cabin,
  bonnetPanel,
} from './torino-body.ts'
import { cockpit, assembly, tyreAssembly, mountCar } from './rally-car.ts'

export function addInterior(
  as: (name: Piece, draw: () => void) => void,
  box: (color: number, center: Point, size: Point, bevel?: number, tilt?: number) => void,
  ring: (color: number, center: Point, r: number, thickness: number, tilt?: number) => void,
  disc: (color: number, center: Point, r: number, depth: number, axis?: 'x' | 'y' | 'z', sides?: number) => void,
) {
  // Dash, seats and steering wheel share the driver rig's seating position.
  as('interior', () => {
    box(rubber, [0, 0.847, -0.473], [1.525, 0.16, 0.64], 0.04)
    box(0x693d24, [0, 0.849, -0.14], [1.42, 0.11, 0.047])
    for (const x of [-0.48, -0.36, -0.24]) {
      disc(silver, [x, 0.88, -0.108], 0.054, 0.024, 'z', 12)
      disc(recess, [x, 0.88, -0.094], 0.047, 0.011, 'z', 12)
    }
    box(rubber, [0, 0.858, 1.327], [1.59, 0.14, 0.465])
    for (const s of sides) {
      box(leather, [s * 0.36, 0.362, 0.56], [0.5, 0.127, 0.465], 0.039)
      box(leather, [s * 0.36, 0.685, 0.864], [0.5, 0.61, 0.134], 0.051, 0.18)
      box(0x362b2d, [s * 0.36, 1.02, 0.929], [0.275, 0.145, 0.104], 0.046, 0.18)
      for (let i = -2; i < 3; i++) box(0x4b3935, [s * 0.36 + 0.073 * i, 0.696, 0.789], [0.052, 0.5, 0.012], 0, 0.18)
    }
    box(steel, [0, 1.312, -0.308], [0.205, 0.064, 0.028], 0.012)
  })
  as('steeringWheel', () => {
    const {
      at: [x, y, z],
      radius,
      tilt,
    } = cockpit.wheel
    ring(0x753a22, [x, y, z], radius, 0.014, tilt)
    box(silver, [x, y, z], [radius * 2, 0.015, 0.027], 0, tilt)
    box(silver, [x, y - 0.066, z + 0.032], [0.023, 0.017, 0.15], 0, tilt)
    disc(rubber, [x, y, z], 0.043, 0.042)
  })
}

function bumper(parts: Builder, end: -1 | 1) {
  const { box } = parts
  // A polished wraparound blade with a dark reflection under its rolled lip.
  const z = end > 0 ? 2.094 : 2.115
  box(silver, [0, 0.443, end * z], [1.808, 0.143, 0.16], 0.056)
  box(chrome, [0, 0.486, end * (z + 0.02)], [1.79, 0.068, 0.135], 0.031)
  box(steel, [0, 0.414, end * (z + 0.081)], [1.657, 0.027, 0.01])
  for (const s of sides) {
    box(chrome, [s * 0.862, 0.443, end * (z - 0.115)], [0.123, 0.135, 0.315], 0.043)
    box(chrome, [s * 0.502, 0.46, end * (z + 0.071)], [0.081, 0.213, 0.115], 0.031)
    box(steel, [s * 0.502, 0.451, end * (z + 0.127)], [0.049, 0.156, 0.011])
  }
}

function rearBumperBar() {
  const parts = assembly()
  bumper(parts, 1)
  const mesh = parts.finish()
  mesh.name = 'RearBumper'
  mesh.position.set(0, 0.443, 2.094)
  mesh.geometry.translate(0, -0.443, -2.094)
  mesh.material.roughness = 0.24
  return mesh
}

function nose(parts: Builder) {
  const { box, disc, panel, as } = parts
  box(shadow, [0, 0.404, -1.902], [1.71, 0.286, 0.382], 0.05)
  box(red, [0, 0.685, -1.996], [1.739, 0.359, 0.201], 0.066)
  box(recess, [0, 0.674, -2.092], [1.593, 0.288, 0.026], 0.012)
  as('frontBumper', () => bumper(parts, -1))
  as('grille', () => {
    box(rubber, [0, 0.674, -2.11], [1.378, 0.29, 0.029])
    for (const y of [0.544, 0.806]) box(chrome, [0, y, -2.139], [1.356, 0.018, 0.027])
    for (let i = 1; i < 7; i++) box(silver, [0, 0.544 + i * 0.0374, -2.134], [1.263, 0.008, 0.016])
    box(chrome, [0, 0.678, -2.148], [0.182, 0.259, 0.019])
    box(recess, [0, 0.678, -2.16], [0.152, 0.238, 0.014])
    disc(silver, [0, 0.683, -2.172], 0.054, 0.012, 'z', 10)
    disc(0x282333, [0, 0.683, -2.179], 0.042, 0.006, 'z', 10)
    panel(glint, [-0.029, 0.707, -2.185], [0.029, 0.707, -2.185], [0.007, 0.66, -2.185], [-0.013, 0.672, -2.185])
  })
  for (const s of sides) {
    // Tall round wings rise above the bonnet before they wrap around the outer headlights.
    const wing = (z: number, x: number, y: number, crown: number): Point[] => [
      [s * 0.663, y, z],
      [s * 0.711, crown + 0.015, z],
      [s * x, crown, z],
    ]
    const wings = [
      wing(-2.093, 0.814, 0.83, 0.871),
      wing(-2.025, 0.814, 0.874, 0.877),
      wing(-1.83, 0.814, 0.898, 0.895),
      wing(-1.5, 0.814, 0.909, 0.924),
      wing(-1.11, 0.814, 0.922, 0.924),
      wing(-0.812, 0.814, 0.928, 0.924),
    ]
    for (let i = 1; i < wings.length; i++) bridge(parts, shoulder, wings[i - 1], wings[i], s > 0)
    const gap = wings.map(row => row[0])
    bridge(
      parts,
      shadow,
      gap,
      gap.map(([x, y, z]): Point => [x - s * 0.013, y - 0.005, z]),
    )
    addTrim(box, disc, as, s)
  }
}

function addTrim(
  box: (color: number, center: Point, size: Point, bevel?: number, tilt?: number) => void,
  disc: (color: number, center: Point, r: number, depth: number, axis?: 'x' | 'y' | 'z', sides?: number) => void,
  as: (name: Piece, draw: () => void) => void,
  s: 1 | -1,
) {
  box(rubber, [s * 0.674, 0.839, -1.444], [0.032, 0.046, 1.274])
  const side = s < 0 ? 'Left' : 'Right'
  disc(red, [s * 0.711, 0.681, -2.064], 0.18, 0.123)
  box(shoulder, [s * 0.67, 0.854, -2.046], [0.09, 0.04, 0.128], 0.018)
  function lamp(piece: Piece, x: number, y: number, r: number) {
    const centre = (z: number): Point => [s * x, y, z]
    disc(recess, centre(-2.123), r + 0.005, 0.031)
    as(piece, () => {
      disc(silver, centre(-2.143), r, 0.029)
      disc(glint, centre(-2.16), r - 0.01, 0.012)
      disc(steel, centre(-2.167), r - 0.017, 0.009)
      disc(0xb7c9dc, centre(-2.174), r - 0.026, 0.009)
      disc(0xe4eeed, centre(-2.18), (r - 0.026) * 0.78, 0.008)
      // The small facets at the bottom of the sealed beam catch the road colour.
      for (let i = -3; i <= 3; i++) {
        const dx = i * r * 0.19,
          h = Math.sqrt((r - 0.033) ** 2 - dx ** 2)
        box(0x9eaec3, [s * x + dx, y - h * 0.43, -2.186], [0.006, h * 0.78, 0.006])
      }
      box(0xfffef2, [s * x - 0.011, y + r * 0.33, -2.187], [r * 0.87, 0.022, 0.008], 0, -0.2)
    })
  }
  lamp(`head${side}`, 0.713, 0.683, 0.165)
  lamp(`spot${side}`, 0.428, 0.655, 0.111)
  box(chrome, [s * 0.688, 0.515, -2.169], [0.18, 0.046, 0.079], 0.015)
  box(0xff9a32, [s * 0.69, 0.515, -2.21], [0.133, 0.036, 0.01])
}

function tail(parts: Builder) {
  const { as, panel, box, disc } = parts
  box(shadow, [0, 0.414, 1.905], [1.704, 0.303, 0.381], 0.062)
  box(red, [0, 0.703, 1.963], [1.725, 0.401, 0.259], 0.052)
  box(rubber, [0, 0.69, 2.094], [1.636, 0.249, 0.026], 0.012)
  as('tailgate', () => {
    panel(red, [-0.712, 0.943, 1.563], [-0.712, 0.958, 2.097], [0.712, 0.958, 2.097], [0.712, 0.943, 1.563])
    box(red, [0, 0.872, 2.075], [1.42, 0.17, 0.044])
    box(shadow, [0, 0.807, 2.102], [1.411, 0.014, 0.016])
    disc(chrome, [0, 0.865, 2.106], 0.032, 0.023, 'z', 12)
    disc(recess, [0, 0.865, 2.119], 0.023, 0.009, 'z', 12)
  })
  // The removable chrome moulding doubles as the loose deck trim on a rear impact.
  as('spoiler', () => box(chrome, [0, 0.941, 2.099], [1.469, 0.024, 0.023], 0.008))
  box(chrome, [0, 0.688, 2.117], [0.487, 0.173, 0.033])
  box(recess, [0, 0.688, 2.139], [0.454, 0.154, 0.019])
  as('plate', () => box(0xfff0cc, [0, 0.688, 2.154], [0.423, 0.132, 0.018]))
  for (const s of sides) {
    panel(shoulder, [s * 0.71, 0.943, 1.562], [s * 0.814, 0.942, 1.562], [s * 0.814, 0.954, 2.094], [s * 0.71, 0.957, 2.094])
    box(shoulder, [s * 0.779, 0.868, 2.057], [0.156, 0.17, 0.084], 0.023)
    box(chrome, [s * 0.55, 0.689, 2.112], [0.528, 0.208, 0.028], 0.012)
    box(recess, [s * 0.55, 0.688, 2.13], [0.502, 0.187, 0.018])
    as(s < 0 ? 'tailLeft' : 'tailRight', () => {
      for (const [x, width, tint] of [
        [0.36, 0.088, 0xf3ebd8],
        [0.487, 0.139, 0xfd2636],
        [0.636, 0.139, 0xf0212f],
        [0.752, 0.077, 0xff932d],
      ]) {
        box(tint, [s * x, 0.69, 2.147], [width, 0.163, 0.032], 0.012)
        box(glint, [s * x, 0.749, 2.164], [width * 0.84, 0.008, 0.003])
        box(0x9b1920, [s * x, 0.643, 2.164], [width * 0.9, 0.009, 0.004])
      }
    })
  }
}

function wheel() {
  const { box, disc, finish } = tyreAssembly()
  for (const s of sides) {
    disc(0x191a1d, [s * 0.12, 0, 0], 0.292, 0.008, 'x', 32)
    disc(chrome, [s * 0.126, 0, 0], 0.222, 0.014, 'x', 32)
    disc(steel, [s * 0.137, 0, 0], 0.204, 0.012, 'x', 32)
    disc(recess, [s * 0.143, 0, 0], 0.19, 0.013, 'x', 32)
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 0.4
      const centre = (x: number, r: number): Point => [s * x, r * Math.cos(a), r * Math.sin(a)]
      box(chrome, centre(0.151, 0.119), [0.014, 0.17, 0.054], 0, a)
      box(steel, centre(0.161, 0.127), [0.008, 0.149, 0.037], 0, a)
      disc(chrome, centre(0.163, 0.064), 0.011, 0.018, 'x', 6)
    }
    disc(chrome, [s * 0.158, 0, 0], 0.055, 0.029, 'x', 16)
    disc(rubber, [s * 0.175, 0, 0], 0.04, 0.011, 'x', 12)
    disc(red, [s * 0.184, 0, 0], 0.022, 0.007, 'x', 10)
  }
  return finish()
}

// A long straight-six sits fore and aft under the hinged bonnet.
function engineBlock() {
  const { box, disc, finish } = assembly()
  box(steel, [0, -0.048, 0], [0.406, 0.31, 0.75], 0.032)
  box(silver, [0, 0.107, 0], [0.419, 0.053, 0.77], 0.014)
  box(red, [0, 0.162, 0], [0.228, 0.089, 0.73], 0.032)
  for (let i = 0; i < 6; i++) {
    const z = i * 0.109 - 0.272
    disc(chrome, [-0.137, 0.146, z], 0.023, 0.06, 'y', 8)
    box(0x86513c, [0.256, 0.044, z], [0.161, 0.063, 0.059], 0.021)
  }
  disc(rubber, [-0.241, 0.135, -0.058], 0.177, 0.092, 'y')
  disc(silver, [-0.241, 0.189, -0.058], 0.168, 0.023, 'y')
  disc(steel, [0, -0.031, -0.407], 0.133, 0.075)
  const mesh = finish()
  mesh.name = 'Engine'
  mesh.position.set(0, 0.654, -1.444)
  mesh.visible = false
  return mesh
}

export function createTorino(fine = false) {
  const parts = assembly(true)
  parts.box(recess, [0, 0.427, 0], [1.306, 0.401, 3.707], 0.044)
  parts.box(rubber, [0, 0.642, -1.438], [1.37, 0.059, 1.176])
  parts.box(red, [0, 0.904, -0.802], [1.63, 0.046, 0.032])
  flanks(parts)
  cabin(parts)
  nose(parts)
  tail(parts)
  const shell = parts.finish()
  shell.material.roughness = 0.39
  const car = mountCar(fine, {
    name: 'Torino',
    shell,
    bonnet: bonnetPanel(),
    rearBumper: rearBumperBar(),
    tyre: wheel(),
    engine: engineBlock(),
    glazed: true,
    outlets: [[-0.42, 0.205, 2.14]],
  })
  car.group.scale.setScalar(1.18)
  return car
}
