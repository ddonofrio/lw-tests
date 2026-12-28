import * as THREE from 'three'
import { type PostEffectsSession, type Post, swings, up } from './post-effects.ts'
import type { Drive } from './course.ts'
import { type LooseRod, isRod } from './rods.ts'
import type { Loose } from './collision.ts'
import { toWay } from './chassis.ts'
import { jingle, comboAt } from './crash-combos.ts'

// Put a standing one where it leans and swings.
export function stand(this: PostEffectsSession, post: Post, seconds: number) {
  post.since += seconds
  post.sway += seconds
  const {
    model,
    position,
    quaternion,
    leanX,
    leanZ,
    toX,
    toZ,
    since,
    quick,
    swayX,
    swayZ,
    sway,
    swing: { rate, fades },
  } = post
  // It goes over, past its new place and back.
  const share = Math.min(1, since / quick),
    settle = since > quick && Math.hypot(toX, toZ) > 0.02 ? 0.12 * Math.exp(-(since - quick) / 0.16) * Math.sin(20 * (since - quick)) : 0
  const swing = Math.exp(-sway / fades) * Math.sin(2 * Math.PI * rate * sway)
  const flat = Math.hypot(toX, toZ) > 1.4
  const x = leanX + (toX - leanX) * (share * share + settle * (flat ? -0.3 : 1)) + swayX * swing * (flat ? 0 : 1),
    z = leanZ + (toZ - leanZ) * (share * share + settle * (flat ? -0.3 : 1)) + swayZ * swing * (flat ? 0 : 1)
  const angle = Math.hypot(x, z)
  model.position.copy(position)
  model.quaternion.copy(quaternion)
  if (angle > 1e-4) model.quaternion.premultiply(this.turn.setFromAxisAngle(this.axis.set(z / angle, 0, -x / angle), angle))
  for (const { part } of post.parts)
    if (part.userData.part === 'plate' && post.swing === swings.sign)
      part.rotation.z = 0.5 * swing * Math.min(1, 12 * Math.hypot(swayX, swayZ)) * Math.cos(31 * sway)
  // A lamp that flickers keeps doing so.
  this.shine(post, seconds)
  this.shed(post, seconds)
  if (
    share < 1 ||
    (post.crown && post.crown.leaves > 1) ||
    since < 0.9 ||
    sway < 4 * fades ||
    (post.lamp && (post.lamp.age < 2 || post.lamp.state === 'flickers'))
  )
    return
  post.settled = true
  this.refreshShadows()
}

// Draw a falling, lying or carried one where the simulation has it.
export function fall(this: PostEffectsSession, drive: Drive, body: LooseRod, post: Post, seconds: number, fraction: number) {
  const { rod, half, resting, radius } = body
  if (resting && post.down) return
  if (post.down) (this.cast(post, false), (post.down = false))
  const back = body.rolling || rod.ride ? 0 : (fraction - 1) / 120,
    lay = rod.lay + rod.twirl * back
  let tip = rod.tip + body.spin * back,
    ahead = 0,
    rise = 0
  if (rod.ride && body.kind === 'fallenTree') {
    // It goes over on to the bonnet.
    const share = Math.min(1, body.age / 0.28) ** 2
    tip *= share
    rise = half * (Math.cos(tip) - Math.cos(rod.tip)) - 0.9 * (1 - share)
    ahead = 0.9 * (1 - share)
    if (this.random() < 12 * seconds) this.leaves(post, 1, 0.5 * drive.vx, 0.5 * drive.vz)
  } else if (rod.ride && body.age < 0.34) {
    // Caught, it first goes over in front of the bumper and then slips under the car.
    const under = THREE.MathUtils.clamp((body.age - 0.14) / 0.2, 0, 1)
    if (under < 0.6) tip = -1.52 * Math.min(1, body.age / 0.14) ** 1.5
    ahead = under < 0.6 ? 2.75 + half * (1 + Math.abs(Math.sin(tip))) - (half + 2) * under : 2 * (1 - under)
  }
  this.along.set(Math.sin(tip) * Math.cos(lay), Math.cos(tip), Math.sin(tip) * Math.sin(lay))
  this.positionFoot(body, fraction, half)
  if (ahead)
    this.foot.set(
      this.foot.x + ahead * Math.cos(drive.heading),
      this.foot.y + (rise || (Math.cos(tip) > 0.2 ? half * Math.cos(tip) : 0)),
      this.foot.z + ahead * Math.sin(drive.heading),
    )
  post.model.position.copy(this.foot)
  post.model.quaternion.copy(post.quaternion).premultiply(this.turn.setFromAxisAngle(this.axis.set(Math.sin(lay), 0, -Math.cos(lay)), tip))
  if (resting) {
    post.down = true
    this.cast(post, true)
  } else if (!rod.ride)
    this.shadows.cast(
      this.foot.x + half * this.along.x,
      this.foot.y + half * this.along.y,
      this.foot.z + half * this.along.z,
      lay,
      radius + half * Math.abs(Math.sin(tip)),
      2 * radius + 0.06,
    )
  this.shine(post, seconds)
  if (!resting) this.shed(post, seconds)
  if (rod.ride && body.kind === 'fallenSign') this.drag(drive, body, seconds)
}

