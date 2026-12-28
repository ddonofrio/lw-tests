import type * as THREE from 'three'
import { type WreckFireSession, clamp, seats, forever, puddles, spark, arrives } from './wreck-fire.ts'
import type { Drive } from './course.ts'
import { type Obstacle, kinds, type Kind } from './collision.ts'
import { detail } from './random.ts'
import type { Wreck } from './wreck.ts'

// Flames and embers from one place, with a strength of 0 to about 1.3.
export function flames(
  this: WreckFireSession,
  x: number,
  y: number,
  z: number,
  wide: number,
  long: number,
  force: number,
  seconds: number,
  { vx, vz }: Drive,
) {
  this.owed.flames += 130 * force * seconds
  for (; this.owed.flames >= 1; this.owed.flames--) {
    const past = this.random() * seconds,
      tall = 0.55 + 0.45 * force
    this.particles.emit({
      x: x + this.spread(wide) - vx * past,
      y: y + this.spread(0.12),
      z: z + this.spread(long) - vz * past,
      vx: 0.75 * vx + this.spread(0.5),
      vy: (1.4 + 2.6 * this.random()) * tall,
      vz: 0.75 * vz + this.spread(0.5),
      age: past,
      glow: 1,
      r: 1,
      g: 0.24 + 0.28 * this.random(),
      b: 0.04,
      alpha: 0.8,
      size: 0.24 + 0.22 * force,
      grow: (0.6 + 0.6 * this.random()) * tall,
      life: 0.3 + 0.42 * this.random(),
      drag: 1.2,
      lift: 3,
      spin: this.spread(2),
    })
  }
  sparks.call(this, x, y, z, wide, long, force, seconds, vx, vz)
}
function sparks(
  this: WreckFireSession,
  x: number,
  y: number,
  z: number,
  wide: number,
  long: number,
  force: number,
  seconds: number,
  vx: number,
  vz: number,
) {
  this.owed.sparks += 5 * force * seconds
  for (; this.owed.sparks >= 1; this.owed.sparks--)
    this.particles.emit({
      x: x + this.spread(wide),
      y,
      z: z + this.spread(long),
      vx: 0.4 * vx + this.spread(1.6),
      vy: 2.4 + 2 * this.random(),
      vz: 0.4 * vz + this.spread(1.6),
      shape: 1,
      glow: 1,
      r: 1,
      g: 0.6,
      b: 0.2,
      alpha: 1,
      size: 0.02,
      grow: 0.02,
      life: 1 + this.random(),
      drag: 0.8,
      lift: -1.6,
    })
}

export function smoke(
  this: WreckFireSession,
  x: number,
  y: number,
  z: number,
  wide: number,
  force: number,
  thick: number,
  seconds: number,
  { vx, vz, speed }: Drive,
) {
  this.owed.smoke += (6 + 20 * force) * seconds * (1 + speed / 14)
  for (; this.owed.smoke >= 1; this.owed.smoke--) {
    const grey = thick * (0.8 + 0.4 * this.random())
    this.particles.emit({
      x: x + this.spread(wide),
      y: y + 0.2 * this.random(),
      z: z + this.spread(wide),
      vx: 0.4 * vx + 0.35 + this.spread(0.3),
      vy: 1.3 + 1.2 * force + 0.7 * this.random(),
      vz: 0.4 * vz + this.spread(0.3),
      r: grey,
      g: grey,
      b: 1.05 * grey,
      alpha: 0.3 + 0.42 * force,
      size: 0.35 + 0.3 * force,
      grow: 2.2 + 1.6 * this.random() + force,
      life: 2.8 + 1.6 * this.random(),
      drag: 1,
      lift: 0.85,
      spin: this.spread(0.5),
    })
  }
}

export function scorch(this: WreckFireSession, { obstacles, gone, ground: floor }: Drive) {
  const { x, z } = this.car.group.position
  let beside: Obstacle | undefined,
    least = Infinity
  this.near.length = 0
  for (const one of obstacles.near(x, z, 5, this.near)) {
    if (!(kinds[one.kind] as Kind).solid || gone.includes(one.id)) continue
    const dx = one.bx - one.ax,
      dz = one.bz - one.az,
      share = clamp(((x - one.ax) * dx + (z - one.az) * dz) / (dx * dx + dz * dz || 1)),
      far = Math.hypot(x - one.ax - share * dx, z - one.az - share * dz)
    if (far < least) [beside, least] = [one, far]
  }
  if (!beside) return
  const { ax, az, bx, bz, radius, kind, base, top } = beside
  if ((kinds[kind] as Kind).post) {
    if (kind !== 'bollard' && Math.hypot(x - ax, z - az) < 4.6) this.soot.post(ax, base, az, radius + 0.02, Math.min(3.4, top))
    return
  }
  const dx = bx - ax,
    dz = bz - az,
    long = Math.hypot(dx, dz)
  if (long < 1 || kind === 'hedge') return
  const along = clamp(((x - ax) * dx + (z - az) * dz) / long, 1, long - 1),
    side = (x - ax) * -dz + (z - az) * dx > 0 ? 1 : -1,
    outX = (-dz / long) * side,
    outZ = (dx / long) * side
  const px = ax + (dx / long) * along,
    pz = az + (dz / long) * along
  if (Math.hypot(x - px, z - pz) > 5) return
  const face = this.front(beside.id),
    out = face === undefined || Number.isNaN(face) ? radius : face,
    floorAt = floor(px + 0.4 * outX, pz + 0.4 * outZ),
    foot = Number.isFinite(floorAt) ? floorAt : base
  this.soot.wall(px + out * outX, foot, pz + out * outZ, outX, outZ, Math.min(7.6, long), Math.min(base + top - foot, 6))
}

