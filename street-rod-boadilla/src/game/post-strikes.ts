import * as THREE from 'three'
import { type PostEffectsSession, type Post, isFallen, type Crown, bough } from './post-effects.ts'
import type { Drive } from './course.ts'
import { type Contact, type OutcomeId, outcomeOf } from './collision.ts'
import { toWorld } from './chassis.ts'
import type { LooseRod } from './rods.ts'

export function strikeSign(this: PostEffectsSession, drive: Drive, contact: Contact, outcome: OutcomeId, post: Post) {
  const { closing, obstacle, faceX, faceZ } = contact,
    force = Math.min(1, closing / 30),
    {
      position: { x, y, z },
    } = post
  if (contact.tier !== 'tap') this.smear(post, contact, 0.035)
  this.sound.tube?.(contact.tier === 'tap' ? 0.12 : 0.4 + 0.6 * force)
  // The plate rattles on its bracket.
  this.shake(post, -faceX, -faceZ, contact.tier === 'tap' ? 1 : closing)
  const bent = drive.leaning.find(({ id }) => id === obstacle)
  if (outcome === 'lean' && bent) this.lean(post, bent.angle, bent.heading, 0.08)
  if (outcome === 'fold' || outcome === 'shear') {
    if (bent) this.lean(post, bent.angle, bent.heading, Math.max(0.07, Math.min(0.35, 2.4 / Math.max(1, closing))))
    this.rake(contact, false)
    this.puff(x, y + 0.1, z, 6, 0.2 * drive.vx, 0.2 * drive.vz, 0.8)
  }
  if (outcome === 'fold' || outcome === 'lean') this.scars.mark('crack', x, z, bent?.heading ?? 0, 0.5)
  if (outcome === 'tear' || outcome === 'hook') {
    this.cast(post, false)
    post.settled = true
    this.rake(contact, outcome === 'tear')
    this.scars.mark('hole', x, z, Math.atan2(drive.vz, drive.vx), 0.55)
    this.puff(x, y + 0.1, z, 9, 0.25 * drive.vx, 0.25 * drive.vz, 1)
    for (let i = 0; i < 4; i++)
      this.debris.throw({
        x,
        y: y + 0.1,
        z,
        vx: 0.3 * drive.vx + this.spread(1.6),
        vy: 2 + 2 * this.random(),
        vz: 0.3 * drive.vz + this.spread(1.6),
        part: i % 2 ? 'clod' : 'pavingShard',
        spin: 6 + 8 * this.random(),
        life: 14,
      })
    this.camera.direct({ yaw: contact.right > 0 ? 0.1 : -0.1, look: 0.4, hold: 0.5, attack: 0.12, release: 0.6 })
  }
  if (outcome === 'shear') {
    // Its plate gets a model of its own.
    this.detach(obstacle, post, ['plate'], 2.32)
    this.sound.clang(0.7)
    this.camera.direct({ look: 1.3, push: -0.9, hold: 1.1, attack: 0.25, release: 0.7 })
  }
  if (outcome !== 'hold')
    for (let i = 0; i < 6 + 10 * force; i++)
      this.glint(contact.x, y + 0.4, contact.z, 0.7 * drive.vx + this.spread(4), 1 + 4 * this.random(), 0.7 * drive.vz + this.spread(4))
}

