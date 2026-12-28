import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const granite = 0xbeb3a1,
  fresh = 0xd8cfbe,
  paving = 0xb39c80,
  soil = 0x4a3626

// Broken stone, larger than life so that it reads from the chase camera. The outside keeps its weathered
// colour and the fresh break is lighter.
function chunk(shape: THREE.BufferGeometry, skin: number, core: number, squash: (point: THREE.Vector3, i: number) => void) {
  const part = shape.index ? shape.toNonIndexed() : shape
  part.deleteAttribute('uv')
  const { position } = part.attributes,
    point = new THREE.Vector3(),
    moved = new Map<string, THREE.Vector3>()
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i)
    const key = point
      .toArray()
      .map(value => value.toFixed(4))
      .join()
    let at = moved.get(key)
    if (!at) {
      at = point.clone()
      squash(at, moved.size)
      moved.set(key, at)
    }
    position.setXYZ(i, at.x, at.y, at.z)
  }
  part.computeVertexNormals()
  const colors = new Float32Array(position.count * 3),
    tint = new THREE.Color()
  for (let i = 0; i < position.count; i++) tint.set(Math.floor(i / 9) % 3 ? skin : core).toArray(colors, i * 3)
  part.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  if (part !== shape) shape.dispose()
  return part
}

const builders = {
  // A corner knocked off a bollard.
  graniteChip: () =>
    chunk(new THREE.DodecahedronGeometry(0.1), granite, fresh, (p, i) => {
      p.multiplyScalar(1 + 0.3 * Math.sin(i * 4.7))
      p.y *= 0.6
    }),
  // A flat piece of a paving slab.
  pavingShard: () =>
    chunk(new THREE.CylinderGeometry(0.19, 0.2, 0.06, 5), paving, fresh, (p, i) => {
      p.x *= 1 + 0.35 * Math.sin(i * 2.9)
      p.z *= 0.75 + 0.2 * Math.cos(i * 5.3)
    }),
  clod: () =>
    chunk(new THREE.IcosahedronGeometry(0.08), soil, soil, (p, i) => {
      p.multiplyScalar(1 + 0.25 * Math.sin(i * 3.1))
    }),
  turf: sod,
  // Larger than a real one, like the rest.
  brick: () =>
    chunk(new THREE.BoxGeometry(0.3, 0.1, 0.15), 0xa4532f, 0x8a4024, (p, i) => {
      p.x *= 1 - 0.22 * (i % 3 === 0 ? 1 : 0)
    }),
  halfBrick: () =>
    chunk(new THREE.BoxGeometry(0.17, 0.1, 0.15), 0x95492a, 0xb5643c, (p, i) => {
      p.x += 0.05 * Math.sin(i * 2.3)
    }),
  plasterSlab: () =>
    chunk(new THREE.CylinderGeometry(0.22, 0.23, 0.045, 6), 0xd9c7a8, 0xeadfca, (p, i) => {
      p.x *= 1 + 0.4 * Math.sin(i * 3.7)
      p.z *= 0.7 + 0.25 * Math.cos(i * 4.9)
    }),
  // What breaks off a low wall.
  masonryBlock: () =>
    chunk(new THREE.BoxGeometry(0.48, 0.34, 0.4), 0xa7967f, 0xc9b79a, (p, i) => {
      p.multiplyScalar(1 - 0.3 * Math.abs(Math.sin(i * 2.3)))
    }),
  leafClump: () =>
    chunk(new THREE.IcosahedronGeometry(0.13), 0x667845, 0x4b5f36, (p, i) => {
      p.multiplyScalar(1 + 0.4 * Math.sin(i * 3.3))
      p.y *= 0.6
    }),
  twig: () =>
    chunk(new THREE.CylinderGeometry(0.012, 0.022, 0.5, 4).rotateZ(Math.PI / 2), 0x4a3626, 0x6b5238, (p, i) => {
      p.y += 0.05 * Math.sin(i * 2.1)
    }),
  // Dark outside and pale where it came off the trunk.
  barkSlab: () =>
    chunk(new THREE.BoxGeometry(0.13, 0.035, 0.34), 0x5b4130, 0xc9a878, (p, i) => {
      p.x *= 1 + 0.4 * Math.sin(i * 2.9)
      p.z += 0.06 * Math.sin(i * 4.1)
      p.y += 0.03 * Math.cos(p.x * 14)
    }),
  splinter: () =>
    chunk(new THREE.CylinderGeometry(0.004, 0.03, 0.42, 4).rotateX(Math.PI / 2), 0xd8b98a, 0xe9d2a8, (p, i) => {
      p.x += 0.02 * Math.sin(i * 3.3)
    }),
  glassShard: () =>
    chunk(new THREE.CylinderGeometry(0.075, 0.075, 0.012, 3), 0xe9f0e4, 0xf6ecc4, (p, i) => {
      p.x *= 1 + 0.5 * Math.sin(i * 2.7)
    }),
  // Of a tail light.
  redShard: () =>
    chunk(new THREE.CylinderGeometry(0.06, 0.06, 0.014, 3), 0xe63c26, 0xff6a4a, (p, i) => {
      p.x *= 1 + 0.5 * Math.sin(i * 2.7)
    }),
  treadStrip: () =>
    chunk(new THREE.BoxGeometry(0.24, 0.022, 0.07, 2), 0x1b1b20, 0x2c2c33, (p, i) => {
      p.y += 0.03 * Math.sin(i * 1.9)
    }),
  // What an explosion throws out of a car, and anybody knows.
  steeringWheel: () =>
    tinted(
      mergeGeometries(
        [
          new THREE.TorusGeometry(0.2, 0.024, 5, 16),
          new THREE.BoxGeometry(0.38, 0.035, 0.02),
          new THREE.BoxGeometry(0.035, 0.2, 0.02).translate(0, -0.1, 0),
          new THREE.CylinderGeometry(0.05, 0.05, 0.04, 8).rotateX(Math.PI / 2),
        ].map(part => part.toNonIndexed()),
      )!,
      0x23232a,
    ),
  seat: () =>
    tinted(
      mergeGeometries(
        [
          new THREE.BoxGeometry(0.5, 0.16, 0.5),
          new THREE.BoxGeometry(0.48, 0.6, 0.14).rotateX(-0.25).translate(0, 0.32, 0.27),
          new THREE.BoxGeometry(0.26, 0.16, 0.1).translate(0, 0.7, 0.36),
        ].map(part => part.toNonIndexed()),
      )!,
      0x3a2a22,
    ),
  // Torn sheet metal, burnt on one side.
  panelShard: () =>
    chunk(new THREE.BoxGeometry(0.42, 0.02, 0.3, 3, 1, 2), 0x13899b, 0x1a1a1c, (p, i) => {
      p.x *= 1 + 0.35 * Math.sin(i * 3.1)
      p.y += 0.07 * Math.sin(i * 1.7) + 0.25 * p.x * p.x
    }),
  plasterChip: () =>
    chunk(new THREE.CylinderGeometry(0.08, 0.09, 0.03, 5), 0xd9c7a8, 0xeadfca, (p, i) => {
      p.x *= 1 + 0.4 * Math.sin(i * 2.1)
    }),
}

