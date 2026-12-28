import * as THREE from 'three'
import type { CrashEffectsSession } from './crash-effects.ts'
import { granite, impacts, showOf, stuffs, rung, streaksPerModel, type Stuff } from './impact-materials.ts'
import type { StonePart } from './stone-parts.ts'
import type { Drive } from './course.ts'
import type { Contact, Loose, CrashTier } from './collision.ts'
import { toWorld, toWay } from './chassis.ts'
import { isSolid } from './wall-effects.ts'
import type { Beat } from './chase.ts'

export function take(this: CrashEffectsSession, id: number, half = 0.32) {
  let entry = this.moved.get(id)
  const model = this.models.get(id)
  if (entry || !model) return entry
  entry = {
    model,
    position: model.position.clone(),
    quaternion: model.quaternion.clone(),
    turn: model.quaternion.clone(),
    age: 0,
    half,
    bounces: 0,
    knocks: 0,
    out: false,
  }
  this.moved.set(id, entry)
  return entry
}

export function cast(this: CrashEffectsSession, model: THREE.Object3D, shadow: boolean) {
  for (const part of model.children) if (!this.streaks.includes(part as THREE.Mesh)) part.castShadow = shadow
  this.refreshShadows()
}

// Granite dust, or the darker dust of the soil under the paving.
export function dust(
  this: CrashEffectsSession,
  x: number,
  y: number,
  z: number,
  count: number,
  vx: number,
  vz: number,
  up: number,
  wide: number,
  earthy = false,
  size = 1,
  pale = 1,
  [r, g, b] = granite.tint,
) {
  for (let i = 0; i < count; i++)
    this.particles.emit({
      x: x + this.spread(0.2),
      y: y + 0.1 * this.random(),
      z: z + this.spread(0.2),
      vx: vx + this.spread(wide),
      vy: up * (0.35 + 0.8 * this.random()),
      vz: vz + this.spread(wide),
      r: earthy ? 0.34 : r * pale,
      g: earthy ? 0.21 : g * pale,
      b: earthy ? 0.11 : b * pale,
      alpha: 0.9,
      size: 0.45 * size,
      grow: (1.4 + 0.9 * this.random()) * size,
      life: 1.1 + 0.9 * this.random(),
      drag: 2.2,
      lift: -0.15,
    })
}

export function rubble(
  this: CrashEffectsSession,
  part: StonePart,
  count: number,
  x: number,
  y: number,
  z: number,
  vx: number,
  vz: number,
  up: number,
  wide: number,
) {
  for (let i = 0; i < count; i++)
    this.debris.throw({
      x,
      y,
      z,
      vx: vx * (0.4 + 0.7 * this.random()) + this.spread(wide),
      vy: up * (0.5 + 0.7 * this.random()),
      vz: vz * (0.4 + 0.7 * this.random()) + this.spread(wide),
      part,
      spin: 6 + 10 * this.random(),
      life: 14 + 6 * this.random(),
    })
}