export function strikeLamp(this: PostEffectsSession, drive: Drive, contact: Contact, outcome: OutcomeId, post: Post) {
  const { closing, obstacle, faceX, faceZ, tier, seed } = contact,
    force = Math.min(1, closing / 28),
    {
      position: { x, y, z },
    } = post,
    lamp = this.lampOf(post)
  this.shake(post, -faceX, -faceZ, closing)
  this.sound.iron?.(tier === 'tap' ? 0.15 : 0.35 + 0.65 * force)
  if (tier === 'tap') return
  if (outcome !== 'drop' || !contact.aloft) this.smear(post, contact, drive.obstacles.get(obstacle)?.radius ?? 0.13)
  if (lamp) {
    // Harder blows kill it, and in between it never recovers.
    const worse = outcome === 'lean' ? (force + (0.5 * (seed % 97)) / 97 > 0.72 ? 'dead' : 'flickers') : outcome === 'hold' ? 'lit' : 'dead'
    if (lamp.state !== 'dead') lamp.state = lamp.state === 'flickers' && worse === 'lit' ? 'flickers' : worse
    Object.assign(lamp, { age: 0, spills: lamp.spills < 0 ? -1 : 4 + Math.round(16 * force), next: 0.05 })
    this.sound.glass?.(0.15 + 0.3 * force)
  }
  const bent = drive.leaning.find(({ id }) => id === obstacle)
  if (outcome === 'lean' && bent) {
    this.lean(post, bent.angle, bent.heading, 0.1)
    this.scars.mark('crack', x, z, bent.heading, 0.9)
    this.puff(x, y + 0.1, z, 6, 0, 0, 0.9)
  }
  // Up to the lantern, which is where the show is.
  if (outcome === 'hold' || outcome === 'lean')
    this.camera.direct({ look: 0.5 + 0.7 * force, push: -0.4 * force, hold: 0.45, attack: 0.14, release: 0.6 })
  this.tearSign(drive, contact, outcome, post, x, y, z)
  if (outcome === 'drop') {
    const head = this.detach(obstacle, post, ['glass', 'head'], post.model.children.length > 3 ? 3.96 : 6.15)
    head.lamp = lamp
    post.lamp = undefined
    this.cast(post, true)
    if (!contact.aloft) this.scars.mark('crack', x, z, Math.atan2(drive.vz, drive.vx), 1)
    this.camera.direct({ look: contact.aloft ? 0.3 : 1.5, push: -1.2, hold: 0.9, attack: 0.2, release: 0.6 })
  }
}

export function strikeTree(this: PostEffectsSession, drive: Drive, contact: Contact, outcome: OutcomeId, post: Post) {
  const { closing, sliding, obstacle, faceX, faceZ, tier, seed, kind } = contact,
    {
      position: { x, y, z },
    } = post,
    { radius = 0.1, top = 5, crown: wide = 1 } = drive.obstacles.get(obstacle) ?? {}
  const force = Math.min(1, (closing + 0.25 * sliding) / 32),
    young = kind === 'youngTree',
    crown = this.crownOf(post, wide, top)
  this.shake(post, -faceX, -faceZ, closing)
  this.sound.brush?.(0.15 + 0.85 * force)
  this.sound.wood?.(tier === 'tap' ? 0.12 : 0.35 + 0.65 * force)
  if (tier === 'tap') return this.leaves(post, 2)
  this.leaves(post, Math.round(8 + 60 * force))
  crown.leaves += 6 + 70 * force
  // A glancing blow strips a long piece, a square one a wide one.
  this.bare(post, contact, radius, 0.3 + 0.5 * Math.min(1, sliding / 20) + 0.35 * force)
  for (let i = 0; i < 2 + 5 * force; i++)
    this.debris.throw({
      x: contact.x,
      y: y + contact.up + this.spread(0.3),
      z: contact.z,
      vx: 0.3 * drive.vx + 2 * faceX + this.spread(2),
      vy: 1.5 + 3 * this.random(),
      vz: 0.3 * drive.vz + 2 * faceZ + this.spread(2),
      part: i % 3 === 2 ? 'splinter' : 'barkSlab',
      spin: 6 + 9 * this.random(),
      life: 16,
    })
  const bent = drive.leaning.find(({ id }) => id === obstacle)
  if (outcome === 'lean' && bent) this.lean(post, bent.angle, bent.heading, 0.16)
  this.breakTree(drive, outcome, post, obstacle, crown)
  if (!young) {
    if (closing > 14) this.scars.mark('crack', x, z, Math.atan2(-faceZ, -faceX), 1.2)
    return
  }
  if (outcome !== 'tear' && outcome !== 'snap' && outcome !== 'carry') return
  this.cast(post, false)
  post.settled = true
  this.rake(contact, outcome !== 'snap')
  this.sound.wood?.(1)
  this.sound.thud(0.6)
  this.snapTree(drive, outcome, post, x, y, z, radius)
  this.directFall(outcome, seed)
}

