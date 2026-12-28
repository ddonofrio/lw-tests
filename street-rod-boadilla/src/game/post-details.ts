import * as THREE from 'three'
import { type PostEffectsSession, type Post, swings } from './post-effects.ts'
import type { KindId, Contact } from './collision.ts'
import { grazeAt } from './flight-effects.ts'

export function take(this: PostEffectsSession, id: number, kind: KindId) {
  const known = this.posts.get(id),
    model = this.models.get(id)
  if (known || !model) return known
  const post: Post = {
    model,
    position: model.position.clone(),
    quaternion: model.quaternion.clone(),
    leanX: 0,
    leanZ: 0,
    toX: 0,
    toZ: 0,
    since: Infinity,
    quick: 0.06,
    swayX: 0,
    swayZ: 0,
    sway: Infinity,
    swing: swings[kind] ?? swings.sign!,
    settled: true,
    bounces: 0,
    knocks: 0,
    turned: 0,
    down: false,
    out: false,
    marks: [],
    parts: model.children.map(part => ({
      part,
      position: part.position.clone(),
      quaternion: part.quaternion.clone(),
      visible: part.visible,
    })),
  }
  this.posts.set(id, post)
  return post
}

// The leaves have the colour of the tree, which one mesh draws with its trunk.
export function crownOf(this: PostEffectsSession, post: Post, wide: number, tall: number) {
  if (post.crown) return post.crown
  const tint = new THREE.Color(0x69874d),
    mesh = post.model.children[0] ?? post.model
  if (mesh instanceof THREE.Mesh) {
    const color = mesh.geometry.getAttribute('color')
    if (color) tint.fromBufferAttribute(color, color.count - 1)
    else if (!(mesh instanceof THREE.InstancedMesh)) tint.copy((mesh.material as THREE.MeshLambertMaterial).color)
    if (mesh instanceof THREE.InstancedMesh && mesh.instanceColor) {
      const own = new THREE.Color()
      mesh.getColorAt(0, own)
      tint.multiply(own)
    }
  }
  return (post.crown = { tint, wide, tall, leaves: 0, owed: 0 })
}

// A burst of leaves from all over the crown, and more that come down after it.
export function leaves(this: PostEffectsSession, post: Post, count: number, vx = 0, vz = 0) {
  const { crown } = post
  if (!crown) return
  const { tint, wide, tall } = crown
  for (let i = 0; i < count; i++) {
    const turn = 2 * Math.PI * this.random(),
      out = 0.9 * wide * Math.sqrt(this.random()),
      shade = 0.9 + 0.8 * this.random()
    this.along
      .set(out * Math.cos(turn), tall * (0.4 + 0.5 * this.random()), out * Math.sin(turn))
      .applyQuaternion(post.model.quaternion)
      .add(post.model.position)
    this.particles.emit({
      x: this.along.x,
      y: this.along.y,
      z: this.along.z,
      vx: vx + this.spread(1.3),
      vy: this.spread(0.8),
      vz: vz + this.spread(1.3),
      shape: 3,
      spin: this.spread(3),
      r: tint.r * shade,
      g: tint.g * shade,
      b: tint.b * shade,
      alpha: 1,
      size: 0.32 + 0.2 * this.random(),
      grow: 0.32,
      life: 1.9 + 1.7 * this.random(),
      drag: 1.5,
      lift: -3.4 - 2 * this.random(),
    })
  }
}

export function shed(this: PostEffectsSession, post: Post, seconds: number) {
  const { crown } = post
  if (!crown || crown.leaves <= 0) return
  crown.owed += Math.min(crown.leaves, 10 + 0.8 * crown.leaves) * seconds
  const count = Math.floor(crown.owed)
  crown.owed -= count
  crown.leaves -= count
  this.leaves(post, count)
}

// Bare wood where the bark came off, on the side of the blow.
export function bare(this: PostEffectsSession, post: Post, { up: height, faceX, faceZ, seed }: Contact, radius: number, tall: number) {
  if (post.marks.length > 5) return
  const patch = new THREE.Mesh(this.strip, this.pale)
  this.axis.set(faceX, 0, faceZ).applyQuaternion(this.turn.copy(post.model.quaternion).invert())
  patch.scale.set(1.07 * radius, tall, 1.07 * radius)
  patch.position.y = Math.max(0.12, height - 0.45 * tall)
  patch.rotation.y = Math.atan2(this.axis.x, this.axis.z) + 0.25 * ((seed % 7) / 7 - 0.5)
  post.model.add(patch)
  post.marks.push(patch)
}

