import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Elevation } from './corridor-profile.ts'

// Center of the gravel apron at the northern Majadahonda roundabout.
const centerX = 302.3
const centerZ = -412
const basinRadius = 2.46
const poolHeight = 0.69
const tierWaterHeight = 1.66
const panels = 32
const turn = Math.PI * 2

type Course = [radius: number, height: number, faceColor?: number]

function tint(geometry: THREE.BufferGeometry, color: number) {
  const colors = new Float32Array(geometry.getAttribute('position').count * 3)
  const rgb = new THREE.Color(color)
  for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i)
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geometry
}

function surface(profile: Course[], segments: number, stone = false, foot?: Elevation) {
  const positions: number[] = []
  const colors: number[] = []
  const color = new THREE.Color()
  function point(index: number, angle: number) {
    const [radius, height] = profile[index]
    const x = radius * Math.cos(angle),
      z = radius * Math.sin(angle)
    return [x, index === 0 && foot ? foot(x, z) : height, z]
  }
  for (let i = 0; i < segments; i++) {
    const start = (i * turn) / segments
    const end = ((i + 1) * turn) / segments
    const shade = stone ? 1 + 0.055 * Math.sin(i * 9.3) + 0.025 * Math.cos(i * 3.1) : 1
    for (let j = 0; j < profile.length - 1; j++) {
      const a = point(j, start),
        b = point(j + 1, start)
      const c = point(j, end),
        d = point(j + 1, end)
      const strip = [a, b, c, c, b, d]
      color.setHex(profile[j][2]!).multiplyScalar(shade)
      for (const vertex of strip) {
        positions.push(...vertex)
        colors.push(color.r, color.g, color.b)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

function batch(parts: THREE.BufferGeometry[], material: THREE.Material, name: string) {
  // Keep attributes identical across the turned profiles, stream tubes and ripples.
  for (const part of parts) part.deleteAttribute('uv')
  const mesh = new THREE.Mesh(mergeGeometries(parts)!, material)
  mesh.name = name
  for (const part of parts) part.dispose()
  return mesh
}

export function createRoundaboutFountain(ground: Elevation) {
  const group = new THREE.Group()
  group.name = 'Northern roundabout fountain'
  let grade = ground(centerX, centerZ)
  for (let i = 0; i < panels; i++) {
    const angle = (i * turn) / panels
    grade = Math.max(grade, ground(centerX + basinRadius * Math.cos(angle), centerZ + basinRadius * Math.sin(angle)))
  }
  group.position.set(centerX, grade, centerZ)
  const foot: Elevation = (x, z) => ground(centerX + x, centerZ + z) - grade - 0.08

  const basin = surface(
    [
      [basinRadius, 0, 0x9d8569],
      [basinRadius, 0.12, 0xc3a582],
      [2.38, 0.17, 0xe1c7a2],
      [2.29, 0.17, 0xb79877],
      [2.29, 0.23, 0xb69a7e],
      [2.34, 0.29, 0xc6ad8e],
      [2.36, 0.64, 0x9d8169],
      [2.43, 0.67, 0xc9a987],
      [2.43, 0.76, 0xe4cbae],
      [2.38, 0.81, 0xe5ccac],
      [2.22, 0.81, 0xd2b393],
      [2.17, 0.76, 0xa38c74],
      [2.17, 0.62],
    ],
    panels,
    true,
    foot,
  )
  return buildPedestal(group, basin)
}

function buildPedestal(
  group: THREE.Group<THREE.Object3DEventMap>,
  basin: THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>,
) {
  const pedestal = surface(
    [
      [0.66, 0.65, 0xa78a6d],
      [0.66, 0.76, 0xdac09c],
      [0.54, 0.82, 0xb3977a],
      [0.5, 0.91, 0xc3a484],
      [0.37, 0.99, 0xc9aa8b],
      [0.29, 1.36, 0xb49678],
      [0.34, 1.44, 0xcba983],
      [0.49, 1.49, 0xd5b794],
      [0.68, 1.61, 0xa98a6d],
      [0.71, 1.68, 0xe1c8a2],
      [0.67, 1.73, 0xceb08e],
      [0.6, 1.73, 0xa58a70],
      [0.58, 1.62],
    ],
    20,
    true,
  )
  const finial = surface(
    [
      [0.25, 1.6, 0xae8d69],
      [0.25, 1.72, 0xcbb18f],
      [0.19, 1.77, 0xdebc92],
      [0.19, 1.9, 0xc09f7a],
      [0.12, 1.98, 0xd1b28c],
      [0.06, 2.02, 0x796b58],
      [0, 2.02],
    ],
    12,
    true,
  )
  const stonework = batch([basin, pedestal, finial], new THREE.MeshLambertMaterial({ vertexColors: true }), 'Fountain stonework')
  stonework.castShadow = stonework.receiveShadow = true
  group.add(stonework)

  return animateFountain(group)
}

function animateFountain(group: THREE.Group<THREE.Object3DEventMap>) {
  const streams = addWater(group)

  const spray = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({ color: 0xd6f4e8 }),
    streams.length * 4,
  )
  spray.name = 'Fountain spray'
  spray.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  // Use the complete jet envelope rather than the initial droplet positions for culling.
  spray.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.7, 0), 2.1)
  group.add(spray)
  const position = new THREE.Vector3()
  const tangent = new THREE.Vector3()
  const matrix = new THREE.Matrix4()
  const rotation = new THREE.Quaternion()
  const scale = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)
  function update(seconds: number, cameraX: number, cameraZ: number) {
    if (Math.hypot(cameraX - centerX, cameraZ - centerZ) > 125) return
    for (const [index, arc] of streams.entries()) {
      for (let i = 0; i < 4; i++) {
        const t = 0.06 + 0.88 * ((seconds * (0.67 + index * 0.035) + i / 4 + index * 0.17) % 1)
        arc.getPoint(t, position)
        rotation.setFromUnitVectors(up, arc.getTangent(t, tangent))
        const width = index < 5 ? 0.044 : 0.029
        scale.set(width, width * (1.5 + t), width)
        spray.setMatrixAt(index * 4 + i, matrix.compose(position, rotation, scale))
      }
    }
    spray.instanceMatrix.needsUpdate = true
  }
  update(0, centerX, centerZ)
  return { group, update }
}

