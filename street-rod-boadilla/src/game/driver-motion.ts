import * as THREE from 'three'
import { type ActsSession, berth, circle, windows, throwing, clamp, smooth } from './driver-acts.ts'
import type { Drive } from './course.ts'
import { poses, fallGravity } from './driver-body.ts'

// Of a few ways next to the one that the blow gives, the one with the longest free run.
export function choose(
  this: ActsSession,
  drive: Drive,
  { x: fromX, y: fromY, z: fromZ }: THREE.Vector3,
  angle: number,
  height: number,
  run: number,
) {
  const first = this.chance(1) < 0.5 ? -1 : 1
  let best = -1
  for (const off of this.turns)
    for (const side of [first, -first]) {
      const x = Math.cos(angle + side * off),
        z = Math.sin(angle + side * off)
      let far = 0
      // He clears low things on his way up.
      while (far < run && this.room(drive, fromX + far * x, fromZ + far * z, fromY + (far < 4 ? height : 0)) > 0.55) far += 0.4
      if (far <= best) continue
      best = far
      this.way.x = x
      this.way.z = z
      if (far >= run) return
    }
}

// Everything on the ground keeps out of the way of the car.
export function keepClear(this: ActsSession, { point, heading, vx, vz }: Drive, margin = 0) {
  const cos = Math.cos(heading),
    sin = Math.sin(heading),
    dx = this.at.x - point[0],
    dz = this.at.z - point[1]
  const ahead = dx * cos + dz * sin,
    right = dz * cos - dx * sin,
    going = 0.5 * (vx * cos + vz * sin)
  if (ahead > berth.long + margin + Math.max(0, going) || ahead < -berth.long - margin + Math.min(0, going)) return
  const inside = berth.wide + margin - Math.abs(right)
  if (inside <= 0) return
  const push = Math.min(inside, 7 * this.seconds) * (right < 0 ? -1 : 1)
  this.at.x -= push * sin
  this.at.z += push * cos
}

export function dust(this: ActsSession, amount: number, x = this.at.x, z = this.at.z) {
  this.owed += amount
  for (; this.owed >= 1; this.owed--)
    this.particles.emit({
      x: x + this.spread(0.3),
      y: this.body.floorAt(x, z) + 0.08,
      z: z + this.spread(0.3),
      vx: 0.3 * this.velocity.x + this.spread(0.7),
      vy: 0.3 + 0.7 * this.random(),
      vz: 0.3 * this.velocity.z + this.spread(0.7),
      r: 0.5,
      g: 0.45,
      b: 0.38,
      alpha: 0.34,
      size: 0.25,
      grow: 1 + 0.7 * this.random(),
      life: 0.7 + 0.6 * this.random(),
      drag: 2.2,
      spin: this.spread(1),
    })
}

export function stars(this: ActsSession, share: number) {
  this.twinkle += 40 * this.seconds
  this.rig.spot('head', 0, 1.93, 0, this.spot)
  for (; this.twinkle >= 1; this.twinkle--) {
    const n = Math.floor(3 * this.random()),
      turn = 5.2 * this.age + (n * circle) / 3
    this.particles.emit({
      x: this.spot.x + 0.27 * Math.cos(turn),
      y: this.spot.y + 0.04 * Math.sin(2 * turn),
      z: this.spot.z + 0.27 * Math.sin(turn),
      vx: 0,
      vy: 0,
      vz: 0,
      r: 1,
      g: 0.74,
      b: 0.14,
      alpha: 0.95 * share,
      shape: 2,
      glow: 1,
      size: 0.24,
      grow: 0.1,
      life: 0.22,
    })
  }
}

// Slide or roll on over the ground, slower and slower, and never through something that stands there.
export function drag(this: ActsSession, drive: Drive, slows: number) {
  const speed = Math.hypot(this.velocity.x, this.velocity.z),
    left = Math.max(0, speed - slows * this.seconds) / (speed || 1)
  this.velocity.x *= left
  this.velocity.z *= left
  if (
    speed > 0.3 &&
    this.room(
      drive,
      this.at.x + this.velocity.x * this.seconds + 0.3 * this.way.x,
      this.at.z + this.velocity.z * this.seconds + 0.3 * this.way.z,
    ) < 0.35
  ) {
    if (speed > 2) this.sound.thud(0.35)
    this.velocity.x *= -0.1
    this.velocity.z *= -0.1
  }
  return speed * left
}