// Its glass gets a material of its own, because all lamps share one.
export function lampOf(this: PostEffectsSession, post: Post) {
  if (post.lamp) return post.lamp
  const panes = this.named(post, 'glass') as THREE.Mesh[]
  if (!panes.length) return
  const shared = panes[0].material as THREE.MeshLambertMaterial,
    material = shared.clone()
  for (const pane of panes) pane.material = material
  post.restore = () => {
    for (const pane of panes) pane.material = shared
    material.dispose()
  }
  return (post.lamp = { material, tint: material.color.clone(), state: 'lit', age: 0, spills: 0, next: 0 })
}

// Where its light hangs, whatever the attitude of the pole.
export function lightOf(this: PostEffectsSession, post: Post) {
  const [pane] = this.named(post, 'glass')
  return pane
    ? this.along.copy(pane.position).applyQuaternion(post.model.quaternion).add(post.model.position)
    : this.along.copy(post.model.position)
}

// On the roof of a wreck it burns in turns with the lamps of the car.
export function twinkle(this: PostEffectsSession, post: Post, on: boolean) {
  if (!post.lamp) return
  post.lamp.material.color.copy(post.lamp.tint).multiplyScalar(on ? 1.15 : 0.2)
  post.lamp.material.emissive.set(on ? 0xffa53a : 0)
  if (on) {
    const { x, y, z } = this.lightOf(post)
    if (this.random() < 0.3)
      this.particles.emit({
        x,
        y,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        shape: 0,
        glow: 1,
        r: 1,
        g: 0.7,
        b: 0.3,
        alpha: 0.45,
        size: 0.9,
        grow: 0.1,
        life: 0.1,
        drag: 0,
        lift: 0,
      })
  }
}

// It flickers, dies or goes on flickering, and sheds sparks for a while.
export function shine(this: PostEffectsSession, post: Post, seconds: number) {
  const { lamp } = post
  if (!lamp) return
  lamp.age += seconds
  const { material, tint, state, age } = lamp
  // Slow flashes with short gaps read as a bad contact. A dead one gives a last few and stays dark.
  const wild = age < 1.6,
    on =
      state === 'dead'
        ? wild && age > 0.1 && Math.sin(31 * age) + Math.sin(83 * age) > 0.5
        : state === 'lit'
          ? !wild || Math.sin(37 * age) + Math.sin(71 * age) > -0.6
          : Math.sin(9 * age) + Math.sin(23 * age) + Math.sin(41 * age) > -0.4
  material.color.copy(tint).multiplyScalar(on ? 1 : 0.2)
  material.emissive.set(on && (state !== 'lit' || wild) ? 0xffa53a : 0).multiplyScalar(0.75)
  lamp.next -= seconds
  if (lamp.spills > 0 && lamp.next < 0) {
    const { x, y, z } = this.lightOf(post)
    lamp.spills--
    lamp.next = 0.02 + 0.09 * this.random()
    for (let i = 0; i < 3; i++)
      this.glint(x + this.spread(0.15), y, z + this.spread(0.15), this.spread(1.6), 0.8 * this.random(), this.spread(1.6), 0.07, 1.1)
    if (on)
      this.particles.emit({
        x,
        y,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        shape: 0,
        glow: 1,
        r: 1,
        g: 0.7,
        b: 0.3,
        alpha: 0.8,
        size: 0.5,
        grow: 0.2,
        life: 0.09,
        drag: 0,
        lift: 0,
      })
  }
}

// Its glass is gone.
export function shatter(this: PostEffectsSession, post: Post, x: number, y: number, z: number, vx: number, vz: number, near = 1) {
  if (!post.lamp || (post.lamp.state === 'dead' && post.lamp.spills < 0)) return
  Object.assign(post.lamp, { state: 'dead', age: 2, spills: -1 })
  this.shine(post, 0)
  this.sound.glass?.(near)
  for (let i = 0; i < 9; i++)
    this.debris.throw({
      x: x + this.spread(0.15),
      y: y + 0.1,
      z: z + this.spread(0.15),
      vx: 0.5 * vx + this.spread(2.2),
      vy: 1 + 2.4 * this.random(),
      vz: 0.5 * vz + this.spread(2.2),
      part: 'glassShard',
      spin: 8 + 10 * this.random(),
      life: 14,
    })
  for (let i = 0; i < 16; i++) this.glint(x, y, z, 0.5 * vx + this.spread(4), 1 + 4 * this.random(), 0.5 * vz + this.spread(4), 0.06)
}

