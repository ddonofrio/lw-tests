import * as THREE from 'three'
import type { Place } from './chassis.ts'
import type { GroundScars } from './ground-scars.ts'
import type { Scratch, Graze } from '../rally-car.ts'
import type { Particles } from './particles.ts'
import type { Debris } from './debris.ts'
import type { FallShadows } from './fall-shadows.ts'
import { type CrashSound, type Moved, grazeOf, scratchOf, flights, rung, up, smears, type Stuff } from './impact-materials.ts'
import type { Beat } from './chase.ts'
import { type Skin, type Piece, createWallEffects, isSolid } from './wall-effects.ts'
import { type WallMarks, createWallMarks } from './wall-marks.ts'
import { createFlightEffects } from './flight-effects.ts'
import { createPostEffects, isPost } from './post-effects.ts'
import {
  take,
  cast,
  dust,
  rubble,
  burst,
  erupt,
  land,
  clack,
  streak,
  directImpact,
  emitParticles,
  playContact,
  playBurst,
} from './crash-particles.ts'
import type { Drive } from './course.ts'
import { type Contact, outcomeOf, type Loose } from './collision.ts'
import { crashComboBit } from './crash-combos.ts'

export class CrashEffectsSession {
  models
  scars
  car
  particles
  debris
  shadows
  sound
  camera
  refreshShadows
  random
  moved
  falls
  wallMarks
  rubbing
  posts
  axis = new THREE.Vector3()
  own = new THREE.Vector3()
  step = new THREE.Quaternion()
  centre = new THREE.Vector3()
  smear!: THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>
  carPaint!: THREE.MeshLambertMaterial
  streaks: THREE.Mesh[] = []
  place!: Place
  way!: Place
  seen = 0
  blown = false
  lineAhead = 0
  lineRight = 0
  spread!: (reach: number) => number
  grating = false
  idle = 0
  constructor({
    models,
    scars,
    car,
    particles,
    debris,
    shadows,
    sound,
    camera,
    refreshShadows,
    walls = new Map(),
    marks,
    breakOff,
    random = Math.random,
  }: {
    models: Pick<ReadonlyMap<number, THREE.Object3D>, 'get'> // of the obstacles, by id
    scars: Pick<GroundScars, 'mark' | 'clear'>
    car: { scratch(mark: Scratch | Graze): unknown; polish(): void }
    particles: Pick<Particles, 'emit'>
    debris: Pick<Debris, 'throw'>
    shadows: Pick<FallShadows, 'cast' | 'clear'>
    sound: CrashSound
    camera: { direct(beat: Beat, scale?: number): void }
    refreshShadows(): void
    walls?: ReadonlyMap<number, Skin> // how each wall is drawn, by the id of its obstacle
    marks?: WallMarks
    breakOff?: (obstacle: number, x: number, z: number, reach: number) => readonly Piece[]
    random?: () => number
  }) {
    this.models = models
    this.scars = scars
    this.car = car
    this.particles = particles
    this.debris = debris
    this.shadows = shadows
    this.sound = sound
    this.camera = camera
    this.refreshShadows = refreshShadows
    this.random = random

    this.moved = new Map<number, Moved>()
    this.falls = createFlightEffects({ car, particles, debris, sound, camera, random })
    this.wallMarks = marks ?? createWallMarks()
    this.rubbing = createWallEffects({ marks: this.wallMarks, skins: walls, car, particles, debris, sound, breakOff, random })
    this.posts = createPostEffects({ models, car, scars, particles, debris, shadows, sound, camera, refreshShadows, random })

    this.preparePaint(random)
  }
  take = take.bind(this)

  cast = cast.bind(this)

  dust = dust.bind(this)

  rubble = rubble.bind(this)

  burst = burst.bind(this)

  erupt = erupt.bind(this)

  land = land.bind(this)

  clack = clack.bind(this)

  streak = streak.bind(this)