export function windmill(this: ActsSession, share: number, pace = 13) {
  const swing = pace * this.age
  this.rig.turn('upperArmL', 0.9 * share * Math.sin(swing), 0, 0.45 * share * Math.cos(swing))
  this.rig.turn('upperArmR', 0.9 * share * Math.sin(swing + 2.4), 0, -0.45 * share * Math.cos(swing + 2.4))
  this.rig.turn('foreArmL', -0.45 * share * (1 + Math.sin(swing + 1)))
  this.rig.turn('foreArmR', -0.45 * share * (1 + Math.sin(swing + 3.4)))
  this.rig.turn('thighL', 0.55 * share * Math.sin(0.8 * swing), 0, 0)
  this.rig.turn('thighR', -0.55 * share * Math.sin(0.8 * swing), 0, 0)
  this.rig.turn('shinL', 0.4 * share * (1 + Math.sin(0.8 * swing + 1)))
  this.rig.turn('shinR', 0.4 * share * (1 - Math.sin(0.8 * swing + 1)))
}

export function aim(this: ActsSession, drive: Drive, side: boolean) {
  const { pilot, wreck } = drive,
    exit = side ? windows.side : windows.ahead
  this.nest = drive.crashCombos?.nest
  if (this.nest) {
    const { x, z } = this.car.localToWorld(this.spot.set(side ? pilot.side * exit[0] : 0, exit[1], exit[2])),
      dx = this.nest.x - x,
      dz = this.nest.z - z,
      far = Math.hypot(dx, dz) || 1
    this.way.x = dx / far
    this.way.z = dz / far
    return
  }
  this.spot.set(pilot.side, 0, 0).transformDirection(this.car.matrixWorld)
  const angle = side ? Math.atan2(this.spot.z, this.spot.x) : Math.atan2(wreck.wayZ, wreck.wayX)
  this.choose(
    drive,
    this.car.localToWorld(this.spot.set(side ? pilot.side * exit[0] : 0, exit[1], exit[2])),
    angle,
    side ? 1 : 1.6,
    side ? 9 : 14,
  )
}

// Out through a window, over himself in the air, down on his shoulders, on in a forward roll, and to a stop on his seat.
export function thrown(this: ActsSession, drive: Drive, side: boolean) {
  const exit = side ? windows.side : windows.ahead
  if (this.age === 0) {
    this.start.copy(this.at)
    this.aim(drive, side)
    this.scenes++
    this.down = this.lying = 0
    this.turned = this.body.pitch
    this.velocity.set(0, 0, 0)
  }
  const yaw = Math.atan2(this.way.x, this.way.z)
  this.body.turnTo(yaw, 14, this.seconds)
  this.body.roll *= Math.exp(-9 * this.seconds)
  if (this.age <= throwing.out) {
    const share = this.age / throwing.out
    // He draws his legs up until he is flat, so that they stay in the car.
    this.body.towards(share < 0.5 ? poses.tuck : poses.dive, share < 0.5 ? 60 : 24, this.seconds)
    this.body.pitch = THREE.MathUtils.lerp(this.turned, 1.25, 1 - (1 - share) ** 3)
    this.car.localToWorld(this.spot.set(side ? drive.pilot.side * exit[0] : 0, exit[1], exit[2]))
    this.at.lerpVectors(this.start, this.spot, share)
    this.at.y += 0.26 * Math.sin(Math.PI * Math.min(1, 1.6 * share))
    return this.body.pin(this.seconds)
  }
  if (!this.lying) {
    // The car has moved on meanwhile.
    this.aim(drive, side)
    if (this.nest) {
      const rise = 5.4,
        high = this.at.y - this.body.floorAt(this.nest.x, this.nest.z) - this.nest.top,
        takes = (rise + Math.sqrt(rise ** 2 + 2 * fallGravity * Math.max(0.1, high))) / fallGravity
      const pace = Math.hypot(this.nest.x - this.at.x, this.nest.z - this.at.z) / takes
      this.launch(this.way.x * pace, rise, this.way.z * pace)
      this.lying = takes
      return
    }
    const pace = side ? this.between(throwing.side, this.chance(2)) : clamp(0.24 * drive.wreck.force, ...throwing.ahead)
    // Out of a side window he keeps a little of the speed of the car.
    const keeps = side ? Math.min(0.16, 4 / Math.max(1, drive.speed)) : 0
    this.launch(this.way.x * pace + keeps * drive.vx, side ? throwing.up[1] : throwing.up[0], this.way.z * pace + keeps * drive.vz)
    if (side) this.sound.knock(0.3)
  }
  if (this.nest) this.dive(this.nest)
  else this.tumble(drive, throwing.out)
}

