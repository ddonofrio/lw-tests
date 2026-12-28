import { MathUtils, Quaternion, Vector3 } from 'three'
import { driver } from '../../characters/driver.ts'
import { buildFigure, type Figure } from '../../characters/figure.ts'
import type { Piece } from '../../characters/loft.ts'
import { createBody, type Body } from '../driver-body.ts'
import { createFootShadow } from '../../characters/foot-shadow.ts'

export type Role = 'protagonist' | 'Dani' | 'Rulo'
const looks = {
  protagonist: [0x365985, 0xacc7cb, 0xe6e1d6, 0x32221d, 0xc58b67, 0xd7d8ce],
  Dani: [0x99432c, 0x732f26, 0xd6ac60, 0x4a2d21, 0xc78c67, 0xf1dfc1],
  Rulo: [0x211e26, 0x524953, 0x332832, 0x241714, 0xaf7759, 0x2d211b],
}

// Keep the driver's skeleton and joint order so all wheel and accident poses still fit.
function fabrics(role: Role) {
  const [suit, trim, shirt, hair, skin, boot] = looks[role]
  return {
    ...driver.palette,
    suit,
    suitShade: trim,
    band: suit,
    shirt,
    hair,
    skin,
    skinShade: 0x995a46,
    boot,
    glove: skin,
    jeans: role === 'Dani' ? 0x485873 : 0x273b57,
    sole: 0x857a70,
    mouth: 0x512d28,
  }
}

export function costume(role: Role): Figure {
  const palette = fabrics(role)
  const pieces: Piece[] = driver.pieces.filter(p => p.bone === 'head' && p.at[1] > 1.63 && p.at[1] !== 1.713)
  const lofts = driver.lofts
    .filter(l => l.bones !== 'helmet')
    .map(l => {
      if (l.bones === 'hips') return { ...l, color: 'jeans' }
      if (String(l.bones).startsWith('thigh')) return { ...l, color: 'jeans' }
      if (l.bones === 'bare' && role === 'Rulo')
        return {
          ...l,
          rings: [
            { at: [0, 1.41, -0.081] as const, rx: 0.144, front: 0.034, back: 0.059 },
            { at: [0, 1.55, -0.058] as const, rx: 0.108, front: 0.042, back: 0.065 },
            ...l.rings,
          ],
        }
      return l
    })
  return dress(role, palette, lofts, pieces)
}

function dress(role: Role, palette: Figure['palette'], lofts: Figure['lofts'], pieces: Piece[]) {
  const joints = { ...driver.joints }
  if (role === 'Dani') addFist(joints, pieces)
  for (const [joint, y] of [
    ['brows', 1.714],
    ['lips', 1.61],
    ['grin', 1.61],
  ] as const)
    joints[joint] = { parent: 'head', at: [0, y, 0.09] }
  for (const side of [-1, 1]) {
    pieces.push({
      bone: 'brows',
      color: 'hair',
      at: [side * 0.033, 1.712, 0.087],
      box: [0.043, 0.009, 0.01],
      turn: [0, side * 16, -4 * side],
    })
    pieces.push({
      bone: 'grin',
      color: 'white',
      at: [side * 0.014, 1.611, 0.092],
      box: [0.031, 0.009, 0.009],
      turn: [0, side * 13, side * 14],
    })
  }
  pieces.push({ bone: 'lips', color: 'mouth', at: [0, 1.61, 0.092], box: [0.042, 0.006, 0.009], bevel: 0.002 })
  detail(pieces, role)
  return {
    ...driver,
    name: role,
    palette,
    lofts,
    pieces,
    joints,
    height: role === 'Rulo' ? 2.17 : role === 'Dani' ? 2.08 : 2.04,
    faces: { helmet: ['bare', 'lips'], bare: ['bare', 'lips'], smile: ['bare', 'grin'] },
  }
}