  show = (drive: Drive, contact: Contact) => {
    this.burst(drive, contact)
    const post = isPost(contact.kind)
    if (post) this.posts.strike(drive, contact)
    if (contact.tier === 'tap') return
    if (isSolid(contact)) this.rubbing.strike(drive, contact)
    else if (!post) this.streak(drive, contact)
    const { ahead, right, sliding } = contact
    // One tick is too short to see how far the stone slid, so a glancing blow leaves a line that grows with its speed.
    this.car.scratch(contact.aloft ? grazeOf(contact) : scratchOf(contact, ahead, right, ahead, right, Math.min(1.1, 0.035 * sliding)))
    this.lineAhead = ahead
    this.lineRight = right
    if (post) return
    const id = contact.obstacle,
      outcome = outcomeOf(contact)
    if (outcome === 'lean') {
      const entry = this.take(id),
        leaning = drive.leaning.find(bent => bent.id === id)
      if (!entry || !leaning) return
      this.axis.set(Math.sin(leaning.heading), 0, -Math.cos(leaning.heading))
      entry.target = new THREE.Quaternion().setFromAxisAngle(this.axis, -leaning.angle).multiply(entry.quaternion)
      entry.turn.copy(entry.model.quaternion)
      entry.age = 0
      this.scars.mark('crack', entry.position.x, entry.position.z, leaning.heading)
    } else if (outcome === 'tear' || outcome === 'launch' || outcome === 'overhead') {
      const body = drive.loose.find(loose => loose.id === id),
        entry = this.take(id, body?.half)
      if (!entry || !body) return
      entry.target = undefined
      entry.out = true
      entry.turn.copy(entry.model.quaternion)
      // The shadows of the map are drawn once. A piece in flight has a soft spot instead, and it gets a new one where it stops.
      this.cast(entry.model, false)
      this.erupt(drive, contact, entry.position.x, entry.position.y, entry.position.z)
      const flight = flights[outcome]
      if (flight) this.camera.direct(flight)
      this.scars.mark(
        'hole',
        entry.position.x,
        entry.position.z,
        Math.atan2(body.vz, body.vx),
        1 + 0.25 * Math.min(1, contact.closing / 40),
      )
    }
  }

  // Something else than the car has knocked this one out of the ground.
  comeOut = (drive: Drive, body: Loose) => {
    const entry = this.take(body.id, body.half)
    if (!entry) return
    const near = 1 / (1 + Math.hypot(body.x - drive.point[0], body.z - drive.point[1]) / 22),
      { x, y, z } = entry.position,
      order = body.order!
    Object.assign(entry, { out: true, target: undefined, half: body.half })
    entry.turn.copy(entry.model.quaternion)
    this.cast(entry.model, false)
    this.sound.knock(near)
    this.sound.thud(0.6 * near)
    this.sound.tube?.(0.9 * near, rung(order))
    this.scars.mark('hole', x, z, Math.atan2(body.vz, body.vx), 0.9)
    this.dust(x, y + 0.1, z, 3, 0.3 * body.vx, 0.3 * body.vz, 1.4, 1, true, 0.55)
    this.rubble('pavingShard', 3, x, y + 0.15, z, 0.5 * body.vx, 0.5 * body.vz, 3, 1.8)
    this.rubble('clod', 3, x, y + 0.1, z, 0.5 * body.vx, 0.5 * body.vz, 3, 1.8)
    this.camera.direct({ shake: 0.4 * near, look: 0.35, push: -0.5, hold: 0.9, attack: 0.3, release: 0.7 })
    return entry
  }

  // A piece of cornice that lets go shows itself, with a trickle of dust.
  letGo = (body: Loose) => {
    if (body.age < 0) {
      if (this.random() < 0.3) this.dust(body.x, body.y, body.z, 1, 0, 0, -0.6, 0.3, false, 0.5, 0.66)
      return
    }
    const model = this.wallMarks.cornice(),
      long = Math.hypot(body.bx - body.ax, body.bz - body.az) || 1
    model.quaternion.setFromUnitVectors(up, this.own.set((body.bx - body.ax) / long, 0, (body.bz - body.az) / long))
    const entry: Moved = {
      model,
      position: model.position.clone(),
      quaternion: model.quaternion.clone(),
      turn: model.quaternion.clone(),
      age: 0,
      half: body.half,
      bounces: 0,
      knocks: 0,
      out: true,
    }
    this.moved.set(body.id, entry)
    this.sound.knock(0.5)
    // Look up at it.
    this.camera.direct({ look: 0.9, push: -0.8, hold: 0.8, attack: 0.25, release: 0.6 })
    this.dust(body.x, body.y, body.z, 12, 0, 0, 0.8, 0.9, false, 1.1, 0.66)
    return entry
  }