// Over in a somersault and head first into the hedge.
export function dive(this: ActsSession, hedge: NonNullable<typeof this.nest>) {
  if (this.nested) return this.kickAbout(1)
  const share = clamp((this.age - throwing.out) / this.lying)
  this.body.towards(poses.flail, 9, this.seconds)
  this.windmill(1)
  this.body.pitch = this.turned + (Math.PI + 0.05 - this.turned) * smooth(share)
  this.velocity.y -= fallGravity * this.seconds
  this.at.addScaledVector(this.velocity, this.seconds)
  this.body.pin(this.seconds)
  if (share < 1) return
  this.nested = true
  this.leaves = 5
  this.at.set(hedge.x, this.body.floorAt(hedge.x, hedge.z) + hedge.top + 0.12, hedge.z)
  this.sound.brush(1)
  this.sound.thud(0.6)
  this.shed(60, 1.6)
}

// Only his legs stick out, and they kick.
export function kickAbout(this: ActsSession, share: number) {
  this.body.towards(poses.stand, 7, this.seconds)
  this.body.pitch += (Math.PI + 0.12 * Math.sin(5 * this.age) - this.body.pitch) * (1 - Math.exp(-8 * this.seconds))
  const swing = 11 * this.age
  this.rig.turn('thighL', 0.75 * share * Math.sin(swing) - 0.3, 0, 0.3)
  this.rig.turn('thighR', -0.75 * share * Math.sin(swing) - 0.3, 0, -0.3)
  this.rig.turn('shinL', 0.55 * share * (1 + Math.sin(swing + 1)))
  this.rig.turn('shinR', 0.55 * share * (1 - Math.sin(swing + 1)))
  this.body.pin(this.seconds)
  if (this.random() < 9 * share * this.seconds) this.shed(2, 0.8)
  if (share > 0.5 && (this.rubs -= this.seconds) < 0) {
    this.sound.brush(0.25)
    this.rubs = 0.3
  }
}

// Leaves fly out of the hedge, or off him.
export function shed(this: ActsSession, count: number, force: number) {
  for (let i = 0; i < count; i++) {
    const shade = 0.75 + 0.5 * this.random()
    this.particles.emit({
      x: this.at.x + this.spread(0.4),
      y: this.at.y + this.spread(0.35),
      z: this.at.z + this.spread(0.4),
      vx: this.spread(1.6 * force),
      vy: 0.6 + 2 * force * this.random(),
      vz: this.spread(1.6 * force),
      shape: 3,
      spin: this.spread(3),
      r: 0.3 * shade,
      g: 0.46 * shade,
      b: 0.17 * shade,
      alpha: 1,
      size: 0.17,
      grow: 0.17,
      life: 1.4 + 1.2 * this.random(),
      drag: 1.6,
      lift: -3.6,
    })
  }
}

// Out of the hedge towards the car, feet first, and on to them.
export function clamber(this: ActsSession, drive: Drive, takes: number) {
  if (this.age === 0) {
    this.start.copy(this.at)
    const dx = drive.point[0] - this.at.x,
      dz = drive.point[1] - this.at.z,
      far = Math.hypot(dx, dz) || 1
    this.last.set(this.at.x + (1.35 * dx) / far, 0, this.at.z + (1.35 * dz) / far)
    this.last.y = this.body.floorAt(this.last.x, this.last.z) + 0.55
    this.sound.brush(0.8)
    this.shed(24, 1)
  }
  const share = this.age / takes
  this.body.towards(share < 0.6 ? poses.tuck : poses.squat, 9, this.seconds)
  this.at.lerpVectors(this.start, this.last, smooth(share))
  this.at.y += 0.35 * Math.sin(Math.PI * clamp(share))
  this.body.pitch = Math.PI + Math.PI * smooth(share)
  this.body.pin(this.seconds)
}

