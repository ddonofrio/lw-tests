import * as THREE from 'three'
import type { Elevation } from './corridor-profile.ts'
import type { Point } from './roads.ts'
import { insideRing } from '../game/walls.ts'

const palettes = {
  cream: { wall: 0xe4d1ad, base: 0xb7a58c, trim: 0xf0ddbe, wood: 0x425c4f, tile: 0xab5943, bay: 2.85 },
  ochre: { wall: 0xc7a17b, base: 0xa38b70, trim: 0xe1c7a3, wood: 0x574136, tile: 0x9d5644, bay: 2.55 },
  brick: { wall: 0xb8785b, base: 0xa48771, trim: 0xd5b893, wood: 0x4e6253, tile: 0xb3654a, bay: 2.7 },
  rose: { wall: 0xc08e77, base: 0xa28374, trim: 0xebceb1, wood: 0x665044, tile: 0x9c5545, bay: 3.1 },
}

type Vertex = [number, number, number]
type Part = { rings: Point[][]; floors: number; height?: number; roof?: Vertex[][] }
type Parcel = {
  id: string
  finish: keyof typeof palettes
  entrance?: Point
  character?: 'shop' | 'corner' | 'low' | 'plaza' | 'market'
  shopCorner?: Point
  parts: Part[]
}
export type CalvoEnvelopes = Record<string, {
  parcels: Parcel[]
  remove: { count: number; ranges: [number, number][] }[]
}>

type Finish = 'solid' | 'render' | 'brick' | 'tile'
type Batch = { positions: number[]; colors: number[]; uv: number[]; smooth: Map<number, THREE.Vector3> }

const shape = (ring: Point[]) => ring.map(([x, z]) => new THREE.Vector2(x, z))
const gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
const signedArea = (ring: Point[]) => THREE.ShapeUtils.area(shape(ring))
const surfacePoint = ([x, z]: Point, y: number): Vertex => [x, y, z]