export function explode(this: WreckFireSession, drive: Drive) {
  const { vx, vz, wreck } = drive,
    big = wreck.blasts > 1 ? 0.8 : 1
  this.since = 0
  this.sound.boom(2)
  this.flash.flash(1)
  this.camera.direct({ shake: 1.3, shakeHold: 0.35, push: -2.4, fov: 5, attack: 0.05, hold: 0.4, release: 1.4 })
  const { x, y, z } = this.car.anchor(seats.tail.at, this.tank),
    floor = this.ground(x, z),
    foot = Number.isFinite(floor) ? floor : y
  const middle = this.car.anchor(seats.cabin.at, this.spot)
  this.fireballs.ignite({ x, y: y + 0.5, z, radius: 2.1 * big, life: 1.5, rise: 2.6, vx: 0.6 * vx, vz: 0.6 * vz })
  this.fireballs.ignite({
    x: middle.x,
    y: middle.y + 0.6,
    z: middle.z,
    radius: 1.7 * big,
    life: 1.25,
    rise: 3.4,
    vx: 0.6 * vx + this.spread(1),
    vz: 0.6 * vz + this.spread(1),
  })
  this.fireballs.ignite({
    x: x + this.spread(0.5),
    y: Math.max(y, foot + 1) + 1.6,
    z: z + this.spread(0.5),
    radius: 1.5 * big,
    life: 1.9,
    rise: 5,
    vx: 0.4 * vx,
    vz: 0.4 * vz,
  })
  this.decals.stamp('scorch', middle.x, middle.z, 4 * big, forever)
  this.lights.stamp('glow', x, z, 9, 0.3)
  this.lights.stamp('ring', x, z, 10, 0.4)
  this.throwDebris(vx, vz, x, y, z)
  this.throwFuel(vx, vz, x, y, z)
  this.raiseDust(drive, vx, vz, wreck, foot, middle)
}

// Fuel that runs out behind the car, away from it, and the fire that comes back along it.
export function fuel(this: WreckFireSession, drive: Drive, age: number, seconds: number) {
  if (!this.dripping) {
    this.dripping = true
    this.car.anchor(seats.tail.at, this.tank)
    // Across the picture, so that the flames are seen running.
    const towards = Math.atan2(this.view.z - this.tank.z, this.view.x - this.tank.x),
      turn = detail(drive.wreck.seed, 95, 0) < 0.5 ? 1 : -1
    this.way.set(Math.cos(towards + 1.15 * turn), 0, Math.sin(towards + 1.15 * turn))
    this.decals.stamp('pool', this.tank.x, this.tank.z, 1.5, forever)
    for (let i = 1; i < puddles; i++)
      this.decals.stamp('pool', ...this.along(i / (puddles - 1)), 0.95 + 0.25 * detail(drive.wreck.seed, 95, i), forever)
  }
  if (drive.wreck.blasts) return
  if (age < spark) {
    this.drops += seconds * 9
    const { x, y, z } = this.car.anchor(seats.tail.at, this.spot)
    for (; this.drops >= 1; this.drops--) {
      this.particles.emit({
        x: x + this.spread(0.25),
        y: Math.max(y - 0.15, 0.3),
        z: z + this.spread(0.15),
        vx: this.spread(0.1),
        vy: -0.4,
        vz: this.spread(0.1),
        shape: 1,
        r: 0.05,
        g: 0.04,
        b: 0.03,
        alpha: 0.9,
        size: 0.035,
        grow: 0.03,
        life: 0.32,
        lift: -9.8,
      })
      if (this.random() < 0.4) this.sound.tick(0.4)
    }
    return
  }
  this.ignite()
  // It runs faster and faster towards the car, and what it has passed burns on.
  const reach = clamp((age - spark) / (arrives - spark)) ** 1.35,
    step = 9
  for (let i = 0; i <= step; i++) {
    const share = 1 - i / step
    if (1 - share > reach) break
    const [x, z] = this.along(share),
      head = clamp(1 - Math.abs(1 - share - reach) * step)
    this.flames(x, this.ground(x, z) + 0.12, z, 0.3, 0.3, 0.2 + 0.45 * head, seconds, drive)
  }
}

