import * as THREE from 'three'
import { buildFigure, type Figure } from './figure.ts'
import type { Loft, Piece, Point, Ring } from './loft.ts'
import type { Pose } from './pose.ts'

const palette = {
  skin: 0xb8927d, skinShade: 0xa47d6b, lips: 0x94574f, mouth: 0x522d2c,
  eye: 0xbcb4aa, iris: 0x634831, lash: 0x221b1b,
  hair: 0x251b1c, hairLight: 0x392a28, hairShade: 0x181316,
  leather: 0x24242b, fold: 0x1e1e24, welt: 0x37363d, lining: 0x3e2328,
  zip: 0x65636a, snap: 0x98908a, sole: 0x17161b,
}
type Color = keyof typeof palette

const joints: Figure['joints'] = {
  root: { at: [0, 0, 0] },
  hips: { parent: 'root', at: [0, .93, 0] },
  spine: { parent: 'hips', at: [0, 1.06, 0] },
  chest: { parent: 'spine', at: [0, 1.22, 0] },
  neck: { parent: 'chest', at: [0, 1.41, -.008] },
  head: { parent: 'neck', at: [0, 1.46, 0] },
}
const sides = [['L', 1], ['R', -1]] as const
for (const [side, sign] of sides) {
  joints[`shoulder${side}`] = { parent: 'chest', at: [.05 * sign, 1.375, 0] }
  joints[`upperArm${side}`] = { parent: `shoulder${side}`, at: [.15 * sign, 1.35, 0] }
  joints[`foreArm${side}`] = { parent: `upperArm${side}`, at: [.15 * sign, 1.1, 0] }
  joints[`hand${side}`] = { parent: `foreArm${side}`, at: [.15 * sign, .865, 0] }
  joints[`fingers${side}`] = { parent: `hand${side}`, at: [.15 * sign, .789, 0] }
  joints[`thigh${side}`] = { parent: 'hips', at: [.085 * sign, .88, 0] }
  joints[`shin${side}`] = { parent: `thigh${side}`, at: [.085 * sign, .48, 0] }
  joints[`foot${side}`] = { parent: `shin${side}`, at: [.085 * sign, .09, 0] }
}

const lofts: Loft[] = []
const pieces: Piece[] = []
const ring = (y: number, rx: number, front: number, rest: Partial<Ring> & { x?: number; z?: number } = {}): Ring => {
  const { x = 0, z = 0, ...shape } = rest
  return { at: [x, y, z], rx, front, ...shape }
}
const box = (color: Color, bone: string, at: Point, size: Point, turn?: Point, bevel?: number) =>
  pieces.push({ color, bone, at, box: size, turn, bevel })
const plate = (color: Color, bone: string, at: Point, outline: [number, number][], turn?: Point) =>
  pieces.push({ color, bone, at, plate: outline, depth: .006, turn })

// High-waisted trousers meet a blouson hem. Both follow the hips at the overlap.
lofts.push({
  sides: 16, color: 'leather', bones: 'hips', start: 'flat',
  rings: [
    ring(.816, .143, .1, { back: .113 }), ring(.861, .175, .114, { back: .125 }),
    ring(.909, .178, .116, { back: .13 }), ring(.972, .153, .112, { back: .111 }),
    ring(1.025, .128, .101, { back: .102 }),
  ],
}, {
  sides: 16, color: 'leather', bones: 'chest', detail: 3,
  rings: [
    ring(.976, .154, .114, { back: .119, color: 'fold', bones: 'hips' }),
    ring(1.011, .139, .103, { back: .111, color: 'welt', bones: [['hips', .7], ['spine', .3]] }),
    ring(1.035, .134, .11, { back: .108, bones: 'spine' }),
    ring(1.095, .131, .117, { back: .099, bones: [['spine', .7], ['chest', .3]] }),
    ring(1.171, .146, .126, { back: .108, pair: .023 }),
    ring(1.231, .157, .129, { back: .108, pair: .034 }),
    ring(1.299, .172, .105, { back: .104, pair: .016 }),
    ring(1.343, .182, .081, { back: .083 }),
    ring(1.376, .163, .064, { back: .069 }),
    ring(1.406, .076, .049, { back: .055, color: 'fold' }),
  ],
})