function material(finish: Finish) {
  const result = new THREE.MeshLambertMaterial({ vertexColors: true })
  if (finish === 'solid') return result
  result.customProgramCacheKey = () => `calvo-${finish}`
  result.onBeforeCompile = shader => {
    shader.vertexShader = `attribute vec2 envelopeUv;\nvarying vec2 envelopePoint;\n${shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nenvelopePoint = envelopeUv;')}`
    const detail = finish === 'tile' ? `
      vec2 courses = envelopePoint * vec2(3.5, 3.2);
      vec2 cell = fract(courses);
      float rib = 0.87 + 0.13 * sin(cell.x * 3.14159);
      float lip = 1.0 - 0.14 * (1.0 - smoothstep(0.04, 0.18, cell.y));
      float pattern = rib * lip * mix(0.90, 1.1, grain(floor(courses)));
    ` : finish === 'brick' ? `
      vec2 courses = envelopePoint * vec2(4.4, 12.2);
      courses.x += 0.5 * mod(floor(courses.y), 2.0);
      vec2 cell = abs(fract(courses) - 0.5);
      float joint = smoothstep(0.42, 0.49, max(cell.x, cell.y));
      float pattern = mix(0.92, 1.08, grain(floor(courses))) + 0.17 * joint;
    ` : `
      vec2 courses = envelopePoint * 15.0;
      float pattern = mix(0.97, 1.025, grain(floor(courses)));
    `
    shader.fragmentShader = `
      varying vec2 envelopePoint;
      float grain(vec2 cell) {
        return fract(sin(dot(cell, vec2(31.7, 57.3))) * 2154.3);
      }
      ${shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        ${detail}
        float detail = 1.0 - smoothstep(0.15, 0.68, length(fwidth(courses)));
        diffuseColor.rgb *= mix(1.0, pattern, detail);
      `)}
    `
  }
  return result
}

function edge(a: Point, b: Point) {
  const length = gap(a, b)
  const dx = (b[0] - a[0]) / length, dz = (b[1] - a[1]) / length
  return {
    length,
    at: (s: number, out = 0): Point => [a[0] + s * dx - out * dz, a[1] + s * dz + out * dx],
    across: ([x, z]: Point) => (x - a[0]) * dx + (z - a[1]) * dz,
    offset: ([x, z]: Point) => (z - a[1]) * dx - (x - a[0]) * dz,
  }
}

function clip(polygon: Point[], height: (point: Point) => number) {
  const result: Point[] = []
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length]
    const left = height(a), right = height(b)
    if (left >= 0) result.push(a)
    if ((left >= 0) === (right >= 0)) continue
    const t = left / (left - right)
    result.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])
  }
  return result
}

function tessellate(a: Point, b: Point, c: Point, emit: (a: Point, b: Point, c: Point) => void) {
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

export function createCalvoBuildings(envelopes: CalvoEnvelopes, ground: Elevation) {
  const group = new THREE.Group()
  group.name = 'Calvo Sotelo building envelopes'
  const batches = new Map<Finish, Batch>()

  function triangle(a: Vertex, b: Vertex, c: Vertex, color: number, finish: Finish, uv: Point[],
    normalAt?: (point: Point) => THREE.Vector3) {
    const batch: Batch = batches.get(finish) ?? { positions: [], colors: [], uv: [], smooth: new Map() }
    if (!batches.has(finish)) batches.set(finish, batch)
    const tint = new THREE.Color(color)
    if (normalAt) {
      const start = batch.positions.length / 3
      for (const [i, [x, , z]] of [a, b, c].entries()) batch.smooth.set(start + i, normalAt([x, z]))
    }
    batch.positions.push(...a, ...b, ...c)
    batch.colors.push(tint.r, tint.g, tint.b, tint.r, tint.g, tint.b, tint.r, tint.g, tint.b)
    batch.uv.push(...uv[0], ...uv[1], ...uv[2])
  }
  function quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: number, finish: Finish = 'solid',
    uv: Point[] = [[0, 0], [0, 0], [0, 0], [0, 0]]) {
    triangle(a, b, c, color, finish, [uv[0], uv[1], uv[2]])
    triangle(a, c, d, color, finish, [uv[0], uv[2], uv[3]])
  }
  function roofFace(a: Vertex, b: Vertex, c: Vertex, color: number, finish: Finish, axis: ReturnType<typeof edge>,
    normalAt?: (point: Point) => THREE.Vector3) {
    const area = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0])
    if (Math.abs(area) < .000001) return
    if (area > 0) [b, c] = [c, b]
    triangle(a, b, c, color, finish, [a, b, c].map(([x, , z]) => [axis.across([x, z]), axis.offset([x, z])]), normalAt)
  }

  const volumes = Object.values(envelopes).flatMap(({ parcels }) => parcels.flatMap(parcel => parcel.parts.map(part => {
    const rings = part.rings.map((ring, i) => (signedArea(ring) < 0) === (i === 0) ? ring : [...ring].reverse())
    const grades = rings[0].map(point => ground(...point)).sort((a, b) => a - b)
    const base = grades[Math.floor(grades.length / 2)]
    const height = THREE.MathUtils.clamp(part.height ?? 3.04 * part.floors, 2.45 * part.floors, 3.5 * part.floors)
    return {
      parcel, part, rings, base, height, top: base + height,
      faces: rings.flatMap(ring => ring.flatMap((a, i) => {
        const b = ring[(i + 1) % ring.length]
        return gap(a, b) > .025 ? [edge(a, b)] : []
      })),
    }
  })))
  const volumeFaces = volumes.flatMap(volume => volume.faces.map(face => ({ volume, face })))
  const contains = (point: Point, rings: Point[][]) =>
    insideRing(point, rings[0]) && !rings.slice(1).some(ring => insideRing(point, ring))
  function fitsWall(volume: typeof volumes[number], face: ReturnType<typeof edge>,
    s: number, width: number, bottom: number, height: number) {
    const margin = width / 2 + .13
    for (const t of [-1, -.5, 0, .5, 1]) {
      const across = s + t * margin
      if (!contains(face.at(across, -.64), volume.rings)) return false
      for (const offset of [-.26, .035, .28]) {
        const sample = face.at(across, offset)
        if (volumes.some(other => other !== volume && other.top > bottom - .08
          && other.base - 1 < bottom + height && contains(sample, other.rings))) return false
      }
    }
    return true
  }
  const entrances = new Map<Parcel, { face: ReturnType<typeof edge>; s: number; score: number }>()
  for (const { volume, face } of volumeFaces) {
    const { parcel, part } = volume
    if (!parcel.entrance || part.floors < 2 || face.length < 2.25 || face.offset(parcel.entrance) < -.55) continue
    const s = THREE.MathUtils.clamp(face.across(parcel.entrance), 1.05, face.length - 1.05)
    if (!fitsWall(volume, face, s, 1.05, ground(...face.at(s)), 2.15)) continue
    const score = gap(face.at(s), parcel.entrance)
    if (score < (entrances.get(parcel)?.score ?? 5)) entrances.set(parcel, { face, s, score })
  }

  for (const volume of volumes) {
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
      const { length, at } = face
      const marketFace = market && parcel.shopCorner && (face === entrance?.face
        || Math.min(gap(at(0), parcel.shopCorner), gap(at(length), parcel.shopCorner)) < .025)
      const vertex = (s: number, y: number, out = 0) => surfacePoint(at(s, out), y)
      const grade = (s: number) => Math.min(ground(...at(s, .045)), top - .34)
      const body = (a: number, b: number, loA: number, loB: number, hiA: number, hiB: number,
        color: number, layer: Finish = 'solid', out = 0) =>
        quad(vertex(a, loA, out), vertex(b, loB, out), vertex(b, hiB, out), vertex(a, hiA, out),
          color, layer, [[a, loA], [b, loB], [b, hiB], [a, hiA]])
      function block(a: number, b: number, lo: number, hi: number, back: number, front: number, color: number) {
        body(a, b, lo, lo, hi, hi, color, 'solid', front)
        quad(vertex(a, lo, back), vertex(a, lo, front), vertex(a, hi, front), vertex(a, hi, back), color)
        quad(vertex(b, lo, front), vertex(b, lo, back), vertex(b, hi, back), vertex(b, hi, front), color)
        quad(vertex(a, hi, front), vertex(b, hi, front), vertex(b, hi, back), vertex(a, hi, back), color)
        quad(vertex(a, lo, back), vertex(b, lo, back), vertex(b, lo, front), vertex(a, lo, front), color)
      }

      const behind = volumes.filter(other => other !== volume && insideRing(at(length * .5, .07), other.rings[0])
        && !other.rings.slice(1).some(ring => insideRing(at(length * .5, .07), ring)))
      const sharedTop = Math.max(-Infinity, ...behind.filter(other => [.12, .88].every(t =>
        insideRing(at(length * t, .07), other.rings[0]))).map(other => other.top))
      if (sharedTop >= top - .015) continue
      if (sharedTop > base + .8) {
        body(0, length, sharedTop, sharedTop, top, top, palette.wall, finish)
        continue
      }

      const eaveBase = top - .18
      body(0, length, eaveBase, eaveBase, top, top, palette.trim)
      if (length > 1.75) block(.02, length - .02, eaveBase, eaveBase + .08, 0, .10, palette.trim)
      const foot = (s: number) => grade(s) + .34
      const firstFloor = base + course + (market && part.floors > 1 ? .28 : 0)
      if (marketFace && part.floors > 1) {
        const cornerEnd = (s: number) => gap(at(s), parcel.shopCorner!) < .025
        // Carry the oak fascia across the main face and its corner return at one datum.
        block(cornerEnd(0) ? -.046 : 0, length + (cornerEnd(length) ? .046 : 0),
          firstFloor - .34, firstFloor + .05, 0, .046, 0x5d634f)
        block(0, length, firstFloor + .05, firstFloor + .115, 0, .075, palette.trim)
      }
      for (let floor = 0; floor < part.floors; floor++) {
        const low = floor === 0 ? foot : () => floor === 1 ? firstFloor : base + floor * course
        const high = Math.min(eaveBase, floor === 0 ? firstFloor : base + (floor + 1) * course)
        const portal = floor === 0 && face === entrance?.face ? entrance : undefined
        const openings: { s: number; width: number; bottom: number; height: number; kind: 'door' | 'market-entry' | 'shop' | 'window' }[] = []
        if (portal) {
          const width = Math.min(market ? 3.2 : plaza ? 1.94 : landmark ? 1.65 : 1.19,
            length - .95, 2 * (Math.min(portal.s, length - portal.s) - .32))
          const bottom = Math.max(grade(portal.s - width / 2), grade(portal.s + width / 2)) + .025
          const doorHeight = Math.min(plaza ? 2.79 : market ? 2.38 : landmark ? 2.45 : 2.17,
            high - bottom - (market ? .37 : .18))
          if (doorHeight > 1.86 && fitsWall(volume, face, portal.s, width, bottom, doorHeight)) {
            openings.push({ s: portal.s, width, bottom, height: doorHeight, kind: market ? 'market-entry' : 'door' })
          }
        }
        const shop = floor === 0 && (groundShop || marketFace) && length >= 2.8
        const bays = length < 2.75 ? 0 : Math.max(1, Math.round(length / (palette.bay + (shop ? .65 : 0))))
        const bayWidth = length / Math.max(bays, 1)
        const grouped = parcel.character === 'low' && face === entrance?.face && length > 12
        const placements = grouped ? [
          { s: length * .15, width: 1.58 }, { s: length * .30, width: .92 },
          { s: length * .49, width: floor ? 1.34 : .80 },
          { s: length * .70, width: 1.74 }, { s: length * .83, width: 1.36 },
        ] : Array.from({ length: bays }, (_, i) => ({
          s: bayWidth * (i + .5),
          width: Math.min(bayWidth - .72, shop ? 2.13 : floor === 0 ? 1.13 : parcel.finish === 'brick' ? 1.3 : 1.08),
        }))
        for (const { s, width } of placements) {
          if (openings.some(opening => Math.abs(s - opening.s) < (width + opening.width) / 2 + .34)) continue
          const sillGrade = Math.max(grade(s - width / 2), grade(s), grade(s + width / 2))
          const bottom = floor === 0 ? Math.max(sillGrade + (shop ? .48 : .86), base + .26) : low(s) + .73
          const openingHeight = Math.min(shop ? 1.75 : grouped ? (width > 1.4 ? 1.03 : 1.20) : 1.51, high - bottom - .20)
          if (openingHeight >= .57 && fitsWall(volume, face, s, width, bottom, openingHeight)) {
            openings.push({ s, width, bottom, height: openingHeight, kind: shop ? 'shop' : 'window' })
          }
        }
        openings.sort((a, b) => a.s - b.s)

        function masonry(a: number, b: number) {
          if (b - a < .001) return
          const pieces = floor === 0 ? Math.ceil((b - a) / 1.4) : 1
          for (let n = 0; n < pieces; n++) {
            const left = THREE.MathUtils.lerp(a, b, n / pieces)
            const right = THREE.MathUtils.lerp(a, b, (n + 1) / pieces)
            const loA = Math.min(low(left), high), loB = Math.min(low(right), high)
            body(left, right, loA, loB, high, high, palette.wall, finish)
            if (floor === 0) body(left, right, grade(left) - .35, grade(right) - .35, loA, loB, palette.base)
          }
        }

        let start = 0
        for (const { s, width, bottom, height: openingHeight, kind } of openings) {
          const a = s - width / 2, b = s + width / 2, head = bottom + openingHeight
          const door = kind === 'door' || kind === 'market-entry'
          masonry(start, a)
          start = b
          body(a, b, head, head, high, high, palette.wall, finish)
          if (!door) {
            body(a, b, low(a), low(b), bottom, bottom, palette.wall, finish)
            if (!floor) body(a, b, grade(a) - .35, grade(b) - .35, low(a), low(b), palette.base)
          } else {
            body(a, b, grade(a) - .35, grade(b) - .35, bottom, bottom, palette.base)
          }

          const depth = door ? -.25 : -.18
          const stone = plaza && door ? 0xd7b58c : palette.trim
          const arch = plaza && door
          if (!arch) block(a, b, head, head + .085, depth, .035, stone)
          block(a - .038, a + .035, bottom, head, depth, .022, palette.trim)
          block(b - .035, b + .038, bottom, head, depth, .022, palette.trim)
          block(a - .045, b + .045, bottom - .06, bottom, depth, door ? .012 : .095, palette.trim)
          const glass = [0x435454, 0x526464, 0x637275][(index + floor + Math.round(s)) % 3]
          if (kind === 'market-entry') {
            const jamb = b - Math.min(1.04, width * .42)
            const stall = Math.min(bottom + .41, head - .75)
            const oak = 0x646d53
            block(a + .035, jamb, bottom, stall, depth - .06, depth, oak)
            block(a + .035, jamb, stall, head, depth - .06, depth, glass)
            block(jamb, b - .035, bottom, head, depth - .06, depth, 0x50625d)
            block(jamb - .036, jamb + .045, bottom, head, depth, depth + .06, oak)
            block(a + .035, b - .035, head - .43, head - .39, depth, depth + .04, oak)
            block(jamb + .13, jamb + .17, bottom + .88, bottom + 1.10, depth, depth + .07, 0xb59564)
            continue
          }
          if (arch) {
            const spring = head - .54
            const oak = 0x63422e
            block(a + .035, b - .035, bottom, spring, depth - .05, depth, oak)
            block(s - .025, s + .025, bottom, spring, depth, depth + .034, 0x3f2e22)
            block(a + .09, b - .09, spring - .035, spring + .025, depth, depth + .06, stone)
            block(s + .1, s + .22, bottom + .97, bottom + 1.01, depth, depth + .055, 0xb59564)
            block(a - .14, a, bottom, spring, 0, .055, stone)
            block(b, b + .14, bottom, spring, 0, .055, stone)
            const shoulder = (x: number) => spring + .54 * Math.sqrt(Math.max(0, 1 - ((x - s) / (width / 2)) ** 2))
            for (let i = 0; i < 12; i++) {
              const x = a + width * i / 12, next = a + width * (i + 1) / 12
              const lo = shoulder(x), hi = shoulder(next)
              body(x, next, spring, spring, lo, hi, glass, 'solid', depth)
              body(x, next, lo, hi, head + .09, head + .09, palette.wall, finish)
              quad(vertex(x, lo, depth), vertex(next, hi, depth), vertex(next, hi, .05), vertex(x, lo, .05), stone)
              body(x, next, lo - .06, hi - .06, lo + .115, hi + .115, stone, 'solid', .05)
            }
            block(s - .075, s + .075, head + .04, head + .16, 0, .075, stone)
            continue
          }
          const surround = door && landmark ? .15 : .065
          const panel = bottom + openingHeight * (door ? .74 : .69)
          block(a + .036, b - .036, bottom, door ? panel : head, depth - .06, depth, door ? palette.wood : glass)
          if (door) block(a + .034, b - .034, panel, head, depth - .06, depth, glass)
          block(a + .06, b - .06, panel - .04, panel + .014, depth, depth + .035, palette.wood)
          block(s - .028, s + .028, door ? panel : bottom, head, depth, depth + .031, palette.wood)
          if (door) {
            block(b - .24, b - .15, bottom + .97, bottom + 1.004, depth, depth + .047, 0xb59564)
            if (landmark) {
              block(a - surround, a - .038, bottom, head, 0, .055, palette.trim)
              block(b + .038, b + surround, bottom, head, 0, .055, palette.trim)
              block(a - .18, b + .18, head + .085, head + .15, 0, .16, palette.trim)
            }
          } else if (kind === 'window' && floor > 0 && length / bays > 2.35 && index % 3 === 0 && floor % 2 === 1) {
            block(a - .29, a - .075, bottom + .045, head - .07, 0, .035, palette.wood)
            block(b + .075, b + .29, bottom + .045, head - .07, 0, .035, palette.wood)
          }
        }
        masonry(start, length)
      }
    }

    const [outer, ...holes] = rings
    const outline = outer.flatMap((a, i) => {
      const b = outer[(i + 1) % outer.length]
      return gap(a, b) > .025 ? [edge(a, b)] : []
    })
    const longest = outline.reduce((a, b) => a.length > b.length ? a : b)
    if (part.roof) {
      for (const [a, b, c] of part.roof) {
        roofFace([a[0], top + a[2], a[1]], [b[0], top + b[2], b[1]], [c[0], top + c[2], c[1]], palette.tile, 'tile', longest)
      }
    } else if (!holes.length && part.floors > 1 && outline.every(face => outer.every(point => face.offset(point) < .025))) {
      // Clip every hip plane against its neighbours and a small upper plateau.
      const planes = [...outline.filter((axis, i) => !outline.slice(0, i).some(other => outer.every(point =>
        Math.abs(axis.offset(point) - other.offset(point)) < .002)))
        .map(axis => ({ axis, y: (p: Point) => -.34 * axis.offset(p) })),
        { axis: longest, y: () => 1.55 }]
      for (const plane of planes) {
        const polygon = planes.filter(other => other !== plane)
          .reduce((points, other) => clip(points, p => other.y(p) - plane.y(p)), outer)
        const [first, ...rest] = polygon
        for (let i = 1; i < rest.length; i++) roofFace(surfacePoint(first, top + plane.y(first)),
          surfacePoint(rest[i - 1], top + plane.y(rest[i - 1])), surfacePoint(rest[i], top + plane.y(rest[i])),
          palette.tile, 'tile', plane.axis)
      }
    } else {
      const vertices = [...outer, ...holes.flat()]
      const triangles = THREE.ShapeUtils.triangulateShape(shape(outer), holes.map(shape))
      if (part.floors >= 3) {
        // A low tile pitch follows complex perimeters and falls back to the eaves around each courtyard.
        const distanceToEave = (p: Point) => faces.reduce((best, face) => {
          const reach = gap(p, face.at(THREE.MathUtils.clamp(face.across(p), 0, face.length)))
          return Math.min(reach, best)
        }, Infinity)
        const rise = (p: Point) => Math.min(1.55, .32 * distanceToEave(p))
        const lifted = (p: Point) => surfacePoint(p, top + rise(p))
        const normalAt = ([x, z]: Point) => {
          const span = .46
          return new THREE.Vector3(rise([x - span, z]) - rise([x + span, z]), 2 * span,
            rise([x, z - span]) - rise([x, z + span])).normalize()
        }
        for (const [a, b, c] of triangles) tessellate(vertices[a], vertices[b], vertices[c], (p, q, r) => {
          roofFace(lifted(p), lifted(q), lifted(r), palette.tile, 'tile', longest, normalAt)
        })
        continue
      }
      // Lower wings take a flat deck behind a tile-capped parapet.
      for (const [a, b, c] of triangles) roofFace(surfacePoint(vertices[a], top),
        surfacePoint(vertices[b], top), surfacePoint(vertices[c], top), palette.base, 'render', longest)
      for (const face of faces) {
        const point = (s: number, y: number, out: number) => surfacePoint(face.at(s, out), y)
        const { length } = face
        const cap = top + .28
        quad(point(0, top, 0), point(length, top, 0), point(length, cap, 0), point(0, cap, 0), palette.trim)
        quad(point(length, top, -.13), point(0, top, -.13), point(0, cap, -.13), point(length, cap, -.13), palette.trim)
        quad(point(0, cap, 0), point(length, cap, 0), point(length, cap, -.13), point(0, cap, -.13), palette.tile)
      }
    }
  }
  for (const [finish, batch] of batches) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.positions, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(batch.colors, 3))
    geometry.setAttribute('envelopeUv', new THREE.Float32BufferAttribute(batch.uv, 2))
    geometry.computeVertexNormals()
    const normals = geometry.getAttribute('normal')
    for (const [i, normal] of batch.smooth) normals.setXYZ(i, normal.x, normal.y, normal.z)
    const mesh = new THREE.Mesh(geometry, material(finish))
    mesh.name = `Calvo Sotelo ${finish}`
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
}
