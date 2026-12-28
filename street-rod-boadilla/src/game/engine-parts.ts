import * as THREE from 'three'
import { assembly } from '../rally-car.ts'

const alloy = 0xc3c6d2,
  iron = 0x7d818f,
  dark = 0x2a2c36,
  brass = 0xffa634,
  red = 0xb8322a,
  paper = 0xf0d9a0,
  zinc = 0xa39a86

// Low-poly parts, a little larger than life so that they read from the chase camera.
// Each one is modelled in the pose in which it lies on the road.
const builders = {
  piston() {
    const { box, disc, finish } = assembly()
    disc(alloy, [0, 0, 0], 0.11, 0.19, 'y', 12)
    for (const y of [0.045, 0.07]) disc(dark, [0, y, 0], 0.113, 0.011, 'y', 12)
    disc(0x5b5e6b, [0, 0.097, 0], 0.098, 0.006, 'y', 12)
    // The skirt is cut away around the wrist pin.
    for (const s of [-1, 1]) box(iron, [0.098 * s, -0.04, 0], [0.03, 0.09, 0.1])
    disc(dark, [0, -0.035, 0], 0.032, 0.236, 'x', 8)
    return finish()
  },
  rod() {
    const { box, ring, finish } = assembly()
    ring(iron, [0, 0, 0.17], 0.085, 0.032)
    ring(iron, [0, 0, -0.19], 0.052, 0.024)
    box(iron, [0, 0, -0.03], [0.055, 0.04, 0.27])
    box(alloy, [0, 0, -0.03], [0.028, 0.052, 0.24])
    // Cap of the big end with its two bolts.
    for (const s of [-1, 1]) box(alloy, [0.112 * s, 0, 0.18], [0.036, 0.06, 0.1])
    return finish()
  },
  carburettor() {
    const { box, disc, finish } = assembly()
    box(iron, [0, -0.13, 0], [0.34, 0.03, 0.24])
    box(zinc, [0, -0.02, 0], [0.24, 0.2, 0.18], 0.02)
    box(zinc, [0, -0.03, 0.14], [0.17, 0.13, 0.12], 0.02)
    for (const s of [-1, 1]) {
      disc(alloy, [0.062 * s, 0.11, 0], 0.056, 0.08, 'y', 10)
      disc(0x08080a, [0.062 * s, 0.152, 0], 0.043, 0.006, 'y', 10)
    }
    disc(brass, [0.15, -0.02, 0.14], 0.022, 0.14, 'x', 6)
    disc(brass, [0, -0.03, 0.205], 0.03, 0.02, 'z', 6)
    box(dark, [-0.145, 0.02, 0], [0.02, 0.16, 0.04], 0, 0.5)
    return finish()
  },
  airFilter() {
    const { box, disc, finish } = assembly()
    disc(alloy, [0, -0.06, 0], 0.27, 0.025, 'y', 16)
    disc(paper, [0, 0, 0], 0.235, 0.1, 'y', 16)
    // Pleats of the paper element.
    for (let i = 0; i < 16; i++) {
      const a = ((i + 0.5) * Math.PI) / 8
      disc(zinc, [0.232 * Math.cos(a), 0, 0.232 * Math.sin(a)], 0.014, 0.1, 'y', 4)
    }
    disc(red, [0, 0.06, 0], 0.27, 0.025, 'y', 16)
    disc(alloy, [0, 0.08, 0], 0.05, 0.02, 'y', 8)
    box(brass, [0, 0.1, 0], [0.09, 0.035, 0.02])
    return finish()
  },
  rockerCover() {
    const { box, disc, finish } = assembly()
    box(dark, [0, -0.05, 0], [0.56, 0.025, 0.24])
    box(red, [0, 0.01, 0], [0.52, 0.1, 0.2], 0.03)
    for (const z of [-0.05, 0, 0.05]) box(alloy, [-0.05, 0.062, z], [0.34, 0.012, 0.016])
    disc(dark, [0.19, 0.075, 0], 0.04, 0.035, 'y', 8)
    return finish()
  },
  camshaft() {
    const { disc, finish } = assembly()
    disc(iron, [0, 0, 0], 0.024, 0.6, 'x', 8)
    for (let i = 0; i < 8; i++) {
      // Every lobe points somewhere else.
      const a = i * 2.4
      disc(alloy, [-0.24 + 0.066 * i, 0.02 * Math.cos(a), 0.02 * Math.sin(a)], 0.042, 0.028, 'x', 8)
    }
    disc(dark, [0.31, 0, 0], 0.085, 0.025, 'x', 10)
    return finish()
  },
  valve() {
    const { disc, finish } = assembly()
    disc(alloy, [0, 0, 0], 0.012, 0.26, 'x', 6)
    disc(iron, [-0.13, 0, 0], 0.055, 0.016, 'x', 10)
    disc(iron, [-0.115, 0, 0], 0.034, 0.02, 'x', 10)
    return finish()
  },
  sparkPlug() {
    const { box, disc, finish } = assembly()
    disc(0xf4f1ea, [0.05, 0, 0], 0.022, 0.1, 'x', 8)
    disc(alloy, [-0.015, 0, 0], 0.038, 0.04, 'x', 6)
    disc(iron, [-0.06, 0, 0], 0.021, 0.06, 'x', 8)
    disc(brass, [0.11, 0, 0], 0.012, 0.03, 'x', 6)
    box(iron, [-0.1, 0.012, 0], [0.02, 0.012, 0.012])
    return finish()
  },
}

export type EnginePart = keyof typeof builders

export function enginePartShapes(): [EnginePart, THREE.BufferGeometry][] {
  return (Object.keys(builders) as EnginePart[]).map(name => {
    const { geometry, material } = builders[name]()
    material.dispose()
    return [name, geometry]
  })
}

// What a four-cylinder engine can lose, with the parts that everybody recognises first.
export const looseParts: readonly EnginePart[] = [
  'airFilter',
  'carburettor',
  'piston',
  'rod',
  'piston',
  'rod',
  'rockerCover',
  'piston',
  'rod',
  'camshaft',
  'piston',
  'rod',
  'sparkPlug',
  'valve',
  'valve',
  'sparkPlug',
  'valve',
  'valve',
  'sparkPlug',
  'valve',
  'valve',
  'sparkPlug',
  'valve',
  'valve',
]

// What sits on top of the engine, right under the bonnet.
export const topParts: readonly EnginePart[] = [
  'airFilter',
  'carburettor',
  'rockerCover',
  'sparkPlug',
  'valve',
  'valve',
  'sparkPlug',
  'valve',
  'valve',
  'sparkPlug',
  'valve',
  'valve',
  'sparkPlug',
  'valve',
  'valve',
]

// All of it, with a few more valves as shrapnel.
export const blastParts: readonly EnginePart[] = [...looseParts, 'valve', 'valve', 'valve', 'valve', 'valve', 'valve']

// What a blast can still throw once the top of the engine has gone.
export const lowerParts = topParts.reduce<EnginePart[]>(
  (left, part) => {
    left.splice(left.indexOf(part), 1)
    return left
  },
  [...blastParts],
)
