import type { Figure } from './figure.ts'
import type { Loft, Piece, Point, Ring } from './loft.ts'

// The driver of the car: an adult in a helmet, overalls, gloves and boots. An original character, built like Pamela.
// He is drawn 1.86 m tall with his helmet on. His poses are in driver-poses.ts, because he moves with a rig of his own.
const palette = {
  suit: 0xa8402a,
  suitShade: 0x863020,
  band: 0xc9bda6,
  belt: 0x2a2b33,
  zip: 0xc9bda6,
  glove: 0x2a2b33,
  boot: 0x23242b,
  sole: 0x55504c,
  helmet: 0xd2c8b4,
  helmetStripe: 0xbf6a1e,
  visor: 0x171c26,
  trim: 0x2a2b33,
  skin: 0xb08a72,
  skinShade: 0x97725c,
  hair: 0x33241c,
  white: 0xb9b5ae,
  eye: 0x1d1a1a,
}
type Color = keyof typeof palette

const joints: Figure['joints'] = {
  root: { at: [0, 0, 0] },
  hips: { parent: 'root', at: [0, 0.98, 0] },
  spine: { parent: 'hips', at: [0, 1.1, 0] },
  chest: { parent: 'spine', at: [0, 1.27, 0] },
  neck: { parent: 'chest', at: [0, 1.5, -0.012] },
  head: { parent: 'neck', at: [0, 1.555, 0] },
  helmet: { parent: 'head', at: [0, 1.7, 0] },
  bare: { parent: 'head', at: [0, 1.7, 0] },
}
for (const [side, x] of [
  ['L', 1],
  ['R', -1],
] as const) {
  joints[`shoulder${side}`] = { parent: 'chest', at: [0.06 * x, 1.46, 0] }
  joints[`upperArm${side}`] = { parent: `shoulder${side}`, at: [0.2 * x, 1.43, 0] }
  joints[`foreArm${side}`] = { parent: `upperArm${side}`, at: [0.2 * x, 1.15, 0] }
  joints[`hand${side}`] = { parent: `foreArm${side}`, at: [0.2 * x, 0.89, 0] }
  joints[`thigh${side}`] = { parent: 'hips', at: [0.1 * x, 0.94, 0] }
  joints[`shin${side}`] = { parent: `thigh${side}`, at: [0.1 * x, 0.51, 0] }
  joints[`foot${side}`] = { parent: `shin${side}`, at: [0.1 * x, 0.09, 0] }
}

const lofts: Loft[] = []
const pieces: Piece[] = []
const ring = (y: number, rx: number, front: number, rest: Partial<Ring> & { z?: number; x?: number; color?: Color } = {}): Ring => {
  const { z = 0, x = 0, ...more } = rest
  return { at: [x, y, z], rx, front, ...more }
}

// The overalls, from the seat to the collar. A light band across the chest and the back shows from behind the car.
lofts.push({
  sides: 12,
  color: 'suit',
  bones: 'hips',
  detail: 2,
  start: [0, 0.87, 0],
  rings: [
    ring(0.885, 0.1, 0.085, { back: 0.1 }),
    ring(0.93, 0.165, 0.118, { back: 0.135 }),
    ring(0.99, 0.17, 0.122, { back: 0.132 }),
    ring(1.04, 0.16, 0.118, { back: 0.118, color: 'belt' }),
    ring(1.075, 0.157, 0.117, {
      back: 0.115,
      color: 'suit',
      bones: [
        ['hips', 0.4],
        ['spine', 0.6],
      ],
    }),
    ring(1.14, 0.162, 0.122, { back: 0.115, bones: 'spine' }),
    ring(1.22, 0.176, 0.13, {
      back: 0.122,
      bones: [
        ['spine', 0.5],
        ['chest', 0.5],
      ],
    }),
    ring(1.29, 0.19, 0.137, { back: 0.13, bones: 'chest', color: 'band' }),
    ring(1.36, 0.2, 0.134, { back: 0.133, color: 'suit' }),
    ring(1.42, 0.205, 0.112, { back: 0.122 }),
    ring(1.465, 0.176, 0.088, { back: 0.1, z: -0.004 }),
    ring(1.495, 0.11, 0.074, { back: 0.078, z: -0.008, color: 'band' }),
    ring(1.525, 0.078, 0.07, { back: 0.07, z: -0.008 }),
  ],
})
pieces.push({ color: 'zip', bone: 'spine', at: [0, 1.16, 0.126], box: [0.012, 0.2, 0.008], turn: [-3, 0, 0] })
for (const x of [-1, 1])
  pieces.push({ color: 'suitShade', bone: 'chest', at: [0.095 * x, 1.4, 0.122], box: [0.075, 0.05, 0.012], turn: [-14, 12 * x, 0] })