// The end that drags along the road sheds sparks.
export function drag(this: PostEffectsSession, drive: Drive, body: LooseRod, seconds: number) {
  const pace = Math.hypot(drive.vx, drive.vz),
    x = this.foot.x + 2 * body.half * this.along.x,
    z = this.foot.z + 2 * body.half * this.along.z,
    y = drive.ground(x, z)
  this.dragging = true
  this.sound.scrape?.(Math.min(1, 0.3 + pace / 25))
  for (let i = this.random() + Math.min(7, pace * 10 * seconds); i >= 1; i--)
    this.glint(
      x + this.spread(0.2),
      (Number.isFinite(y) ? y : drive.bodyY) + 0.05,
      z + this.spread(0.2),
      (0.3 + 0.4 * this.random()) * drive.vx + this.spread(1.4),
      0.6 + 2.6 * this.random(),
      (0.3 + 0.4 * this.random()) * drive.vz + this.spread(1.4),
      0.08,
    )
}

// A plate that sails like a disc.
export function sail(this: PostEffectsSession, body: Loose, post: Post, fraction: number) {
  const { model } = post
  if (!body.resting) post.down = false
  if (body.resting && post.down) return
  model.position.set(
    THREE.MathUtils.lerp(body.px, body.x, fraction),
    THREE.MathUtils.lerp(body.py, body.y, fraction),
    THREE.MathUtils.lerp(body.pz, body.z, fraction),
  )
  if (body.rolling) model.quaternion.setFromAxisAngle(this.axis.set(1, 0, 0), -Math.PI / 2)
  else
    model.quaternion
      .setFromAxisAngle(up, body.age * 14)
      .premultiply(this.turn.setFromAxisAngle(this.axis.set(Math.cos(3 * body.age), 0, Math.sin(3 * body.age)), 1.15))
  // It turns about its middle.
  model.position.sub(this.along.set(0, 0.29, 0).applyQuaternion(model.quaternion))
  if (body.resting) {
    post.down = true
    this.cast(post, true)
  } else this.shadows.cast(body.x, body.y, body.z, 0, 0.28, 0.28)
}

// A lantern that tumbles and comes to lie on its side.
export function tumble(this: PostEffectsSession, drive: Drive, body: Loose, post: Post, seconds: number, fraction: number) {
  const { model } = post
  if (body.perch) {
    const out = toWay(drive, 0, 1, 0, this.place)
    model.position.set(body.x, body.y - 0.02, body.z)
    model.quaternion
      .setFromUnitVectors(up, this.along.set(out.x, out.y, out.z))
      .multiply(this.turn.setFromAxisAngle(this.axis.set(0.5, 0, 0.86), 0.24))
    // Its middle rests there, not its lower edge.
    model.position.addScaledVector(this.along, 0.1)
    return this.twinkle(post, jingle(drive.crashCombos.ages[comboAt.christmasTree]) === 0)
  }
  if (!body.resting) post.down = false
  if (body.resting && post.down) return
  if (body.kind === 'branch') return this.drop(body, post, seconds, fraction)
  if (body.age < 0) {
    model.position.y = post.position.y - 0.04 * (1 + Math.sin(40 * body.age)) * Math.max(0, 1 + 2 * body.age)
    return this.shine(post, seconds)
  }
  const flat = (Math.floor(post.turned / Math.PI) + 0.5) * Math.PI
  post.turned = body.rolling ? post.turned + (flat - post.turned) * (1 - Math.exp(-seconds / 0.07)) : post.turned + body.spin * seconds
  model.position.set(
    THREE.MathUtils.lerp(body.px, body.x, fraction),
    THREE.MathUtils.lerp(body.py, body.y, fraction),
    THREE.MathUtils.lerp(body.pz, body.z, fraction),
  )
  model.quaternion.setFromAxisAngle(this.axis.set(Math.cos(body.id), 0, Math.sin(body.id)), post.turned)
  if (body.resting) {
    post.down = true
    this.cast(post, true)
  } else this.shadows.cast(body.x, body.y, body.z, 0, 0.22, 0.22)
}

