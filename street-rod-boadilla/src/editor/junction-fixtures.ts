import * as THREE from 'three'
import type { Elevation } from './corridor-profile.ts'
import { type Fixture, type FixtureAnimation, besideAsphalt, RoundaboutFurnitureSession } from './corridor-furniture.ts'
import type { Point } from './roads.ts'
import type { CorridorSurfaces } from './corridor-surfaces.ts'

export function flagGeometry() {
  const colors = [new THREE.Color(0xad2333), new THREE.Color(0xe9b933)]
  const positions: number[] = []
  const tints: number[] = []
  const bands = [0, 0.74, 2.22, 2.96]
  const clothWidth = 4.65
  const hoist = 0.07
  const edge = (u: number, v: number) => [
    clothWidth * u + hoist,
    17.88 - v - 0.71 * u + 0.22 * Math.sin(u * 7.7),
    -0.61 * u + Math.sin(u * 9.93) * u * 0.34 + 0.084 * Math.sin(v * 1.6) * u,
  ]
  for (let i = 0; i < bands.length - 1; i++) {
    addFlowers(colors, positions, tints, bands, edge, i)
  }
  const cloth = new THREE.BufferGeometry()
  const vertices = new THREE.Float32BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage)
  cloth.setAttribute('position', vertices)
  cloth.setAttribute('color', new THREE.Float32BufferAttribute(tints, 3))
  cloth.computeVertexNormals()
  cloth.computeBoundingSphere()
  return { positions, clothWidth, hoist, cloth, vertices }
}

export function createFixtures(ground: Elevation, fixtures: Fixture[] | undefined) {
  const group = new THREE.Group()
  const steel = new THREE.MeshLambertMaterial({ color: 0x87908d })
  const attach = attachment(group)
  // A model of its own for something that a car can knock about, with its foot at the origin.
  const stand = (
    kind: Fixture['kind'],
    [x, z]: Point,
    radius: number,
    height: number,
    parts: [mesh: THREE.Mesh, y: number, part?: string][],
  ) => {
    const model = new THREE.Group()
    model.name = kind
    model.position.set(x, ground(x, z), z)
    for (const [mesh, y, part] of parts) {
      model.add(attach(mesh, mesh.position.x, y, mesh.position.z))
      mesh.userData.part = part
    }
    group.add(model)
    fixtures?.push({ kind, point: [x, z], radius, height, model })
  }
  return { group, steel, attach, stand }
}

export function waveFlag(
  animations: FixtureAnimation[] | undefined,
  positions: number[],
  clothWidth: number,
  hoist: number,
  cloth: THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>,
  vertices: THREE.Float32BufferAttribute,
) {
  animations?.push(seconds => {
    const gust = 0.43 + 0.19 * Math.sin(seconds * 1.35)
    for (let i = 0; i < positions.length; i += 3) {
      const u = (positions[i] - hoist) / clothWidth
      const phase = 10 * u - 5.2 * seconds + (17.88 - positions[i + 1]) * 0.3
      const height = positions[i + 1] + 0.19 * u * Math.sin(0.8 * phase + 0.3)
      const depth = positions[i + 2] + u * (0.55 + 0.45 * u) * (gust * Math.sin(phase) + 0.18 * Math.sin(2 * phase - 2 * u))
      vertices.array[i + 1] = height
      vertices.array[i + 2] = depth
    }
    vertices.needsUpdate = true
    cloth.computeVertexNormals()
  })
}

function addFlowers(
  colors: THREE.Color[],
  positions: number[],
  tints: number[],
  bands: number[],
  edge: (u: number, v: number) => number[],
  i: number,
) {
  for (let j = 0; j < 20; j++) {
    const a = edge(j / 20, bands[i])
    const b = edge((j + 1) / 20, bands[i])
    const c = edge((j + 1) / 20, bands[i + 1])
    const d = edge(j / 20, bands[i + 1])
    for (const point of [a, d, b, d, c, b]) {
      positions.push(...point)
      tints.push(...colors[i % 2].toArray())
    }
  }
}

function attachment(group: THREE.Group<THREE.Object3DEventMap>) {
  const attach = (mesh: THREE.Mesh, x: number, y: number, z: number) => {
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }
  return attach
}

export function addSigns(
  surfaces: CorridorSurfaces,
  steel: THREE.MeshLambertMaterial,
  stand: (
    kind: Fixture['kind'],
    [x, z]: Point,
    radius: number,
    height: number,
    parts: [mesh: THREE.Mesh, y: number, part?: string][],
  ) => void,
) {
  const designs = new Map<'crossing' | 'yield', THREE.MeshLambertMaterial>()
  for (const {
    point,
    facing: [dx, dz],
    kind,
  } of surfaces.signs ?? []) {
    let material = designs.get(kind)
    if (!material) {
      material = createSign(designs, kind, material)
    }
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.58), material)
    face.position.set(0.035 * dx, 0, 0.035 * dz)
    face.rotation.y = Math.atan2(dx, dz)
    stand('sign', besideAsphalt(surfaces, point), 0.035, 2.6, [
      [new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.035, 2.27, 8), steel), 1.135],
      [face, 2.32, 'plate'],
    ])
  }
}