function addWater(group: THREE.Group<THREE.Object3DEventMap>) {
  const waterParts = [
    surface(
      [
        [2.18, poolHeight, 0x286d70],
        [2.1, poolHeight, 0x4c9f99],
        [1.91, poolHeight, 0x3d9696],
        [1.48, poolHeight, 0x398889],
        [0, poolHeight],
      ],
      panels,
    ),
    surface(
      [
        [0.61, tierWaterHeight, 0x51aaa5],
        [0.49, tierWaterHeight, 0x3d8d8c],
        [0, tierWaterHeight],
      ],
      20,
    ),
  ]

  const streams: THREE.QuadraticBezierCurve3[] = []
  function stream(angle: number, start: number, end: number, reach: number, crest: number, width: number) {
    const dx = Math.cos(angle),
      dz = Math.sin(angle)
    const arc = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(dx * 0.05, start, dz * 0.05),
      new THREE.Vector3(dx * reach * 0.36, crest, dz * reach * 0.36),
      new THREE.Vector3(dx * reach, end, dz * reach),
    )
    streams.push(arc)
    waterParts.push(tint(new THREE.TubeGeometry(arc, 10, width, 5).toNonIndexed(), 0x81c9c5))
    const ripple = new THREE.RingGeometry(width * 3, width * 4.5, 12, 1, angle, turn * 0.79)
    ripple.rotateX(-Math.PI / 2).translate(dx * reach, end + 0.004, dz * reach)
    waterParts.push(tint(ripple.toNonIndexed(), 0x7ec9ba))
  }
  for (let i = 0; i < 5; i++) stream(0.34 + (i * turn) / 5, 2, poolHeight, 1.72, 2.64, 0.035)
  for (let i = 0; i < 3; i++) stream(0.79 + (i * turn) / 3, 2.02, tierWaterHeight, 0.47, 3.05 - i * 0.19, 0.024)
  group.add(batch(waterParts, new THREE.MeshBasicMaterial({ vertexColors: true }), 'Fountain water'))
  return streams
}
