import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const valenosoTile = '-5_-2'
const center = [-1852.3, -534.24] as const
const pedestalHeight = 5.4
const mountHeight = 6.8
const baseHalfWidth = 1.02
const topHalfWidth = 0.59
const corners = [
  [-1, -1],
  [-1, 1],
  [1, 1],
  [1, -1],
] as const
type Point = [number, number]

function stoneCells(face: number, height: number) {
  const noise = (seed: number) => {
    const value = Math.sin(seed * 12.9898 + face * 37.719) * 43758.5453
    return value - Math.floor(value)
  }
  const width = baseHalfWidth + topHalfWidth
  const sites: Point[] = Array.from({ length: 32 }, (_, i) => [
    (((i % 4) + 0.18 + 0.64 * noise(i * 5)) * width) / 4,
    ((Math.floor(i / 4) + 0.14 + 0.72 * noise(i * 5 + 1)) * height) / 8,
  ])
  // Clip each cell to the perpendicular bisectors of its neighbours.
  return sites.map(([x, y], i) => {
    let cell: Point[] = [
      [0, 0],
      [width, 0],
      [width, height],
      [0, height],
    ]
    for (const [index, [nx, ny]] of sites.entries()) {
      if (index === i) continue
      const dx = nx - x,
        dy = ny - y
      const distance = ([px, py]: Point) => (px - (x + nx) / 2) * dx + (py - (y + ny) / 2) * dy
      cell = cell.flatMap((a, j) => {
        const b = cell[(j + 1) % cell.length]
        const da = distance(a),
          db = distance(b)
        const points = da <= 0 ? [a] : []
        if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
          const t = da / (da - db)
          points.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
        }
        return points
      })
    }
    return {
      boundary: cell.map(([px, py]): Point => [x + (px - x) * 0.87, y + (py - y) * 0.92]),
      center: [x, y] as Point,
      shade: noise(i * 5 + 3),
    }
  })
}

function createSupport(bottom: number) {
  const positions: number[] = [],
    colors: number[] = []
  addMasonry(bottom, positions, colors)

  const stone = new THREE.BufferGeometry()
  stone.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  stone.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  stone.computeVertexNormals()

  const postHeight = mountHeight - pedestalHeight + 0.08
  const cylinder = new THREE.CylinderGeometry(0.21, 0.24, postHeight, 12)
  const post = cylinder.toNonIndexed()
  cylinder.dispose()
  post.translate(0, mountHeight - postHeight / 2, 0)
  // The merged stone and steel use the same static material and one draw call.
  post.deleteAttribute('uv')
  const steel = new THREE.Color(0x6d7272)
  const postColors = new Float32Array(post.getAttribute('position').count * 3)
  for (let i = 0; i < postColors.length; i += 3) steel.toArray(postColors, i)
  post.setAttribute('color', new THREE.BufferAttribute(postColors, 3))

  const geometry = mergeGeometries([stone, post])
  stone.dispose()
  post.dispose()
  const support = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.91 }))
  support.name = 'Valenoso stone pedestal and post'
  support.castShadow = support.receiveShadow = true
  return support
}

function addMasonry(bottom: number, positions: number[], colors: number[]) {
  const mortar = new THREE.Color(0xa48f74)
  const palette = [0x624c3f, 0x785c46, 0x886746, 0x644335, 0xa58159, 0x54463e].map(hex => new THREE.Color(hex))
  const height = pedestalHeight - bottom
  const width = baseHalfWidth + topHalfWidth
  function triangle(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, color: THREE.Color) {
    for (const point of [a, b, c]) {
      positions.push(point.x, point.y, point.z)
      colors.push(color.r, color.g, color.b)
    }
  }
  for (const [face, a] of corners.entries()) {
    const b = corners[(face + 1) % corners.length]
    function point([s, t]: Point, relief = 0) {
      const across = s / width,
        up = t / height
      const radius = THREE.MathUtils.lerp(baseHalfWidth, topHalfWidth, up) + relief
      return new THREE.Vector3(
        THREE.MathUtils.lerp(a[0], b[0], across) * radius,
        bottom + t,
        THREE.MathUtils.lerp(a[1], b[1], across) * radius,
      )
    }
    const lowLeft = point([0, 0]),
      lowRight = point([width, 0])
    const highLeft = point([0, height]),
      highRight = point([width, height])
    triangle(lowLeft, lowRight, highLeft, mortar)
    triangle(highLeft, lowRight, highRight, mortar)
    for (const stone of stoneCells(face, height)) {
      const tint = palette[Math.floor(stone.shade * palette.length)]
      const crest = point(stone.center, 0.018 + 0.015 * stone.shade)
      const rim = stone.boundary.map(vertex => point(vertex, 0.004))
      for (const [index, vertex] of rim.entries()) {
        triangle(vertex, rim[(index + 1) % rim.length], crest, tint)
      }
    }
  }
  const cap = corners.map(([x, z]) => new THREE.Vector3(x * topHalfWidth, pedestalHeight, z * topHalfWidth))
  triangle(cap[0], cap[1], cap[2], mortar)
  triangle(cap[0], cap[2], cap[3], mortar)
}

export function createValenosoMonument(ground: (x: number, z: number) => number, aircraft: THREE.Group) {
  const [x, z] = center
  const y = ground(x, z)
  const bottom = Math.min(y, ...corners.map(([dx, dz]) => ground(x + dx * baseHalfWidth, z + dz * baseHalfWidth))) - y - 0.18
  const monument = new THREE.Group()
  monument.name = 'Valenoso Mirage F1 monument'
  monument.position.set(x, y, z)
  aircraft.position.set(0, mountHeight, 0)
  // World north is −Z. Apply pitch around the aircraft's local X axis.
  aircraft.rotation.set(THREE.MathUtils.degToRad(-15), THREE.MathUtils.degToRad(180 - 240), 0, 'YXZ')
  monument.add(createSupport(bottom), aircraft)
  return monument
}
