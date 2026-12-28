import type * as THREE from 'three'
import { type ActsSession, clamp, type Key, smooth, berth } from './driver-acts.ts'
import { poses } from './driver-body.ts'
import type { Drive } from './course.ts'

// Up from the ground, over a squat.
export function upright(this: ActsSession, takes: number, since = 0) {
  this.level()
  const share = (this.age - since) / takes
  this.body.towards(share < 0.45 ? poses.squat : poses.stand, share < 0.45 ? 6 : 5, this.seconds)
  this.rig.turn('upperArmL', 0, 0, 0.5 * Math.sin(Math.PI * clamp(share)))
  this.rig.turn('upperArmR', 0, 0, -0.5 * Math.sin(Math.PI * clamp(share)))
}

export function reel(this: ActsSession, share: number) {
  const a = Math.sin(3.1 * this.age),
    b = Math.sin(2.3 * this.age + 1)
  this.rig.turn('hips', 0.05 * share * b, 0, 0.09 * share * a)
  this.rig.turn('spine', 0.1 * share * Math.sin(3.1 * this.age - 0.7), 0, 0.13 * share * Math.sin(3.1 * this.age - 0.5))
  this.rig.turn('chest', 0.05 * share, 0, 0.1 * share * Math.sin(3.1 * this.age - 0.9))
  this.rig.turn('head', 0.1 * share, 0, 0.16 * share * Math.sin(3.1 * this.age - 1.4))
  this.rig.turn('upperArmL', 0.3 * share * b, 0, 0.5 * share * (1 + 0.6 * a))
  this.rig.turn('upperArmR', -0.3 * share * b, 0, -0.5 * share * (1 - 0.6 * a))
  const cos = Math.cos(this.body.yaw),
    sin = Math.sin(this.body.yaw)
  this.at.x += 0.34 * share * a * cos * this.seconds
  this.at.z -= 0.34 * share * a * sin * this.seconds
}

// A key is a place in the space of the car, on the side `pilot.side`. With `out` it is `y` metres over the ground, that far from the car.
export function placeOf(this: ActsSession, { x, y, z, out }: Key, side: number, to: THREE.Vector3) {
  if (out === undefined) return this.car.localToWorld(to.set(x * side, y, z))
  this.car.localToWorld(to.set(0, 0.5, z)).addScaledVector(this.outward, out)
  to.y = this.body.floorAt(to.x, to.z) + y
  return to
}

export function along(this: ActsSession, keys: readonly Key[], side: number, drawn = 8) {
  let i = 0
  while (i < keys.length - 1 && this.age > keys[i].at) i++
  const key = keys[i],
    before = keys[i - 1],
    since = before?.at ?? 0,
    share = smooth((this.age - since) / (key.at - since))
  this.placeOf(key, side, this.next)
  if (before) this.placeOf(before, side, this.last)
  else this.last.copy(this.start)
  this.at.lerpVectors(this.last, this.next, share)
  this.body.towards(key.pose, drawn, this.seconds)
  // On the way over an edge he goes up first.
  const ease = 1 - Math.exp(-7 * this.seconds)
  this.body.turnTo(Math.atan2(this.outward.x, this.outward.z) + (key.turn ?? 0), 6, this.seconds)
  this.body.pitch += ((key.pitch ?? 0) - this.body.pitch) * ease
  this.body.roll -= this.body.roll * ease
  return i
}

// The way out of the car on the map: to a side of it, or behind it.
export function lookOut(this: ActsSession, drive: Drive, x: number, y: number, z: number) {
  this.outward.set(x, y, z).transformDirection(this.car.matrixWorld)
  if (Math.hypot(this.outward.x, this.outward.z) < 0.2) this.outward.set(-Math.sin(drive.heading), 0, Math.cos(drive.heading))
  this.outward.y = 0
  this.outward.normalize()
  this.way.x = this.outward.x
  this.way.z = this.outward.z
  this.scenes++
}

// The camera shows him from the side when he turns to something, a little from the front.
export function fromAside(this: ActsSession, x: number, z: number) {
  const dx = x - this.at.x,
    dz = z - this.at.z,
    far = Math.hypot(dx, dz) || 1
  this.way.x = -dz / far
  this.way.z = dx / far
  this.scenes++
}

// Walk to a place and stop there. Returns the metres that are left.
export function walk(this: ActsSession, x: number, z: number, speed: number, running = 0) {
  const dx = x - this.at.x,
    dz = z - this.at.z,
    far = Math.hypot(dx, dz)
  if (far < 0.12 && this.pace < 0.5) {
    this.pace = 0
    this.body.halt()
    this.body.towards(poses.stand, 7, this.seconds)
    this.body.stand(this.seconds)
    return 0
  }
  const off = this.body.turnTo(Math.atan2(dx, dz), 5.5, this.seconds)
  const wanted = Math.min(speed, 0.25 + 2.2 * far) * clamp(1.5 - off, 0.12, 1)
  this.pace += (wanted - this.pace) * (1 - Math.exp(-6 * this.seconds))
  this.level()
  this.body.towards(poses.stand, 8, this.seconds)
  this.body.go(Math.min(this.pace, far / Math.max(this.seconds, 0.001)), running, this.seconds)
  return far
}

