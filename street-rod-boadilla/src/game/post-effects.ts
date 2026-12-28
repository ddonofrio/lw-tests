import * as THREE from 'three'
import { type KindId, kinds, type Kind, type Loose } from './collision.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Place } from './chassis.ts'
import type { Scratch, Graze } from '../rally-car.ts'
import type { GroundScars } from './ground-scars.ts'
import type { Particles } from './particles.ts'
import type { Debris } from './debris.ts'
import type { FallShadows } from './fall-shadows.ts'
import type { Beat } from './chase.ts'
import {
  take,
  crownOf,
  leaves,
  shed,
  bare,
  lampOf,
  lightOf,
  twinkle,
  shine,
  shatter,
  detach,
  cast,
  lean,
  shake,
  glint,
  puff,
  smear,
  rake,
} from './post-details.ts'
import {
  strikeSign,
  strikeLamp,
  strikeTree,
  strike,
  scatterFragments,
  positionFoot,
  scatterChips,
  snapTree,
  breakTree,
  directFall,
  tearSign,
} from './post-strikes.ts'
import { stand, fall, drag, sail, tumble, drop, comeOut, land, blast } from './post-motion.ts'
import type { Drive } from './course.ts'
import { isRod } from './rods.ts'

export type PostSound = {
  thud(level: number): void
  clang(level: number): void
  knock(level: number): void
  scrape?(level: number): void
  boom?(strength: number): void
  tube?(level: number, pitch?: number): void // a thin steel tube rings
  iron?(level: number): void // cast iron tolls
  glass?(level: number): void // a pane breaks
  wood?(level: number): void // wood splits
  brush?(level: number): void // leaves
}

const fallen = ['fallenSign', 'plate', 'fallenPole', 'lantern', 'fallenTree', 'branch'] as const

export type Fallen = (typeof fallen)[number]

export const isFallen = (kind: KindId): kind is Fallen => (fallen as readonly string[]).includes(kind)

export const isPost = (kind: KindId) => Boolean((kinds[kind] as Kind).post) || kind === 'sign' || isFallen(kind)

// How a post swings when something shakes it: rad for each m/s and at the most, swings per second and seconds until it dies down.
type Swing = { each: number; most: number; rate: number; fades: number }

export const swings: Partial<Record<KindId, Swing>> = {
  sign: { each: 0.035, most: 0.3, rate: 7, fades: 0.55 },
  lamppost: { each: 0.0035, most: 0.07, rate: 4.2, fades: 0.9 },
  tallLamp: { each: 0.004, most: 0.08, rate: 3.1, fades: 1.2 },
  mast: { each: 0.002, most: 0.02, rate: 2.2, fades: 1.6 },
  tree: { each: 0.0045, most: 0.1, rate: 2.4, fades: 0.8 },
  youngTree: { each: 0.008, most: 0.14, rate: 2.9, fades: 0.9 },
}

// The light of a lamp once something has shaken it.
type Lamp = {
  material: THREE.MeshLambertMaterial
  tint: THREE.Color
  state: 'lit' | 'flickers' | 'dead'
  age: number
  spills: number
  next: number
}

// The top of a tree: its colour, its size in metres, and the leaves that it still has to shed.
export type Crown = { tint: THREE.Color; wide: number; tall: number; leaves: number; owed: number }

export type Post = {
  model: THREE.Object3D
  position: THREE.Vector3
  quaternion: THREE.Quaternion // its own place, for the next drive
  leanX: number
  leanZ: number // where it leaned before, and leans now, as a turn about a level axis in radians
  toX: number
  toZ: number
  since: number // seconds since it began to go there
  quick: number // seconds that it takes
  swayX: number
  swayZ: number
  sway: number // the way it swings, and the seconds since
  swing: Swing
  settled: boolean
  parts: { part: THREE.Object3D; position: THREE.Vector3; quaternion: THREE.Quaternion; visible: boolean }[]
  marks: THREE.Object3D[]
  restore?: () => void
  bounces: number
  knocks: number
  lamp?: Lamp
  crown?: Crown
  way?: number // in which a falling branch lies
  turned: number // radians that a piece without a rod has tumbled
  down: boolean // it lies, and its shadow is on the map
  out: boolean // it has left its place
}

export const up = new THREE.Vector3(0, 1, 0)

function tinted(geometry: THREE.BufferGeometry, tint: (face: number, y: number) => THREE.Color) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry,
    { position } = flat.attributes,
    colors = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++)
    tint(Math.floor(i / 3), (position.getY(i - (i % 3)) + position.getY(i - (i % 3) + 1) + position.getY(i - (i % 3) + 2)) / 3).toArray(
      colors,
      3 * i,
    )
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  flat.deleteAttribute('uv')
  flat.computeVertexNormals()
  if (flat !== geometry) geometry.dispose()
  return flat
}

