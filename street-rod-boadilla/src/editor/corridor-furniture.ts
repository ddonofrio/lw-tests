import * as THREE from 'three'
import type { Point } from './roads.ts'
import { type CorridorSurfaces, corridorSurfaceAt } from './corridor-surfaces.ts'
import { keepsFurniture } from './standing.ts'
import type { Elevation } from './corridor-profile.ts'
import { createFixtures, flagGeometry, waveFlag, addSigns, addLights, addBeds } from './junction-fixtures.ts'

export type FixtureAnimation = (seconds: number) => void

// A granite bollard that the game can knock about. The group stands at its foot, and moving it moves the whole stone.
export type Bollard = { corridor: string; point: Point; model: THREE.Group }

// The stone itself, for whoever builds something of the same shape. It is a little thinner at the top.
export const bollardSize = { radius: 0.15, height: 0.64 }

// Anything else upright that a corridor draws and a car can hit. The model stands at its foot, like that of a bollard.
// Its parts are marked in `userData.part`: the plate of a sign, the head of a lamp and the glass in it.
export type Fixture = {
  kind: 'sign' | 'lamppost' | 'tallLamp' | 'mast' | 'plinth' | 'youngTree'
  point: Point
  radius: number
  height: number
  model: THREE.Object3D
  crown?: number
}

// The corridors trace the edge of the road closely, and a few signs of the survey fall just inside it. They stand beside the road.
export function besideAsphalt(surfaces: CorridorSurfaces, [x, z]: Point): Point {
  if (corridorSurfaceAt(surfaces, x, z) !== 'asphalt') return [x, z]
  let best: Point = [x, z],
    nearest = Infinity
  for (const ring of surfaces.asphalt)
    for (const [i, [ax, az]] of ring.entries()) {
      const [bx, bz] = ring[(i + 1) % ring.length],
        dx = bx - ax,
        dz = bz - az
      const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1)
      const px = ax + t * dx,
        pz = az + t * dz,
        distance = Math.hypot(px - x, pz - z)
      if (distance >= nearest || !distance) continue
      const beyond = 1 + 0.4 / distance,
        spot: Point = [x + (px - x) * beyond, z + (pz - z) * beyond]
      if (corridorSurfaceAt(surfaces, ...spot) === 'asphalt') continue
      nearest = distance
      best = spot
    }
  return best
}

export function removeOverlappingRoadFurniture(
  model: THREE.Group,
  surfaces: CorridorSurfaces | undefined,
  roundabout: Point,
  continuations: CorridorSurfaces[] = [],
) {
  const matrix = new THREE.Matrix4()
  const color = new THREE.Color()
  model.traverse(object => {
    if (!(object instanceof THREE.InstancedMesh) || !object.instanceColor) return
    let remaining = 0
    for (let index = 0; index < object.count; index++) {
      object.getMatrixAt(index, matrix)
      object.getColorAt(index, color)
      if (!keepsFurniture({ nacedero: surfaces, roundabout, bands: continuations }, color.getHex(), matrix.elements)) continue
      if (remaining !== index) {
        object.setMatrixAt(remaining, matrix)
        object.setColorAt(remaining, color)
      }
      remaining++
    }
    if (remaining === object.count) return
    object.count = remaining
    object.instanceMatrix.needsUpdate = true
    object.instanceColor.needsUpdate = true
    object.computeBoundingSphere()
  })
}