export function strike(this: PostEffectsSession, drive: Drive, struck: Contact) {
  const { kind, obstacle } = struck
  let contact = struck
  if (isFallen(kind)) {
    // Something that came down on the car.
    const heavy = kind === 'fallenPole',
      post = this.posts.get(obstacle)
    if (kind === 'fallenTree' || kind === 'branch') {
      this.sound.wood?.(Math.min(1, 0.3 + contact.closing / 15))
      this.sound.brush?.(0.6)
      if (post) this.leaves(post, 12, 0.4 * drive.vx, 0.4 * drive.vz)
      if (contact.aloft && contact.zone === 'roof') {
        this.sound.thud(0.9)
        this.camera.direct({ shake: 0.9, rise: -0.15, hold: 0.15, attack: 0.04, release: 0.5 })
        this.scatterChips(drive, contact)
      }
      return
    }
    if (contact.aloft && contact.zone === 'roof') {
      this.sound.clang(heavy ? 0.9 : 0.5)
      if (heavy || kind === 'lantern') this.sound.iron?.(0.8)
      else this.sound.tube?.(0.8)
      if (heavy) this.sound.boom?.(0.35)
      if (heavy || kind === 'lantern') this.camera.direct({ shake: 0.9, rise: -0.15, hold: 0.15, attack: 0.04, release: 0.5 })
      const perched = drive.loose.some(({ id, perch }) => perch && id === obstacle)
      if (perched && post?.lamp) Object.assign(post.lamp, { state: 'lit', age: 0, spills: 0 })
      else if (kind === 'lantern' && post) this.shatter(post, contact.x, drive.bodyY + contact.up, contact.z, drive.vx, drive.vz)
    } else if (heavy) this.sound.iron?.(Math.min(1, 0.3 + contact.closing / 25))
    return
  }
  const post = this.take(obstacle, kind)
  if (!post) return
  // A car in the air strikes it as high up as it flies.
  if (struck.aloft)
    contact = { ...struck, up: Math.max(0.2, toWorld(drive, struck.right, struck.up, -struck.ahead, this.place).y - post.position.y) }
  if (kind === 'sign') return this.strikeSign(drive, contact, outcomeOf(contact), post)
  if (kind === 'tree' || kind === 'youngTree') return this.strikeTree(drive, contact, outcomeOf(contact), post)
  if (kind === 'lamppost' || kind === 'tallLamp') return this.strikeLamp(drive, contact, outcomeOf(contact), post)
  this.shake(post, -contact.faceX, -contact.faceZ, contact.closing)
  if (contact.tier !== 'tap') this.smear(post, contact, drive.obstacles.get(obstacle)?.radius ?? 0.1)
}

export function scatterFragments(this: PostEffectsSession, x: number, y: number, z: number, way: number) {
  for (let i = 0; i < 5; i++)
    this.debris.throw({
      x: x + this.spread(0.2),
      y: y + 0.1,
      z: z + this.spread(0.2),
      vx: 1.5 * Math.cos(way) + this.spread(1.8),
      vy: 2 + 2 * this.random(),
      vz: 1.5 * Math.sin(way) + this.spread(1.8),
      part: i % 2 ? 'clod' : 'pavingShard',
      spin: 6 + 8 * this.random(),
      life: 14,
    })
}

export function positionFoot(this: PostEffectsSession, body: LooseRod, fraction: number, half: number) {
  this.foot
    .set(
      THREE.MathUtils.lerp(body.px, body.x, fraction),
      THREE.MathUtils.lerp(body.py, body.y, fraction),
      THREE.MathUtils.lerp(body.pz, body.z, fraction),
    )
    .addScaledVector(this.along, -half)
}

export function scatterChips(this: PostEffectsSession, drive: Drive, contact: Contact) {
  for (let i = 0; i < 4; i++)
    this.debris.throw({
      x: contact.x,
      y: drive.bodyY + contact.up + 0.1,
      z: contact.z,
      vx: 0.8 * drive.vx + this.spread(2.5),
      vy: 1.5 + 2 * this.random(),
      vz: 0.8 * drive.vz + this.spread(2.5),
      part: i % 2 ? 'twig' : 'leafClump',
      spin: 8,
      life: 14,
    })
}

