import { carPhysics, type CarModel } from './car-physics.ts'
import { push } from './chassis.ts'
import { crashTier, footprint, kinds, recordContact, setVelocity, zoneAt } from './collision.ts'
import type { Course, Drive } from './course.ts'
import { createSuspension, shake } from './suspension.ts'
export type RivalPose = {
  id: string
  car: CarModel
  x: number
  z: number
  y: number
  heading: number
  vx: number
  vz: number
  speed: number
  steering: number
  grace: boolean
}
// Match the width across the wheel arches and the length of each model's bumpers.
const bodies = {
  hatch: footprint,
  torino: { ...footprint, length: 2.22, width: 0.92, top: 1.48 },
  mini: { ...footprint, length: 1.93, width: 0.92, top: 1.6 },
}
// Both tracks share this straight at the start. The next car lines up across
// the road and 2.7 m back, leaving 5.4 m between cars in each column.
export function gridSlot(
  {
    start: {
      point: [x, z],
      direction: [dx, dz],
    },
  }: Course,
  index: number,
) {
  const back = 4 + 2.7 * index,
    side = index % 2 ? 1.35 : -1.35
  return { point: [x - dx * back - dz * side, z - dz * back + dx * side] as [number, number], heading: Math.atan2(dz, dx) }
}
export function onStartStraight(drive: Drive, course: Course) {
  const {
    point: [x, z],
    direction: [dx, dz],
  } = course.start
  const rx = drive.point[0] - x,
    rz = drive.point[1] - z
  const along = rx * dx + rz * dz
  return along < 0 && along >= -23 && Math.abs(rx * dz - rz * dx) <= 4
}
export function placeOnGrid(drive: Drive, course: Course, index: number) {
  const { point, heading } = gridSlot(course, index)
  Object.assign(drive, createSuspension(point, heading, drive.ground, drive.terrain, drive.model), {
    point,
    heading,
    vx: 0,
    vz: 0,
    speed: 0,
    forwardSpeed: 0,
    yawRate: 0,
    sideslip: 0,
    steering: 0,
    rearSlide: 0,
    skid: 0,
  })
  closeContacts.delete(drive)
}
type Box = { fx: number; fz: number; length: number; width: number }
const box = (heading: number, model: CarModel): Box => ({ fx: Math.cos(heading), fz: Math.sin(heading), ...bodies[model] })
const radius = ({ fx, fz, length, width }: Box, x: number, z: number) =>
  Math.abs(fx * x + fz * z) * length + Math.abs(fx * z - fz * x) * width