export function createJunctionFixtures(
  surfaces: CorridorSurfaces,
  ground: Elevation,
  animations?: FixtureAnimation[],
  bollards?: Omit<Bollard, 'corridor'>[],
  fixtures?: Fixture[],
) {
  const { group, steel, attach, stand } = createFixtures(ground, fixtures)
  const flag = surfaces.flagRoundabout
  if (flag) {
    const [x, z] = flag.pole
    const y = ground(x, z)
    const base = new THREE.MeshLambertMaterial({ color: 0xb7a58a })
    const block = attach(new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.32, 1.75), base), x, y + 0.14, z)
    const pole = attach(new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.17, 18, 12), steel), x, y + 9.16, z)
    fixtures?.push(
      { kind: 'plinth', point: [x, z], radius: 0.95, height: 0.3, model: block },
      { kind: 'mast', point: [x, z], radius: 0.17, height: 18, model: pole },
    )
    const { positions, clothWidth, hoist, cloth, vertices } = flagGeometry()
    // Include the moving edge in the culling bounds.
    cloth.boundingSphere!.radius += 1
    const fabric = new THREE.Mesh(cloth, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))
    fabric.name = 'Spanish flag cloth'
    attach(fabric, x, y + 0.16, z)
    waveFlag(animations, positions, clothWidth, hoist, cloth, vertices)
  }

  addSigns(surfaces, steel, stand)
  if (surfaces.bollards?.length) {
    const granite = new THREE.MeshLambertMaterial({ color: 0xbeb3a1 })
    const shaft = new THREE.CylinderGeometry(0.112, 0.152, 0.59, 8)
    const bevel = new THREE.CylinderGeometry(0.082, 0.112, 0.07, 8)
    for (const [x, z] of surfaces.bollards) {
      const model = new THREE.Group()
      model.name = 'Bollard'
      model.position.set(x, ground(x, z), z)
      model.add(attach(new THREE.Mesh(shaft, granite), 0, 0.275, 0), attach(new THREE.Mesh(bevel, granite), 0, 0.605, 0))
      group.add(model)
      bollards?.push({ point: [x, z], model })
    }
  }
  addLights(surfaces, stand)
  addBeds(surfaces, ground, group)
  return group
}

export class RoundaboutFurnitureSession {
  group
  constructor(surfaces: CorridorSurfaces, ground: Elevation, fixtures?: Fixture[]) {
    this.group = new THREE.Group()
    this.group.name = 'Mártires island and lighting'
    const island = surfaces.asphaltHoles?.[0]
    const lights = surfaces.islandLights
    if (!island || !lights?.length) return

    const center: Point = [0, 0]
    for (const [x, z] of island) {
      center[0] += x / island.length
      center[1] += z / island.length
    }
    const stone = [0xcac1ae, 0x494945].map(color => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }))
    const steel = new THREE.MeshLambertMaterial({ color: 0x909897 })
    const glass = new THREE.MeshLambertMaterial({ color: 0xf2e5b7 })
    const reflector = new THREE.MeshLambertMaterial({ color: 0xd58d35 })
    const shrubColors = [0x495927, 0x4c6028, 0x3f582a, 0x547030].map(color => new THREE.MeshLambertMaterial({ color }))

    const stud = new THREE.SphereGeometry(0.055, 8, 5)
    for (let i = 0; i < island.length; i++) {
      const { a, geometry } = islandGeometry(ground, island, center, i)
      this.place(geometry, stone[i % stone.length], 0, 0, 0)
      if (i % 2 === 0) this.place(stud, reflector, a[0], ground(...a) + 0.038, a[1]).scale.y = 0.45
    }

    const pole = new THREE.CylinderGeometry(0.065, 0.105, 6.3, 10)
    const arms = new THREE.BoxGeometry(1.05, 0.09, 0.11)
    const heads = new THREE.BoxGeometry(0.37, 0.1, 0.23)
    const lamps = lights.map(([x, z]) => {
      const direction = new THREE.Vector2(x - center[0], z - center[1]).normalize()
      const heading = Math.atan2(-direction.y, direction.x),
        model = new THREE.Group()
      model.name = 'tallLamp'
      model.position.set(x, ground(x, z), z)
      const arm = this.place(arms, steel, direction.x * 0.4, 6.2, direction.y * 0.4),
        head = this.place(heads, glass, direction.x * 0.95, 6.15, direction.y * 0.95)
      arm.rotation.y = head.rotation.y = heading
      arm.userData.part = 'head'
      head.userData.part = 'glass'
      model.add(this.place(pole, steel, 0, 3.15, 0), arm, head)
      this.group.add(model)
      fixtures?.push({ kind: 'tallLamp', point: [x, z], radius: 0.105, height: 6.3, model })
      return model
    })

    this.mountSign(ground, fixtures, center, shrubColors, lamps)
  }

  place = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = mesh.receiveShadow = true
    this.group.add(mesh)
    return mesh
  }

  api() {
    const owner = this
    return owner.group
  }

  mountSign(
    ground: Elevation,
    fixtures: Fixture[] | undefined,
    center: Point,
    shrubColors: THREE.MeshLambertMaterial[],
    lamps: THREE.Group<THREE.Object3DEventMap>[],
  ) {
    const signMaterial = createSignTexture()
    // It hangs on the southernmost lamp.
    const carrier = lamps.reduce((south, lamp) => (lamp.position.z > south.position.z ? lamp : south))
    const sign = this.place(new THREE.CircleGeometry(0.29, 24), signMaterial, -0.08, 2.25, 0.09)
    const planting = orientSign(carrier, sign)
    for (const [index, [dx, dz, height, radius]] of planting.entries()) {
      const x = center[0] + dx
      const z = center[1] + dz
      const profile = lampProfile()
      const geometry = new THREE.LatheGeometry(
        profile.map(([r, h]) => new THREE.Vector2(r * radius, h * height)),
        13,
      )
      const model = this.place(geometry, shrubColors[index], x, ground(x, z), z)
      fixtures?.push({ kind: 'youngTree', point: [x, z], radius: 0.12, height, model, crown: radius })
    }
  }
}

