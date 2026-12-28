import './pamela-hair.ts'
import './pamela-limbs.ts'
import type { Figure } from './figure.ts'
import { palette, joints, lofts, pieces } from './pamela-model.ts'
import type { Garment } from './cloth.ts'
import type { Pose } from './pose.ts'

export const pamela: Figure = {
  name: 'Pamela',
  height: 2.11,
  drawnHeight: 1.686,
  detail: 2,
  tone: 1,
  palette,
  joints,
  lofts,
  pieces,
  scales: { head: 1.07 },
  faces: { smile: ['smile', 'open'], laugh: ['laugh', 'open'], blink: ['smile', 'blink'], laughBlink: ['laugh', 'blink'] },
  soles: ['L', 'R'].flatMap(side =>
    [
      [0, -0.062],
      [0, 0.174],
      [0.044, 0.03],
      [-0.044, 0.03],
    ].map(([dx, z]) => ({ joint: `foot${side}`, at: [(side === 'L' ? 0.085 : -0.085) + dx, 0, z] as const })),
  ),
  pelvis: 'hips',
  legs: ['L', 'R'].map(side => ({ thigh: `thigh${side}`, shin: `shin${side}`, foot: `foot${side}` })),
  tail: ['tail0', 'tail1', 'tail2', 'tail3'],
  tailTip: [-0.112, 1.4, -0.15],
}

// Her own jacket, the flag of the race. Its size is for the height she is drawn at.
export const jacket: Garment = {
  size: [0.5, 0.56],
  grid: [9, 9],
  grip: [3, 4, 5],
  sleeve: { width: 0.13, length: 0.48, rows: 7 },
  colors: { outside: 0xc4327a, inside: 0xbf9f30, trim: 0xb9b4ad },
  tone: 1,
}

export const poses = {
  // The jacket hangs by her side.
  idle: {
    // Her weight is on her right leg, so that hip is the higher one and the pelvis sits over that foot.
    sway: [-0.04, -0.012, 0],
    turns: {
      hips: [0, 0, -4],
      spine: [1, 0, 5],
      chest: [-3, 0, 1],
      neck: [2, 0, 0],
      head: [-1, 0, -2],
      thighL: [-9, 9, 6],
      shinL: [13, 0, 0],
      footL: [-4, 8, -4],
      thighR: [0, -5, -4],
      footR: [0, -5, 1],
      upperArmL: [-4, 0, 17],
      foreArmL: [-14, 0, 0],
      fingersL: [0, 0, -75],
      upperArmR: [6, 0, -13],
      foreArmR: [-20, 0, 0],
      fingersR: [0, 0, 22],
    },
  },
  // The same with her weight on the other leg.
  idleOther: {
    sway: [0.04, -0.012, 0],
    turns: {
      hips: [0, 0, 4],
      spine: [1, 0, -5],
      chest: [-3, 0, -1],
      neck: [2, 0, 0],
      head: [-1, 0, 2],
      thighR: [-9, -9, -6],
      shinR: [13, 0, 0],
      footR: [-4, -8, 4],
      thighL: [0, 5, 4],
      footL: [0, 5, -1],
      upperArmL: [-2, 0, 19],
      foreArmL: [-10, 0, 0],
      fingersL: [0, 0, -75],
      upperArmR: [2, 0, -12],
      foreArmR: [-26, 0, 0],
      fingersR: [0, 0, 22],
    },
  },
  // Up on her toes with the jacket high.
  raised: {
    turns: {
      hips: [0, 0, -2],
      spine: [-3, 0, 3],
      chest: [-5, 0, 4],
      neck: [-2, 0, 0],
      head: [-5, 0, -4],
      shoulderL: [0, 0, 20],
      upperArmL: [-6, 0, 142],
      foreArmL: [-12, 0, 0],
      fingersL: [0, 0, -75],
      upperArmR: [4, 0, -38],
      foreArmR: [-38, 0, 0],
      fingersR: [0, 0, 16],
      thighL: [-3, 5, 5],
      thighR: [2, -5, -5],
      footL: [24, 6, 0],
      footR: [22, -6, 0],
    },
  },
  // Stretched and still: get ready.
  ready: {
    turns: {
      spine: [-4, 0, 2],
      chest: [-8, 0, 3],
      head: [0, 0, -3],
      shoulderL: [0, 0, 22],
      upperArmL: [8, 0, 152],
      fingersL: [0, 0, -75],
      upperArmR: [14, 0, -24],
      foreArmR: [-30, 0, 0],
      fingersR: [0, 0, 30],
      thighL: [0, 4, 4],
      thighR: [0, -4, -4],
      footL: [30, 4, 0],
      footR: [30, -4, 0],
    },
  },
  // The jacket is down: go.
  drop: {
    turns: {
      hips: [6, 0, 0],
      spine: [10, 0, -3],
      chest: [16, 0, -7],
      neck: [-8, 0, 0],
      head: [-16, 0, 0],
      upperArmL: [-26, 0, 22],
      foreArmL: [-10, 0, 0],
      fingersL: [0, 0, -75],
      upperArmR: [30, 0, -42],
      foreArmR: [-24, 0, 0],
      fingersR: [0, 0, 16],
      thighL: [-24, 5, 7],
      shinL: [39, 0, 0],
      footL: [-21, 4, -6],
      thighR: [-20, -5, -7],
      shinR: [36, 0, 0],
      footR: [-22, -4, 6],
    },
  },
  // Both arms up, for the jump after the start.
  cheer: {
    turns: {
      spine: [-4, 0, 0],
      chest: [-8, 0, 0],
      head: [-6, 0, 0],
      shoulderL: [0, 0, 16],
      upperArmL: [-8, 0, 138],
      foreArmL: [-20, 0, 0],
      fingersL: [0, 0, -75],
      shoulderR: [0, 0, -16],
      upperArmR: [-8, 0, -140],
      foreArmR: [-30, 0, 0],
      fingersR: [0, 0, 80],
      thighL: [-12, 5, 6],
      shinL: [24, 0, 0],
      footL: [20, 0, 0],
      thighR: [4, -5, -6],
      shinR: [40, 0, 0],
      footR: [24, 0, 0],
    },
  },
  // Walking. The legs follow the feet, which whoever walks her places.
  walk: {
    turns: {
      spine: [3, 0, 0],
      chest: [2, 0, 0],
      head: [-3, 0, 0],
      thighL: [0, 5, 0],
      thighR: [0, -5, 0],
      upperArmL: [2, 0, 11],
      foreArmL: [-12, 0, 0],
      fingersL: [0, 0, -75],
      upperArmR: [4, 0, -9],
      foreArmR: [-22, 0, 0],
      fingersR: [0, 0, 22],
    },
  },
  // Greets the car as it arrives, with her free hand.
  greet: {
    sway: [-0.04, -0.012, 0],
    turns: {
      hips: [0, 0, -4],
      spine: [0, 0, 5],
      chest: [-4, 0, 3],
      head: [-2, 0, -4],
      thighL: [-9, 9, 6],
      shinL: [13, 0, 0],
      footL: [-4, 8, -4],
      thighR: [0, -5, -4],
      footR: [0, -5, 1],
      upperArmL: [-4, 0, 17],
      foreArmL: [-14, 0, 0],
      fingersL: [0, 0, -75],
      shoulderR: [0, 0, -10],
      upperArmR: [-10, 0, -118],
      foreArmR: [-20, 0, -40],
      fingersR: [0, 0, 8],
    },
  },
} satisfies Record<string, Pose>