export function launch(this: ActsSession, x: number, y: number, z: number) {
  this.velocity.set(x, y, z)
  this.lying =
    (y + Math.sqrt(y ** 2 + 2 * fallGravity * Math.max(0.2, this.at.y - this.body.floorAt(this.at.x, this.at.z) - 0.35))) / fallGravity
  this.turned = this.body.pitch
}

// Through the air since `from`, and on over the ground.
export function tumble(this: ActsSession, drive: Drive, from: number) {
  if (!this.down) {
    const t = this.age - from,
      share = t / this.lying
    const tucks = smooth((share - 0.62) / 0.3)
    this.body.towards(tucks > 0.3 ? poses.tuck : poses.flail, tucks > 0.3 ? 11 : 9, this.seconds)
    this.windmill(1 - tucks)
    this.body.pitch = this.turned + (throwing.shoulders - this.turned) * (0.22 * Math.min(1, share) + 0.78 * smooth((share - 0.25) / 0.75))
    this.drag(drive, 0)
    const hit = this.body.fall(this.seconds, 0.18)
    if (!hit) return
    this.down = this.age
    this.turned = this.body.pitch
    this.sound.thud(clamp(0.12 * hit, 0.4, 0.9))
    this.sound.knock(0.5)
    this.dust(16)
    return
  }
  this.keepClear(drive)
  if (this.body.pitch < throwing.sits) {
    const speed = this.drag(drive, throwing.rolls)
    const open = smooth((this.body.pitch - throwing.sits + 1.5) / 1.5)
    this.body.towards(open > 0.2 ? poses.slide : poses.tuck, 9, this.seconds)
    this.windmill(0.35 * open)
    this.body.pitch = Math.min(throwing.sits, this.body.pitch + Math.max(3.4, speed / 0.52) * this.seconds)
    if (this.body.fall(this.seconds, 0.12, this.down < this.age - 0.25) > 1.7) {
      this.sound.thud(0.35)
      this.dust(6)
    }
    this.dust(speed * 5 * this.seconds)
    return
  }
  // The rest of the way he slides on his seat.
  const speed = this.drag(drive, throwing.slides)
  this.body.towards(speed > 0.6 ? poses.slide : poses.sit, 7, this.seconds)
  this.windmill(0.3 * clamp(speed / 3))
  if (speed > 0.6 && (this.rubs -= this.seconds) < 0) {
    this.sound.brush(clamp(0.1 * speed, 0.1, 0.5))
    this.rubs = 0.16
  }
  this.body.fall(this.seconds, 0, true)
  this.dust(speed * 9 * this.seconds)
}

// He sits or stands as the ground lies.
export function level(this: ActsSession) {
  // A whole turn is none.
  const { x, z } = this.at,
    sin = Math.sin(this.body.yaw),
    cos = Math.cos(this.body.yaw),
    share = 1 - Math.exp(-5 * this.seconds)
  const rise =
    Math.atan((this.body.floorAt(x + 0.5 * sin, z + 0.5 * cos) - this.body.floorAt(x - 0.3 * sin, z - 0.3 * cos)) / 0.8) *
    (1 - this.body.planted)
  const tilt =
    Math.atan((this.body.floorAt(x + 0.3 * cos, z - 0.3 * sin) - this.body.floorAt(x - 0.3 * cos, z + 0.3 * sin)) / 0.6) *
    (1 - this.body.planted)
  this.body.floorAt(x, z)
  this.body.pitch += (Math.round(this.body.pitch / circle) * circle - clamp(rise, -0.5, 0.5) - this.body.pitch) * share
  this.body.roll += (clamp(tilt, -0.4, 0.4) - this.body.roll) * share
}

export function onSeat(this: ActsSession, drive: Drive) {
  this.level()
  this.velocity.x = this.velocity.z = 0
  this.keepClear(drive)
}