// Give marked parts of it a model of their own, about a point `height` above its foot.
export function detach(this: PostEffectsSession, id: number, post: Post, names: string[], height: number) {
  const model = new THREE.Group(),
    parts = names.flatMap(name => this.named(post, name)),
    at = parts[0]?.position
  model.position.copy(post.model.position)
  for (const part of parts) {
    const copy = part.clone()
    copy.position.sub(this.axis.set(at.x, height, at.z))
    model.add(copy)
    part.visible = false
  }
  post.model.parent?.add(model)
  const piece: Post = {
    ...post,
    model,
    marks: [],
    parts: [],
    restore: undefined,
    position: new THREE.Vector3(at?.x, height, at?.z).applyQuaternion(post.model.quaternion).add(post.model.position),
    bounces: 0,
    knocks: 0,
    settled: true,
  }
  model.position.copy(piece.position)
  this.posts.set(-id, piece)
  return piece
}

export function cast(this: PostEffectsSession, { model }: Post, shadow: boolean) {
  model.traverse(part => {
    part.castShadow = shadow
  })
  this.refreshShadows()
}

// Lean over to an angle, `heading` being the way of the top.
export function lean(this: PostEffectsSession, post: Post, angle: number, heading: number, quick: number) {
  const share = Math.min(1, post.since / post.quick)
  post.leanX += (post.toX - post.leanX) * share
  post.leanZ += (post.toZ - post.leanZ) * share
  post.toX = angle * Math.cos(heading)
  post.toZ = angle * Math.sin(heading)
  post.since = 0
  post.quick = quick
  post.settled = false
}

export function shake(this: PostEffectsSession, post: Post, x: number, z: number, closing: number) {
  const { each, most } = post.swing,
    reach = Math.min(most, 0.012 + each * closing)
  post.swayX = reach * x
  post.swayZ = reach * z
  post.sway = 0
  post.settled = false
}

export function glint(
  this: PostEffectsSession,
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
  size = 0.05,
  life = 0.5,
) {
  this.particles.emit({
    x,
    y,
    z,
    vx,
    vy,
    vz,
    shape: 1,
    glow: 1,
    r: 1,
    g: 0.72,
    b: 0.35,
    alpha: 1,
    size,
    grow: size,
    life: life * (0.6 + 0.8 * this.random()),
    drag: 0.6,
    lift: -9.8,
  })
}

export function puff(this: PostEffectsSession, x: number, y: number, z: number, count: number, vx: number, vz: number, size: number) {
  for (let i = 0; i < count; i++)
    this.particles.emit({
      x: x + this.spread(0.2),
      y,
      z: z + this.spread(0.2),
      vx: vx + this.spread(1.1),
      vy: 0.5 + 1.1 * this.random(),
      vz: vz + this.spread(1.1),
      r: 0.5,
      g: 0.38,
      b: 0.25,
      alpha: 0.8,
      size: 0.4 * size,
      grow: (1.2 + 0.8 * this.random()) * size,
      life: 0.8 + 0.7 * this.random(),
      drag: 2.4,
      lift: -0.15,
    })
}

// The paint that the car leaves on it, on the side that it struck.
export function smear(this: PostEffectsSession, post: Post, { up: height, faceX, faceZ, seed }: Contact, radius: number) {
  if (post.marks.length > 3) return
  const mark = new THREE.Mesh(this.band, this.paint)
  this.axis.set(faceX, 0, faceZ).applyQuaternion(this.turn.copy(post.model.quaternion).invert())
  mark.scale.set(radius * 1.12, 0.16 + 0.1 * this.random(), radius * 1.12)
  mark.position.y = height - 0.1 + 0.06 * (seed % 5)
  mark.rotation.y = Math.atan2(this.axis.x, this.axis.z)
  post.model.add(mark)
  post.marks.push(mark)
}

// A thin pole that goes over the bonnet scratches it on its way, and the roof if it is long enough.
export function rake(this: PostEffectsSession, contact: Contact, roof: boolean) {
  if (contact.aloft) return
  const { right, closing, seed } = contact,
    depth = Math.min(0.7, 0.3 + closing / 70),
    x = THREE.MathUtils.clamp(right, -0.7, 0.7),
    sideways = 0.25 * ((seed % 7) / 7 - 0.5)
  this.car.scratch(grazeAt(x, 0.95, -1.45, 0, 1, 0, sideways, 0, 1, 0.55, 0.06, depth, seed % 997))
  if (roof) this.car.scratch(grazeAt(x + 0.5 * sideways, 1.47, 0.3, 0, 1, 0, sideways, 0, 1, 0.75, 0.05, depth, seed % 991))
}
