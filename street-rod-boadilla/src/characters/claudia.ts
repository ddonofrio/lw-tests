import * as THREE from 'three'
import { sides, lofts, ring, box, palette, joints, pieces } from './claudia-model.ts'
import { type Figure, buildFigure } from './figure.ts'
import type { Pose } from './pose.ts'

for (const [side, sign] of sides) {
  const x = 0.15 * sign,
    leg = 0.085 * sign
  const upper = `upperArm${side}`,
    fore = `foreArm${side}`,
    hand = `hand${side}`,
    fingers = `fingers${side}`
  const thigh = `thigh${side}`,
    shin = `shin${side}`,
    foot = `foot${side}`
  lofts.push(
    {
      sides: 10,
      color: 'leather',
      bones: upper,
      start: [x, 1.393, 0],
      end: 'flat',
      rings: [
        ring(1.379, 0.037, 0.044, { x, color: 'welt' }),
        ring(1.356, 0.061, 0.064, { x, color: 'leather' }),
        ring(1.306, 0.062, 0.065, { x }),
        ring(1.21, 0.052, 0.055, { x }),
        ring(1.139, 0.047, 0.05, {
          x,
          bones: [
            [upper, 0.85],
            [fore, 0.15],
          ],
        }),
        ring(1.103, 0.045, 0.047, {
          x,
          bones: [
            [upper, 0.5],
            [fore, 0.5],
          ],
          color: 'fold',
        }),
        ring(1.067, 0.046, 0.049, {
          x,
          bones: [
            [upper, 0.18],
            [fore, 0.82],
          ],
          color: 'leather',
        }),
        ring(0.997, 0.042, 0.047, { x, bones: fore }),
        ring(0.917, 0.033, 0.038, { x, color: 'welt' }),
        ring(0.876, 0.03, 0.035, { x, color: 'fold' }),
        ring(0.866, 0.029, 0.034, { x }),
      ],
    },
    {
      sides: 8,
      color: 'skin',
      bones: hand,
      end: [x, side === 'L' ? 0.748 : 0.707, 0.006],
      rings: [
        ring(0.884, 0.018, 0.023, { x, bones: fore }),
        ring(0.846, 0.019, 0.028, { x }),
        ring(0.816, 0.018, 0.035, { x }),
        ring(0.79, 0.017, 0.032, {
          x,
          bones: [
            [hand, 0.5],
            [fingers, 0.5],
          ],
        }),
        ring(0.761, 0.013, 0.029, { x, bones: fingers }),
      ],
    },
    {
      sides: 6,
      color: 'skinShade',
      bones: hand,
      start: [x, 0.849, 0.02],
      end: [x - 0.014 * sign, 0.785, 0.033],
      rings: [
        ring(0.84, 0.011, 0.013, { x, z: 0.025 }),
        ring(0.815, 0.011, 0.013, { x: x - 0.01 * sign, z: 0.04 }),
        ring(0.794, 0.008, 0.01, { x: x - 0.013 * sign, z: 0.041 }),
      ],
    },
    {
      sides: 12,
      color: 'leather',
      bones: thigh,
      start: 'flat',
      rings: [
        ring(0.895, 0.08, 0.104, { x: leg, back: 0.104, bones: 'hips' }),
        ring(0.819, 0.092, 0.114, {
          x: leg,
          back: 0.115,
          bones: [
            ['hips', 0.35],
            [thigh, 0.65],
          ],
        }),
        ring(0.726, 0.09, 0.101, { x: leg }),
        ring(0.611, 0.079, 0.084, { x: leg }),
        ring(0.541, 0.065, 0.072, { x: leg, z: 0.004 }),
        ring(0.498, 0.058, 0.066, {
          x: leg,
          z: 0.008,
          bones: [
            [thigh, 0.7],
            [shin, 0.3],
          ],
          color: 'fold',
        }),
        ring(0.469, 0.056, 0.061, {
          x: leg,
          z: 0.01,
          bones: [
            [thigh, 0.3],
            [shin, 0.7],
          ],
          color: 'leather',
        }),
        ring(0.405, 0.057, 0.055, { x: leg, back: 0.067, bones: shin }),
        ring(0.329, 0.057, 0.056, { x: leg, back: 0.065 }),
        ring(0.244, 0.047, 0.048, { x: leg }),
      ],
    },
    {
      sides: 12,
      color: 'leather',
      bones: foot,
      end: 'flat',
      rings: [
        ring(0.032, 0.053, 0.149, { x: leg, z: 0.022, back: 0.087 }),
        ring(0.053, 0.052, 0.146, { x: leg, z: 0.022, back: 0.085 }),
        ring(0.076, 0.048, 0.116, { x: leg, z: 0.022, back: 0.08 }),
        ring(0.114, 0.043, 0.051, { x: leg, z: 0.005, back: 0.062, color: 'fold' }),
        ring(0.153, 0.044, 0.052, {
          x: leg,
          back: 0.054,
          bones: [
            [foot, 0.8],
            [shin, 0.2],
          ],
          color: 'leather',
        }),
        ring(0.209, 0.052, 0.055, { x: leg, bones: shin }),
        ring(0.258, 0.057, 0.062, { x: leg, back: 0.066, color: 'welt' }),
        ring(0.275, 0.061, 0.065, { x: leg, back: 0.072 }),
      ],
    },
    {
      sides: 12,
      color: 'sole',
      bones: foot,
      start: 'flat',
      end: 'flat',
      rings: [
        ring(0, 0.052, 0.15, { x: leg, z: 0.023, back: 0.087, square: 0.32 }),
        ring(0.032, 0.055, 0.153, { x: leg, z: 0.023, back: 0.091, square: 0.32 }),
        ring(0.04, 0.054, 0.15, { x: leg, z: 0.023, back: 0.088 }),
      ],
    },
  )
  box('zip', fore, [x + 0.023 * sign, 0.918, 0.026], [0.006, 0.07, 0.006], [0, 22 * sign, 4 * sign])
  box('welt', shin, [leg + 0.038 * sign, 0.228, 0.047], [0.033, 0.019, 0.012], [2, 36 * sign, 0])
  box('snap', shin, [leg + 0.048 * sign, 0.228, 0.047], [0.015, 0.023, 0.01], [2, 36 * sign, 0], 0.004)
}