// Ribbed hem, diagonal zip, zipped pockets and folded lapels.
box('zip', 'spine', [-.024, 1.087, .116], [.006, .139, .008], [-6, 0, -12])
box('zip', 'chest', [.006, 1.212, .132], [.006, .135, .008], [2, 0, -12])
box('snap', 'chest', [.021, 1.277, .132], [.011, .021, .011], [3, 0, -12], .003)
plate('lining', 'chest', [0, 1.352, .084], [[-.044, .048], [.037, .048], [.048, -.001], [.023, -.059]], [-26, 0, 0])
for (const [, sign] of sides) {
  plate('welt', 'chest', [.053 * sign, 1.338, .092], [
    [-.027 * sign, .057], [.044 * sign, .019], [.027 * sign, -.003],
    [.046 * sign, -.009], [-.024 * sign, -.063],
  ], [-23, 18 * sign, 0])
  box('snap', 'chest', [.081 * sign, 1.331, .108], [.013, .013, .007], [-26, 20 * sign, 0], .004)
  box('welt', 'spine', [.093 * sign, 1.099, .086], [.07, .017, .01], [0, 41 * sign, 23 * sign])
  box('zip', 'spine', [.093 * sign, 1.101, .091], [.064, .005, .01], [0, 41 * sign, 23 * sign])
}

lofts.push({
  sides: 10, color: 'skinShade', bones: 'neck',
  rings: [ring(1.38, .049, .043, { z: -.008 }), ring(1.439, .041, .043), ring(1.5, .045, .045, { bones: 'head' })],
}, {
  sides: 14, color: 'skin', bones: 'head', detail: 3, start: [0, 1.453, .049], end: [0, 1.686, -.011],
  rings: [
    ring(1.465, .031, .032, { z: .042, square: .27 }), ring(1.488, .05, .055, { z: .024, square: .25 }),
    ring(1.52, .064, .071, { z: .01 }), ring(1.547, .075, .081, { back: .079, z: .002 }),
    ring(1.574, .074, .079, { back: .088 }), ring(1.61, .073, .083, { back: .092 }),
    ring(1.645, .061, .073, { back: .085 }), ring(1.67, .044, .051, { back: .061 }),
  ],
}, {
  sides: 5, color: 'skin', bones: 'head', start: [0, 1.533, .082], end: [0, 1.579, .074],
  rings: [
    ring(1.538, .011, .012, { z: .084, color: 'skinShade' }),
    ring(1.546, .009, .017, { z: .084, color: 'skin' }),
    ring(1.568, .005, .008, { z: .081 }),
  ],
})
for (const [, sign] of sides) {
  const turn: Point = [0, 19 * sign, 3 * sign]
  plate('lash', 'head', [.031 * sign, 1.569, .077], [[-.02, 0], [-.01, .007], [.008, .008], [.022, .002], [.008, -.007], [-.009, -.006]], turn)
  plate('eye', 'head', [.031 * sign, 1.568, .08], [[-.016, 0], [-.008, .004], [.007, .005], [.018, .001], [.007, -.005], [-.008, -.004]], turn)
  plate('iris', 'head', [.03 * sign, 1.569, .083], [[-.006, -.003], [-.006, .003], [0, .006], [.006, .003], [.006, -.003], [0, -.006]], turn)
  box('lash', 'head', [.03 * sign, 1.569, .087], [.005, .007, .003], turn)
  box('eye', 'head', [.03 * sign - .0015, 1.572, .089], [.002, .002, .003], turn)
  plate('hair', 'head', [.035 * sign, 1.594, .081], [[-.023, -.005], [-.008, .004], [.009, .004], [.02, 0], [.008, .009], [-.01, .008]], turn)
  box('skinShade', 'head', [.073 * sign, 1.546, .002], [.022, .039, .029], turn, .007)
}
plate('lips', 'head', [0, 1.506, .082], [[-.021, .003], [-.008, .006], [0, .004], [.008, .006], [.021, .004], [.013, -.004], [0, -.008], [-.012, -.004]])
plate('mouth', 'head', [0, 1.506, .084], [[-.019, .003], [-.009, 0], [0, -.001], [.012, .001], [.019, .004], [.011, -.002], [0, -.003], [-.009, -.002]])