// Everything that a blow throws about, wherever it lands on the car.
export function burst(this: CrashEffectsSession, drive: Drive, contact: Contact) {
  const { ahead, right, up, normalAhead, normalRight, normalUp, tier, closing, sliding } = contact
  const { knock, thud, clang, boom, bang, grate, beat, puffs, chips, sparks } = impacts[showOf(contact)],
    stuff = stuffs[contact.kind] ?? granite
  const cos = Math.cos(drive.heading),
    sin = Math.sin(drive.heading)
  const { x, y, z } = toWorld(drive, right, up, -ahead, this.place),
    { x: outX, z: outZ } = toWay(drive, normalRight, normalUp, -normalAhead, this.way)
  const force = this.playContact(contact, tier, closing, sliding, knock)
  if (thud) this.sound.thud(thud * force)
  if (clang) this.sound.clang(clang)
  if (bang) this.sound.bang(bang)
  this.playBurst(contact, right, normalRight, boom, grate, beat, stuff, force)

  // Dust that rises over the bonnet has to travel with the car, or it passes the camera before it shows.
  const lift = 1.2 + 2.6 * Math.min(1, closing / 30)
  // The body of the car hides a blow on either end, so most of that dust squirts out to both sides.
  const masonry = isSolid(contact) || contact.kind === 'masonry',
    mortar = masonry ? 0.66 : 1
  const squirt = Math.abs(normalAhead) * (tier === 'tap' ? 3 : 6 + 1.6 * Math.min(1, closing / 25)),
    size = tier === 'tap' ? 0.5 : 1
  for (let i = 0; i < puffs * force * stuff.dust; i++) {
    const fan = (i % 2 ? 1 : -1) * squirt * (0.25 + 0.85 * this.random()) - right * Math.abs(normalAhead)
    this.dust(
      x,
      y,
      z,
      1,
      0.72 * drive.vx + outX - fan * sin,
      0.72 * drive.vz + outZ + fan * cos,
      lift,
      0.7,
      false,
      size,
      mortar,
      stuff.tint,
    )
  }
  this.launchPart(drive, chips, stuff, x, y, z, outX, outZ, force, lift, masonry)
  // A slow scrape throws few sparks, so each has to show.
  const hidden = tier === 'scrape' && Math.abs(normalAhead) > 0.7,
    glint = hidden ? 0.08 : tier === 'scrape' ? 0.055 : 0.035
  // Sparks leave along the bodywork. From a blow on either end they shoot out past both flanks, where the car does not hide them.
  for (let i = 0; i < Math.round((hidden ? 2.2 : 1) * sparks * force * stuff.sparks); i++) {
    const fan = (i % 2 ? 1 : -1) * Math.abs(normalAhead) * (hidden ? 3.5 + 3 * this.random() : 3 + 5 * this.random()),
      fly = tier === 'scrape' ? 1.5 : 5
    this.emitParticles(drive, cos, sin, x, y, z, hidden, glint, fan, fly)
  }
}

// The pit throws up soil and broken paving where the stone stood.
export function erupt(this: CrashEffectsSession, drive: Drive, { closing }: Contact, x: number, y: number, z: number) {
  const force = Math.min(1, closing / 35)
  this.dust(x, y + 0.1, z, 12 + Math.round(14 * force), 0.22 * drive.vx, 0.22 * drive.vz, 1.6 + 1.6 * force, 1.3, true, 1.2)
  this.rubble('pavingShard', 3 + Math.round(4 * force), x, y + 0.15, z, 0.35 * drive.vx, 0.35 * drive.vz, 3 + 3 * force, 2)
  this.rubble('clod', 5 + Math.round(6 * force), x, y + 0.1, z, 0.3 * drive.vx, 0.3 * drive.vz, 3 + 3 * force, 2.2)
}

// A stone coming down. How loud and how hard depends on its fall and on how far it is.
export function land(this: CrashEffectsSession, drive: Drive, body: Loose) {
  const near = 1 / (1 + Math.hypot(body.x - drive.point[0], body.z - drive.point[1]) / 14),
    force = Math.min(1, body.thud / 9)
  this.sound.thud(Math.min(1, 1.6 * force * near))
  this.sound.knock(0.9 * force * near)
  if (force * near > 0.12) this.camera.direct({ shake: 0.9 * force * near + 0.15 })
  this.dust(
    body.x,
    body.y - body.radius,
    body.z,
    4 + Math.round(12 * force),
    0.35 * body.vx,
    0.35 * body.vz,
    0.8 + 1.4 * force,
    1 + force,
    false,
    0.8 + 0.4 * force,
    body.kind === 'masonry' ? 0.66 : 1,
  )
  if (force > 0.3)
    this.rubble(
      body.kind === 'masonry' ? 'halfBrick' : 'graniteChip',
      Math.round(5 * force),
      body.x,
      body.y,
      body.z,
      0.5 * body.vx,
      0.5 * body.vz,
      2 + 2 * force,
      1.4,
    )
}