const bark = new THREE.Color(0x5b4130),
  sapwood = new THREE.Color(0xdcbc8a),
  heart = new THREE.Color(0xc79f68),
  soil = new THREE.Color(0x4a3626)

function ragged() {
  const shape = new THREE.CylinderGeometry(1, 1.04, 1, 7, 4, true, -1.15, 2.3).translate(0, 0.5, 0),
    { position } = shape.attributes
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i),
      column = i % 8,
      side = column === 0 || column === 7
    if (y > 0.99 || y < 0.01)
      position.setY(i, y + (y > 0.5 ? -1 : 1) * (side ? 0.38 : 0.16 * Math.abs(Math.sin(column * 2.3 + (y > 0.5 ? 0 : 2)))))
  }
  return tinted(shape, face => (face % 5 ? sapwood : heart))
}

// What a snapped trunk leaves: bark below, and a pale crown of splinters.
function stub() {
  const shape = new THREE.CylinderGeometry(1, 1.2, 1, 9, 2, false).translate(0, 0.5, 0),
    { position } = shape.attributes
  for (let i = 0; i < position.count; i++)
    if (position.getY(i) > 0.99) position.setY(i, 0.85 + 0.32 * Math.abs(Math.sin(5.1 * position.getX(i) + 3.7 * position.getZ(i))))
  return tinted(shape, (_, y) => (y > 0.78 ? sapwood : bark))
}

function rootBall() {
  const shape = new THREE.IcosahedronGeometry(1, 1),
    { position } = shape.attributes,
    spot = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    spot.fromBufferAttribute(position, i)
    spot.multiplyScalar(1 + 0.22 * Math.sin(7 * spot.x + 5 * spot.y + 9 * spot.z))
    position.setXYZ(i, spot.x, Math.min(0.12, spot.y * 0.8), spot.z)
  }
  return tinted(shape, face => (face % 6 ? soil : bark))
}

// A branch along y, 2 long, with twigs and tufts of leaves towards the thin end.
export function bough(leaf: THREE.Color) {
  const parts = [tinted(new THREE.CylinderGeometry(0.03, 0.1, 2, 6), (_, y) => (y < -0.98 ? sapwood : bark))]
  const dark = leaf.clone().multiplyScalar(0.72)
  for (const [y, turn, out, size] of [
    [-0.1, 0.4, 0.42, 0.3],
    [0.25, 2.6, 0.5, 0.36],
    [0.5, 4.5, 0.4, 0.34],
    [0.75, 1.3, 0.3, 0.32],
    [1, 3.4, 0.06, 0.34],
  ]) {
    const reach = new THREE.Vector3(out * Math.cos(turn), 0.3, out * Math.sin(turn))
    parts.push(
      tinted(
        new THREE.CylinderGeometry(0.012, 0.035, reach.length(), 4)
          .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, reach.clone().normalize()))
          .translate(reach.x / 2, y - 0.15, reach.z / 2),
        () => bark,
      ),
    )
    parts.push(
      tinted(new THREE.IcosahedronGeometry(size, 0).scale(1, 0.8, 1).translate(reach.x, y, reach.z), face => (face % 3 ? leaf : dark)),
    )
  }
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}

export function createPostEffects(...args: ConstructorParameters<typeof PostEffectsSession>) {
  return new PostEffectsSession(...args).api()
}