// A side part and a long swept lock frame the face. The back ends in a blunt bob.
lofts.push({
  sides: 14, color: 'hair', bones: 'head', start: 'flat', end: [-.01, 1.724, -.017],
  rings: [
    ring(1.457, .077, .024, { z: -.067, back: .049, color: 'hairShade' }),
    ring(1.479, .088, .029, { z: -.059, back: .059 }),
    ring(1.544, .097, .037, { z: -.051, back: .065 }),
    ring(1.603, .093, .044, { z: -.046, back: .069, color: 'hairLight' }),
    ring(1.628, .093, .109, { x: -.004, z: -.019, back: .097, color: 'hair' }),
    ring(1.671, .084, .108, { x: -.008, z: -.018, back: .099, color: 'hairLight' }),
    ring(1.709, .048, .054, { x: -.013, z: -.014, back: .056, color: 'hair' }),
  ],
}, {
  sides: 8, color: 'hair', bones: 'head', end: [.035, 1.706, .036],
  rings: [
    ring(1.435, .018, .019, { x: -.084, z: .02, color: 'hairShade' }),
    ring(1.485, .032, .035, { x: -.081, z: .014 }),
    ring(1.556, .035, .037, { x: -.08, z: .025 }),
    ring(1.614, .038, .035, { x: -.067, z: .053, color: 'hairLight' }),
    ring(1.652, .037, .032, { x: -.033, z: .069 }),
    ring(1.692, .024, .024, { x: .012, z: .059 }),
  ],
}, {
  sides: 8, color: 'hair', bones: 'head', end: [.034, 1.705, .033],
  rings: [
    ring(1.474, .017, .015, { x: .092, z: -.031 }),
    ring(1.539, .022, .019, { x: .086, z: -.024 }),
    ring(1.61, .027, .026, { x: .079, z: .003, color: 'hairLight' }),
    ring(1.658, .028, .025, { x: .061, z: .041 }),
  ],
})
box('snap', 'head', [.084, 1.533, .013], [.012, .011, .012], [0, 23, 0], .004)