const clamp = (value: number, lower: number, upper: number) => Math.max(lower, Math.min(upper, value))
const gap = 0.015
const cooldown = 0.24
const friction = 0.22
const closeContacts = new WeakMap<Drive, Map<string, number>>()
// Use the axis of least overlap. On that face, take the middle of the shared
// span so a square impact stays square and a corner has a lever to turn the car.
function overlap(a: Box, b: Box, dx: number, dz: number) {
  let depth = Infinity,
    nx = 0,
    nz = 0
  for (const [ax, az] of [
    [a.fx, a.fz],
    [-a.fz, a.fx],
    [b.fx, b.fz],
    [-b.fz, b.fx],
  ]) {
    const across = dx * ax + dz * az
    const penetration = radius(a, ax, az) + radius(b, ax, az) - Math.abs(across)
    if (penetration < -gap) return
    if (penetration >= depth) continue
    const sign = across < 0 ? -1 : 1
    depth = penetration
    nx = sign * ax
    nz = sign * az
  }
  const tx = -nz,
    tz = nx
  const side = dx * tx + dz * tz,
    aWidth = radius(a, tx, tz),
    bWidth = radius(b, tx, tz)
  const middle = (Math.max(-aWidth, side - bWidth) + Math.min(aWidth, side + bWidth)) / 2
  const reach = radius(a, nx, nz) - depth / 2
  return { depth, nx, nz, tx, tz, rx: nx * reach + tx * middle, rz: nz * reach + tz * middle }
}
function rivalObstacle(id: string) {
  // Map obstacles have positive ids. The same rival gets the same id on later contacts.
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (Math.imul(hash, 31) + id.charCodeAt(i)) | 0
  return { kind: 'rival' as const, id: -1 - (hash >>> 0) }
}
function inverseInertia({ length, width }: Box, inverseMass: number) {
  return (3 * inverseMass) / (length ** 2 + width ** 2)
}
function meetRival(drive: Drive, rival: RivalPose, dt: number, contacts: Map<string, number>) {
  if (rival.grace) return
  const [x, z] = drive.point,
    dx = rival.x - x,
    dz = rival.z - z
  if (dx ** 2 + dz ** 2 > 25) return
  const ownBody = bodies[drive.model],
    rivalBody = bodies[rival.car]
  const bottom = Math.max(ownBody.bottom, rival.y - drive.bodyY + rivalBody.bottom)
  const top = Math.min(ownBody.top, rival.y - drive.bodyY + rivalBody.top)
  if (top <= bottom) return
  const a = box(drive.heading, drive.model),
    b = box(rival.heading, rival.car)
  const contact = overlap(a, b, dx, dz)
  if (!contact) return
  const { depth, nx, nz, tx, tz, rx, rz } = contact
  const next = !contacts.has(rival.id)
  if (!next) contacts.set(rival.id, cooldown)
  const aMass = 1 / carPhysics[drive.model].collisionMass,
    bMass = 1 / carPhysics[rival.car].collisionMass
  const aInertia = inverseInertia(a, aMass),
    bInertia = inverseInertia(b, bMass)
  const mass = aMass + bMass,
    share = aMass / mass
  const yaw = applyImpulse(drive, dt, x, z, depth, nx, nz, share)
  const vx = drive.vx - yaw * rz,
    vz = drive.vz + yaw * rx
  const inward = vx * nx + vz * nz,
    relative = (vx - rival.vx) * nx + (vz - rival.vz) * nz
  // Until this pair separates, use the same snapshot to constrain local motion
  // but do not kick a car away repeatedly at the old remote approach speed.
  const closing = next ? relative : Math.min(relative, inward)
  if (closing <= 0.02) return
  contacts.set(rival.id, cooldown)
  const motion = { dx, dz, closing, mass, aInertia, bInertia, vx, vz, aMass }
  const { normal, slide } = resolveRivalHit({ ...contact, ...motion, next, rival, drive, bottom, top, x, z, a })
  if (!next) return
  recordRivalHit({ nx, a, nz, rx, rz, depth, slide, normal, aMass, drive, rival, bottom, top, tx, tz, x, z })
}
function applyImpulse(drive: Drive, dt: number, x: number, z: number, depth: number, nx: number, nz: number, share: number) {
  // Each peer moves its own body. Limit the correction when a delayed pose
  // arrives deeply inside it so this cannot teleport a car across the road.
  const separation = clamp(depth + 0.002, 0, 40 * dt) * share
  drive.point = [x - nx * separation, z - nz * separation]
  if (drive.flight.flying) {
    drive.flight.x -= nx * separation
    drive.flight.z -= nz * separation
  }
  const yaw = drive.flight.flying ? -drive.flight.wy : drive.yawRate
  return yaw
}
export function collideRivals(drive: Drive, rivals: readonly RivalPose[], dt: number) {
  if (dt <= 0) return
  if (drive.collisionGrace > 0) {
    closeContacts.delete(drive)
    return
  }
  let contacts = closeContacts.get(drive)
  if (!contacts) {
    if (!rivals.length) return
    closeContacts.set(drive, (contacts = new Map()))
  }
  for (const [id, remaining] of contacts) {
    if (remaining <= dt) contacts.delete(id)
    else contacts.set(id, remaining - dt)
  }
  for (const rival of rivals) meetRival(drive, rival, dt, contacts)
}
type RecordRivalHitInput = {
  nx: number
  a: Box
  nz: number
  rx: number
  rz: number
  depth: number
  slide: number
  normal: number
  aMass: number
  drive: Drive
  rival: RivalPose
  bottom: number
  top: number
  tx: number
  tz: number
  x: number
  z: number
}
type ResolveRivalHitInput = {
  rx: number
  dx: number
  rz: number
  dz: number
  nz: number
  nx: number
  next: boolean
  closing: number
  mass: number
  aInertia: number
  bInertia: number
  vx: number
  rival: RivalPose
  tx: number
  vz: number
  tz: number
  drive: Drive
  bottom: number
  top: number
  x: number
  z: number
  aMass: number
  a: Box
}
function recordRivalHit(inputData: RecordRivalHitInput) {
  const { nx, a, nz, rx, rz, depth, slide, normal, aMass, drive, rival } = inputData
  const { bottom, top, tx, tz, x, z } = inputData

  const normalAhead = nx * a.fx + nz * a.fz,
    normalRight = nz * a.fx - nx * a.fz
  const ahead = clamp(rx * a.fx + rz * a.fz + (depth / 2) * normalAhead, -a.length, a.length)
  const right = clamp(rz * a.fx - rx * a.fz + (depth / 2) * normalRight, -a.width, a.width)
  const slideSign = -Math.sign(slide)
  const impact = normal * aMass,
    tier = crashTier(impact, Math.abs(slide))
  const blow = recordContact(drive, rivalObstacle(rival.id), {
    ahead,
    right,
    up: (bottom + top) / 2,
    bottom,
    top,
    zone: zoneAt(ahead, right),
    closing: impact,
    sliding: Math.abs(slide),
    tier,
    slideAhead: slideSign * (tx * a.fx + tz * a.fz),
    slideRight: slideSign * (tz * a.fx - tx * a.fz),
    slideUp: 0,
    normalAhead,
    normalRight,
    normalUp: 0,
    aloft: drive.flight.flying,
    faceX: -nx,
    faceZ: -nz,
    x: x + rx,
    z: z + rz,
  })
  if (!drive.flight.flying) shake(drive, blow)
  if (tier === 'hit' || tier === 'crash' || tier === 'wreck') drive.stun = Math.max(drive.stun, Math.min(0.55, impact * 0.018))
}
function resolveRivalHit(inputData: ResolveRivalHitInput) {
  const { rx, dx, rz, dz, nz, nx, next, closing, mass, aInertia, bInertia } = inputData
  const { vx, rival, tx, vz, tz, drive, bottom, top, x, z, aMass } = inputData
  const { a } = inputData

  const bx = rx - dx,
    bz = rz - dz
  const leverA = rx * nz - rz * nx,
    leverB = bx * nz - bz * nx
  const bounce = next ? kinds.rival.restitution : 0
  const normal = closing / (mass + aInertia * leverA ** 2 + bInertia * leverB ** 2)
  const slide = (vx - rival.vx) * tx + (vz - rival.vz) * tz
  const swingA = rx * tz - rz * tx,
    swingB = bx * tz - bz * tx
  const tangent = clamp(slide / (mass + aInertia * swingA ** 2 + bInertia * swingB ** 2), -friction * normal, friction * normal)
  const ix = -(1 + bounce) * normal * nx - tangent * tx,
    iz = -(1 + bounce) * normal * nz - tangent * tz
  if (drive.flight.flying) {
    const up = (bottom + top) / 2
    push(drive, x + rx - drive.flight.x, drive.bodyY + up - drive.flight.y, z + rz - drive.flight.z, ix * aMass, 0, iz * aMass)
    drive.speed = Math.hypot(drive.vx, drive.vz)
    drive.forwardSpeed = drive.vx * a.fx + drive.vz * a.fz
  } else {
    drive.yawRate = clamp(drive.yawRate + (rx * iz - rz * ix) * aInertia, -6, 6)
    setVelocity(drive, drive.vx + ix * aMass, drive.vz + iz * aMass, Infinity, -(nx * a.fx + nz * a.fz))
  }

  return { normal, slide }
}
