import type { Figure } from './figure.ts'
import type { Loft, Piece, Ring, Point } from './loft.ts'

// Pamela gives the start of the race. She is the model for later characters: copy this file to make another one.
// The colours are darker than they look in the game, because its sun brightens them and nothing limits the exposure.
export const palette = {
  skin: 0xc2a18f,
  skinShade: 0xb38f7d,
  navel: 0x7d5748,
  lip: 0xb0525e,
  lipLight: 0xbd6670,
  mouth: 0x4e1c24,
  white: 0xbdb9b2,
  iris: 0x4f9fd6,
  pupil: 0x16181e,
  lash: 0x3a2a20,
  lid: 0xb48a86,
  brow: 0x80633a,
  hair: 0xc9a656,
  hairLight: 0xd8bc72,
  hairShade: 0xa58140,
  tee: 0xb9b4ad,
  stripeA: 0xc4327a,
  stripeB: 0xbf9f30,
  denim: 0x4a76b0,
  denimLight: 0x7c9ecb,
  lining: 0x2c4470,
  belt: 0xb9b4ad,
  gold: 0xb08a2c,
  warmer: 0xbf9f30,
  warmerShade: 0xa68626,
  shoe: 0xb9b4ad,
  sole: 0x9a948a,
  pink: 0xc4327a,
}

export type Color = keyof typeof palette

export const joints: Figure['joints'] = {
  root: { at: [0, 0, 0] },
  hips: { parent: 'root', at: [0, 0.93, 0] },
  spine: { parent: 'hips', at: [0, 1.06, 0] },
  chest: { parent: 'spine', at: [0, 1.22, 0] },
  neck: { parent: 'chest', at: [0, 1.41, -0.008] },
  head: { parent: 'neck', at: [0, 1.46, 0] },
  smile: { parent: 'head', at: [0, 1.503, 0.08] },
  laugh: { parent: 'head', at: [0, 1.503, 0.08] },
  open: { parent: 'head', at: [0, 1.58, 0.08] },
  blink: { parent: 'head', at: [0, 1.58, 0.08] },
  tail0: { parent: 'head', at: [-0.03, 1.68, -0.09] },
  tail1: { parent: 'tail0', at: [-0.05, 1.728, -0.14] },
  tail2: { parent: 'tail1', at: [-0.088, 1.66, -0.186] },
  tail3: { parent: 'tail2', at: [-0.102, 1.57, -0.186] },
}

for (const [side, x] of [
  ['L', 1],
  ['R', -1],
] as const) {
  joints[`shoulder${side}`] = { parent: 'chest', at: [0.05 * x, 1.375, 0] }
  joints[`upperArm${side}`] = { parent: `shoulder${side}`, at: [0.15 * x, 1.35, 0] }
  joints[`foreArm${side}`] = { parent: `upperArm${side}`, at: [0.15 * x, 1.1, 0] }
  joints[`hand${side}`] = { parent: `foreArm${side}`, at: [0.15 * x, 0.865, 0] }
  joints[`fingers${side}`] = { parent: `hand${side}`, at: [0.15 * x, 0.785, 0] }
  joints[`thigh${side}`] = { parent: 'hips', at: [0.085 * x, 0.88, 0] }
  joints[`shin${side}`] = { parent: `thigh${side}`, at: [0.085 * x, 0.48, 0] }
  joints[`foot${side}`] = { parent: `shin${side}`, at: [0.085 * x, 0.09, 0] }
}

export const lofts: Loft[] = []

export const pieces: Piece[] = []

export const ring = (y: number, rx: number, front: number, rest: Partial<Ring> & { z?: number; x?: number; color?: Color } = {}): Ring => {
  const { z = 0, x = 0, ...more } = rest
  return { at: [x, y, z], rx, front, ...more }
}

export const piece = (
  color: Color,
  bone: string,
  at: Point,
  shape: { box: Point; bevel?: number } | { plate: [number, number][]; depth: number } | { hoop: [number, number]; sides?: number },
  turn?: Point,
) => pieces.push({ color, bone, at, turn, ...shape })

const oval = (rx: number, ry: number, sides: number): [number, number][] =>
  Array.from({ length: sides }, (_, i) => {
    const a = (2 * Math.PI * (i + 0.5)) / sides
    return [rx * Math.cos(a), ry * Math.sin(a)]
  })

// Bare waist between the top and the skirt.
lofts.push({
  sides: 14,
  color: 'skin',
  bones: 'spine',
  detail: 3,
  rings: [
    ring(0.99, 0.142, 0.1, { back: 0.108, bones: 'hips' }),
    ring(1.025, 0.123, 0.094, {
      back: 0.095,
      bones: [
        ['hips', 0.4],
        ['spine', 0.6],
      ],
    }),
    ring(1.07, 0.108, 0.088, { back: 0.083, bones: 'spine' }),
    ring(1.115, 0.109, 0.089, {
      back: 0.084,
      bones: [
        ['spine', 0.5],
        ['chest', 0.5],
      ],
    }),
    ring(1.16, 0.12, 0.095, { back: 0.089, bones: 'chest' }),
    ring(1.2, 0.128, 0.1, { back: 0.092 }),
  ],
})