export function snapTree(
  this: PostEffectsSession,
  drive: Drive,
  outcome: 'snap' | 'carry' | 'tear',
  post: Post,
  x: number,
  y: number,
  z: number,
  radius: number,
) {
  if (outcome === 'snap') {
    // A stump with a pale break stays.
    const stump = new THREE.Mesh(this.broken, this.wooden)
    stump.scale.set(1.15 * radius, 0.55, 1.15 * radius)
    stump.position.copy(post.position)
    stump.castShadow = true
    post.model.parent?.add(stump)
    post.marks.push(stump)
    for (let i = 0; i < 9; i++)
      this.debris.throw({
        x,
        y: y + 0.5,
        z,
        vx: 0.4 * drive.vx + this.spread(3),
        vy: 2 + 3 * this.random(),
        vz: 0.4 * drive.vz + this.spread(3),
        part: 'splinter',
        spin: 8 + 9 * this.random(),
        life: 16,
      })
  } else {
    uproot.call(this, drive, post, x, y, z)
  }
}
function uproot(this: PostEffectsSession, drive: Drive, post: Post, x: number, y: number, z: number) {
  // Its roots come out with a clump of soil.
  const clump = new THREE.Mesh(this.roots, this.wooden)
  clump.scale.setScalar(0.42)
  clump.castShadow = true
  post.model.add(clump)
  post.marks.push(clump)
  this.scars.mark('hole', x, z, Math.atan2(drive.vz, drive.vx), 1.2)
  this.puff(x, y + 0.15, z, 14, 0.2 * drive.vx, 0.2 * drive.vz, 1.4)
  for (let i = 0; i < 12; i++)
    this.debris.throw({
      x: x + this.spread(0.25),
      y: y + 0.15,
      z: z + this.spread(0.25),
      vx: 0.35 * drive.vx + this.spread(2.4),
      vy: 2.5 + 3 * this.random(),
      vz: 0.35 * drive.vz + this.spread(2.4),
      part: i % 4 ? 'clod' : 'turf',
      spin: 6 + 8 * this.random(),
      life: 16,
    })
}

export function breakTree(this: PostEffectsSession, drive: Drive, outcome: OutcomeId, post: Post, obstacle: number, crown: Crown) {
  if (outcome === 'break' || outcome === 'limb') {
    const big = outcome === 'limb',
      half = big ? 1.25 : 0.8,
      model = new THREE.Group(),
      wood = new THREE.Mesh(bough(crown.tint), this.wooden)
    wood.scale.setScalar(half)
    wood.castShadow = true
    model.add(wood)
    post.model.parent?.add(model)
    const body = drive.loose.find(({ id }) => id === -obstacle)
    if (body) model.position.set(body.x, body.y, body.z)
    model.visible = false
    this.posts.set(-obstacle, {
      ...post,
      model,
      marks: [],
      parts: [],
      restore: () => wood.geometry.dispose(),
      position: model.position.clone(),
      quaternion: new THREE.Quaternion(),
      bounces: 0,
      knocks: 0,
      turned: 0.4,
      settled: true,
      down: false,
      crown: { ...crown, wide: 0.4 * half, tall: 0.6 * half, leaves: 0 },
    })
    // See it come.
    this.camera.direct({ look: big ? 1.4 : 0.9, push: big ? -1.3 : -0.8, hold: big ? 1 : 0.8, attack: 0.3, release: 0.7 })
  }
}

export function directFall(this: PostEffectsSession, outcome: 'snap' | 'carry' | 'tear', seed: number) {
  this.camera.direct({
    look: 0.6,
    push: -1,
    yaw: seed % 2 ? 0.14 : -0.14,
    hold: outcome === 'carry' ? 1.6 : 0.8,
    attack: 0.15,
    release: 0.8,
  })
}

export function tearSign(
  this: PostEffectsSession,
  drive: Drive,
  contact: Contact,
  outcome: OutcomeId,
  post: Post,
  x: number,
  y: number,
  z: number,
) {
  if (outcome === 'tear') {
    this.cast(post, false)
    post.settled = true
    this.scars.mark('hole', x, z, Math.atan2(drive.vz, drive.vx), 1.1)
    this.puff(x, y + 0.15, z, 18, 0.2 * drive.vx, 0.2 * drive.vz, 1.5)
    for (let i = 0; i < 12; i++)
      this.debris.throw({
        x: x + this.spread(0.2),
        y: y + 0.15,
        z: z + this.spread(0.2),
        vx: 0.3 * drive.vx + this.spread(2.4),
        vy: 2.5 + 3 * this.random(),
        vz: 0.3 * drive.vz + this.spread(2.4),
        part: i % 3 ? 'clod' : 'pavingShard',
        spin: 6 + 8 * this.random(),
        life: 16,
      })
    this.sound.thud(0.8)
    this.camera.direct({ look: 0.7, push: -1, yaw: contact.right > 0 ? 0.16 : -0.16, hold: 0.8, attack: 0.15, release: 0.8 })
  }
}
