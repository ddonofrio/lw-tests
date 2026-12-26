import type { CorridorSurfaces } from './corridor-surfaces.ts'

// Small gaps in the visual sidewalk coverage at Arco and at the San Babilés exit.
export const calvoJoinFinish = {
  asphalt: [],
  paving: [],
  islands: [],
  paint: [],
  stonePaving: [
    [[640.9, -58.85], [642.82, -58.85], [642.85, -57.85], [640.96, -57.84]],
    [[648.53, -73.31], [649.99, -74.58], [650.86, -73.31], [649.51, -72.22]],
    [[575.7, 26.9], [577.2, 27.6], [585.4, 39.7], [584.6, 41.05], [582.5, 38.1], [575.5, 29.7], [575.3, 27.55]],
  ],
} satisfies CorridorSurfaces
