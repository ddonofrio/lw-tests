import type { Figure } from './figure.ts'
import type { Loft, Piece, Ring, Point } from './loft.ts'

export const palette = {
  skin: 0xb8927d,
  skinShade: 0xa47d6b,
  lips: 0x94574f,
  mouth: 0x522d2c,
  eye: 0xbcb4aa,
  iris: 0x634831,
  lash: 0x221b1b,
  hair: 0x251b1c,
  hairLight: 0x392a28,
  hairShade: 0x181316,
  leather: 0x24242b,
  fold: 0x1e1e24,
  welt: 0x37363d,
  lining: 0x3e2328,
  zip: 0x65636a,
  snap: 0x98908a,
  sole: 0x17161b,
}

type Color = keyof typeof palette

export const joints: Figure['joints'] = {
  root: { at: [0, 0, 0] },
  hips: { parent: 'root', at: [0, 0.93, 0] },
  spine: { parent: 'hips', at: [0, 1.06, 0] },
  chest: { parent: 'spine', at: [0, 1.22, 0] },
  neck: { parent: 'chest', at: [0, 1.41, -0.008] },
  head: { parent: 'neck', at: [0, 1.46, 0] },
}

export const sides = [
  ['L', 1],
  ['R', -1],
] as const

for (const [side, sign] of sides) {
  joints[`shoulder${side}`] = { parent: 'chest', at: [0.05 * sign, 1.375, 0] }
  joints[`upperArm${side}`] = { parent: `shoulder${side}`, at: [0.15 * sign, 1.35, 0] }
  joints[`foreArm${side}`] = { parent: `upperArm${side}`, at: [0.15 * sign, 1.1, 0] }
  joints[`hand${side}`] = { parent: `foreArm${side}`, at: [0.15 * sign, 0.865, 0] }
  joints[`fingers${side}`] = { parent: `hand${side}`, at: [0.15 * sign, 0.789, 0] }
  joints[`thigh${side}`] = { parent: 'hips', at: [0.085 * sign, 0.88, 0] }
  joints[`shin${side}`] = { parent: `thigh${side}`, at: [0.085 * sign, 0.48, 0] }
  joints[`foot${side}`] = { parent: `shin${side}`, at: [0.085 * sign, 0.09, 0] }
}

export const lofts: Loft[] = []

export const pieces: Piece[] = []

export const ring = (y: number, rx: number, front: number, rest: Partial<Ring> & { x?: number; z?: number } = {}): Ring => {
  const { x = 0, z = 0, ...shape } = rest
  return { at: [x, y, z], rx, front, ...shape }
}

export const box = (color: Color, bone: string, at: Point, size: Point, turn?: Point, bevel?: number) =>
  pieces.push({ color, bone, at, box: size, turn, bevel })

const plate = (color: Color, bone: string, at: Point, outline: [number, number][], turn?: Point) =>
  pieces.push({ color, bone, at, plate: outline, depth: 0.006, turn })

// High-waisted trousers meet a blouson hem. Both follow the hips at the overlap.
lofts.push(
  {
    sides: 16,
    color: 'leather',
    bones: 'hips',
    start: 'flat',
    rings: [
      ring(0.816, 0.143, 0.1, { back: 0.113 }),
      ring(0.861, 0.175, 0.114, { back: 0.125 }),
      ring(0.909, 0.178, 0.116, { back: 0.13 }),
      ring(0.972, 0.153, 0.112, { back: 0.111 }),
      ring(1.025, 0.128, 0.101, { back: 0.102 }),
    ],
  },
  {
    sides: 16,
    color: 'leather',
    bones: 'chest',
    detail: 3,
    rings: [
      ring(0.976, 0.154, 0.114, { back: 0.119, color: 'fold', bones: 'hips' }),
      ring(1.011, 0.139, 0.103, {
        back: 0.111,
        color: 'welt',
        bones: [
          ['hips', 0.7],
          ['spine', 0.3],
        ],
      }),
      ring(1.035, 0.134, 0.11, { back: 0.108, bones: 'spine' }),
      ring(1.095, 0.131, 0.117, {
        back: 0.099,
        bones: [
          ['spine', 0.7],
          ['chest', 0.3],
        ],
      }),
      ring(1.171, 0.146, 0.126, { back: 0.108, pair: 0.023 }),
      ring(1.231, 0.157, 0.129, { back: 0.108, pair: 0.034 }),
      ring(1.299, 0.172, 0.105, { back: 0.104, pair: 0.016 }),
      ring(1.343, 0.182, 0.081, { back: 0.083 }),
      ring(1.376, 0.163, 0.064, { back: 0.069 }),
      ring(1.406, 0.076, 0.049, { back: 0.055, color: 'fold' }),
    ],
  },
)