// Neck and head. The helmet hides them until he takes it off.
lofts.push({
  sides: 8,
  color: 'skinShade',
  bones: 'chest',
  rings: [
    ring(1.49, 0.06, 0.052, { z: -0.01 }),
    ring(1.53, 0.054, 0.05, { z: -0.008, bones: 'neck' }),
    ring(1.6, 0.054, 0.052, { z: -0.004, bones: 'head' }),
  ],
})
lofts.push({
  sides: 12,
  color: 'skin',
  bones: 'head',
  detail: 2,
  start: [0, 1.548, 0.05],
  end: [0, 1.795, -0.01],
  rings: [
    ring(1.556, 0.036, 0.034, { back: 0.036, z: 0.046, square: 0.6 }),
    ring(1.576, 0.056, 0.056, { back: 0.056, z: 0.03, square: 0.6 }),
    ring(1.605, 0.069, 0.076, { back: 0.07, z: 0.014, square: 0.45 }),
    ring(1.645, 0.077, 0.086, { back: 0.086, z: 0.004, square: 0.15 }),
    ring(1.7, 0.078, 0.088, { back: 0.096 }),
    ring(1.75, 0.07, 0.078, { back: 0.088, z: -0.003 }),
    ring(1.782, 0.042, 0.046, { back: 0.056, z: -0.008 }),
  ],
})
for (const x of [-1, 1]) {
  pieces.push({ color: 'white', bone: 'head', at: [0.032 * x, 1.688, 0.085], box: [0.03, 0.016, 0.008], turn: [0, 14 * x, 0] })
  pieces.push({ color: 'eye', bone: 'head', at: [0.031 * x, 1.688, 0.09], box: [0.013, 0.015, 0.006], turn: [0, 14 * x, 0] })
  pieces.push({ color: 'hair', bone: 'head', at: [0.034 * x, 1.713, 0.088], box: [0.042, 0.012, 0.012], turn: [0, 14 * x, -5 * x] })
  pieces.push({ color: 'skinShade', bone: 'head', at: [0.08 * x, 1.672, -0.004], box: [0.014, 0.042, 0.026], bevel: 0.005 })
}
lofts.push({
  sides: 4,
  color: 'skin',
  bones: 'head',
  start: [0, 1.638, 0.09],
  end: [0, 1.69, 0.084],
  rings: [
    ring(1.643, 0.014, 0.02, { z: 0.086, back: 0.01, color: 'skinShade' }),
    ring(1.652, 0.011, 0.023, { z: 0.086, back: 0.01, color: 'skin' }),
    ring(1.672, 0.007, 0.009, { z: 0.084, back: 0.01 }),
  ],
})
// A moustache and a mouth under it.
pieces.push({
  color: 'hair',
  bone: 'head',
  at: [0, 1.626, 0.093],
  plate: [
    [-0.036, -0.012],
    [-0.02, -0.006],
    [0, -0.002],
    [0.02, -0.006],
    [0.036, -0.012],
    [0.026, 0.008],
    [0.008, 0.013],
    [-0.008, 0.013],
    [-0.026, 0.008],
  ],
  depth: 0.02,
})
pieces.push({ color: 'skinShade', bone: 'head', at: [0, 1.607, 0.084], box: [0.036, 0.007, 0.012] })
// Short hair, which only shows without the helmet.
lofts.push({
  sides: 12,
  color: 'hair',
  bones: 'bare',
  detail: 2,
  start: 'flat',
  end: [0, 1.822, -0.016],
  rings: [
    ring(1.6, 0.06, 0.0, { back: 0.064, z: -0.036 }),
    ring(1.64, 0.08, 0.0, { back: 0.082, z: -0.022 }),
    ring(1.7, 0.087, 0.012, { back: 0.09, z: -0.016 }),
    ring(1.735, 0.087, 0.07, { back: 0.088, z: -0.014 }),
    ring(1.765, 0.08, 0.098, { back: 0.084, z: -0.012 }),
    ring(1.8, 0.054, 0.066, { back: 0.06, z: -0.014 }),
  ],
})