// One colour, a little lighter on top.
function tinted(part: THREE.BufferGeometry, color: THREE.ColorRepresentation) {
  part.deleteAttribute('uv')
  const { normal } = part.attributes,
    colors = new Float32Array(normal.count * 3),
    tint = new THREE.Color()
  for (let i = 0; i < normal.count; i++)
    tint
      .set(color)
      .multiplyScalar(1 + 0.3 * normal.getY(i))
      .toArray(colors, 3 * i)
  part.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return part
}

// A sod: grass on top and soil below.
function sod() {
  const part = chunk(new THREE.IcosahedronGeometry(0.11, 1), soil, soil, (p, i) => {
    p.multiplyScalar(1 + 0.22 * Math.sin(i * 2.7))
    p.y = p.y > 0.02 ? 0.035 + 0.02 * Math.sin(i * 5.1) : p.y * 0.7
  })
  const { position, color } = part.attributes,
    green = [new THREE.Color(0x6f8a3c), new THREE.Color(0x566f2c)]
  for (let i = 0; i < position.count; i += 3) {
    if (Math.min(position.getY(i), position.getY(i + 1), position.getY(i + 2)) < 0.01) continue
    for (let k = i; k < i + 3; k++) green[(i / 3) & 1].toArray(color.array, k * 3)
  }
  return part
}

export type StonePart = keyof typeof builders

export function stonePartShapes() {
  return (Object.keys(builders) as StonePart[]).map(name => [name, builders[name]()] as [StonePart, THREE.BufferGeometry])
}
