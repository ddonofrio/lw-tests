import { type WallEffectsSession, layers, flank, lapse, clamp } from './wall-effects.ts'
import { type Contact, footprint } from './collision.ts'
import type { Drive } from './course.ts'
import type { Spot } from './wall-marks.ts'
import type { StonePart } from './stone-parts.ts'

// Whatever part of the flank has lain against the wall is scratched from end to end, and deeper the further it rubs.
export function wear(this: WallEffectsSession, contact: Contact, depth: number) {
  const { normalRight, spanFrom, spanTo, rubbed, seed } = contact
  if (Math.abs(normalRight) < 0.7) return
  const wider = spanFrom < this.from - 0.08 || spanTo > this.to + 0.08,
    deeper = rubbed > layers[this.layer]
  if ((!wider && !deeper) || spanTo - spanFrom < 0.1) return
  if (deeper) this.layer++
  this.from = spanFrom
  this.to = spanTo
  const side = Math.sign(normalRight)
  this.car.scratch({
    x: side * footprint.width,
    z: 0,
    normalX: side,
    normalZ: 0,
    from: -side * spanFrom,
    to: -side * spanTo,
    low: flank.low,
    high: flank.high,
    spread: 0.06,
    depth: Math.min(0.7, 0.12 + 0.1 * this.layer + 0.2 * depth),
    seed: (seed + 31 * this.layer) % 997,
  })
}

export function shed(this: WallEffectsSession, drive: Drive, { x, z, faceX, faceZ, sliding, toRight }: Contact) {
  const lasted = Math.min(this.since, lapse),
    hard = clamp((sliding - 2) / 22),
    cos = Math.cos(drive.heading),
    sin = Math.sin(drive.heading)
  this.sparks = Math.min(10, this.sparks + 420 * hard * hard * (0.6 + 0.4 * this.press) * lasted)
  this.dust = Math.min(4, this.dust + (10 + 26 * this.press) * hard * lasted)
  const flat = Math.abs(cos * faceX + sin * faceZ) < 0.05 && Math.abs(toRight) > 0.8
  const at = () => (flat ? this.spread(footprint.length * 0.9) : 0),
    y = drive.bodyY
  this.emitSparks(drive, x, z, faceX, faceZ, cos, sin, at, y)
  for (; this.dust >= 1; this.dust--) {
    const along = at(),
      keep = 0.25 + 0.35 * this.random()
    this.particles.emit({
      x: x + along * cos + 0.1 * faceX,
      y: y + 0.3 + 0.5 * this.random(),
      z: z + along * sin + 0.1 * faceZ,
      vx: keep * drive.vx + 0.8 * faceX,
      vy: 0.3 + 0.7 * this.random(),
      vz: keep * drive.vz + 0.8 * faceZ,
      r: 0.88,
      g: 0.77,
      b: 0.62,
      alpha: 0.55,
      size: 0.3,
      grow: 1.4 + 0.8 * this.random(),
      life: 0.9 + 0.9 * this.random(),
      drag: 1.8,
      lift: -0.1,
    })
  }
  if (this.random() < 5 * hard * this.press * lasted)
    this.debris.throw({
      x: x + 0.1 * faceX,
      y: y + 0.6,
      z: z + 0.1 * faceZ,
      vx: 0.5 * drive.vx + 1.5 * faceX,
      vy: 1.5 + 1.5 * this.random(),
      vz: 0.5 * drive.vz + 1.5 * faceZ,
      part: 'graniteChip',
      spin: 6 + 8 * this.random(),
      life: 9 + 4 * this.random(),
    })
}

export function cloud(this: WallEffectsSession, at: Spot, count: number, wide: number, vx: number, vz: number, size: number, life: number) {
  for (let i = 0; i < count; i++) {
    const out = (0.4 + 2.6 * this.random()) * wide,
      across = this.spread(1.6 * wide)
    this.particles.emit({
      x: at.x + 0.2 * at.outX - this.spread(0.5 * wide) * at.outZ,
      y: at.y + this.spread(0.5 * wide),
      z: at.z + 0.2 * at.outZ + this.spread(0.5 * wide) * at.outX,
      vx: vx + out * at.outX - across * at.outZ,
      vy: 0.3 + 1.5 * this.random() * wide,
      vz: vz + out * at.outZ + across * at.outX,
      r: 0.62,
      g: 0.52,
      b: 0.41,
      alpha: 0.6,
      size: 0.5 * size,
      grow: (1.6 + 1.4 * this.random()) * size,
      life: life * (0.7 + 0.6 * this.random()),
      drag: 2.4,
      lift: -0.06,
    })
  }
}

// Masonry that leaves the wall, `force` 0 to 1.
export function shower(
  this: WallEffectsSession,
  at: Spot,
  part: StonePart,
  count: number,
  wide: number,
  force: number,
  vx: number,
  vz: number,
) {
  for (let i = 0; i < count; i++) {
    const out = (0.6 + 1.5 * this.random()) * (1 + 2.6 * force),
      across = this.spread(1 + 3 * force),
      aside = this.spread(0.6 * wide)
    this.debris.throw({
      x: at.x + 0.2 * at.outX - aside * at.outZ,
      y: at.y + this.spread(0.55 * wide),
      z: at.z + 0.2 * at.outZ + aside * at.outX,
      vx: vx + out * at.outX - across * at.outZ,
      vy: (0.4 + 1.6 * this.random()) * (1 + 1.6 * force),
      vz: vz + out * at.outZ + across * at.outX,
      part,
      spin: 4 + 9 * this.random(),
      life: 16 + 8 * this.random(),
    })
  }
}

export function shedFragments(this: WallEffectsSession, id: number) {
  for (const side of [-1, 1])
    this.car.scratch({
      x: side * footprint.width,
      z: 0,
      normalX: side,
      normalZ: 0,
      from: -side * 1.95,
      to: side * 1.95,
      low: 0.3,
      high: 0.64,
      spread: 0.05,
      depth: 0.13 + 0.012 * this.brushed,
      seed: (id * 7 + side + 1) % 997,
    })
}

export function emitSparks(
  this: WallEffectsSession,
  drive: Drive,
  x: number,
  z: number,
  faceX: number,
  faceZ: number,
  cos: number,
  sin: number,
  at: () => number,
  y: number,
) {
  for (; this.sparks >= 1; this.sparks--) {
    const along = at(),
      keep = 0.45 + 0.5 * this.random(),
      out = 1.2 + 4.5 * this.random()
    this.particles.emit({
      x: x + along * cos + 0.05 * faceX,
      y: y + 0.3 + 0.45 * this.random(),
      z: z + along * sin + 0.05 * faceZ,
      vx: keep * drive.vx + out * faceX + this.spread(1),
      vy: 0.8 + 4 * this.random(),
      vz: keep * drive.vz + out * faceZ + this.spread(1),
      shape: 1,
      glow: 1,
      r: 1,
      g: 0.5,
      b: 0.12,
      alpha: 1,
      size: 0.2,
      grow: 0.05,
      life: 0.3 + 0.5 * this.random(),
      drag: 0.5,
      lift: -9.8,
    })
  }
}