// The helmet: a light shell with a stripe, a dark visor that stands out at the front, and a peak over it.
lofts.push({
  sides: 14,
  color: 'helmet',
  bones: 'helmet',
  detail: 2,
  start: 'flat',
  end: [0, 1.862, -0.008],
  rings: [
    ring(1.545, 0.092, 0.1, { back: 0.098, color: 'trim' }),
    ring(1.56, 0.104, 0.126, { back: 0.112, color: 'helmet' }),
    ring(1.61, 0.121, 0.147, { back: 0.132, z: -0.002 }),
    ring(1.68, 0.13, 0.148, { back: 0.146, z: -0.004 }),
    ring(1.745, 0.128, 0.14, { back: 0.146, z: -0.006, color: 'helmetStripe' }),
    ring(1.79, 0.112, 0.12, { back: 0.128, z: -0.008, color: 'helmet' }),
    ring(1.835, 0.07, 0.075, { back: 0.083, z: -0.008 }),
    ring(1.853, 0.036, 0.038, { back: 0.044, z: -0.008 }),
  ],
})
lofts.push({
  sides: 14,
  color: 'visor',
  bones: 'helmet',
  detail: 2,
  start: 'flat',
  end: 'flat',
  rings: [
    ring(1.647, 0.122, 0.148, { back: 0.02 }),
    ring(1.66, 0.13, 0.157, { back: 0.02 }),
    ring(1.725, 0.131, 0.153, { back: 0.02 }),
    ring(1.742, 0.122, 0.143, { back: 0.02 }),
  ],
})
pieces.push({ color: 'trim', bone: 'helmet', at: [0, 1.764, 0.158], box: [0.18, 0.012, 0.075], bevel: 0.005, turn: [14, 0, 0] })