// Away from the car, in the way that has the most room.
export function chooseWay(this: ActsSession, drive: Drive, out = false) {
  const { point } = drive,
    dx = out ? this.outward.x : this.at.x - point[0],
    dz = out ? this.outward.z : this.at.z - point[1]
  this.choose(drive, this.at, Math.atan2(dz, dx), 0, 16)
  this.scenes++
}

// Run on that way, and stop before whatever stands there. Returns the metres that he has made.
export function run(this: ActsSession, drive: Drive, speed: number) {
  const free = this.room(drive, this.at.x + 1.4 * this.way.x, this.at.z + 1.4 * this.way.z),
    off = this.body.turnTo(Math.atan2(this.way.x, this.way.z), 9, this.seconds)
  this.pace += (speed * clamp((free - 0.2) / 0.5) * clamp(1.6 - off, 0.1, 1) - this.pace) * (1 - Math.exp(-4.5 * this.seconds))
  this.level()
  this.body.towards(poses.stand, 9, this.seconds)
  this.body.go(this.pace, clamp((this.pace - 1.4) / 2.4), this.seconds)
  return this.pace * this.seconds
}

// Out of breath, his hands on his knees. When it goes off he ducks.
export function pant(this: ActsSession, drive: Drive, since: number) {
  this.faceCar(drive)
  const blown = drive.wreck.blasts ? drive.wreck.age : 9,
    ducks = smooth(blown / 0.12) * (1 - smooth((blown - 0.7) / 0.5)),
    bends = smooth((since - 0.3) / 0.4) * (1 - ducks) * (1 - smooth((since - 4.5) / 0.6)),
    breath = Math.sin(7 * since)
  this.rig.turn('spine', 0.5 * bends + 0.3 * ducks + 0.03 * bends * breath)
  this.rig.turn('chest', 0.25 * bends + 0.3 * ducks)
  this.rig.turn('head', -0.55 * bends + 0.2 * ducks)
  this.body.stand(this.seconds, 0.1 * bends + 0.3 * ducks)
  const knees = ducks > 0.1 ? 0 : bends
  if (ducks > 0.1) {
    this.body.touch('armL', 'head', 0.12, 1.86, 0.02, ducks, 0.1)
    this.body.touch('armR', 'head', -0.12, 1.86, 0.02, ducks, 0.1)
  } else {
    this.body.touch('armL', 'shinL', 0.11, 0.6, 0.1, knees, 0.5)
    this.body.touch('armR', 'shinR', -0.11, 0.6, 0.1, knees, 0.5)
  }
}

// Stand there and look at something.
export function face(this: ActsSession, x: number, z: number) {
  this.pace = 0
  this.body.halt()
  this.level()
  this.body.turnTo(Math.atan2(x - this.at.x, z - this.at.z), 4, this.seconds)
  this.body.towards(poses.stand, 6, this.seconds)
}

// After his way out: up on his feet, and a few steps back to look at it.
export function settleDown(this: ActsSession, drive: Drive, from: number, takes: number, far: number, aside: number, right = 0) {
  if (this.age < from + takes) {
    if (this.stage < 1) {
      this.stage = 1
      this.body.footprints()
    }
    this.upright(takes, from)
    return this.body.stand(this.seconds, 0.5 * (1 - smooth((this.age - from) / takes)))
  }
  if (this.stage < 2) {
    this.stage = 2
    this.car.localToWorld(this.target.set(right, 0.5, aside)).addScaledVector(this.outward, far)
  }
  if (this.stage === 2 && !this.walk(this.target.x, this.target.z, 1.5)) this.stage = 3
  if (this.stage < 3) return
  this.faceCar(drive)
  this.body.stand(this.seconds)
}

