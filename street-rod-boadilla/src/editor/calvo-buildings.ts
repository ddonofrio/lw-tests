import * as THREE from 'three'
import type { Point } from './roads.ts'
import { type buildingVolumes, buildMeshes, appendTriangle, type FinishOpeningInput, type ArchwayInput } from './calvo-geometry.ts'
import type { Elevation } from './corridor-profile.ts'
import {
  fitsWall,
  api,
  assembleBuildings,
  buildOpenings,
  openingWidth,
  drawOpenings,
  buildRoof,
  addFloor,
  wallMasonry,
} from './calvo-walls.ts'
import { insideRing } from '../game/walls.ts'
import { roofDeck, prepareFace } from './calvo-roofs.ts'

const palettes = {
  cream: { wall: 0xe4d1ad, base: 0xb7a58c, trim: 0xf0ddbe, wood: 0x425c4f, tile: 0xab5943, bay: 2.85 },
  ochre: { wall: 0xc7a17b, base: 0xa38b70, trim: 0xe1c7a3, wood: 0x574136, tile: 0x9d5644, bay: 2.55 },
  brick: { wall: 0xb8785b, base: 0xa48771, trim: 0xd5b893, wood: 0x4e6253, tile: 0xb3654a, bay: 2.7 },
  rose: { wall: 0xc08e77, base: 0xa28374, trim: 0xebceb1, wood: 0x665044, tile: 0x9c5545, bay: 3.1 },
}

export type Vertex = [number, number, number]

export type Part = { rings: Point[][]; floors: number; height?: number; roof?: Vertex[][] }

export type Parcel = {
  id: string
  finish: keyof typeof palettes
  entrance?: Point
  character?: 'shop' | 'corner' | 'low' | 'plaza' | 'market'
  shopCorner?: Point
  parts: Part[]
}

export type CalvoEnvelopes = Record<
  string,
  {
    parcels: Parcel[]
    remove: { count: number; ranges: [number, number][] }[]
  }
>

export type Finish = 'solid' | 'render' | 'brick' | 'tile'

export type Batch = { positions: number[]; colors: number[]; uv: number[]; smooth: Map<number, THREE.Vector3> }

export const shape = (ring: Point[]) => ring.map(([x, z]) => new THREE.Vector2(x, z))

export const gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])

export const signedArea = (ring: Point[]) => THREE.ShapeUtils.area(shape(ring))

export const surfacePoint = ([x, z]: Point, y: number): Vertex => [x, y, z]

