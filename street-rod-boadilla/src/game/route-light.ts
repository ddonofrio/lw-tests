import * as THREE from 'three'
import type { Elevation } from '../editor/corridor-profile.ts'
import type { Track, TrackPoint } from '../track.ts'
import { waysOf, type Hint } from './ai/route.ts'

const reach = 100
const halfWidth = 1.15
const columns = 4
const indicesPerRow = columns * 6
type Leg = Track['legs'][number]

// One permanent strip per leg. Only the draw range and the fade move with the car.
function strip(leg: Leg, ground: Elevation) {
  const rows = Math.ceil(leg.lengthMeters)
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  for (let row = 0; row <= rows; row++) {
    const at = Math.min(row, leg.lengthMeters)
    const [x, z] = leg.sample(at).point
    const [ax, az] = leg.sample(at - 2).point,
      [bx, bz] = leg.sample(at + 2).point
    const heading = Math.atan2(bz - az, bx - ax)
    for (let column = 0; column <= columns; column++) {
      const across = (column * 2) / columns - 1
      const px = x - Math.sin(heading) * halfWidth * across,
        pz = z + Math.cos(heading) * halfWidth * across
      const y = ground(px, pz)
      positions.push(px, Number.isFinite(y) ? y + 0.05 : -50, pz)
      uv.push(across, at)
      if (row === rows || column === columns) continue
      const a = row * (columns + 1) + column,
        b = a + columns + 1
      indices.push(a, b, a + 1, a + 1, b, b + 1)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  const origin = { value: 0 }
  const material = ribbonMaterial(origin)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.visible = false
  mesh.renderOrder = 1
  return { mesh, origin, length: leg.lengthMeters }
}

function ribbonMaterial(origin: { value: number }) {
  const material = new THREE.ShaderMaterial({
    uniforms: { origin, reach: { value: reach }, tint: { value: new THREE.Color(0x83fbe5) } },
    transparent: true,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    vertexShader: `
      uniform float origin;
      varying vec2 road;
      void main() {
        road = vec2(uv.x, uv.y - origin);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 tint;
      uniform float reach;
      varying vec2 road;
      void main() {
        float fade = smoothstep(0.0, 3.0, road.y) * (1.0 - smoothstep(reach * .68, reach, road.y));
        float r = road.x * road.x;
        float glow = .30 * exp(-6.0 * r) + .29 * exp(-52.0 * r);
        gl_FragColor = vec4(tint, glow * fade);
        #include <colorspace_fragment>
      }`,
  })
  return material
}

export function createRouteLight(track: Track, ground: Elevation) {
  const group = new THREE.Group()
  group.name = 'Local route light'
  const legs: readonly Leg[] = track.legs
  const strips = legs.map(leg => strip(leg, ground))
  for (const { mesh } of strips) group.add(mesh)
  const ways = waysOf(legs).map(way => way.map(leg => strips[legs.indexOf(leg)]))

  return {
    group,
    update(position: Readonly<Hint> | undefined, point?: TrackPoint) {
      for (const { mesh } of strips) mesh.visible = false
      if (!position) return
      const path = ways[position.branch]
      let along = position.distance,
        current = 0
      if (along === 0 && point) {
        const {
          point: [x, z],
          direction: [dx, dz],
        } = track.start
        along = Math.min(0, (point[0] - x) * dx + (point[1] - z) * dz)
      }
      while (current < path.length - 1 && along > path[current].length) along -= path[current++].length
      sampleArcs(ways, path, along, current)
    },
    dispose() {
      group.removeFromParent()
      for (const { mesh } of strips) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
      group.clear()
    },
  }
}

function sampleArcs(
  ways: {
    mesh: THREE.Mesh<
      THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>,
      THREE.ShaderMaterial,
      THREE.Object3DEventMap
    >
    origin: { value: number }
    length: number
  }[][],
  path: {
    mesh: THREE.Mesh<
      THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>,
      THREE.ShaderMaterial,
      THREE.Object3DEventMap
    >
    origin: { value: number }
    length: number
  }[],
  along: number,
  current: number,
) {
  // Light both arcs on approach. Once on an arc, only that way can continue.
  // Shared tarmac gets one glow, measured via the nearer of the two arcs.
  for (const way of ways) {
    let i = way.indexOf(path[current])
    if (i < 0) continue
    let start = along
    for (; i < way.length && start + reach > 0; i++) {
      const { mesh, origin, length } = way[i]
      if (!mesh.visible || start > origin.value) {
        const first = Math.max(0, Math.floor(start))
        const last = Math.ceil(Math.min(length, start + reach))
        mesh.visible = last > first
        origin.value = start
        mesh.geometry.setDrawRange(first * indicesPerRow, (last - first) * indicesPerRow)
      }
      start -= length
    }
  }
}