// Ribbed hem, diagonal zip, zipped pockets and folded lapels.
box('zip', 'spine', [-0.024, 1.087, 0.116], [0.006, 0.139, 0.008], [-6, 0, -12])

box('zip', 'chest', [0.006, 1.212, 0.132], [0.006, 0.135, 0.008], [2, 0, -12])

box('snap', 'chest', [0.021, 1.277, 0.132], [0.011, 0.021, 0.011], [3, 0, -12], 0.003)

plate(
  'lining',
  'chest',
  [0, 1.352, 0.084],
  [
    [-0.044, 0.048],
    [0.037, 0.048],
    [0.048, -0.001],
    [0.023, -0.059],
  ],
  [-26, 0, 0],
)

for (const [, sign] of sides) {
  plate(
    'welt',
    'chest',
    [0.053 * sign, 1.338, 0.092],
    [
      [-0.027 * sign, 0.057],
      [0.044 * sign, 0.019],
      [0.027 * sign, -0.003],
      [0.046 * sign, -0.009],
      [-0.024 * sign, -0.063],
    ],
    [-23, 18 * sign, 0],
  )
  box('snap', 'chest', [0.081 * sign, 1.331, 0.108], [0.013, 0.013, 0.007], [-26, 20 * sign, 0], 0.004)
  box('welt', 'spine', [0.093 * sign, 1.099, 0.086], [0.07, 0.017, 0.01], [0, 41 * sign, 23 * sign])
  box('zip', 'spine', [0.093 * sign, 1.101, 0.091], [0.064, 0.005, 0.01], [0, 41 * sign, 23 * sign])
}

lofts.push(
  {
    sides: 10,
    color: 'skinShade',
    bones: 'neck',
    rings: [ring(1.38, 0.049, 0.043, { z: -0.008 }), ring(1.439, 0.041, 0.043), ring(1.5, 0.045, 0.045, { bones: 'head' })],
  },
  {
    sides: 14,
    color: 'skin',
    bones: 'head',
    detail: 3,
    start: [0, 1.453, 0.049],
    end: [0, 1.686, -0.011],
    rings: [
      ring(1.465, 0.031, 0.032, { z: 0.042, square: 0.27 }),
      ring(1.488, 0.05, 0.055, { z: 0.024, square: 0.25 }),
      ring(1.52, 0.064, 0.071, { z: 0.01 }),
      ring(1.547, 0.075, 0.081, { back: 0.079, z: 0.002 }),
      ring(1.574, 0.074, 0.079, { back: 0.088 }),
      ring(1.61, 0.073, 0.083, { back: 0.092 }),
      ring(1.645, 0.061, 0.073, { back: 0.085 }),
      ring(1.67, 0.044, 0.051, { back: 0.061 }),
    ],
  },
  {
    sides: 5,
    color: 'skin',
    bones: 'head',
    start: [0, 1.533, 0.082],
    end: [0, 1.579, 0.074],
    rings: [
      ring(1.538, 0.011, 0.012, { z: 0.084, color: 'skinShade' }),
      ring(1.546, 0.009, 0.017, { z: 0.084, color: 'skin' }),
      ring(1.568, 0.005, 0.008, { z: 0.081 }),
    ],
  },
)

