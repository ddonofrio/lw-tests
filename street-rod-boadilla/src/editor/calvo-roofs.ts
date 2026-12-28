import * as THREE from 'three'
import { type CalvoBuildingsSession, shape, tessellate, surfacePoint, gap } from './calvo-buildings.ts'
import type { RoofDeckInput, PrepareFaceInput } from './calvo-facade-types.ts'
import { roofPitch, createBody } from './calvo-geometry.ts'

export function roofDeck(this: CalvoBuildingsSession, inputData: RoofDeckInput) {
  const { outer, holes, part, top, faces, palette, longest } = inputData

  const vertices = [...outer, ...holes.flat()]
  const triangles = THREE.ShapeUtils.triangulateShape(shape(outer), holes.map(shape))
  if (part.floors >= 3) {
    const { lifted, normalAt } = roofPitch(top, faces)
    for (const [a, b, c] of triangles)
      tessellate(vertices[a], vertices[b], vertices[c], (p, q, r) => {
        this.roofFace(lifted(p), lifted(q), lifted(r), palette.tile, 'tile', longest, normalAt)
      })
    return
  }
  // Lower wings take a flat deck behind a tile-capped parapet.
  for (const [a, b, c] of triangles)
    this.roofFace(
      surfacePoint(vertices[a], top),
      surfacePoint(vertices[b], top),
      surfacePoint(vertices[c], top),
      palette.base,
      'render',
      longest,
    )
  for (const face of faces) {
    const point = (s: number, y: number, out: number) => surfacePoint(face.at(s, out), y)
    const { length } = face
    const cap = top + 0.28
    this.quad(point(0, top, 0), point(length, top, 0), point(length, cap, 0), point(0, cap, 0), palette.trim)
    this.quad(point(length, top, -0.13), point(0, top, -0.13), point(0, cap, -0.13), point(length, cap, -0.13), palette.trim)
    this.quad(point(0, cap, 0), point(length, cap, 0), point(length, cap, -0.13), point(0, cap, -0.13), palette.tile)
  }
}

export function prepareFace(this: CalvoBuildingsSession, inputData: PrepareFaceInput) {
  const { face, market, parcel, entrance, ground, top, owner, volume, base, palette, finish } = inputData
  const { course, part } = inputData

  const { length, at } = face
  const marketFace =
    market &&
    parcel.shopCorner &&
    (face === entrance?.face || Math.min(gap(at(0), parcel.shopCorner), gap(at(length), parcel.shopCorner)) < 0.025)
  const vertex = (s: number, y: number, out = 0) => surfacePoint(at(s, out), y)
  const grade = (s: number) => Math.min(ground(...at(s, 0.045)), top - 0.34)
  const body = createBody(this.quad, vertex)
  function block(a: number, b: number, lo: number, hi: number, back: number, front: number, color: number) {
    body(a, b, lo, lo, hi, hi, color, 'solid', front)
    owner.quad(vertex(a, lo, back), vertex(a, lo, front), vertex(a, hi, front), vertex(a, hi, back), color)
    owner.quad(vertex(b, lo, front), vertex(b, lo, back), vertex(b, hi, back), vertex(b, hi, front), color)
    owner.quad(vertex(a, hi, front), vertex(b, hi, front), vertex(b, hi, back), vertex(a, hi, back), color)
    owner.quad(vertex(a, lo, back), vertex(b, lo, back), vertex(b, lo, front), vertex(a, lo, front), color)
  }

  const sharedTop = this.adjoiningVolumes(volume, length, at)
  if (sharedTop >= top - 0.015) return
  if (sharedTop > base + 0.8) {
    body(0, length, sharedTop, sharedTop, top, top, palette.wall, finish)
    return
  }

  const eaveBase = top - 0.18
  body(0, length, eaveBase, eaveBase, top, top, palette.trim)
  if (length > 1.75) block(0.02, length - 0.02, eaveBase, eaveBase + 0.08, 0, 0.1, palette.trim)
  const foot = (s: number) => grade(s) + 0.34
  const firstFloor = base + course + (market && part.floors > 1 ? 0.28 : 0)
  if (marketFace && part.floors > 1) {
    const cornerEnd = (s: number) => gap(at(s), parcel.shopCorner!) < 0.025
    this.addFascia(length, block, firstFloor, cornerEnd)
    block(0, length, firstFloor + 0.05, firstFloor + 0.115, 0, 0.075, palette.trim)
  }

  return { body, grade, vertex, block, foot, firstFloor, eaveBase, marketFace, length, at }
}