export function throwFuel(this: WreckFireSession, vx: number, vz: number, x: number, y: number, z: number) {
  // Lumps of burning fuel in high arcs, each with a tail of flame.
  for (let i = 0; i < 9; i++) {
    const a = (2 * Math.PI * (i + this.random())) / 9,
      out = 3.5 + 4 * this.random(),
      rise = 5 + 4 * this.random(),
      life = 1.1 + 0.5 * this.random()
    for (let k = 0; k < 7; k++)
      this.particles.emit({
        x,
        y: y + 0.4,
        z,
        vx: 0.7 * vx + Math.sin(a) * out * (1 - 0.035 * k),
        vy: rise * (1 - 0.035 * k),
        vz: 0.7 * vz + Math.cos(a) * out * (1 - 0.035 * k),
        glow: 1,
        r: 1,
        g: 0.5 - 0.04 * k,
        b: 0.08,
        alpha: 1 - 0.1 * k,
        size: 0.4 - 0.035 * k,
        grow: 0.1,
        life: life - 0.05 * k,
        lift: -9.8,
      })
  }
  for (let i = 0; i < 22; i++) {
    const dark = 0.02 + 0.03 * this.random()
    this.particles.emit({
      x: x + this.spread(0.9),
      y: y + 0.5,
      z: z + this.spread(0.9),
      vx: 0.5 * vx + this.spread(1.6),
      vy: 2.4 + 3 * this.random(),
      vz: 0.5 * vz + this.spread(1.6),
      r: dark,
      g: dark,
      b: dark,
      alpha: 0.8,
      size: 1.1,
      grow: 4.2,
      life: 3.4 + 2 * this.random(),
      drag: 0.9,
      lift: 0.9,
      spin: this.spread(0.5),
    })
  }
}

export function raiseDust(this: WreckFireSession, drive: Drive, vx: number, vz: number, wreck: Wreck, foot: number, middle: THREE.Vector3) {
  // A skirt of dust along the ground.
  for (let i = 0; i < 18; i++) {
    const a = (2 * Math.PI * i) / 18,
      out = 9 + 3 * this.random()
    this.particles.emit({
      x: middle.x + Math.sin(a),
      y: foot + 0.2,
      z: middle.z + Math.cos(a),
      vx: Math.sin(a) * out,
      vy: 0.4,
      vz: Math.cos(a) * out,
      r: 0.5,
      g: 0.44,
      b: 0.36,
      alpha: 0.42,
      size: 0.6,
      grow: 2.2,
      life: 0.9 + 0.5 * this.random(),
      drag: 3.6,
    })
  }
  const inside: readonly ('steeringWheel' | 'seat' | 'panelShard')[] = wreck.blasts > 1 ? [] : ['steeringWheel', 'seat', 'seat']
  for (const part of [...inside, ...Array.from({ length: 10 }, () => 'panelShard' as const)]) {
    const a = 2 * Math.PI * this.random(),
      sheet = part === 'panelShard',
      out = sheet ? 3 + 6 * this.random() : 2 + 2.5 * this.random()
    this.debris.throw({
      x: middle.x,
      y: middle.y + 0.4,
      z: middle.z,
      vx: 0.7 * vx + Math.sin(a) * out,
      vy: sheet ? 3 + 6 * this.random() : 7.5 + 3 * this.random(),
      vz: 0.7 * vz + Math.cos(a) * out,
      part,
      spin: 5 + 9 * this.random(),
      life: 60,
    })
  }
  this.scorch(drive)
  this.scorched = true
  this.black = Math.max(this.black, 0.72)
}

export function throwDebris(this: WreckFireSession, vx: number, vz: number, x: number, y: number, z: number) {
  for (let i = 0; i < 70; i++) {
    const a = 2 * Math.PI * this.random(),
      out = 3 + 9 * this.random()
    this.particles.emit({
      x,
      y: y + 0.3,
      z,
      vx: vx + Math.sin(a) * out,
      vy: 2 + 8 * this.random(),
      vz: vz + Math.cos(a) * out,
      shape: 1,
      glow: 1,
      r: 1,
      g: 0.7,
      b: 0.3,
      alpha: 1,
      size: 0.05,
      grow: 0.04,
      life: 0.5 + 0.8 * this.random(),
      drag: 0.6,
      lift: -9.8,
    })
  }
}
