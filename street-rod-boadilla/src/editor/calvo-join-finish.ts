import type { CorridorSurfaces } from './corridor-surfaces.ts'

// Local underlays for gaps in the visual finish at Arco and the San Babilés exit.
export const calvoJoinFinish = {
  asphalt: [
    // Match the existing curb lines while carrying the Vega blend past the tile seam.
    [
      [556.91, -2.85],
      [560.76, 1.5],
      [562.69, 0],
      [564.67, -2.38],
      [569.61, -6.75],
      [565.94, -10.91],
      [558.75, -4.55],
    ],
  ],
  blockPaving: [
    // A sub-metre strip bridges the seam between the adjacent Arco block paving polygons.
    [
      [652.91, -57.36],
      [653.32, -57.06],
      [656.65, -61.6],
      [656.23, -61.89],
    ],
    [
      [653.36, -59.82],
      [653.84, -59.82],
      [653.84, -59.32],
      [653.36, -59.32],
    ],
  ],
  paving: [],
  islands: [],
  paint: [],
  stonePaving: [
    [
      [640.9, -58.85],
      [642.82, -58.85],
      [642.85, -57.85],
      [640.96, -57.84],
    ],
    [
      [648.53, -73.31],
      [649.99, -74.58],
      [650.86, -73.31],
      [649.51, -72.22],
    ],
    [
      [575.7, 26.9],
      [577.2, 27.6],
      [585.4, 39.7],
      [584.6, 41.05],
      [582.5, 38.1],
      [575.5, 29.7],
      [575.3, 27.55],
    ],
  ],
  transitions: [{ inner: [562.1, -3.77], outer: [567.57, -8.62], width: 3.1 }],
} satisfies CorridorSurfaces