// A branch turns end over end and lies across the way it went, like its obstacle.
export function drop(this: PostEffectsSession, body: Loose, post: Post, seconds: number, fraction: number) {
  const { model } = post
  model.visible = body.age >= 0
  if (body.age < 0) return
  if (body.age < 0.05 && !post.turned) this.sound.wood?.(0.6)
  const way = Math.atan2(body.bz - body.az, body.bx - body.ax),
    from = post.way ?? way
  post.way = from + Math.atan2(Math.sin(way - from), Math.cos(way - from)) * (1 - Math.exp(-seconds / 0.12))
  const flat = (Math.floor(post.turned / Math.PI) + 0.5) * Math.PI
  post.turned = body.rolling ? post.turned + (flat - post.turned) * (1 - Math.exp(-seconds / 0.07)) : post.turned + body.spin * seconds
  model.position.set(
    THREE.MathUtils.lerp(body.px, body.x, fraction),
    THREE.MathUtils.lerp(body.py, body.y, fraction),
    THREE.MathUtils.lerp(body.pz, body.z, fraction),
  )
  model.quaternion.setFromAxisAngle(this.axis.set(Math.sin(post.way), 0, -Math.cos(post.way)), post.turned)
  if (body.resting && Math.abs(flat - post.turned) < 0.01) {
    post.down = true
    this.cast(post, true)
  } else this.shadows.cast(body.x, body.y, body.z, post.way, body.half * Math.abs(Math.sin(post.turned)) + 0.2, 0.3)
}

// Something else than the car has knocked this one over.
export function comeOut(this: PostEffectsSession, drive: Drive, body: Loose) {
  const kind = drive.obstacles.get(body.id)?.kind,
    post = kind && this.take(body.id, kind)
  if (!post) return
  const near = 1 / (1 + Math.hypot(body.x - drive.point[0], body.z - drive.point[1]) / 22),
    { x, y, z } = post.position,
    pitch = 1.1225 ** (body.order! - 1),
    way = body.rod?.lay ?? 0
  Object.assign(post, { out: true, settled: true, bounces: body.bounces, knocks: body.knocks })
  this.cast(post, false)
  if (body.kind === 'fallenTree') {
    this.crownOf(post, body.crown ?? 1, body.half * 2)
    post.crown!.leaves += 50
    this.leaves(post, 40)
    const clump = new THREE.Mesh(this.roots, this.wooden)
    clump.scale.setScalar(0.42)
    post.model.add(clump)
    post.marks.push(clump)
    this.sound.wood?.(near)
    this.sound.brush?.(near)
  } else {
    this.sound.tube?.(near, pitch)
    if (body.kind === 'fallenPole') this.sound.iron?.(near)
    const lamp = this.lampOf(post)
    if (lamp && lamp.state !== 'dead') Object.assign(lamp, { state: 'dead', age: 0, spills: 18, next: 0.05 })
    for (let i = 0; i < 18; i++)
      this.glint(
        x,
        y + body.half * (0.6 + this.random()),
        z,
        2 * Math.cos(way) + this.spread(3),
        1 + 3 * this.random(),
        2 * Math.sin(way) + this.spread(3),
        0.06,
      )
  }
  this.scars.mark('hole', x, z, way, body.kind === 'fallenSign' ? 0.55 : 1)
  this.puff(x, y + 0.1, z, 12, Math.cos(way), Math.sin(way), 1.2)
  this.scatterFragments(x, y, z, way)
  this.camera.direct({ look: 0.8, push: -0.9, shake: 0.35 * near, hold: 1.1, attack: 0.3, release: 0.8 })
  return post
}

