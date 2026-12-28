import type { Point } from './roads.ts'
import type { edge, Parcel, Part, Finish, Vertex, CalvoBuildingsSession } from './calvo-buildings.ts'
import type { Elevation } from './corridor-profile.ts'

export type AddFloorInput = {
  floor: number
  foot: (s: number) => number
  firstFloor: number
  base: number
  course: number
  eaveBase: number
  face: { length: number; at: (s: number, out?: number) => Point; across: ([x, z]: Point) => number; offset: ([x, z]: Point) => number }
  entrance: { face: ReturnType<typeof edge>; s: number; score: number } | undefined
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
  }
  landmark: boolean
  plaza: boolean
  market: boolean
  length: number
  grade: (s: number) => number
  groundShop: boolean
  marketFace: boolean | undefined
  palette:
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
  parcel: Parcel
  body: (a: number, b: number, loA: number, loB: number, hiA: number, hiB: number, color: number, layer?: Finish, out?: number) => void
  finish: 'render' | 'brick'
  block: (a: number, b: number, lo: number, hi: number, back: number, front: number, color: number) => void
  index: number
  vertex: (s: number, y: number, out?: number) => Vertex
}

export type PrepareFaceInput = {
  face: { length: number; at: (s: number, out?: number) => Point; across: ([x, z]: Point) => number; offset: ([x, z]: Point) => number }
  market: boolean
  parcel: Parcel
  entrance: { face: ReturnType<typeof edge>; s: number; score: number } | undefined
  ground: Elevation
  top: number
  owner: CalvoBuildingsSession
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
  }
  base: number
  palette:
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
  finish: 'render' | 'brick'
  course: number
  part: Part
}

export type RoofDeckInput = {
  outer: Point[]
  holes: Point[][]
  part: Part
  top: number
  faces: { length: number; at: (s: number, out?: number) => Point; across: ([x, z]: Point) => number; offset: ([x, z]: Point) => number }[]
  palette:
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
    | { wall: number; base: number; trim: number; wood: number; tile: number; bay: number }
  longest: { length: number; at: (s: number, out?: number) => Point; across: ([x, z]: Point) => number; offset: ([x, z]: Point) => number }
}
