import { lofts, ring, piece, type Color } from './pamela-model.ts'
import type { Point } from './loft.ts'

// Nose: a small wedge whose tip turns up.
lofts.push({
  sides: 4,
  color: 'skin',
  bones: 'head',
  start: [0, 1.534, 0.087],
  end: [0, 1.572, 0.082],
  rings: [
    ring(1.5375, 0.0098, 0.0125, { z: 0.086, back: 0.01, color: 'skinShade' }),
    ring(1.543, 0.0084, 0.0152, { z: 0.086, back: 0.01, color: 'skin' }),
    ring(1.558, 0.005, 0.0062, { z: 0.084, back: 0.01 }),
  ],
})

// A fuller lower lip under a darker upper one, with the corners turned up.
piece('lipLight', 'smile', [0, 1.5045, 0.085], {
  plate: [
    [-0.019, 0.0036],
    [-0.012, 0.0008],
    [0, -0.001],
    [0.012, 0.0008],
    [0.019, 0.0036],
    [0.013, -0.0058],
    [0.006, -0.0092],
    [0, -0.01],
    [-0.006, -0.0092],
    [-0.013, -0.0058],
  ],
  depth: 0.01,
})

piece('lip', 'smile', [0, 1.5045, 0.0855], {
  plate: [
    [-0.021, 0.0042],
    [-0.012, 0.0012],
    [0, -0.0006],
    [0.012, 0.0012],
    [0.021, 0.0042],
    [0.012, 0.0052],
    [0.0045, 0.0072],
    [0, 0.0058],
    [-0.0045, 0.0072],
    [-0.012, 0.0052],
  ],
  depth: 0.01,
})

piece('mouth', 'smile', [0, 1.5045, 0.086], {
  plate: [
    [-0.0195, 0.0042],
    [-0.012, 0.0006],
    [0, -0.0012],
    [0.012, 0.0006],
    [0.0195, 0.0042],
    [0.012, 0.0016],
    [0, -0.0002],
    [-0.012, 0.0016],
  ],
  depth: 0.01,
})

piece('lip', 'laugh', [0, 1.506, 0.0855], {
  plate: [
    [-0.0265, 0.008],
    [-0.02, -0.01],
    [-0.009, -0.021],
    [0.009, -0.021],
    [0.02, -0.01],
    [0.0265, 0.008],
    [0.009, 0.0055],
    [-0.009, 0.0055],
  ],
  depth: 0.012,
})

piece('mouth', 'laugh', [0, 1.506, 0.0868], {
  plate: [
    [-0.021, 0.0045],
    [-0.0155, -0.0085],
    [-0.007, -0.0165],
    [0.007, -0.0165],
    [0.0155, -0.0085],
    [0.021, 0.0045],
    [0.008, 0.0025],
    [-0.008, 0.0025],
  ],
  depth: 0.012,
})

piece('white', 'laugh', [0, 1.506, 0.0878], {
  plate: [
    [-0.0205, 0.0042],
    [-0.0165, -0.0045],
    [0.0165, -0.0045],
    [0.0205, 0.0042],
    [0.008, 0.0025],
    [-0.008, 0.0025],
  ],
  depth: 0.012,
})

// Big hair: a teased crown, a fringe and a high ponytail.
lofts.push({
  sides: 14,
  color: 'hairShade',
  bones: 'head',
  start: 'flat',
  end: [0, 1.736, -0.026],
  rings: [
    ring(1.468, 0.05, 0.02, { back: 0.05, z: -0.05 }),
    ring(1.505, 0.074, 0.028, { back: 0.07, z: -0.042, color: 'hair' }),
    ring(1.56, 0.088, 0.036, { back: 0.084, z: -0.034 }),
    ring(1.605, 0.094, 0.06, { back: 0.094, z: -0.026, color: 'hairLight' }),
    ring(1.635, 0.094, 0.106, { back: 0.1, z: -0.022, color: 'hair' }),
    ring(1.672, 0.087, 0.108, { back: 0.097, z: -0.021, color: 'hairLight' }),
    ring(1.705, 0.069, 0.088, { back: 0.08, z: -0.022, color: 'hair' }),
    ring(1.727, 0.04, 0.05, { back: 0.048, z: -0.024, color: 'hairLight' }),
  ],
})

const lock = (color: Color, from: Point, to: Point, width: number, depth: number, bulge = 0) => {
  const along = (k: number, i: 0 | 1 | 2) => from[i] + (to[i] - from[i]) * k
  // A lock swells in the middle and ends blunt, so a row of them reads as hair and not as spikes.
  lofts.push({
    sides: 5,
    color,
    bones: 'head',
    start: from,
    end: to,
    rings: [
      { at: [from[0], from[1] - 0.004, from[2]], rx: width, front: depth },
      { at: [along(0.45, 0), along(0.45, 1), along(0.45, 2) + bulge], rx: width * 1.15, front: depth * 1.1 },
      { at: [along(0.86, 0), along(0.86, 1), along(0.86, 2) + bulge * 0.35], rx: width * 0.55, front: depth * 0.6 },
    ],
  })
}

const fringe: [Color, number, number, number, number][] = [
  // colour, x at the top, x at the tip, height of the tip, depth of the tip
  ['hair', -0.07, -0.084, 1.572, 0.04],
  ['hairLight', -0.054, -0.064, 1.602, 0.068],
  ['hair', -0.034, -0.036, 1.617, 0.087],
  ['hairLight', -0.012, -0.01, 1.623, 0.094],
  ['hair', 0.01, 0.016, 1.626, 0.094],
  ['hairLight', 0.032, 0.042, 1.622, 0.086],
  ['hair', 0.052, 0.064, 1.606, 0.068],
  ['hairLight', 0.068, 0.085, 1.572, 0.04],
]

for (const [color, top, tip, y, z] of fringe) lock(color, [top * 0.8, 1.7, 0.056 - Math.abs(top) * 0.5], [tip, y, z], 0.018, 0.011, 0.01)

for (const x of [-1, 1]) {
  lock('hair', [0.08 * x, 1.63, 0.024], [0.088 * x, 1.475, 0.026], 0.012, 0.018)
  lock('hairShade', [0.082 * x, 1.61, -0.002], [0.082 * x, 1.455, -0.012], 0.012, 0.02)
}

piece('pink', 'tail0', [-0.034, 1.692, -0.1], { hoop: [0.026, 0.014], sides: 8 }, [50, 0, 18])

lofts.push({
  sides: 8,
  color: 'hair',
  bones: 'tail0',
  start: [-0.03, 1.67, -0.08],
  end: [-0.112, 1.4, -0.15],
  rings: [
    ring(1.695, 0.024, 0.024, { x: -0.034, z: -0.105 }),
    ring(1.728, 0.04, 0.034, { x: -0.05, z: -0.14, bones: 'tail1', color: 'hairLight' }),
    ring(1.7, 0.056, 0.044, {
      x: -0.072,
      z: -0.172,
      bones: [
        ['tail1', 0.5],
        ['tail2', 0.5],
      ],
      color: 'hair',
    }),
    ring(1.645, 0.06, 0.048, { x: -0.09, z: -0.186, bones: 'tail2', color: 'hairLight' }),
    ring(1.57, 0.054, 0.044, { x: -0.102, z: -0.186, bones: 'tail3', color: 'hair' }),
    ring(1.485, 0.036, 0.032, { x: -0.108, z: -0.172, color: 'hairShade' }),
  ],
})