export function land(this: PostEffectsSession, drive: Drive, body: Loose, post: Post) {
  if (body.bounces > post.bounces) {
    const near = 1 / (1 + Math.hypot(body.x - drive.point[0], body.z - drive.point[1]) / 14),
      force = Math.min(1, body.thud / 9)
    const heavy = body.kind === 'fallenPole',
      wooden = body.kind === 'fallenTree' || body.kind === 'branch'
    if (wooden) {
      this.sound.wood?.((0.25 + 0.6 * force) * near)
      this.sound.brush?.((0.4 + 0.6 * force) * near)
      this.sound.thud(Math.min(1, force * near))
      this.leaves(post, 6 + Math.round(24 * force), 0.3 * body.vx, 0.3 * body.vz)
    } else if (heavy || body.kind === 'lantern') this.sound.iron?.((0.3 + 0.7 * force) * near)
    else this.sound.tube?.((0.25 + 0.75 * force) * near)
    if (heavy) this.sound.thud(Math.min(1, 1.5 * force * near))
    this.sound.knock(0.5 * force * near)
    this.puff(body.x, body.base + 0.1, body.z, 2 + Math.round((heavy ? 12 : 5) * force), 0.3 * body.vx, 0.3 * body.vz, heavy ? 1.2 : 0.7)
    if (post.lamp && force > 0.2) {
      const { x, y, z } = this.lightOf(post)
      if (!isRod(body) || y - body.base < 1.2) this.shatter(post, x, y, z, body.vx, body.vz, near)
    }
    if (heavy && force > 0.5) this.scars.mark('crack', body.x, body.z, Math.atan2(body.vz, body.vx), 1.3)
    if (heavy) this.camera.direct({ shake: 0.8 * force * near })
    if (!wooden)
      for (let i = 0; i < 8 * force; i++)
        this.glint(
          body.x + this.spread(0.6),
          body.base + 0.1,
          body.z + this.spread(0.6),
          0.6 * body.vx + this.spread(2.5),
          1 + 3 * this.random(),
          0.6 * body.vz + this.spread(2.5),
        )
    if (force * near > 0.15) this.camera.direct({ shake: 0.3 * force * near })
  }
  if (body.knocks > post.knocks)
    (body.kind === 'fallenTree' || body.kind === 'branch'
      ? this.sound.wood
      : body.kind === 'fallenPole'
        ? this.sound.iron
        : this.sound.tube)?.(0.5)
  post.bounces = body.bounces
  post.knocks = body.knocks
}

// What an explosion does to the tree and the lamp next to it.
export function blast(this: PostEffectsSession, drive: Drive, tree: number, lamp: number) {
  const leafy = tree ? drive.obstacles.get(tree) : undefined,
    lit = lamp ? drive.obstacles.get(lamp) : undefined,
    [x, z] = drive.point
  const post = leafy && this.take(tree, leafy.kind),
    light = lit && this.take(lamp, lit.kind)
  if (post && leafy) {
    const crown = this.crownOf(post, leafy.crown ?? 1, leafy.top),
      dx = leafy.ax - x,
      dz = leafy.az - z,
      far = Math.hypot(dx, dz) || 1
    this.leaves(post, 130, (5 * dx) / far, (5 * dz) / far)
    crown.leaves += 220
    this.shake(post, dx / far, dz / far, 22)
    this.sound.brush?.(1)
  }
  if (light && lit) {
    this.shake(light, (lit.ax - x) / 8, (lit.az - z) / 8, 18)
    const glow = this.lampOf(light)
    if (glow) {
      const { x, y, z } = this.lightOf(light)
      this.shatter(light, x, y, z, 0, 0, 0.8)
      Object.assign(glow, { age: 0, spills: 22, next: 0.1 })
    }
  }
}