export function material(finish: Finish) {
  const result = new THREE.MeshLambertMaterial({ vertexColors: true })
  if (finish === 'solid') return result
  result.customProgramCacheKey = () => `calvo-${finish}`
  result.onBeforeCompile = shader => {
    shader.vertexShader = `attribute vec2 envelopeUv;\nvarying vec2 envelopePoint;\n${shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nenvelopePoint = envelopeUv;',
    )}`
    const detail =
      finish === 'tile'
        ? `
      vec2 courses = envelopePoint * vec2(3.5, 3.2);
      vec2 cell = fract(courses);
      float rib = 0.87 + 0.13 * sin(cell.x * 3.14159);
      float lip = 1.0 - 0.14 * (1.0 - smoothstep(0.04, 0.18, cell.y));
      float pattern = rib * lip * mix(0.90, 1.1, grain(floor(courses)));
    `
        : finish === 'brick'
          ? `
      vec2 courses = envelopePoint * vec2(4.4, 12.2);
      courses.x += 0.5 * mod(floor(courses.y), 2.0);
      vec2 cell = abs(fract(courses) - 0.5);
      float joint = smoothstep(0.42, 0.49, max(cell.x, cell.y));
      float pattern = mix(0.92, 1.08, grain(floor(courses))) + 0.17 * joint;
    `
          : `
      vec2 courses = envelopePoint * 15.0;
      float pattern = mix(0.97, 1.025, grain(floor(courses)));
    `
    shader.fragmentShader = `
      varying vec2 envelopePoint;
      float grain(vec2 cell) {
        return fract(sin(dot(cell, vec2(31.7, 57.3))) * 2154.3);
      }
      ${shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        ${detail}
        float detail = 1.0 - smoothstep(0.15, 0.68, length(fwidth(courses)));
        diffuseColor.rgb *= mix(1.0, pattern, detail);
      `,
      )}
    `
  }
  return result
}

export function edge(a: Point, b: Point) {
  const length = gap(a, b)
  const dx = (b[0] - a[0]) / length,
    dz = (b[1] - a[1]) / length
  return {
    length,
    at: (s: number, out = 0): Point => [a[0] + s * dx - out * dz, a[1] + s * dz + out * dx],
    across: ([x, z]: Point) => (x - a[0]) * dx + (z - a[1]) * dz,
    offset: ([x, z]: Point) => (z - a[1]) * dx - (x - a[0]) * dz,
  }
}

export function clip(polygon: Point[], height: (point: Point) => number) {
  const result: Point[] = []
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i],
      b = polygon[(i + 1) % polygon.length]
    const left = height(a),
      right = height(b)
    if (left >= 0) result.push(a)
    if (left >= 0 === right >= 0) continue
    const t = left / (left - right)
    result.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])
  }
  return result
}

export function tessellate(a: Point, b: Point, c: Point, emit: (a: Point, b: Point, c: Point) => void) {
  // Use the same subdivision on both sides of every triangulation edge.
  const steps = 10
  const point = (i: number, j: number): Point => [
    a[0] + ((b[0] - a[0]) * i + (c[0] - a[0]) * j) / steps,
    a[1] + ((b[1] - a[1]) * i + (c[1] - a[1]) * j) / steps,
  ]
  for (let i = 0; i < steps; i++) {
    for (let j = 0; i + j < steps; j++) {
      emit(point(i, j), point(i + 1, j), point(i, j + 1))
      if (i + j < steps - 1) emit(point(i, j + 1), point(i + 1, j), point(i + 1, j + 1))
    }
  }
}

export function createCalvoBuildings(...args: ConstructorParameters<typeof CalvoBuildingsSession>) {
  return new CalvoBuildingsSession(...args).api()
}

export class CalvoBuildingsSession {
  group!: THREE.Group<THREE.Object3DEventMap>
  batches!: Map<Finish, Batch>
  volumes!: ReturnType<typeof buildingVolumes>
  contains!: (point: Point, rings: Point[][]) => boolean
  constructor(envelopes: CalvoEnvelopes, ground: Elevation) {
    const { owner, entrances } = this.assembleBuildings(envelopes, ground)
    for (const volume of this.volumes) {
      const { parcel, part, rings, base, height, top, faces } = volume
      const palette = palettes[parcel.finish]
      const finish = parcel.finish === 'brick' ? 'brick' : 'render'
      const entrance = entrances.get(parcel)
      const landmark = parcel.character === 'corner'
      const plaza = parcel.character === 'plaza'
      const market = parcel.character === 'market'
      const groundShop = parcel.character === 'shop' || plaza
      const course = height / part.floors
      for (const [index, face] of faces.entries()) {
        const facade = { face, market, parcel, entrance, volume, base, palette, finish, course } as const
        const surface = this.prepareFace({ ...facade, ground, top, owner, part })
        if (!surface) continue

        for (let floor = 0; floor < part.floors; floor++) {
          this.addFloor({ ...surface, ...facade, floor, landmark, plaza, groundShop, index })
        }
      }
      this.buildRoof(rings, part, top, palette, faces)
    }
    buildMeshes(this.group, this.batches)
  }
  triangle = (a: Vertex, b: Vertex, c: Vertex, color: number, finish: Finish, uv: Point[], normalAt?: (point: Point) => THREE.Vector3) => {
    appendTriangle(this.batches, a, b, c, color, finish, uv, normalAt)
  }
  quad = (
    a: Vertex,
    b: Vertex,
    c: Vertex,
    d: Vertex,
    color: number,
    finish: Finish = 'solid',
    uv: Point[] = [
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
    ],
  ) => {
    this.triangle(a, b, c, color, finish, [uv[0], uv[1], uv[2]])
    this.triangle(a, c, d, color, finish, [uv[0], uv[2], uv[3]])
  }
  roofFace = (
    a: Vertex,
    b: Vertex,
    c: Vertex,
    color: number,
    finish: Finish,
    axis: ReturnType<typeof edge>,
    normalAt?: (point: Point) => THREE.Vector3,
  ) => {
    const area = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0])
    if (Math.abs(area) < 0.000001) return
    if (area > 0) [b, c] = [c, b]
    roofTriangle(this.triangle, a, b, c, color, finish, axis, normalAt)
  }
  fitsWall = fitsWall.bind(this)

  api = api.bind(this)

  assembleBuildings = assembleBuildings.bind(this)

  buildOpenings = buildOpenings.bind(this)

  addFascia(
    length: number,
    block: (a: number, b: number, lo: number, hi: number, back: number, front: number, color: number) => void,
    firstFloor: number,
    cornerEnd: (s: number) => boolean,
  ) {
    // Carry the oak fascia across the main face and its corner return at one datum.
    block(cornerEnd(0) ? -0.046 : 0, length + (cornerEnd(length) ? 0.046 : 0), firstFloor - 0.34, firstFloor + 0.05, 0, 0.046, 0x5d634f)
  }
  adjoiningVolumes(
    volume: {
      parcel: Parcel
      part: Part
      rings: Point[][]
      base: number
      height: number
      top: number
      faces: {
        length: number
        at: (s: number, out?: number) => Point
        across: ([x, z]: Point) => number
        offset: ([x, z]: Point) => number
      }[]
    },
    length: number,
    at: (s: number, out?: number) => Point,
  ) {
    const behind = this.volumes.filter(
      other =>
        other !== volume &&
        insideRing(at(length * 0.5, 0.07), other.rings[0]) &&
        !other.rings.slice(1).some(ring => insideRing(at(length * 0.5, 0.07), ring)),
    )
    const sharedTop = Math.max(
      -Infinity,
      ...behind.filter(other => [0.12, 0.88].every(t => insideRing(at(length * t, 0.07), other.rings[0]))).map(other => other.top),
    )
    return sharedTop
  }
  openingWidth = openingWidth.bind(this)

  drawOpenings = drawOpenings.bind(this)

  buildRoof = buildRoof.bind(this)

  roofDeck = roofDeck.bind(this)

  prepareFace = prepareFace.bind(this)

  addFloor = addFloor.bind(this)

  wallMasonry = wallMasonry.bind(this)

  finishOpening(inputData: FinishOpeningInput) {
    const { door, plaza, palette, block, a, b, head, bottom, index, floor, s } = inputData
    const { kind, width, landmark, openingHeight, length, bays } = inputData

    const depth = door ? -0.25 : -0.18
    const stone = plaza && door ? 0xd7b58c : palette.trim
    const arch = plaza && door
    if (!arch) block(a, b, head, head + 0.085, depth, 0.035, stone)
    block(a - 0.038, a + 0.035, bottom, head, depth, 0.022, palette.trim)
    block(b - 0.035, b + 0.038, bottom, head, depth, 0.022, palette.trim)
    block(a - 0.045, b + 0.045, bottom - 0.06, bottom, depth, door ? 0.012 : 0.095, palette.trim)
    const glass = [0x435454, 0x526464, 0x637275][(index + floor + Math.round(s)) % 3]
    if (kind === 'market-entry') {
      addJamb(block, width, bottom, a, b, head, depth, glass)
      return
    }
    if (arch) {
      this.archway({ ...inputData, arch, depth, stone, glass })
      return
    }

    const surround = door && landmark ? 0.15 : 0.065
    const panel = bottom + openingHeight * (door ? 0.74 : 0.69)
    block(a + 0.036, b - 0.036, bottom, door ? panel : head, depth - 0.06, depth, door ? palette.wood : glass)
    if (door) block(a + 0.034, b - 0.034, panel, head, depth - 0.06, depth, glass)
    block(a + 0.06, b - 0.06, panel - 0.04, panel + 0.014, depth, depth + 0.035, palette.wood)
    block(s - 0.028, s + 0.028, door ? panel : bottom, head, depth, depth + 0.031, palette.wood)
    if (door) {
      block(b - 0.24, b - 0.15, bottom + 0.97, bottom + 1.004, depth, depth + 0.047, 0xb59564)
      if (landmark) {
        block(a - surround, a - 0.038, bottom, head, 0, 0.055, palette.trim)
        block(b + 0.038, b + surround, bottom, head, 0, 0.055, palette.trim)
        block(a - 0.18, b + 0.18, head + 0.085, head + 0.15, 0, 0.16, palette.trim)
      }
    } else if (kind === 'window' && floor > 0 && length / bays > 2.35 && index % 3 === 0 && floor % 2 === 1) {
      block(a - 0.29, a - 0.075, bottom + 0.045, head - 0.07, 0, 0.035, palette.wood)
      block(b + 0.075, b + 0.29, bottom + 0.045, head - 0.07, 0, 0.035, palette.wood)
    }
  }
  archway(inputData: ArchwayInput) {
    const { arch, block, s, bottom, a, b, head, depth, stone, width, body } = inputData
    const { glass, palette, finish, vertex } = inputData

    if (arch) {
      const spring = addArch(block, s, bottom, a, b, head, depth, stone)
      const shoulder = (x: number) => spring + 0.54 * Math.sqrt(Math.max(0, 1 - ((x - s) / (width / 2)) ** 2))
      for (let i = 0; i < 12; i++) {
        const x = a + (width * i) / 12,
          next = a + (width * (i + 1)) / 12
        const lo = shoulder(x),
          hi = shoulder(next)
        body(x, next, spring, spring, lo, hi, glass, 'solid', depth)
        body(x, next, lo, hi, head + 0.09, head + 0.09, palette.wall, finish)
        this.quad(vertex(x, lo, depth), vertex(next, hi, depth), vertex(next, hi, 0.05), vertex(x, lo, 0.05), stone)
        body(x, next, lo - 0.06, hi - 0.06, lo + 0.115, hi + 0.115, stone, 'solid', 0.05)
      }
      block(s - 0.075, s + 0.075, head + 0.04, head + 0.16, 0, 0.075, stone)
      return
    }
  }
}

function addArch(
  block: (a: number, b: number, lo: number, hi: number, back: number, front: number, color: number) => void,
  s: number,
  bottom: number,
  a: number,
  b: number,
  head: number,
  depth: -0.25 | -0.18,
  stone: number,
) {
  const spring = head - 0.54
  const oak = 0x63422e
  block(a + 0.035, b - 0.035, bottom, spring, depth - 0.05, depth, oak)
  block(s - 0.025, s + 0.025, bottom, spring, depth, depth + 0.034, 0x3f2e22)
  block(a + 0.09, b - 0.09, spring - 0.035, spring + 0.025, depth, depth + 0.06, stone)
  block(s + 0.1, s + 0.22, bottom + 0.97, bottom + 1.01, depth, depth + 0.055, 0xb59564)
  block(a - 0.14, a, bottom, spring, 0, 0.055, stone)
  block(b, b + 0.14, bottom, spring, 0, 0.055, stone)
  return spring
}

function addJamb(
  block: (a: number, b: number, lo: number, hi: number, back: number, front: number, color: number) => void,
  width: number,
  bottom: number,
  a: number,
  b: number,
  head: number,
  depth: -0.25 | -0.18,
  glass: number,
) {
  const jamb = b - Math.min(1.04, width * 0.42)
  const stall = Math.min(bottom + 0.41, head - 0.75)
  const oak = 0x646d53
  block(a + 0.035, jamb, bottom, stall, depth - 0.06, depth, oak)
  block(a + 0.035, jamb, stall, head, depth - 0.06, depth, glass)
  block(jamb, b - 0.035, bottom, head, depth - 0.06, depth, 0x50625d)
  block(jamb - 0.036, jamb + 0.045, bottom, head, depth, depth + 0.06, oak)
  block(a + 0.035, b - 0.035, head - 0.43, head - 0.39, depth, depth + 0.04, oak)
  block(jamb + 0.13, jamb + 0.17, bottom + 0.88, bottom + 1.1, depth, depth + 0.07, 0xb59564)
}

function roofTriangle(
  triangle: (
    a: Vertex,
    b: Vertex,
    c: Vertex,
    color: number,
    finish: Finish,
    uv: Point[],
    normalAt?: (point: Point) => THREE.Vector3,
  ) => void,
  a: Vertex,
  b: Vertex,
  c: Vertex,
  color: number,
  finish: Finish,
  axis: { length: number; at: (s: number, out?: number) => Point; across: ([x, z]: Point) => number; offset: ([x, z]: Point) => number },
  normalAt: ((point: Point) => THREE.Vector3) | undefined,
) {
  triangle(
    a,
    b,
    c,
    color,
    finish,
    [a, b, c].map(([x, , z]) => [axis.across([x, z]), axis.offset([x, z])]),
    normalAt,
  )
}
