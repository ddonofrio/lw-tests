import { lofts, ring, piece } from './pamela-model.ts'

for (const [side, x] of [
  ['L', 1],
  ['R', -1],
] as const) {
  const arm = 0.15 * x,
    leg = 0.085 * x
  const upper = `upperArm${side}`,
    fore = `foreArm${side}`,
    hand = `hand${side}`,
    fingers = `fingers${side}`
  const thigh = `thigh${side}`,
    shin = `shin${side}`,
    foot = `foot${side}`
  // The round top of the sleeve turns inside the shoulder.
  lofts.push({
    sides: 8,
    color: 'tee',
    bones: upper,
    detail: 3,
    start: [arm, 1.374, 0],
    end: 'flat',
    rings: [
      ring(1.366, 0.028, 0.034, { x: arm }),
      ring(1.344, 0.044, 0.05, { x: arm }),
      ring(1.31, 0.049, 0.055, { x: arm }),
      ring(1.262, 0.052, 0.057, { x: arm, color: 'stripeA' }),
      ring(1.236, 0.053, 0.058, { x: arm }),
    ],
  })
  lofts.push({
    sides: 8,
    color: 'skin',
    bones: upper,
    detail: 3,
    rings: [
      ring(1.26, 0.041, 0.043, { x: arm }),
      ring(1.18, 0.037, 0.04, { x: arm }),
      ring(1.13, 0.033, 0.035, {
        x: arm,
        bones: [
          [upper, 0.8],
          [fore, 0.2],
        ],
      }),
      ring(1.1, 0.032, 0.034, {
        x: arm,
        bones: [
          [upper, 0.5],
          [fore, 0.5],
        ],
      }),
      ring(1.07, 0.034, 0.036, {
        x: arm,
        bones: [
          [upper, 0.2],
          [fore, 0.8],
        ],
      }),
      ring(1.03, 0.035, 0.037, { x: arm, bones: fore }),
      ring(0.95, 0.028, 0.031, { x: arm }),
      ring(0.885, 0.0195, 0.024, { x: arm }),
      ring(0.862, 0.018, 0.025, { x: arm, bones: hand }),
      ring(0.835, 0.0165, 0.033, { x: arm }),
      ring(0.792, 0.0155, 0.034, {
        x: arm,
        bones: [
          [hand, 0.5],
          [fingers, 0.5],
        ],
      }),
      ring(0.745, 0.013, 0.03, { x: arm, bones: fingers }),
      ring(0.705, 0.009, 0.021, { x: arm }),
    ],
    end: [arm, 0.695, 0],
  })
  lofts.push({
    sides: 5,
    color: 'skin',
    bones: hand,
    start: [arm, 0.85, 0.016],
    end: [arm - 0.012 * x, 0.757, 0.052],
    rings: [
      ring(0.838, 0.011, 0.012, { x: arm, z: 0.026 }),
      ring(0.8, 0.0105, 0.011, { x: arm - 0.006 * x, z: 0.046 }),
      ring(0.772, 0.008, 0.008, { x: arm - 0.011 * x, z: 0.052 }),
    ],
  })
  if (side === 'R')
    for (const [y, color] of [
      [0.905, 'stripeB'],
      [0.921, 'pink'],
      [0.937, 'stripeB'],
    ] as const) {
      piece(color, fore, [arm, y, 0], { hoop: [0.032, 0.006] })
    }
  lofts.push({
    sides: 10,
    color: 'skin',
    bones: thigh,
    detail: 3,
    start: 'flat',
    rings: [
      ring(0.78, 0.091, 0.098, { x: leg }),
      ring(0.66, 0.084, 0.091, { x: leg }),
      ring(0.57, 0.069, 0.075, { x: leg, z: 0.002 }),
      ring(0.505, 0.056, 0.061, {
        x: leg,
        z: 0.004,
        bones: [
          [thigh, 0.8],
          [shin, 0.2],
        ],
      }),
      ring(0.48, 0.054, 0.06, {
        x: leg,
        z: 0.006,
        bones: [
          [thigh, 0.5],
          [shin, 0.5],
        ],
      }),
      ring(0.45, 0.051, 0.055, {
        x: leg,
        z: 0.003,
        bones: [
          [thigh, 0.15],
          [shin, 0.85],
        ],
      }),
      ring(0.4, 0.053, 0.053, { back: 0.06, x: leg, z: -0.003, bones: shin }),
      ring(0.345, 0.056, 0.053, { back: 0.067, x: leg, z: -0.004 }),
      ring(0.29, 0.052, 0.05, { back: 0.06, x: leg, z: -0.003 }),
    ],
  })
  // Slouched leg warmers.
  lofts.push({
    sides: 10,
    color: 'warmer',
    bones: shin,
    start: 'flat',
    end: 'flat',
    rings: [
      ring(0.312, 0.057, 0.058, { back: 0.064, x: leg }),
      ring(0.3, 0.066, 0.066, { back: 0.073, x: leg, z: -0.002, color: 'warmerShade' }),
      ring(0.262, 0.058, 0.059, { back: 0.063, x: leg, color: 'warmer' }),
      ring(0.232, 0.067, 0.068, { back: 0.072, x: leg, color: 'warmerShade' }),
      ring(0.198, 0.055, 0.057, { back: 0.06, x: leg, color: 'warmer' }),
      ring(0.165, 0.065, 0.068, { back: 0.069, x: leg, z: 0.002, color: 'warmerShade' }),
      ring(0.132, 0.056, 0.06, {
        back: 0.061,
        x: leg,
        z: 0.003,
        color: 'warmer',
        bones: [
          [shin, 0.6],
          [foot, 0.4],
        ],
      }),
      ring(0.108, 0.06, 0.066, { back: 0.064, x: leg, z: 0.004, bones: foot }),
    ],
  })
  // High-top trainers.
  lofts.push({
    sides: 12,
    color: 'sole',
    bones: foot,
    start: 'flat',
    end: 'flat',
    rings: [ring(0, 0.046, 0.14, { back: 0.09, x: leg, z: 0.03 }), ring(0.028, 0.048, 0.144, { back: 0.092, x: leg, z: 0.03 })],
  })
  lofts.push({
    sides: 12,
    color: 'shoe',
    bones: foot,
    end: 'flat',
    rings: [
      ring(0.026, 0.044, 0.134, { back: 0.086, x: leg, z: 0.03 }),
      ring(0.05, 0.043, 0.124, { back: 0.086, x: leg, z: 0.028 }),
      ring(0.072, 0.041, 0.092, { back: 0.083, x: leg, z: 0.022 }),
      ring(0.095, 0.041, 0.054, { back: 0.064, x: leg, z: 0.006 }),
      ring(0.13, 0.043, 0.048, { back: 0.05, x: leg }),
    ],
  })
  piece('sole', foot, [leg, 0.042, 0.143], { box: [0.06, 0.026, 0.034], bevel: 0.01 }, [-16, 0, 0])
  for (const out of [-1, 1]) piece('pink', foot, [leg + 0.0405 * out, 0.056, 0.018], { box: [0.008, 0.017, 0.07] }, [16, 0, 0])
  for (const [y, z] of [
    [0.076, 0.098],
    [0.088, 0.076],
  ])
    piece('pink', foot, [leg, y, z], { box: [0.04, 0.006, 0.009] }, [35, 0, 0])
}