// `target` is where he sits down, and `last` what he looks at then.
export function nearestKerb(this: ActsSession, { point, heading }: Drive) {
  const cos = Math.cos(heading),
    sin = Math.sin(heading)
  let nearest = 9
  this.target.copy(this.at)
  this.last.set(point[0], 0, point[1])
  for (const [[ax, az], [bx, bz]] of this.kerbs) {
    if (Math.min(Math.abs(ax - this.at.x), Math.abs(bx - this.at.x)) > 40) continue
    const ex = bx - ax,
      ez = bz - az,
      t = clamp(((this.at.x - ax) * ex + (this.at.z - az) * ez) / (ex * ex + ez * ez || 1)),
      x = ax + t * ex,
      z = az + t * ez,
      far = Math.hypot(x - this.at.x, z - this.at.z)
    if (far >= nearest) continue
    // Not through the car, and not next to it.
    let shut = false
    for (let i = 1; i <= 8 && !shut; i++) {
      const dx = this.at.x + ((x - this.at.x) * i) / 8 - point[0],
        dz = this.at.z + ((z - this.at.z) * i) / 8 - point[1]
      shut = Math.abs(dx * cos + dz * sin) < berth.long && Math.abs(dz * cos - dx * sin) < berth.wide
    }
    if (shut) continue
    nearest = far
    this.target.set(x, 0, z)
  }
}

export function begin(this: ActsSession, drive: Drive, x: number, y: number, z: number) {
  if (this.age > 0) return
  this.start.copy(this.at)
  this.stage = this.pace = 0
  this.lookOut(drive, x, y, z)
}

export function wear(this: ActsSession) {
  if (this.shell.state === 'worn') return
  this.shell.state = 'worn'
  this.bones.head.add(this.helmet)
  this.helmet.position.copy(this.home)
  this.helmet.quaternion.identity()
  this.helmet.scale.setScalar(1)
  this.body.figure.setFace('helmet')
}

export function takeOff(this: ActsSession) {
  this.helmet.getWorldPosition(this.shell.at)
  this.helmet.getWorldQuaternion(this.shell.turn)
  this.body.figure.setFace('bare')
  this.helmet.scale.setScalar(1)
  this.body.figure.group.children[0].attach(this.helmet)
  this.shell.state = 'held'
}

export function hurl(this: ActsSession, x: number, y: number, z: number) {
  this.shell.state = 'loose'
  this.shell.velocity.set(x, y, z)
  this.shell.axis.set(z, 0, -x).normalize()
  this.shell.rate = 9
}

// Where the helmet is, once it is off his head.
export function carryShell(this: ActsSession) {
  if (this.shell.state === 'worn') return
  const { at: place, velocity: speed, turn, spin, axis } = this.shell
  if (this.shell.state === 'held') {
    this.bones.handL.getWorldPosition(place).add(this.bones.handR.getWorldPosition(this.spot)).multiplyScalar(0.5)
    place.y += 0.05
    this.body.figure.group.getWorldQuaternion(turn)
  } else {
    speed.y -= 9.81 * this.seconds
    place.addScaledVector(speed, this.seconds)
    const floor = this.body.floorAt(place.x, place.z) + this.shellRadius
    if (place.y <= floor) {
      if (speed.y < -1.2) this.sound.knock(clamp(-0.13 * speed.y, 0.2, 0.9))
      place.y = floor
      speed.y = speed.y < -0.9 ? -0.48 * speed.y : 0
      const keeps = Math.exp(-(speed.y ? 0 : 1.1) * this.seconds)
      speed.x *= keeps
      speed.z *= keeps
      const pace = Math.hypot(speed.x, speed.z)
      this.shell.rate = pace / this.shellRadius
      if (pace > 0.05) axis.set(speed.z / pace, 0, -speed.x / pace)
    }
    turn.premultiply(spin.setFromAxisAngle(axis, this.shell.rate * this.seconds))
  }
  const root = this.body.figure.group.children[0]
  this.helmet.position.copy(root.worldToLocal(this.spot.copy(place)))
  this.helmet.quaternion.copy(root.getWorldQuaternion(spin).invert().multiply(turn))
  this.helmet.updateMatrixWorld(true)
}

export function tint(this: ActsSession) {
  this.material.color.setScalar(1 - 0.8 * this.soot)
}

// Wisps rise from him, fewer and fewer.
export function fume(this: ActsSession) {
  this.smokes -= this.seconds
  this.fumes += Math.min(1, this.smokes / 5) * 22 * this.seconds
  for (; this.fumes >= 1; this.fumes--) {
    this.rig.spot(this.random() < 0.5 ? 'chest' : 'head', this.spread(0.16), 1.2 + 0.6 * this.random(), this.spread(0.12), this.spot)
    this.particles.emit({
      x: this.spot.x,
      y: this.spot.y,
      z: this.spot.z,
      vx: this.spread(0.12),
      vy: 0.5 + 0.4 * this.random(),
      vz: this.spread(0.12),
      r: 0.09,
      g: 0.09,
      b: 0.095,
      alpha: 0.42,
      size: 0.14,
      grow: 0.6,
      life: 1 + 0.7 * this.random(),
      drag: 0.8,
      lift: 0.4,
      spin: this.spread(1),
    })
  }
}

export function touchHelmet(this: ActsSession, share: number) {
  if (share > 0) this.body.touch('armR', 'head', -0.13, 1.78, 0.05, share)
}