// A soft hollow with a small shadow under its upper edge.
piece('skinShade', 'spine', [0, 1.058, 0.0906], { plate: oval(0.0072, 0.0112, 14), depth: 0.004 }, [-7, 0, 0])

piece(
  'navel',
  'spine',
  [0, 1.0598, 0.0914],
  {
    plate: [
      [0, 0.0072],
      [0.0026, 0.0048],
      [0.0034, 0.001],
      [0.0022, -0.0034],
      [0, -0.0052],
      [-0.0022, -0.0034],
      [-0.0034, 0.001],
      [-0.0026, 0.0048],
    ],
    depth: 0.004,
  },
  [-7, 0, 0],
)

// One number makes the chest fuller or flatter.
const bust = 1.3

// Striped cropped top with a wide, high neck.
lofts.push({
  sides: 16,
  color: 'tee',
  bones: 'chest',
  detail: 3,
  rings: [
    ring(1.146, 0.128, 0.128, { back: 0.096, color: 'stripeA', pair: 0.024 * bust }),
    ring(1.162, 0.13, 0.134, { back: 0.097, color: 'tee', pair: 0.042 * bust }),
    ring(1.186, 0.137, 0.141, { back: 0.098, color: 'stripeA', pair: 0.06 * bust }),
    ring(1.213, 0.146, 0.146, { back: 0.099, color: 'tee', pair: 0.064 * bust }),
    ring(1.243, 0.151, 0.143, { back: 0.1, color: 'stripeB', pair: 0.056 * bust }),
    ring(1.275, 0.154, 0.132, { back: 0.1, color: 'tee', pair: 0.036 * bust }),
    ring(1.31, 0.16, 0.112, { back: 0.098, pair: 0.013 * bust }),
    ring(1.345, 0.18, 0.084, { back: 0.078, z: -0.002, pair: 0.004 * bust }),
    ring(1.368, 0.164, 0.06, { back: 0.064, z: -0.004 }),
    ring(1.392, 0.112, 0.054, { back: 0.06, z: -0.006 }),
    ring(1.41, 0.068, 0.05, { back: 0.054, z: -0.007 }),
  ],
})

// Short denim skirt, cut in an A line.
lofts.push({
  sides: 16,
  color: 'denimLight',
  bones: 'hips',
  detail: 3,
  rings: [
    ring(0.665, 0.236, 0.172, { back: 0.192, legs: 0.7 }),
    ring(0.687, 0.235, 0.17, { back: 0.191, legs: 0.7, color: 'denim' }),
    ring(0.78, 0.232, 0.155, { back: 0.188, legs: 0.6 }),
    ring(0.86, 0.224, 0.138, { back: 0.18, legs: 0.3 }),
    ring(0.92, 0.205, 0.123, { back: 0.16 }),
    ring(0.97, 0.168, 0.109, { back: 0.126 }),
    ring(1.0, 0.14, 0.1, { back: 0.106 }),
  ],
})

lofts.push({
  sides: 16,
  color: 'lining',
  bones: 'hips',
  end: 'flat',
  rings: [ring(0.671, 0.23, 0.166, { back: 0.186, legs: 0.7 }), ring(0.74, 0.19, 0.134, { back: 0.15, legs: 0.5 })],
})

lofts.push({
  sides: 16,
  color: 'belt',
  bones: 'hips',
  start: 'flat',
  end: 'flat',
  rings: [ring(0.982, 0.162, 0.11, { back: 0.121 }), ring(1.018, 0.137, 0.103, { back: 0.108 })],
})

piece('gold', 'hips', [0, 1.003, 0.108], { box: [0.05, 0.036, 0.012], bevel: 0.004 })

for (const x of [-1, 1]) piece('denimLight', 'hips', [0.1 * x, 0.93, 0.1], { box: [0.062, 0.006, 0.01] }, [0, 38 * x, -24 * x])

piece('denimLight', 'hips', [0, 0.825, 0.142], { box: [0.005, 0.24, 0.004] }, [-10, 0, 0])

// Neck and head.
lofts.push({
  sides: 10,
  color: 'skinShade',
  bones: 'chest',
  rings: [
    ring(1.38, 0.066, 0.044, { z: -0.01 }),
    ring(1.415, 0.047, 0.044, { z: -0.01, bones: 'neck' }),
    ring(1.445, 0.043, 0.043, { z: -0.008 }),
    ring(1.5, 0.044, 0.044, { z: -0.004, bones: 'head' }),
  ],
})