for (const [, sign] of sides) {
  const turn: Point = [0, 19 * sign, 3 * sign]
  plate(
    'lash',
    'head',
    [0.031 * sign, 1.569, 0.077],
    [
      [-0.02, 0],
      [-0.01, 0.007],
      [0.008, 0.008],
      [0.022, 0.002],
      [0.008, -0.007],
      [-0.009, -0.006],
    ],
    turn,
  )
  plate(
    'eye',
    'head',
    [0.031 * sign, 1.568, 0.08],
    [
      [-0.016, 0],
      [-0.008, 0.004],
      [0.007, 0.005],
      [0.018, 0.001],
      [0.007, -0.005],
      [-0.008, -0.004],
    ],
    turn,
  )
  plate(
    'iris',
    'head',
    [0.03 * sign, 1.569, 0.083],
    [
      [-0.006, -0.003],
      [-0.006, 0.003],
      [0, 0.006],
      [0.006, 0.003],
      [0.006, -0.003],
      [0, -0.006],
    ],
    turn,
  )
  box('lash', 'head', [0.03 * sign, 1.569, 0.087], [0.005, 0.007, 0.003], turn)
  box('eye', 'head', [0.03 * sign - 0.0015, 1.572, 0.089], [0.002, 0.002, 0.003], turn)
  plate(
    'hair',
    'head',
    [0.035 * sign, 1.594, 0.081],
    [
      [-0.023, -0.005],
      [-0.008, 0.004],
      [0.009, 0.004],
      [0.02, 0],
      [0.008, 0.009],
      [-0.01, 0.008],
    ],
    turn,
  )
  box('skinShade', 'head', [0.073 * sign, 1.546, 0.002], [0.022, 0.039, 0.029], turn, 0.007)
}

plate(
  'lips',
  'head',
  [0, 1.506, 0.082],
  [
    [-0.021, 0.003],
    [-0.008, 0.006],
    [0, 0.004],
    [0.008, 0.006],
    [0.021, 0.004],
    [0.013, -0.004],
    [0, -0.008],
    [-0.012, -0.004],
  ],
)

plate(
  'mouth',
  'head',
  [0, 1.506, 0.084],
  [
    [-0.019, 0.003],
    [-0.009, 0],
    [0, -0.001],
    [0.012, 0.001],
    [0.019, 0.004],
    [0.011, -0.002],
    [0, -0.003],
    [-0.009, -0.002],
  ],
)

// A side part and a long swept lock frame the face. The back ends in a blunt bob.
lofts.push(
  {
    sides: 14,
    color: 'hair',
    bones: 'head',
    start: 'flat',
    end: [-0.01, 1.724, -0.017],
    rings: [
      ring(1.457, 0.077, 0.024, { z: -0.067, back: 0.049, color: 'hairShade' }),
      ring(1.479, 0.088, 0.029, { z: -0.059, back: 0.059 }),
      ring(1.544, 0.097, 0.037, { z: -0.051, back: 0.065 }),
      ring(1.603, 0.093, 0.044, { z: -0.046, back: 0.069, color: 'hairLight' }),
      ring(1.628, 0.093, 0.109, { x: -0.004, z: -0.019, back: 0.097, color: 'hair' }),
      ring(1.671, 0.084, 0.108, { x: -0.008, z: -0.018, back: 0.099, color: 'hairLight' }),
      ring(1.709, 0.048, 0.054, { x: -0.013, z: -0.014, back: 0.056, color: 'hair' }),
    ],
  },
  {
    sides: 8,
    color: 'hair',
    bones: 'head',
    end: [0.035, 1.706, 0.036],
    rings: [
      ring(1.435, 0.018, 0.019, { x: -0.084, z: 0.02, color: 'hairShade' }),
      ring(1.485, 0.032, 0.035, { x: -0.081, z: 0.014 }),
      ring(1.556, 0.035, 0.037, { x: -0.08, z: 0.025 }),
      ring(1.614, 0.038, 0.035, { x: -0.067, z: 0.053, color: 'hairLight' }),
      ring(1.652, 0.037, 0.032, { x: -0.033, z: 0.069 }),
      ring(1.692, 0.024, 0.024, { x: 0.012, z: 0.059 }),
    ],
  },
  {
    sides: 8,
    color: 'hair',
    bones: 'head',
    end: [0.034, 1.705, 0.033],
    rings: [
      ring(1.474, 0.017, 0.015, { x: 0.092, z: -0.031 }),
      ring(1.539, 0.022, 0.019, { x: 0.086, z: -0.024 }),
      ring(1.61, 0.027, 0.026, { x: 0.079, z: 0.003, color: 'hairLight' }),
      ring(1.658, 0.028, 0.025, { x: 0.061, z: 0.041 }),
    ],
  },
)

box('snap', 'head', [0.084, 1.533, 0.013], [0.012, 0.011, 0.012], [0, 23, 0], 0.004)
