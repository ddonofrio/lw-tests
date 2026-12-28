import type * as THREE from 'three'
import type { Piece } from '../car-parts.ts'
import type { PartId } from './damage.ts'
import type { Flight } from './props.ts'

// The parts that are meshes of their own. The rest are pieces of the shell.
export type Panel = 'bonnet' | 'rearBumper' | 'exhausts'

export type PartedCar = {
  group: THREE.Object3D
  skin: { poses: THREE.Matrix4[] }
  pieceOf(name: Piece): number
  // A copy of a piece as it is now, dents and scratches included, in the space of the car.
  copyPiece(name: Piece | Panel): THREE.Mesh
  // Move a panel from its place, put it back, or take it off the car.
  hang(panel: Panel, pose: THREE.Matrix4 | undefined): void
  hide(panel: Panel, hidden: boolean): void
}

type Point = readonly [number, number, number]

export type Swing = { a: number; b: number; aRate: number; bRate: number }

export type Wind = { speed: number; push: number; lateral: number; shake: number; open: number }

// m/s, m/s² along the car, m/s² to the right, 0 to 1, and 1 for what drops open on a wreck
type Row = {
  pieces?: readonly Piece[]
  panel?: Panel
  pivot(side: number): Point
  // Where the loose part tends to, in radians, and how stiff and how quiet it is.
  rest(wind: Wind, side: number): readonly [a: number, b: number]
  stiff: number
  damp: number
  loose: number
  range: readonly [number, number]
  turn(swing: Swing, side: number, out: THREE.Euler): THREE.Euler
  drags?(side: number): Point // what touches the road
  carrier?: PartId // what it is screwed to
  throw: { up: number; out: number; radius: number; flat: Flight['flat'] }
}

const mirror = (s: -1 | 1): Row => ({
  pieces: [s < 0 ? 'mirrorLeft' : 'mirrorRight'],
  carrier: s < 0 ? 'doorLeft' : 'doorRight',
  pivot: () => [s * 0.87, 0.97, -0.74],
  rest: ({ push }) => [1.5, -0.04 * push],
  stiff: 90,
  damp: 2,
  loose: 1,
  range: [0.9, 2],
  turn: ({ a, b }, _, out) => out.set(b, 0, -s * a),
  throw: { up: 2.5, out: 2.5 * s, radius: 0.1, flat: { axis: [0, 1, 0], half: 0.06 } },
})

const door = (s: -1 | 1): Row => ({
  pieces: s < 0 ? ['doorLeft', 'frameLeft', 'leftFront'] : ['doorRight', 'frameRight', 'rightFront'],
  // The wind shuts it, and a corner throws it open.
  pivot: () => [s * 0.85, 0.63, -0.7],
  rest: ({ speed, push, lateral, open }) => [Math.max(0, 0.5 + 0.55 * open - 0.012 * speed - 0.05 * push - s * 0.08 * lateral), 0],
  stiff: 22,
  damp: 1.4,
  loose: 1,
  range: [0, 1.25],
  turn: ({ a }, _, out) => out.set(0.03, s * a, -s * 0.04),
  throw: { up: 2.2, out: 3.5 * s, radius: 0.3, flat: { axis: [1, 0, 0], half: 0.05 } },
})