export class PostEffectsSession {
  models
  car
  scars
  particles
  debris
  shadows
  sound
  camera
  refreshShadows
  random
  posts
  axis = new THREE.Vector3()
  turn = new THREE.Quaternion()
  along = new THREE.Vector3()
  foot = new THREE.Vector3()
  band
  paint
  strip
  broken
  roots
  pale
  wooden
  spread
  place: Place
  dragging = false
  dragged = false
  named
  constructor({
    models,
    car,
    scars,
    particles,
    debris,
    shadows,
    sound,
    camera,
    refreshShadows,
    random,
  }: {
    models: Pick<ReadonlyMap<number, THREE.Object3D>, 'get'>
    car: { scratch(mark: Scratch | Graze): unknown }
    scars: Pick<GroundScars, 'mark'>
    particles: Pick<Particles, 'emit'>
    debris: Pick<Debris, 'throw'>
    shadows: Pick<FallShadows, 'cast'>
    sound: PostSound
    camera: { direct(beat: Beat, scale?: number): void }
    refreshShadows(): void
    random: () => number
  }) {
    this.models = models
    this.car = car
    this.scars = scars
    this.particles = particles
    this.debris = debris
    this.shadows = shadows
    this.sound = sound
    this.camera = camera
    this.refreshShadows = refreshShadows
    this.random = random

    this.posts = new Map<number, Post>() // by obstacle, and the plate of a sign by the negative of it

    // Paint of the car on the pole: an uneven band that hugs it.
    this.band = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true, -1.1, 2.2).translate(0, 0.5, 0)
    this.paint = new THREE.MeshLambertMaterial({ color: 0x13899b, side: THREE.DoubleSide })
    // Bare wood with a ragged edge above and below, on a third of the trunk.
    this.strip = ragged()
    this.broken = stub()
    this.roots = rootBall()
    this.pale = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
    this.wooden = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide })
    this.spread = (reach: number) => (random() * 2 - 1) * reach
    this.place = { x: 0, y: 0, z: 0 }

    this.named = ({ model }: Post, name: string) => model.children.filter(({ userData }) => userData.part === name)
  }
  take = take.bind(this)

  crownOf = crownOf.bind(this)

  leaves = leaves.bind(this)

  shed = shed.bind(this)

  bare = bare.bind(this)

  lampOf = lampOf.bind(this)

  lightOf = lightOf.bind(this)

  twinkle = twinkle.bind(this)

  shine = shine.bind(this)

  shatter = shatter.bind(this)

  detach = detach.bind(this)

  cast = cast.bind(this)

  lean = lean.bind(this)

  shake = shake.bind(this)

  glint = glint.bind(this)

  puff = puff.bind(this)

  smear = smear.bind(this)

  rake = rake.bind(this)

  strikeSign = strikeSign.bind(this)

  strikeLamp = strikeLamp.bind(this)

  strikeTree = strikeTree.bind(this)

  strike = strike.bind(this)

  stand = stand.bind(this)

  fall = fall.bind(this)

  drag = drag.bind(this)

  sail = sail.bind(this)

  tumble = tumble.bind(this)

  drop = drop.bind(this)

  comeOut = comeOut.bind(this)

  land = land.bind(this)

  blast = blast.bind(this)

  // Whether this body is one of these and has been drawn.
  onShow = (drive: Drive, body: Loose, seconds: number, fraction: number) => {
    let post = isFallen(body.kind) ? this.posts.get(body.id) : undefined
    if (body.order && !post?.out && body.id > 0 && body.age < 0.5 && body.kind !== 'plate' && body.ghost > 1e3)
      post = this.comeOut(drive, body)
    if (!post) return isFallen(body.kind)
    if (isRod(body)) this.fall(drive, body, post, seconds, fraction)
    else if (body.kind === 'plate') this.sail(body, post, fraction)
    else this.tumble(drive, body, post, seconds, fraction)
    this.land(drive, body, post)
    return true
  }

  onRender = (seconds: number) => {
    if (this.dragging) this.dragging = false
    else if (this.dragged) this.sound.scrape?.(0)
    this.dragged = this.dragging
    for (const post of this.posts.values()) if (!post.settled) this.stand(post, seconds)
  }

  onReset = () => {
    if (this.dragged) this.sound.scrape?.(0)
    this.dragged = this.dragging = false
    for (const [id, { model, position, quaternion, parts, marks, restore }] of this.posts) {
      restore?.()
      for (const mark of marks) mark.removeFromParent()
      if (id < 0) {
        model.removeFromParent()
        continue
      }
      model.position.copy(position)
      model.quaternion.copy(quaternion)
      for (const { part, position, quaternion, visible } of parts) {
        part.position.copy(position)
        part.quaternion.copy(quaternion)
        part.visible = visible
        part.castShadow = true
      }
    }
    if (this.posts.size) this.refreshShadows()
    this.posts.clear()
  }

  onDispose = () => {
    for (const shape of [this.band, this.strip, this.broken, this.roots]) shape.dispose()
    for (const material of [this.paint, this.pale, this.wooden]) material.dispose()
  }

  api() {
    const owner = this
    return {
      strike: owner.strike,
      blast: owner.blast,
      show: this.onShow,
      render: this.onRender,
      get busy() {
        return owner.posts.size > 0
      },
      reset: this.onReset,
      dispose: this.onDispose,
    }
  }
  scatterFragments = scatterFragments.bind(this)

  positionFoot = positionFoot.bind(this)

  scatterChips = scatterChips.bind(this)

  snapTree = snapTree.bind(this)

  breakTree = breakTree.bind(this)

  directFall = directFall.bind(this)

  tearSign = tearSign.bind(this)
}