  fly = (entry: Moved, body: Loose, seconds: number, fraction: number) => {
    const { model, turn, half } = entry
    const drawn = model.children[0]?.castShadow
    if (body.resting && drawn) return
    if (drawn) this.cast(model, false)
    const pace = Math.hypot(body.vx, body.vz)
    // End over end about the level line across its way.
    if (pace > 0.05) this.axis.set(body.vz / pace, 0, -body.vx / pace)
    if (body.rolling) {
      // Lie down across the way and roll.
      this.own.copy(up).applyQuaternion(turn)
      if (this.own.dot(this.axis) < 0) this.axis.negate()
      this.step.setFromUnitVectors(this.own, this.axis)
      turn.premultiply(this.step.slerp(identity, Math.exp(-seconds / 0.07)))
      const forward = this.axis.x * body.vz - this.axis.z * body.vx > 0 ? 1 : -1
      turn.premultiply(this.step.setFromAxisAngle(this.axis, ((forward * pace) / body.radius) * seconds))
    } else turn.premultiply(this.step.setFromAxisAngle(this.axis, body.spin * seconds))
    turn.normalize()
    model.quaternion.copy(turn)
    this.centre.set(0, half, 0).applyQuaternion(turn)
    model.position
      .set(
        THREE.MathUtils.lerp(body.px, body.x, fraction),
        THREE.MathUtils.lerp(body.py, body.y, fraction),
        THREE.MathUtils.lerp(body.pz, body.z, fraction),
      )
      .sub(this.centre)
    this.own.copy(up).applyQuaternion(turn)
    if (body.resting && this.own.dot(this.axis) > 0.999) this.cast(model, true)
    else
      this.shadows.cast(
        this.centre.x + model.position.x,
        this.centre.y + model.position.y,
        this.centre.z + model.position.z,
        Math.atan2(this.own.z, this.own.x),
        body.radius + (half - body.radius) * Math.hypot(this.own.x, this.own.z),
        body.radius,
      )
  }

  // New contacts, and the line that a lasting one draws as it goes.
  watch = (drive: Drive) => {
    if (drive.contactCount === this.seen) {
      // A lasting contact draws its line as it goes.
      const contact = drive.contacts[drive.contacts.length - 1]
      if (
        !contact ||
        contact.tier === 'tap' ||
        contact.aloft ||
        isSolid(contact) ||
        Math.hypot(contact.toAhead - this.lineAhead, contact.toRight - this.lineRight) < 0.06
      )
        return
      this.car.scratch(scratchOf(contact, this.lineAhead, this.lineRight, contact.toAhead, contact.toRight))
      this.lineAhead = contact.toAhead
      this.lineRight = contact.toRight
      return
    }
    for (const contact of drive.contacts) if (contact.serial > this.seen) this.show(drive, contact)
    this.seen = drive.contactCount
  }

  onObserve = (drive: Drive) => {
    this.idle = 0
    this.falls.observe(drive)
    this.watch(drive)
    const { begun = 0, stripped = 0, darkened = 0 } = drive.crashCombos ?? {}
    if (begun & crashComboBit.chainReaction && !this.blown) this.posts.blast(drive, stripped, darkened)
    this.blown = (begun & crashComboBit.chainReaction) !== 0
    this.rubbing.observe(drive)
  }