function islandGeometry(ground: Elevation, island: Point[], center: Point, i: number) {
  const a = island[i]
  const b = island[(i + 1) % island.length]
  const aInner: Point = [THREE.MathUtils.lerp(a[0], center[0], 0.065), THREE.MathUtils.lerp(a[1], center[1], 0.065)]
  const bInner: Point = [THREE.MathUtils.lerp(b[0], center[0], 0.065), THREE.MathUtils.lerp(b[1], center[1], 0.065)]
  const geometry = new THREE.BufferGeometry()
  const points = [a, b, bInner, aInner].flatMap(([x, z], index) => [x, ground(x, z) + (index < 2 ? 0.015 : 0.11), z])
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.setIndex([0, 2, 1, 0, 3, 2])
  geometry.computeVertexNormals()
  return { a, geometry }
}

function orientSign(
  carrier: THREE.Group<THREE.Object3DEventMap>,
  sign: THREE.Mesh<
    THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>,
    THREE.Material<THREE.MaterialEventMap>,
    THREE.Object3DEventMap
  >,
) {
  sign.rotation.y = -0.43
  carrier.add(sign)

  const planting = [
    [-0.8, -0.45, 4.5, 1.15],
    [0.75, -0.4, 3.7, 1.05],
    [0.05, 0.8, 3.2, 1.0],
    [-1.4, 0.45, 2.45, 0.8],
  ]
  return planting
}

function lampProfile() {
  const profile = [
    [0, 0],
    [0.51, 0.06],
    [1, 0.23],
    [0.9, 0.39],
    [0.66, 0.64],
    [0.3, 0.88],
    [0, 1],
  ]
  return profile
}

function createSignTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 96
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#eceef2'
  ctx.fillRect(0, 0, 96, 96)
  ctx.translate(48, 48)
  ctx.fillStyle = '#204f9d'
  ctx.beginPath()
  ctx.arc(0, 0, 44, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = ctx.fillStyle = '#f6f7f5'
  ctx.lineWidth = 6
  for (let i = 0; i < 3; i++) {
    ctx.beginPath()
    ctx.arc(0, 0, 26, -1.17, 0.17)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(32, 1)
    ctx.lineTo(22, 0)
    ctx.lineTo(24, 13)
    ctx.closePath()
    ctx.fill()
    ctx.rotate((Math.PI * 2) / 3)
  }
  const signTexture = new THREE.CanvasTexture(canvas)
  signTexture.colorSpace = THREE.SRGBColorSpace
  const signMaterial = new THREE.MeshLambertMaterial({ map: signTexture })
  return signMaterial
}

export { createRoundaboutFurniture } from './junction-fixtures.ts'