for (const [side, sign] of sides) {
  const x = .15 * sign, leg = .085 * sign
  const upper = `upperArm${side}`, fore = `foreArm${side}`, hand = `hand${side}`, fingers = `fingers${side}`
  const thigh = `thigh${side}`, shin = `shin${side}`, foot = `foot${side}`
  lofts.push({
    sides: 10, color: 'leather', bones: upper, start: [x, 1.393, 0], end: 'flat',
    rings: [
      ring(1.379, .037, .044, { x, color: 'welt' }), ring(1.356, .061, .064, { x, color: 'leather' }),
      ring(1.306, .062, .065, { x }), ring(1.21, .052, .055, { x }),
      ring(1.139, .047, .05, { x, bones: [[upper, .85], [fore, .15]] }),
      ring(1.103, .045, .047, { x, bones: [[upper, .5], [fore, .5]], color: 'fold' }),
      ring(1.067, .046, .049, { x, bones: [[upper, .18], [fore, .82]], color: 'leather' }),
      ring(.997, .042, .047, { x, bones: fore }), ring(.917, .033, .038, { x, color: 'welt' }),
      ring(.876, .03, .035, { x, color: 'fold' }), ring(.866, .029, .034, { x }),
    ],
  }, {
    sides: 8, color: 'skin', bones: hand, end: [x, side === 'L' ? .748 : .707, .006],
    rings: [
      ring(.884, .018, .023, { x, bones: fore }), ring(.846, .019, .028, { x }),
      ring(.816, .018, .035, { x }), ring(.79, .017, .032, { x, bones: [[hand, .5], [fingers, .5]] }),
      ring(.761, .013, .029, { x, bones: fingers }),
    ],
  }, {
    sides: 6, color: 'skinShade', bones: hand, start: [x, .849, .02], end: [x - .014 * sign, .785, .033],
    rings: [
      ring(.84, .011, .013, { x, z: .025 }),
      ring(.815, .011, .013, { x: x - .01 * sign, z: .04 }),
      ring(.794, .008, .01, { x: x - .013 * sign, z: .041 }),
    ],
  }, {
    sides: 12, color: 'leather', bones: thigh, start: 'flat',
    rings: [
      ring(.895, .08, .104, { x: leg, back: .104, bones: 'hips' }),
      ring(.819, .092, .114, { x: leg, back: .115, bones: [['hips', .35], [thigh, .65]] }),
      ring(.726, .09, .101, { x: leg }), ring(.611, .079, .084, { x: leg }),
      ring(.541, .065, .072, { x: leg, z: .004 }),
      ring(.498, .058, .066, { x: leg, z: .008, bones: [[thigh, .7], [shin, .3]], color: 'fold' }),
      ring(.469, .056, .061, { x: leg, z: .01, bones: [[thigh, .3], [shin, .7]], color: 'leather' }),
      ring(.405, .057, .055, { x: leg, back: .067, bones: shin }),
      ring(.329, .057, .056, { x: leg, back: .065 }), ring(.244, .047, .048, { x: leg }),
    ],
  }, {
    sides: 12, color: 'leather', bones: foot, end: 'flat',
    rings: [
      ring(.032, .053, .149, { x: leg, z: .022, back: .087 }),
      ring(.053, .052, .146, { x: leg, z: .022, back: .085 }),
      ring(.076, .048, .116, { x: leg, z: .022, back: .08 }),
      ring(.114, .043, .051, { x: leg, z: .005, back: .062, color: 'fold' }),
      ring(.153, .044, .052, { x: leg, back: .054, bones: [[foot, .8], [shin, .2]], color: 'leather' }),
      ring(.209, .052, .055, { x: leg, bones: shin }), ring(.258, .057, .062, { x: leg, back: .066, color: 'welt' }),
      ring(.275, .061, .065, { x: leg, back: .072 }),
    ],
  }, {
    sides: 12, color: 'sole', bones: foot, start: 'flat', end: 'flat',
    rings: [
      ring(0, .052, .15, { x: leg, z: .023, back: .087, square: .32 }),
      ring(.032, .055, .153, { x: leg, z: .023, back: .091, square: .32 }),
      ring(.04, .054, .15, { x: leg, z: .023, back: .088 }),
    ],
  })
  box('zip', fore, [x + .023 * sign, .918, .026], [.006, .07, .006], [0, 22 * sign, 4 * sign])
  box('welt', shin, [leg + .038 * sign, .228, .047], [.033, .019, .012], [2, 36 * sign, 0])
  box('snap', shin, [leg + .048 * sign, .228, .047], [.015, .023, .01], [2, 36 * sign, 0], .004)
}

const claudia: Figure = {
  name: 'Claudia', height: 2.08, drawnHeight: 1.686, detail: 2, tone: 1,
  palette, joints, lofts, pieces, scales: { head: 1.06 }, faces: { smile: [] },
  soles: sides.flatMap(([side, sign]) => [[0, -.067], [0, .176], [.054, .025], [-.054, .025]].map(([dx, z]) => (
    { joint: `foot${side}`, at: [.085 * sign + dx, 0, z] as const }
  ))),
  pelvis: 'hips', legs: sides.map(([side]) => ({ thigh: `thigh${side}`, shin: `shin${side}`, foot: `foot${side}` })),
}

function pose(phase: number, raised: number): Pose {
  const sweep = Math.sin(phase), follow = Math.sin(phase - .65)
  return {
    sway: [-.01, -.018, 0],
    turns: {
      hips: [0, 0, -1],
      spine: [0, 3 * raised * sweep, 2 + 2 * raised * follow],
      chest: [-2 - 3 * raised, 3 * raised * follow, -2 + 2 * raised * sweep],
      head: [1 - 3 * raised, -2 - 5 * raised * follow, 1 - 3 * raised * sweep],
      footL: [0, 8, 0], footR: [0, -9, 0],
      upperArmR: [5 - 4 * raised, 0, -13 - 6 * raised], foreArmR: [-17, 0, 0],
      fingersR: [0, 0, 19],
      shoulderL: [0, 0, raised * (10 + 4 * sweep)],
      upperArmL: [-7 + 6 * raised * sweep, -8 * raised, 19 + raised * (126 + 9 * sweep)],
      foreArmL: [-17 + raised * (8 - 14 * follow), 0, raised * (2 + 7 * follow)],
      handL: [raised * 13 * Math.sin(phase - 1.1), 0, 3 + raised * 9 * follow],
      fingersL: [0, 0, -59],
    },
  }
}