lofts.push({
  sides: 14,
  color: 'skin',
  bones: 'head',
  detail: 3,
  start: [0, 1.453, 0.05],
  end: [0, 1.686, -0.01],
  rings: [
    // A square jaw: wide down to its angle, then a broad, flat chin.
    ring(1.459, 0.027, 0.028, { back: 0.034, z: 0.047, square: 0.5 }),
    ring(1.477, 0.044, 0.05, { back: 0.054, z: 0.031, square: 0.5 }),
    ring(1.5, 0.059, 0.068, { back: 0.068, z: 0.015, square: 0.45 }),
    ring(1.53, 0.071, 0.08, { back: 0.08, z: 0.006, square: 0.2 }),
    ring(1.556, 0.0755, 0.084, { back: 0.088, z: 0.003 }),
    ring(1.585, 0.075, 0.083, { back: 0.092, z: 0.002 }),
    ring(1.612, 0.074, 0.087, { back: 0.094 }),
    ring(1.645, 0.067, 0.078, { back: 0.088, z: -0.003 }),
    ring(1.672, 0.044, 0.05, { back: 0.06, z: -0.008 }),
  ],
})

const eyeSize = 1.28

for (const x of [-1, 1]) {
  const eye: Point = [0.032 * x, 1.573, 0.083]
  const turn: Point = [0, 13 * x, 0]
  // Outlines are drawn for her left eye, from the nose outwards.
  const outward = (plate: [number, number][]): [number, number][] =>
    x > 0 ? plate : plate.map(([a, b]): [number, number] => [-a, b]).reverse()
  // The blue is a little larger than life, so it survives the distance to the camera.
  const layer = (color: Color, bone: string, dx: number, dy: number, dz: number, plate: [number, number][]) =>
    piece(
      color,
      bone,
      [eye[0] + dx, eye[1] + dy, eye[2] + dz],
      { plate: plate.map(([a, b]) => [a * eyeSize, b * eyeSize]), depth: 0.006 },
      turn,
    )
  layer(
    'white',
    'head',
    0,
    0,
    0,
    outward([
      [-0.0165, -0.001],
      [-0.011, -0.0055],
      [-0.003, -0.0075],
      [0.006, -0.0068],
      [0.013, -0.003],
      [0.0178, 0.003],
      [0.012, 0.0062],
      [0.004, 0.0078],
      [-0.005, 0.0074],
      [-0.012, 0.0042],
    ]),
  )
  // The upper lid covers the top of the blue, which keeps her look relaxed.
  layer('iris', 'head', -0.001 * x, 0.0012, 0.0015, oval(0.009, 0.009, 14))
  layer('pupil', 'head', -0.001 * x, 0.0012, 0.0028, oval(0.004, 0.004, 10))
  layer('white', 'head', 0.0025 - 0.001 * x, 0.0042, 0.004, oval(0.002, 0.002, 6))
  layer(
    'lash',
    'open',
    0,
    0,
    0.0045,
    outward([
      [-0.0168, -0.0005],
      [-0.012, 0.0042],
      [-0.005, 0.0072],
      [0.004, 0.0074],
      [0.012, 0.0056],
      [0.0178, 0.0026],
      [0.0232, 0.0064],
      [0.0138, 0.0092],
      [0.004, 0.0108],
      [-0.005, 0.01],
      [-0.0125, 0.0066],
    ]),
  )
  layer(
    'lid',
    'open',
    0,
    0,
    0.0032,
    outward([
      [-0.0125, 0.0066],
      [-0.005, 0.01],
      [0.004, 0.0108],
      [0.0138, 0.0092],
      [0.02, 0.0074],
      [0.0138, 0.0128],
      [0.004, 0.0144],
      [-0.0055, 0.0136],
    ]),
  )
  layer('skinShade', 'blink', 0, 0, 0.0052, [
    [-0.018, -0.006],
    [0.018, -0.006],
    [0.0175, 0.006],
    [0.0095, 0.0105],
    [-0.0095, 0.0105],
    [-0.0175, 0.006],
  ])
  layer('lash', 'blink', 0, -0.006, 0.0062, [
    [-0.0185, -0.0025],
    [0.0185, -0.0025],
    [0.0165, 0.0015],
    [-0.0165, 0.0015],
  ])
  piece(
    'brow',
    'head',
    [0.034 * x, 1.6, 0.087],
    {
      plate: outward([
        [-0.0165, -0.003],
        [-0.006, 0.0012],
        [0.007, 0.0042],
        [0.022, 0.0018],
        [0.0075, 0.0082],
        [-0.006, 0.0066],
        [-0.017, 0.0028],
      ]),
      depth: 0.008,
    },
    turn,
  )
  // Ears and big earrings.
  piece('skinShade', 'head', [0.075 * x, 1.558, -0.004], { box: [0.012, 0.036, 0.022], bevel: 0.004 }, [0, 0, -6 * x])
  piece(
    'stripeA',
    'head',
    [0.082 * x, 1.521, 0],
    {
      plate: [
        [-0.013, 0.014],
        [0, -0.016],
        [0.013, 0.014],
      ],
      depth: 0.004,
    },
    [0, 55 * x, 0],
  )
}