  onRender = (drive: Drive, seconds: number, fraction: number) => {
    this.falls.render(seconds)
    const held = this.rubbing.render(drive, seconds)
    // Bodywork that keeps rubbing along a stone keeps grating.
    this.idle += seconds
    const rubs =
      !held && this.idle < 0.05 && drive.touchAge < 0.05 && drive.contacts.length
        ? Math.min(1, drive.contacts[drive.contacts.length - 1].sliding / 12)
        : 0
    if (!held && (rubs > 0.05 || this.grating)) this.sound.grate(0.8 * rubs)
    this.grating = rubs > 0.05
    if (!this.moved.size && !drive.loose.length && !this.posts.busy) return
    this.shadows.clear()
    for (const [, entry] of this.moved) {
      if (!entry.target) continue
      // It gives way, swings past its new place and settles.
      entry.age += seconds
      const reach = 1 - Math.exp(-entry.age / 0.05) * Math.cos(26 * entry.age)
      entry.model.quaternion.copy(entry.turn).slerp(entry.target, reach)
      if (entry.age < 0.6) continue
      entry.model.quaternion.copy(entry.target)
      entry.target = undefined
      this.refreshShadows()
    }
    for (const body of drive.loose) {
      if (this.posts.show(drive, body, seconds, fraction)) continue
      let entry = this.moved.get(body.id) ?? (body.kind === 'masonry' ? this.letGo(body) : undefined)
      if (!entry?.out && body.order && body.kind === 'looseBollard') entry = this.comeOut(drive, body)
      if (!entry) continue
      this.fly(entry, body, seconds, fraction)
      if (body.knocks > entry.knocks) this.clack(drive, body)
      entry.knocks = body.knocks
      if (body.bounces === entry.bounces) continue
      if (body.bounces > entry.bounces) this.land(drive, body)
      // What falls from high up cracks the road.
      if (body.bounces > entry.bounces && body.thud > 8) this.scars.mark('crack', body.x, body.z, Math.atan2(body.vz, body.vx), 1.5)
      entry.bounces = body.bounces
    }
    this.posts.render(seconds)
  }

  // Put everything back in its place for the next drive.
  onReset = () => {
    this.seen = 0
    this.falls.reset()
    this.rubbing.reset()
    this.posts.reset()
    this.wallMarks.clear()
    if (this.grating) this.sound.grate(0)
    this.grating = false
    for (const { model, position, quaternion } of this.moved.values()) {
      model.position.copy(position)
      model.quaternion.copy(quaternion)
      this.cast(model, true)
    }
    this.moved.clear()
    this.shadows.clear()
    for (const mesh of this.streaks.splice(0)) mesh.removeFromParent()
    this.car.polish()
    this.scars.clear()
  }

  onDispose = () => {
    this.smear.dispose()
    this.posts.dispose()
    this.carPaint.dispose()
    this.wallMarks.dispose()
  }

  api() {
    return { observe: this.onObserve, render: this.onRender, reset: this.onReset, dispose: this.onDispose }
  }
  directImpact = directImpact.bind(this)

  emitParticles = emitParticles.bind(this)

  playContact = playContact.bind(this)

  playBurst = playBurst.bind(this)

  preparePaint(random: () => number) {
    this.smear = smears()
    this.carPaint = new THREE.MeshLambertMaterial({ color: 0x13899b, side: THREE.DoubleSide })

    this.place = { x: 0, y: 0, z: 0 }
    this.way = { x: 0, y: 0, z: 0 }

    this.spread = (reach: number) => (random() * 2 - 1) * reach
  }

  launchPart(
    drive: Drive,
    chips: number,
    stuff: Stuff,
    x: number,
    y: number,
    z: number,
    outX: number,
    outZ: number,
    force: number,
    lift: number,
    masonry: boolean,
  ) {
    if (stuff.part)
      this.rubble(
        masonry ? 'plasterChip' : stuff.part,
        Math.floor(chips * force * stuff.chips),
        x,
        y,
        z,
        drive.vx + 2 * outX,
        drive.vz + 2 * outZ,
        1.6 * lift,
        1.8,
      )
  }
}

const identity = new THREE.Quaternion()

export { rung, scratchOf, grazeOf, type CrashSound, impacts, showOf, createCrashEffects } from './impact-materials.ts'