for (const [side, x] of [
  ['L', 1],
  ['R', -1],
] as const) {
  const arm = 0.2 * x,
    leg = 0.1 * x
  const upper = `upperArm${side}`,
    fore = `foreArm${side}`,
    hand = `hand${side}`,
    thigh = `thigh${side}`,
    shin = `shin${side}`,
    foot = `foot${side}`
  lofts.push({
    sides: 8,
    color: 'suit',
    bones: upper,
    detail: 2,
    start: [arm, 1.47, 0],
    end: 'flat',
    rings: [
      ring(1.455, 0.04, 0.048, { x: arm }),
      ring(1.42, 0.058, 0.066, { x: arm }),
      ring(1.36, 0.06, 0.067, { x: arm, color: 'band' }),
      ring(1.315, 0.058, 0.064, { x: arm, color: 'suit' }),
      ring(1.22, 0.052, 0.056, { x: arm }),
      ring(1.15, 0.049, 0.053, {
        x: arm,
        bones: [
          [upper, 0.5],
          [fore, 0.5],
        ],
      }),
      ring(1.08, 0.048, 0.052, { x: arm, bones: fore }),
      ring(0.98, 0.041, 0.045, { x: arm }),
      ring(0.925, 0.038, 0.042, { x: arm, color: 'glove' }),
      ring(0.905, 0.044, 0.048, { x: arm }),
      ring(0.895, 0.036, 0.04, { x: arm }),
    ],
  })
  // A half closed glove.
  lofts.push({
    sides: 8,
    color: 'glove',
    bones: hand,
    detail: 2,
    start: 'flat',
    end: [arm, 0.725, 0.022],
    rings: [
      ring(0.9, 0.034, 0.038, { x: arm }),
      ring(0.86, 0.034, 0.05, { x: arm, z: 0.004 }),
      ring(0.81, 0.033, 0.052, { x: arm, z: 0.008 }),
      ring(0.765, 0.03, 0.042, { x: arm, z: 0.014 }),
      ring(0.737, 0.02, 0.026, { x: arm, z: 0.02 }),
    ],
  })
  lofts.push({
    sides: 5,
    color: 'glove',
    bones: hand,
    start: [arm, 0.872, 0.02],
    end: [arm - 0.012 * x, 0.778, 0.076],
    rings: [
      ring(0.852, 0.015, 0.018, { x: arm, z: 0.04 }),
      ring(0.81, 0.014, 0.016, { x: arm - 0.006 * x, z: 0.066 }),
      ring(0.79, 0.01, 0.011, { x: arm - 0.011 * x, z: 0.073 }),
    ],
  })
  lofts.push({
    sides: 10,
    color: 'suit',
    bones: thigh,
    detail: 2,
    start: [leg, 1.0, 0],
    rings: [
      ring(0.97, 0.076, 0.09, { x: leg }),
      ring(0.9, 0.1, 0.112, { x: leg }),
      ring(0.76, 0.094, 0.103, { x: leg }),
      ring(0.62, 0.08, 0.088, { x: leg }),
      ring(0.51, 0.069, 0.078, {
        x: leg,
        z: 0.003,
        bones: [
          [thigh, 0.5],
          [shin, 0.5],
        ],
      }),
      ring(0.44, 0.067, 0.068, { back: 0.075, x: leg, bones: shin }),
      ring(0.34, 0.066, 0.063, { back: 0.078, x: leg, z: -0.004 }),
      ring(0.22, 0.058, 0.056, { back: 0.066, x: leg }),
      ring(0.17, 0.066, 0.068, { back: 0.07, x: leg }),
      ring(0.155, 0.05, 0.052, { x: leg }),
    ],
  })
  // Boots.
  lofts.push({
    sides: 10,
    color: 'sole',
    bones: foot,
    start: 'flat',
    end: 'flat',
    rings: [ring(0, 0.05, 0.155, { back: 0.092, x: leg, z: 0.035 }), ring(0.026, 0.052, 0.158, { back: 0.094, x: leg, z: 0.035 })],
  })
  lofts.push({
    sides: 10,
    color: 'boot',
    bones: foot,
    detail: 2,
    end: 'flat',
    rings: [
      ring(0.024, 0.049, 0.15, { back: 0.09, x: leg, z: 0.035 }),
      ring(0.056, 0.048, 0.138, { back: 0.09, x: leg, z: 0.032 }),
      ring(0.085, 0.046, 0.098, { back: 0.086, x: leg, z: 0.02 }),
      ring(0.12, 0.05, 0.06, { back: 0.068, x: leg, z: 0.004 }),
      ring(0.2, 0.054, 0.056, {
        back: 0.06,
        x: leg,
        bones: [
          [foot, 0.3],
          [shin, 0.7],
        ],
      }),
    ],
  })
}

export const driver: Figure = {
  name: 'Driver',
  height: 2.1,
  drawnHeight: 1.86,
  detail: 1,
  tone: 1,
  palette,
  joints,
  lofts,
  pieces,
  faces: { helmet: ['helmet'], bare: ['bare'] },
  soles: ['L', 'R'].flatMap(side =>
    [
      [0, -0.055],
      [0, 0.188],
      [0.05, 0.035],
      [-0.05, 0.035],
    ].map(([dx, z]): { joint: string; at: Point } => ({ joint: `foot${side}`, at: [(side === 'L' ? 0.1 : -0.1) + dx, 0, z] })),
  ),
}