// Granite against granite.
export function clack(this: CrashEffectsSession, drive: Drive, body: Loose) {
  const near = 1 / (1 + Math.hypot(body.x - drive.point[0], body.z - drive.point[1]) / 14),
    force = Math.min(1, body.clout / 10)
  this.sound.knock((0.25 + 0.7 * force) * near)
  if (body.order) this.sound.tube?.(0.8 * near, rung(body.order))
  this.dust(
    body.x,
    body.y,
    body.z,
    body.order ? 3 : 2 + Math.round(8 * force),
    0.3 * body.vx,
    0.3 * body.vz,
    0.8 + force,
    0.8,
    false,
    body.order ? 0.4 : 0.7,
  )
  this.rubble('graniteChip', Math.round(5 * force), body.x, body.y, body.z, 0.5 * body.vx, 0.5 * body.vz, 2, 1.6)
}

export function streak(this: CrashEffectsSession, drive: Drive, { obstacle, normalAhead, normalRight, normalUp }: Contact) {
  const model = this.models.get(obstacle)
  if (!model || this.streaks.filter(({ parent }) => parent === model).length >= streaksPerModel) return
  // From the stone towards the car, as the stone sees it.
  toWay(drive, normalRight, normalUp, -normalAhead, this.way)
  this.own.set(-this.way.x, -this.way.y, -this.way.z).applyQuaternion(this.step.copy(model.quaternion).invert())
  const mesh = new THREE.Mesh(this.smear, this.carPaint)
  mesh.rotation.y = Math.atan2(this.own.x, this.own.z)
  model.add(mesh)
  this.streaks.push(mesh)
}

export function directImpact(this: CrashEffectsSession, beat: Beat, stuff: Stuff, force: number, side: number, flank: number) {
  this.camera.direct(
    {
      ...beat,
      roll: beat.roll && beat.roll * side,
      slide: beat.push && -0.8 * side * flank * beat.push,
      push: beat.push && beat.push * (1 - 0.6 * flank),
    },
    force * stuff.camera,
  )
}

export function emitParticles(
  this: CrashEffectsSession,
  drive: Drive,
  cos: number,
  sin: number,
  x: number,
  y: number,
  z: number,
  hidden: boolean,
  glint: 0.08 | 0.055 | 0.035,
  fan: number,
  fly: 5 | 1.5,
) {
  this.particles.emit({
    x,
    y,
    z,
    vx: 0.8 * drive.vx + this.spread(fly) - fan * sin,
    vy: (hidden ? 2.4 : 1) + 4 * this.random(),
    vz: 0.8 * drive.vz + this.spread(fly) + fan * cos,
    shape: 1,
    glow: 1,
    r: 1,
    g: 0.72,
    b: 0.35,
    alpha: 1,
    size: glint,
    grow: glint,
    life: (hidden ? 0.5 : 0.25) + 0.4 * this.random(),
    drag: 0.6,
    lift: -9.8,
  })
}

export function playContact(this: CrashEffectsSession, contact: Contact, tier: CrashTier, closing: number, sliding: number, knock: number) {
  // The gentlest touches only tick.
  const force =
    tier === 'tap'
      ? Math.max(0.12, Math.min(1, closing / 1.4))
      : tier === 'scrape'
        ? Math.max(0.5, Math.min(1, (closing + (isSolid(contact) ? 0.06 : 0.5) * sliding) / 3))
        : 1

  this.sound.knock(knock * force)
  return force
}

export function playBurst(
  this: CrashEffectsSession,
  contact: Contact,
  right: number,
  normalRight: number,
  boom: number,
  grate: readonly [level: number, seconds: number],
  beat: Beat,
  stuff: Stuff,
  force: number,
) {
  if (boom) this.sound.boom(boom)
  if (grate[0]) this.sound.grate(grate[0] * force, grate[1])

  // A blow on one side tips and pushes the picture to the other.
  const side = Math.abs(right) > 0.3 ? Math.sign(right) : contact.seed % 2 ? 1 : -1,
    flank = Math.abs(normalRight)
  this.directImpact(beat, stuff, force, side, flank)
}