const claudia: Figure = {
  name: 'Claudia',
  height: 2.08,
  drawnHeight: 1.686,
  detail: 2,
  tone: 1,
  palette,
  joints,
  lofts,
  pieces,
  scales: { head: 1.06 },
  faces: { smile: [] },
  soles: sides.flatMap(([side, sign]) =>
    [
      [0, -0.067],
      [0, 0.176],
      [0.054, 0.025],
      [-0.054, 0.025],
    ].map(([dx, z]) => ({ joint: `foot${side}`, at: [0.085 * sign + dx, 0, z] as const })),
  ),
  pelvis: 'hips',
  legs: sides.map(([side]) => ({ thigh: `thigh${side}`, shin: `shin${side}`, foot: `foot${side}` })),
}

function pose(phase: number, raised: number): Pose {
  const sweep = Math.sin(phase),
    follow = Math.sin(phase - 0.65)
  return {
    sway: [-0.01, -0.018, 0],
    turns: {
      hips: [0, 0, -1],
      spine: [0, 3 * raised * sweep, 2 + 2 * raised * follow],
      chest: [-2 - 3 * raised, 3 * raised * follow, -2 + 2 * raised * sweep],
      head: [1 - 3 * raised, -2 - 5 * raised * follow, 1 - 3 * raised * sweep],
      footL: [0, 8, 0],
      footR: [0, -9, 0],
      upperArmR: [5 - 4 * raised, 0, -13 - 6 * raised],
      foreArmR: [-17, 0, 0],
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
const checksAcross = 4,
  checksAlong = 12

const columns = checksAcross * 2,
  rows = checksAlong * 2

function createScarf(scale: number) {
  const pixels = new Uint8Array(checksAcross * checksAlong * 4)
  for (let y = 0; y < checksAlong; y++)
    for (let x = 0; x < checksAcross; x++) {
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
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      map: checks,
      side: THREE.DoubleSide,
      roughness: 0.96,
    }),
  )
  mesh.name = 'Claudia scarf'
  mesh.frustumCulled = false

  const center = new THREE.Vector3(),
    tangent = new THREE.Vector3()
  const across = new THREE.Vector3(),
    normal = new THREE.Vector3(),
    vertex = new THREE.Vector3()
  return positionScarf(scale, checks, geometry, positions, mesh, center, tangent, across, normal, vertex)
}

function positionScarf(
  scale: number,
  checks: THREE.DataTexture,
  geometry: THREE.PlaneGeometry,
  positions: THREE.BufferAttribute<THREE.BufferAttributeEventMap>,
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial, THREE.Object3DEventMap>,
  center: THREE.Vector3,
  tangent: THREE.Vector3,
  across: THREE.Vector3,
  normal: THREE.Vector3,
  vertex: THREE.Vector3,
) {
  const step = (0.61 * scale) / rows
  const width = 0.21 * scale

  function update(grip: THREE.Vector3, phase: number, raised: number, lowering: number) {
    center.copy(grip)
    for (let row = 0; row <= rows; row++) {
      const along = row / rows
      // The crest follows the wrist with a delay that travels down the length.
      const crest = phase - 1.1 - along * 8
      const flutter = raised * Math.sin(crest)
      tangent
        .set(0.13 + 0.89 * raised, -1 + raised * 0.83 + flutter * 0.32 * along, 0.14 + 0.46 * lowering * raised + flutter * 0.61 * along)
        .normalize()
      if (row) center.addScaledVector(tangent, step)
      across
        .set(-tangent.y, tangent.x, 0.23 + 0.56 * flutter)
        .projectOnPlane(tangent)
        .normalize()
      normal.crossVectors(tangent, across)
      // The top edge is gathered tightly in her grip; the rest opens into a ribbon.
      const spread = THREE.MathUtils.lerp(0.12, 1, THREE.MathUtils.smoothstep(along, 0, 0.26))
      for (let col = 0; col <= columns; col++) {
        const side = col / columns - 0.5
        const crease = width * spread * (0.09 * Math.sin((col * Math.PI) / 2) + 0.14 * flutter * side * side)
        vertex
          .copy(center)
          .addScaledVector(across, width * spread * side)
          .addScaledVector(normal, crease)
        positions.setXYZ(row * (columns + 1) + col, vertex.x, vertex.y, vertex.z)
      }
    }
    positions.needsUpdate = true
    geometry.computeVertexNormals()
  }

  return scarfControls(checks, geometry, mesh, update)
}

function scarfControls(
  checks: THREE.DataTexture,
  geometry: THREE.PlaneGeometry,
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial, THREE.Object3DEventMap>,
  update: (grip: THREE.Vector3, phase: number, raised: number, lowering: number) => void,
) {
  return {
    mesh,
    update,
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
  figure.mesh.material.roughness = 0.63
  const { group } = figure
  const scarf = createScarf(figure.scale)
  group.add(scarf.mesh)
  const grip = new THREE.Vector3()

  function setPose(seconds: number, wave: number, lowering: number) {
    const drop = THREE.MathUtils.smoothstep(lowering, 0, 1)
    const raised = THREE.MathUtils.smoothstep(wave, 0, 1) * (1 - drop)
    const phase = raised > 0 ? seconds * 2 * Math.PI * 1.65 : 0
    figure.setPose(pose(phase, raised))
    figure.bones.fingersL.localToWorld(grip.set(-0.007, -0.005, 0.025))
    scarf.update(group.worldToLocal(grip), phase, raised, drop)
  }

  setPose(0, 0, 0)
  return {
    group,
    figure,
    scarf: scarf.mesh,
    setPose,
    dispose() {
      scarf.dispose()
      figure.dispose()
    },
  }
}