function addFist(joints: Figure['joints'], pieces: Piece[]) {
  joints.fist = { parent: 'foreArmL', at: [0.2, 0.89, 0] }
  pieces.push({ bone: 'fist', color: 'glove', at: [0.2, 0.841, 0], box: [0.078, 0.102, 0.087], bevel: 0.018 })
  for (let i = 0; i < 4; i++)
    pieces.push({ bone: 'fist', color: 'glove', at: [0.231, 0.811, 0.036 - i * 0.023], box: [0.041, 0.055, 0.022], bevel: 0.009 })
  pieces.push({ bone: 'fist', color: 'glove', at: [0.196, 0.844, 0.073], box: [0.041, 0.039, 0.096], bevel: 0.018, turn: [9, 0, 0] })
}

function detail(pieces: Piece[], role: Role) {
  if (role !== 'Dani') {
    pieces.push({
      bone: 'chest',
      color: 'shirt',
      at: [0, 1.319, 0.148],
      plate: [
        [-0.065, 0.16],
        [0.065, 0.16],
        [0.05, -0.21],
        [-0.05, -0.21],
      ],
      depth: 0.09,
      turn: [-6, 0, 0],
    })
    for (const s of [-1, 1]) {
      pieces.push({
        bone: 'chest',
        color: 'suitShade',
        at: [s * 0.078, 1.425, 0.115],
        box: [0.049, 0.135, 0.036],
        turn: [-17, 16 * s, -20 * s],
      })
      pieces.push({ bone: 'chest', color: 'suitShade', at: [s * 0.117, 1.317, 0.112], box: [0.076, 0.016, 0.026], turn: [0, 26 * s, 0] })
    }
  } else {
    pieces.push({ bone: 'chest', color: 'suitShade', at: [0, 1.455, -0.089], box: [0.288, 0.165, 0.129], bevel: 0.05 })
    for (const s of [-1, 1])
      pieces.push({ bone: 'chest', color: 'shirt', at: [s * 0.031, 1.417, 0.12], box: [0.009, 0.155, 0.01], turn: [-23, 0, 4 * s] })
  }
  for (let i = -2; i <= 2; i++) {
    const long = role === 'Rulo' && Math.abs(i) === 2
    pieces.push({
      bone: 'head',
      color: 'hair',
      at: [i * (long ? 0.044 : 0.032), long ? 1.64 : 1.767 + 0.009 * Math.cos(4 * i), long ? 0.005 : 0.057 - 0.007 * i * i],
      box: long ? [0.044, 0.29, 0.12] : [0.052, role === 'protagonist' ? 0.084 : 0.06, 0.073],
      bevel: 0.019,
      turn: [-9, 6 * i, long ? -i * 3 : role === 'Dani' ? i * -9 : 24],
    })
  }
}

export function student(index: number) {
  const plan = costume(index % 2 ? 'protagonist' : 'Dani')
  const suit = [0x4c6450, 0x714459, 0x695994, 0xa27035, 0x436a7a][index]
  Object.assign(plan.palette, { suit, band: suit, suitShade: suit, shirt: 0xc2b895, hair: index % 2 ? 0x261d1e : 0x9a6636 })
  plan.height = 1.86 + 0.06 * index
  return actor(plan)
}

export function actor(role: Role | Figure, body?: Body) {
  const performer = body ?? createBody(buildFigure(typeof role === 'string' ? costume(role) : role), () => 0)
  const { group } = performer.figure
  const shadow = createFootShadow()
  shadow.scale.set(0.4, 1, 0.32)
  return {
    step: undefined as (() => void) | undefined,
    footfall: 0,
    stride: role === 'Dani' ? 0.677 : 0.64,
    body: performer,
    group,
    shadow,
    dispose() {
      shadow.removeFromParent()
      shadow.geometry.dispose()
      shadow.material.dispose()
      if (!body) performer.figure.dispose()
    },
  }
}
export type Actor = ReturnType<typeof actor>
export const v = (x: number, y: number, z: number) => new Vector3(x, y, z)
export const ease = (time: number, start: number, end: number) => MathUtils.smoothstep(time, start, end)
export const clamp = (value: number) => MathUtils.clamp(value, 0, 1)
export const yawTo = (a: Vector3, b: Vector3) => Math.atan2(b.x - a.x, b.z - a.z)
export const up = v(0, 1, 0)
export type Expression = {
  stride?: number
  look?: number
  nod?: number
  talk?: boolean
  smile?: boolean
  surprise?: number
  gesture?: number
  lean?: number
  lower?: number
  tilt?: number
}