// Two subdivisions per check keep the squares sharp while the ribbon bends.
const checksAcross = 4, checksAlong = 12
const columns = checksAcross * 2, rows = checksAlong * 2

function createScarf(scale: number) {
  const pixels = new Uint8Array(checksAcross * checksAlong * 4)
  for (let y = 0; y < checksAlong; y++) for (let x = 0; x < checksAcross; x++) {
    pixels.set((x + y) % 2 ? [22, 21, 23, 255] : [235, 233, 228, 255], 4 * (y * checksAcross + x))
  }
  const checks = new THREE.DataTexture(pixels, checksAcross, checksAlong)
  checks.colorSpace = THREE.SRGBColorSpace
  checks.generateMipmaps = true
  checks.minFilter = THREE.NearestMipmapLinearFilter
  checks.needsUpdate = true

  const geometry = new THREE.PlaneGeometry(1, 1, columns, rows)
  const positions = new THREE.BufferAttribute(new Float32Array((columns + 1) * (rows + 1) * 3), 3)
  const normals = new THREE.BufferAttribute(new Float32Array(positions.array.length), 3)
  geometry.setAttribute('position', positions.setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('normal', normals.setUsage(THREE.DynamicDrawUsage))
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    map: checks, side: THREE.DoubleSide, roughness: .96,
  }))
  mesh.name = 'Claudia scarf'
  mesh.frustumCulled = false

  const center = new THREE.Vector3(), tangent = new THREE.Vector3()
  const across = new THREE.Vector3(), normal = new THREE.Vector3(), vertex = new THREE.Vector3()
  const step = .61 * scale / rows
  const width = .21 * scale

  function update(grip: THREE.Vector3, phase: number, raised: number, lowering: number) {
    center.copy(grip)
    for (let row = 0; row <= rows; row++) {
      const along = row / rows
      // The crest follows the wrist with a delay that travels down the length.
      const crest = phase - 1.1 - along * 8
      const flutter = raised * Math.sin(crest)
      tangent.set(
        .13 + .89 * raised,
        -1 + raised * .83 + flutter * .32 * along,
        .14 + .46 * lowering * raised + flutter * .61 * along,
      ).normalize()
      if (row) center.addScaledVector(tangent, step)
      across.set(-tangent.y, tangent.x, .23 + .56 * flutter).projectOnPlane(tangent).normalize()
      normal.crossVectors(tangent, across)
      // The top edge is gathered tightly in her grip; the rest opens into a ribbon.
      const spread = THREE.MathUtils.lerp(.12, 1, THREE.MathUtils.smoothstep(along, 0, .26))
      for (let col = 0; col <= columns; col++) {
        const side = col / columns - .5
        const crease = width * spread * (.09 * Math.sin(col * Math.PI / 2) + .14 * flutter * side * side)
        vertex.copy(center).addScaledVector(across, width * spread * side).addScaledVector(normal, crease)
        positions.setXYZ(row * (columns + 1) + col, vertex.x, vertex.y, vertex.z)
      }
    }
    positions.needsUpdate = true
    geometry.computeVertexNormals()
  }

  return {
    mesh, update,
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      mesh.material.dispose()
      checks.dispose()
    },
  }
}

export function createClaudia() {
  const figure = buildFigure(claudia)
  figure.mesh.material.roughness = .63
  const { group } = figure
  const scarf = createScarf(figure.scale)
  group.add(scarf.mesh)
  const grip = new THREE.Vector3()

  function setPose(seconds: number, wave: number, lowering: number) {
    const drop = THREE.MathUtils.smoothstep(lowering, 0, 1)
    const raised = THREE.MathUtils.smoothstep(wave, 0, 1) * (1 - drop)
    const phase = raised > 0 ? seconds * 2 * Math.PI * 1.65 : 0
    figure.setPose(pose(phase, raised))
    figure.bones.fingersL.localToWorld(grip.set(-.007, -.005, .025))
    scarf.update(group.worldToLocal(grip), phase, raised, drop)
  }

  setPose(0, 0, 0)
  return {
    group, figure, scarf: scarf.mesh, setPose,
    dispose() {
      scarf.dispose()
      figure.dispose()
    },
  }
}