export function addLights(
  surfaces: CorridorSurfaces,
  stand: (
    kind: Fixture['kind'],
    [x, z]: Point,
    radius: number,
    height: number,
    parts: [mesh: THREE.Mesh, y: number, part?: string][],
  ) => void,
) {
  if (surfaces.streetLights?.length) {
    const iron = new THREE.MeshLambertMaterial({ color: 0x4a4b41 })
    const glass = new THREE.MeshLambertMaterial({ color: 0xe7dcb7 })
    const stem = new THREE.CylinderGeometry(0.056, 0.098, 3.8, 8)
    const foot = new THREE.CylinderGeometry(0.11, 0.16, 0.43, 8)
    const lantern = new THREE.CylinderGeometry(0.19, 0.134, 0.35, 4)
    const cover = new THREE.CylinderGeometry(0.043, 0.193, 0.18, 4)
    const collar = new THREE.CylinderGeometry(0.157, 0.08, 0.11, 4)
    for (const point of surfaces.streetLights)
      stand('lamppost', point, 0.13, 4.3, [
        [new THREE.Mesh(stem, iron), 1.89],
        [new THREE.Mesh(foot, iron), 0.18],
        [new THREE.Mesh(collar, iron), 3.745, 'head'],
        [new THREE.Mesh(lantern, glass), 3.961, 'glass'],
        [new THREE.Mesh(cover, iron), 4.226, 'head'],
      ])
  }
}

function createSign(
  designs: Map<'crossing' | 'yield', THREE.MeshLambertMaterial>,
  kind: 'crossing' | 'yield',
  material: THREE.MeshLambertMaterial | undefined,
) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 96
  const ctx = canvas.getContext('2d')!
  const triangle = (a: [number, number], b: [number, number], c: [number, number], color: string) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(...a)
    ctx.lineTo(...b)
    ctx.lineTo(...c)
    ctx.fill()
  }
  if (kind === 'yield') {
    triangle([4, 12], [92, 12], [48, 89], '#a92c36')
    triangle([18, 21], [78, 21], [48, 73], '#f4eee0')
  } else {
    ctx.fillStyle = '#e9e9df'
    ctx.fillRect(1, 1, 94, 94)
    ctx.fillStyle = '#224e81'
    ctx.fillRect(5, 5, 86, 86)
    triangle([11, 77], [85, 77], [48, 16], '#f4eee0')
    ctx.fillStyle = ctx.strokeStyle = '#333b3d'
    ctx.fillRect(27, 69, 42, 3)
    ctx.beginPath()
    ctx.arc(49, 39, 4, 0, Math.PI * 2)
    ctx.fill()
    ctx.lineWidth = 3.8
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(46, 48)
    ctx.lineTo(41, 58)
    ctx.lineTo(35, 67)
    ctx.moveTo(41, 58)
    ctx.lineTo(51, 65)
    ctx.moveTo(38, 51)
    ctx.lineTo(46, 48)
    ctx.lineTo(55, 55)
    ctx.stroke()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  material = new THREE.MeshLambertMaterial({ map: texture, alphaTest: 0.5, side: THREE.DoubleSide })
  designs.set(kind, material)
  return material
}

export function addBeds(surfaces: CorridorSurfaces, ground: Elevation, group: THREE.Group<THREE.Object3DEventMap>) {
  if (surfaces.flowerBeds?.length) {
    const clusterCounts = surfaces.flowerBeds.map(({ radii: [rx, rz] }) => Math.max(7, Math.ceil(15 * Math.PI * rx * rz)))
    const plants = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1),
      new THREE.MeshLambertMaterial(),
      clusterCounts.reduce((total, count) => total + count, 0),
    )
    plants.name = 'Street flower beds'
    plants.receiveShadow = true
    const transform = new THREE.Object3D()
    const colors = [0x597044, 0x8b2f3b, 0xc13e46, 0xd35458, 0xb22a3a].map(color => new THREE.Color(color))
    let index = 0
    for (const [
      bed,
      {
        point: [x, z],
        radii: [rx, rz],
      },
    ] of surfaces.flowerBeds.entries()) {
      const count = clusterCounts[bed]
      const canopy = Math.min(0.25, 0.08 + 0.32 * Math.min(rx, rz))
      for (let i = 0; i < count; i++) {
        const angle = i * 2.39996 + bed
        const radius = Math.sqrt((i + 0.5) / count)
        const px = x + Math.cos(angle) * radius * rx
        const pz = z + Math.sin(angle) * radius * rz
        const size = canopy * (1 - 0.25 * radius)
        transform.position.set(px, ground(px, pz) + 0.54 * size, pz)
        transform.rotation.y = angle
        transform.scale.set(size, size * 0.5, size * 0.86)
        transform.updateMatrix()
        plants.setMatrixAt(index, transform.matrix)
        plants.setColorAt(index, colors[(i + bed) % colors.length])
        index++
      }
    }
    group.add(plants)
  }
}

export function createRoundaboutFurniture(...args: ConstructorParameters<typeof RoundaboutFurnitureSession>) {
  return new RoundaboutFurnitureSession(...args).api()
}