function expression({ body: { rig, figure } }: Actor, time: number, e: Expression) {
  const { look = 0, nod = 0, surprise = 0, gesture = 0, lean = 0 } = e
  const breath = Math.sin(time * 2.7)
  rig.turn('spine', lean * 0.57, 0.15 * look)
  rig.turn('chest', lean * 0.43 + 0.018 * breath, 0.16 * look, e.tilt ?? 0)
  rig.turn('neck', -0.43 * lean - 0.12 * surprise, 0.25 * look)
  rig.turn('head', -0.57 * lean + nod + 0.02 * breath, 0.44 * look)
  rig.turn('upperArmR', -0.4 * gesture, 0, -0.17 - 0.23 * gesture)
  rig.turn('foreArmR', -0.12 - gesture * (1.16 + 0.2 * breath))
  rig.turn('upperArmL', 0, 0, 0.17)
  rig.turn('foreArmL', -0.13)
  figure.setFace(e.smile ? 'smile' : 'bare')
  figure.bones.brows.position.y = 0.157 + 0.021 * surprise + 0.004 * breath
  figure.bones.lips.scale.y = e.smile ? 0.0001 : 1 + 3.2 * surprise + (e.talk ? 2.1 * (1 + Math.sin(time * 22)) : 0)
}

// Place feet in world coordinates. During stance the forward offset cancels travel exactly.
export function perform(person: Actor, at: Vector3, yaw: number, time: number, e: Expression = {}, distance = 0, backwards = false) {
  const { body, group, shadow } = person,
    { rig, figure } = body
  const step = person.stride,
    phase = distance / step
  const footfall = Math.floor(phase + 0.5)
  if (footfall > person.footfall && (e.stride ?? 1) > 0.3) person.step?.()
  person.footfall = footfall
  const weight = ease(distance, 0, 0.38) * (e.stride ?? 1)
  const swing = weight * Math.sin(phase * Math.PI)
  if (figure.bones.fist) {
    figure.bones.fist.scale.setScalar(0.0001)
    figure.bones.handL.scale.setScalar(1)
  }
  rig.turns.fill(0)
  rig.turn('hips', 0, 0.085 * swing)
  rig.turn('chest', 0, -0.16 * swing)
  rig.turn('upperArmL', 0.36 * swing)
  rig.turn('upperArmR', -0.36 * swing)
  expression(person, time, e)
  group.visible = shadow.visible = true
  shadow.position.copy(at).y += 0.02
  group.position.copy(at).y += body.hipHeight - 0.024 - 0.042 * Math.abs(swing) - (e.lower ?? 0)
  group.scale.setScalar(1)
  group.rotation.set(0, yaw, 0)
  rig.write()
  for (const s of [-1, 1]) {
    const cycle = (phase + (s > 0 ? 0 : 1) + 0.5) % 2
    const lift = cycle > 1 ? Math.sin((cycle - 1) * Math.PI) : 0
    const along = (0.5 - cycle + 2 * ease(cycle, 1, 2)) * step * weight * (backwards ? -1 : 1)
    const target = v(s * 0.14, 0.09 * figure.scale + 0.115 * lift * weight, along)
      .applyAxisAngle(up, yaw)
      .add(at)
    rig.reach(s > 0 ? 'legL' : 'legR', target, v(s * 0.24, 0.1, 1).applyAxisAngle(up, yaw))
    rig.face(s > 0 ? 'footL' : 'footR', new Quaternion().setFromAxisAngle(up, yaw))
  }
}

export function walk(person: Actor, from: Vector3, to: Vector3, progress: number, time: number, e: Expression = {}, backwards = false) {
  const yaw = yawTo(from, to) + (backwards ? Math.PI : 0)
  perform(
    person,
    from.clone().lerp(to, progress),
    yaw,
    time,
    { ...e, stride: 1 - ease(progress, 0.87, 1) },
    from.distanceTo(to) * progress,
    backwards,
  )
}