export const rows: Record<PartId, Row> = {
  frontBumper: {
    pieces: ['frontBumper', 'spotLeft', 'spotRight'],
    pivot: s => [-s * 0.75, 0.46, -1.9],
    rest: () => [0.15, 0.14],
    stiff: 160,
    damp: 5,
    loose: 0.5,
    range: [0.05, 0.165],
    turn: ({ a, b }, s, out) => out.set(0.12, s * b, -s * a),
    drags: s => [s * 0.85, 0.27, -1.95],
    throw: { up: 2, out: 3.6, radius: 0.2, flat: { axis: [0, 1, 0], half: 0.16 } },
  },
  rearBumper: {
    panel: 'rearBumper',
    pivot: s => [-s * 0.75, 0.46, 1.9],
    rest: ({ speed }) => [0.155, 0.3 + 0.006 * speed],
    stiff: 160,
    damp: 5,
    loose: 0.5,
    range: [0.05, 0.165],
    turn: ({ a, b }, s, out) => out.set(-0.12, -s * b, -s * a),
    drags: s => [s * 0.85, 0.27, 1.95],
    throw: { up: 2.4, out: 1.6, radius: 0.2, flat: { axis: [0, 1, 0], half: 0.16 } },
  },
  bonnet: {
    // Its catch has gone, and the wind gets under it.
    panel: 'bonnet',
    pivot: () => [0, 0.905, -1.13],
    rest: ({ speed, push }) => [Math.min(0.75, 0.07 + 0.02 * speed - 0.01 * push), 0.05],
    stiff: 60,
    damp: 2,
    loose: 1.6,
    range: [0, 1.15],
    turn: ({ a, b }, s, out) => out.set(a, 0, s * b),
    throw: { up: 7.5, out: 0.8, radius: 0.35, flat: { axis: [0, 1, 0], half: 0.03 } },
  },
  tailgate: {
    pieces: ['tailgate', 'rearWindow'],
    pivot: () => [0, 1.43, 1.3],
    rest: ({ speed, push, open }) => [0.12 + 0.85 * open + 0.012 * speed + 0.04 * push, 0.03],
    stiff: 45,
    damp: 1.6,
    loose: 1.3,
    range: [0, 1.2],
    turn: ({ a, b }, s, out) => out.set(-a, 0, s * b),
    throw: { up: 4.5, out: 0.8, radius: 0.3, flat: { axis: [0, 0.685, 0.728], half: 0.04 } },
  },
  spoiler: {
    pieces: ['spoiler'],
    carrier: 'tailgate',
    pivot: s => [-s * 0.55, 0.95, 1.83],
    rest: ({ speed }) => [0.3, 0.25 + 0.01 * speed],
    stiff: 120,
    damp: 3,
    loose: 0.8,
    range: [0.1, 0.42],
    turn: ({ a, b }, s, out) => out.set(0, -s * b, -s * a),
    throw: { up: 4, out: 1.5, radius: 0.2, flat: { axis: [0, 1, 0], half: 0.18 } },
  },
  doorLeft: door(-1),
  doorRight: door(1),
  mirrorLeft: mirror(-1),
  mirrorRight: mirror(1),
  grille: {
    pieces: ['grille'],
    pivot: s => [-s * 0.33, 0.8, -1.98],
    rest: () => [0.55, -0.12],
    stiff: 90,
    damp: 2.5,
    loose: 1,
    range: [0.3, 0.9],
    turn: ({ a, b }, s, out) => out.set(b, 0, -s * a),
    throw: { up: 3, out: 2.4, radius: 0.12, flat: { axis: [0, 0, 1], half: 0.04 } },
  },
  plate: {
    pieces: ['plate'],
    pivot: s => [-s * 0.19, 0.745, 1.99],
    rest: ({ lateral }) => [1.35 + 0.03 * lateral, 0],
    stiff: 50,
    damp: 1.2,
    loose: 1.6,
    range: [0.5, 2.2],
    turn: ({ a }, s, out) => out.set(-0.1, 0, -s * a),
    throw: { up: 2.5, out: 1.5, radius: 0.1, flat: { axis: [0, 0, 1], half: 0.015 } },
  },
  exhaust: {
    panel: 'exhausts',
    pivot: () => [0, 0.205, 1.72],
    rest: () => [0.42, 0.05],
    stiff: 120,
    damp: 4,
    loose: 0.6,
    range: [0.2, 0.45],
    turn: ({ a, b }, s, out) => out.set(a, -s * b, 0),
    drags: s => [s * 0.42, 0.16, 2.12],
    throw: { up: 1.6, out: 1, radius: 0.12, flat: { axis: [0, 1, 0], half: 0.07 } },
  },
}
