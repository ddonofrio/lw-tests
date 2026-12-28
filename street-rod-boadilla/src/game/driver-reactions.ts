import * as THREE from 'three'
import { type ActsSession, smooth, clamp } from './driver-acts.ts'
import type { Drive } from './course.ts'
import { poses } from './driver-body.ts'
import { kickAt } from './pilot.ts'

// He sits there and shakes his head until it is clear again.
export function onDaze(this: ActsSession, drive: Drive) {
  if (this.nested) return this.kickAbout(0.55 + 0.45 * Math.sin(1.9 * this.age))
  this.onSeat(drive)
  this.body.towards(poses.sit, 5, this.seconds)
  const shake = smooth((this.age - 0.7) / 0.25) * (1 - smooth((this.age - 1.9) / 0.4)),
    sway = 1 - smooth((this.age - 0.5) / 0.8)
  this.rig.turn('head', 0.1 * shake + 0.35 * sway, 0.62 * shake * Math.sin(17 * this.age), 0.3 * sway * Math.sin(4.2 * this.age))
  this.rig.turn('neck', 0.2 * sway, 0.2 * shake * Math.sin(17 * this.age - 0.5), 0.15 * sway * Math.sin(4.2 * this.age))
  this.rig.turn('chest', 0, 0.12 * shake * Math.sin(17 * this.age - 1), 0.12 * sway * Math.sin(4.2 * this.age - 0.6))
  this.body.fall(this.seconds, 0, true)
  this.stars(1 - smooth((this.age - 1.9) / 0.5))
}

// He has had enough for today: his arms on his knees, and now and then he shakes his head at it.
export function onStaySitting(this: ActsSession, drive: Drive) {
  if (this.nested) {
    this.over = this.age > 6
    return this.kickAbout(0.3 * Math.max(0, Math.sin(1.1 * this.age)))
  }
  this.onSeat(drive)
  this.body.towards(poses.rest, 4, this.seconds)
  const breath = Math.sin(1.9 * this.age),
    beat = this.age % 7,
    no = smooth((beat - 3) / 0.3) * (1 - smooth((beat - 4.6) / 0.4))
  this.over = this.age > 6
  this.rig.turn('chest', 0.025 * breath)
  this.rig.turn('head', 0.22 * (1 - no) + 0.02 * breath, 0.34 * no * Math.sin(6.5 * this.age))
  this.body.fall(this.seconds, 0, true)
}

// He puts some ground between himself and the car, and looks round when he is far enough away.
export function onRunClear(this: ActsSession, drive: Drive) {
  if (this.age === 0) {
    this.stage = this.pace = 0
    this.chooseWay(drive)
  }
  const { wreck, pilot } = drive
  if (this.stage === 0) {
    // Is it burning? It is.
    if (pilot.late && wreck.fuse > 0.95) {
      this.faceCar(drive)
      const looks = smooth((this.age - 0.2) / 0.3)
      this.rig.turn('spine', 0.3 * looks)
      this.rig.turn('head', 0.1 * looks, 0.3 * looks * Math.sin(4 * this.age))
      this.body.touch('armR', 'head', -0.1, 1.76, 0.16, looks, 0.4)
      return this.body.stand(this.seconds, 0.06 * looks)
    }
    this.stage = 1
    this.turned = 0
    this.chooseWay(drive)
  }
  if (this.stage === 1) {
    this.turned += this.run(drive, 5.4)
    if (this.turned < 14 && (this.pace > 0.4 || this.turned < 0.5) && (pilot.lasts - this.age > 0.9 || pilot.late)) return
    this.stage = 2
    this.turned = this.age
  }
  this.pant(drive, this.age - this.turned)
}

// Straight ahead, at his own pace. Whatever happens behind him is none of his business.
export function onWalkAway(this: ActsSession, drive: Drive) {
  if (this.age === 0) {
    this.stage = this.pace = 0
    this.chooseWay(drive)
  }
  const blown = drive.wreck.blasts ? drive.wreck.age : -1,
    visor = blown < 0 ? 0 : smooth((blown - 0.9) / 0.4) * (1 - smooth((blown - 2.1) / 0.5))
  if (this.room(drive, this.at.x + this.way.x, this.at.z + this.way.z) < 0.4) this.face(this.at.x + this.way.x, this.at.z + this.way.z)
  else {
    this.body.turnTo(Math.atan2(this.way.x, this.way.z), 5, this.seconds)
    this.pace += (1.55 - this.pace) * (1 - Math.exp(-4 * this.seconds))
    this.level()
    this.body.towards(poses.stand, 8, this.seconds)
  }
  // The blast pushes him a little, and he takes no notice.
  if (blown >= 0) this.rig.turn('spine', 0.16 * Math.exp(-5 * blown) * Math.sin(16 * blown))
  if (this.pace) this.body.go(this.pace, 0, this.seconds)
  else this.body.stand(this.seconds)
  this.body.touch('armR', 'head', -0.16, 1.79, 0.12, visor, 0.2)
}

// A few steps, and the helmet is gone. So he goes back for it, and runs again.
export function onBackForHelmet(this: ActsSession, drive: Drive) {
  if (this.age === 0) {
    this.stage = this.pace = 0
    this.chooseWay(drive)
  }
  if (this.stage === 0) {
    this.run(drive, 5)
    if (this.age < 0.95) return
    this.stage = 1
    this.takeOff()
    this.hurl(-1.1 * this.way.x + 0.4 * this.way.z, 2.6, -1.1 * this.way.z - 0.4 * this.way.x)
    this.fromAside(this.at.x + this.way.x, this.at.z + this.way.z)
  }
  if (this.stage === 1) {
    // Two more steps, and his hand goes to his head.
    this.run(drive, 4)
    this.rig.turn('head', -0.1)
    this.body.touch('armR', 'head', -0.1, 1.82, -0.03, smooth((this.age - 1.05) / 0.2), 0.2)
    if (this.age < 1.55) return
    this.stage = 2
    this.pace = 0.4
  }
  if (this.stage === 2) {
    const dx = this.shell.at.x - this.at.x,
      dz = this.shell.at.z - this.at.z,
      far = Math.hypot(dx, dz) || 1
    const short = 0.42 / far
    if (this.walk(this.at.x + dx * (1 - short), this.at.z + dz * (1 - short), 3.6, 0.5) > 0.15 && this.age < 3.6) return
    this.stage = 3
    this.turned = this.age
  }
  return this.reactToBlast(drive)
}

// It lifts him off his feet, over himself and on into a roll. Then he gets up, black from head to foot, and smokes.
export function onCaughtByBlast(this: ActsSession, drive: Drive) {
  if (this.age === 0) {
    const { point, pilot } = drive,
      inside = Math.hypot(this.at.x - point[0], this.at.z - point[1]) < 1.2
    if (inside) this.lookOut(drive, pilot.side, 0, 0)
    this.chooseWay(drive, inside)
    this.scenes++
    this.stage = this.pace = this.down = 0
    this.body.halt()
    this.body.planted = 0
    if (inside) this.at.y += 0.5
    this.launch((inside ? 6.4 : 5.4) * this.way.x, inside ? 6.6 : 4.4, (inside ? 6.4 : 5.4) * this.way.z)
    this.soot = 1
    this.smokes = 9
    this.sound.thud(0.6)
  }
  this.body.turnTo(Math.atan2(this.way.x, this.way.z), 14, this.seconds)
  this.body.roll *= Math.exp(-7 * this.seconds)
  if (this.age < 3.7) {
    this.tumble(drive, 0)
    return
  }
  if (this.stage < 1) {
    this.stage = 1
    this.body.footprints()
  }
  this.upright(1.3, 3.7)
  const dizzy = smooth((this.age - 4.8) / 0.4) * Math.exp(-0.5 * Math.max(0, this.age - 5.2)),
    puff = this.age - 5.6
  this.reel(0.6 * dizzy)
  this.cough(dizzy, puff)
}

export function onGetUp(this: ActsSession, drive: Drive) {
  if (this.nested) {
    if (this.age < 1.1) return this.clamber(drive, 1.1)
    this.nested = false
    this.body.pitch = 0
    this.footing = 1.1
    this.body.footprints()
  } else if (this.age === 0) {
    this.footing = 0
    this.body.footprints()
  }
  this.upright(1.5, this.footing)
  // His legs are not with him yet.
  const dizzy = smooth((this.age - 1.1) / 0.5) * (0.25 + 0.75 * Math.exp(-0.35 * Math.max(0, this.age - 1.6)))
  this.reel(dizzy)
  this.body.stand(this.seconds, 0.02 * dizzy, 1 + 0.7 * dizzy)
  this.touchHelmet(smooth((this.age - 1.7) / 0.4) * (1 - smooth((this.age - 3.4) / 0.5)))
}

// The door is open. He turns on the seat, puts his feet out and stands up.
export function onStepOut(this: ActsSession, drive: Drive) {
  const { side } = drive.pilot
  this.begin(drive, side, 0, 0)
  if (this.age > this.steps[2].at) return this.settleDown(drive, this.steps[2].at, 0.7, 3.1, 1.5)
  this.along(this.steps, side)
  this.body.pin(this.seconds)
}

// Up through the window that faces the sky, over its edge, and down.
export function onClimbOut(this: ActsSession, drive: Drive) {
  const { side } = drive.pilot
  // Over the roof, away from the wheels.
  this.begin(drive, 0, 1, 0)
  const top = this.climbs[this.climbs.length - 1].at,
    lands = top + 0.55
  if (this.age <= top) {
    this.along(this.climbs, side)
    this.body.pin(this.seconds)
    // His hands are on the edge of the window.
    const holds = smooth((this.age - 0.5) / 0.3) * (1 - smooth((this.age - top + 0.1) / 0.1))
    this.body.grab('armL', this.car.localToWorld(this.spot.set(side * 0.93, 1.12, 0.75)), holds)
    this.body.grab('armR', this.car.localToWorld(this.spot.set(side * 0.93, 1.12, 0.1)), holds)
    this.start.copy(this.at)
    return
  }
  if (this.age <= lands) {
    // He jumps.
    const share = (this.age - top) / (lands - top)
    this.car.localToWorld(this.next.set(0, 0.5, 0.42)).addScaledVector(this.outward, 2.35)
    this.next.y = this.body.floorAt(this.next.x, this.next.z) + 0.62
    this.at.lerpVectors(this.start, this.next, share)
    this.at.y = THREE.MathUtils.lerp(this.start.y, this.next.y, share * share) + 0.5 * share * (1 - share)
    this.body.towards(share < 0.6 ? poses.stand : poses.squat, 9, this.seconds)
    this.windmill(0.5 * Math.sin(Math.PI * share))
    return this.body.pin(this.seconds)
  }
  if (this.stage < 1) {
    this.sound.thud(0.35)
    this.dust(8)
  }
  this.settleDown(drive, lands, 0.7, 3.7, 1.2)
}

// Out of the window at the ground on his hands and knees.
export function onCrawlOut(this: ActsSession, drive: Drive) {
  const { side } = drive.pilot
  this.begin(drive, side, 0, 0)
  const end = this.crawls[this.crawls.length - 1].at
  if (this.age > end) return this.settleDown(drive, end, 0.8, 3.6, 1.2)
  this.along(this.crawls, side, 6)
  const t = 5.4 * this.age,
    moves = smooth((this.age - 0.8) / 0.3) * (1 - smooth((this.age - 2.8) / 0.3))
  if (moves) {
    this.rig.turn('upperArmL', 0.5 * moves * Math.sin(t))
    this.rig.turn('upperArmR', -0.5 * moves * Math.sin(t))
    this.rig.turn('thighL', -0.4 * moves * Math.sin(t + 0.4))
    this.rig.turn('thighR', 0.4 * moves * Math.sin(t + 0.4))
    this.rig.turn('hips', 0, 0.12 * moves * Math.sin(t), 0.1 * moves * Math.sin(t))
  }
  if (this.age < 1.2) return this.body.pin(this.seconds)
  this.body.lie(this.seconds)
}

// The doors are stuck in the wall. Through the car, and out at the back.
export function onTailgateOut(this: ActsSession, drive: Drive) {
  this.begin(drive, 0, 0, 1)
  const end = this.tails[this.tails.length - 1].at
  if (this.age > end) return this.settleDown(drive, end, 0.7, 4.2, 0, -2.3)
  this.along(this.tails, 1, 7)
  this.body.pin(this.seconds)
}

// Both hands on his helmet. This cannot be true.
export function onHandsOnHelmet(this: ActsSession, drive: Drive) {
  if (this.age === 0) this.fromAside(drive.point[0], drive.point[1])
  this.faceCar(drive)
  const up = smooth((this.age - 0.25) / 0.5) * (1 - smooth((this.age - 3.9) / 0.5)),
    no = smooth((this.age - 1.4) / 0.3) * (1 - smooth((this.age - 3.4) / 0.4))
  this.rig.turn('spine', -0.1 * up + 0.12 * no)
  this.rig.turn('chest', -0.08 * up, 0, 0.05 * no * Math.sin(2.4 * this.age))
  this.rig.turn('head', -0.12 * up + 0.3 * no, 0.4 * no * Math.sin(5.6 * this.age))
  this.body.stand(this.seconds, 0.03 * up)
  this.body.touch('armL', 'head', 0.17, 1.76, 0.02, up, 0.1)
  this.body.touch('armR', 'head', -0.17, 1.76, 0.02, up, 0.1)
}

// Up to the car, one good kick, and then he hops about with his foot in his hands.
export function onKick(this: ActsSession, drive: Drive) {
  if (this.age === 0) {
    // The nearest side of the car, a leg away.
    const { point, heading } = drive,
      cos = Math.cos(heading),
      sin = Math.sin(heading),
      dx = this.at.x - point[0],
      dz = this.at.z - point[1]
    const ahead = dx * cos + dz * sin,
      right = dz * cos - dx * sin,
      half = drive.wreck.rest === 'side' ? 0.75 : 0.86,
      behind = Math.abs(ahead) > 2.1 && Math.abs(right) < 1.3
    const a = behind ? Math.sign(ahead) * 2 : clamp(ahead, -1.3, 1.3),
      r = behind ? clamp(right, -0.6, 0.6) : Math.sign(right) * half
    this.last.set(point[0] + a * cos - r * sin, 0, point[1] + a * sin + r * cos)
    const off = 0.74,
      oa = behind ? Math.sign(ahead) * off : 0,
      or = behind ? 0 : Math.sign(right) * off
    this.target.set(this.last.x + oa * cos - or * sin, 0, this.last.z + oa * sin + or * cos)
    this.stage = this.pace = 0
  }
  const swings = kickAt - 0.5
  if (this.age < swings - 0.25 && this.stage < 1 && this.walk(this.target.x, this.target.z, 1.9)) return
  if (this.stage < 1) {
    this.stage = 1
    this.fromAside(this.last.x, this.last.z)
  }
  const t = this.age - kickAt,
    back = smooth((t + 0.5) / 0.28) * (1 - smooth((t + 0.16) / 0.14)),
    hits = smooth((t + 0.16) / 0.15) * (1 - smooth((t - 0.1) / 0.25))
  this.face(this.last.x, this.last.z)
  const hurts = smooth((t - 0.15) / 0.3) * (1 - smooth((t - 2.3) / 0.4))
  this.rig.turn('spine', 0.22 * back - 0.2 * hits + 0.3 * hurts)
  this.rig.turn('chest', 0.1 * hurts)
  this.rig.turn('head', 0.15 * hurts - 0.5 * hurts * Math.max(0, Math.sin(7 * t)))
  this.rig.turn('upperArmL', -0.7 * hits, 0, 0.9 * Math.max(back, hits))
  this.rig.turn('upperArmR', 0.7 * hits, 0, -0.9 * Math.max(back, hits))
  this.hopAway(t, back, hits, hurts)
}

// It is what it is. Off to the nearest kerb, if there is one.
export function onSitOnKerb(this: ActsSession, drive: Drive) {
  if (this.age === 0) {
    this.stage = this.pace = 0
    this.nearestKerb(drive)
  }
  const up = smooth((this.age - 0.3) / 0.3) * (1 - smooth((this.age - 1.5) / 0.3))
  if (this.age < 1.8) {
    this.faceCar(drive)
    if (up > 0) this.body.mix(poses.shrug, up)
    return this.body.stand(this.seconds)
  }
  if (this.stage === 0) {
    if (this.age < 12 && this.walk(this.target.x, this.target.z, 1.5)) return
    this.stage = 1
    this.fromAside(this.last.x, this.last.z)
    this.turned = this.age
  }
  if (this.stage === 1) {
    this.face(this.last.x, this.last.z)
    this.body.stand(this.seconds)
    if (this.age - this.turned < 0.9) return
    this.stage = 2
    this.turned = this.age
  }
  const t = this.age - this.turned
  this.level()
  this.over = t > 5.4
  this.body.towards(t < 0.45 ? poses.squat : poses.rest, t < 0.45 ? 5 : 4, this.seconds)
  this.rig.turn('chest', 0.025 * Math.sin(1.9 * t))
  const no = smooth(((t % 7) - 3) / 0.3) * (1 - smooth(((t % 7) - 4.6) / 0.4))
  this.rig.turn('head', 0.2 * (1 - no), 0.34 * no * Math.sin(6.5 * t))
  this.body.lower(this.seconds)
}

// Off with it, up over his head, and down on the road.
export function onThrowHelmet(this: ActsSession, drive: Drive) {
  if (this.age === 0) this.fromAside(drive.point[0], drive.point[1])
  this.faceCar(drive)
  const reach = smooth(this.age / 0.45),
    off = smooth((this.age - 0.55) / 0.35),
    over = smooth((this.age - 0.95) / 0.35),
    down = smooth((this.age - 1.4) / 0.16),
    ends = smooth((this.age - 1.75) / 0.4)
  this.rig.turn('spine', -0.22 * over * (1 - down) + 0.5 * down * (1 - ends))
  this.rig.turn('chest', -0.1 * over * (1 - down) + 0.25 * down * (1 - ends))
  this.rig.turn('head', 0.2 * reach * (1 - over) + 0.2 * ends)
  this.body.stand(this.seconds, 0.12 * down * (1 - ends))
  if (this.age >= 0.55 && this.shell.state === 'worn') this.takeOff()
  // From the sides of his head up, back over it, and down in front of him.
  const up = 1.72 + 0.32 * off + 0.1 * over - 1.05 * down,
    ahead = 0.03 - 0.12 * over + 0.5 * down,
    share = reach * (1 - ends)
  this.body.touch('armL', 'chest', 0.15, up, ahead, share, -0.3)
  this.body.touch('armR', 'chest', -0.15, up, ahead, share, -0.3)
  if (this.age >= 1.52 && this.shell.state === 'held') {
    const sin = Math.sin(this.body.yaw + 0.5),
      cos = Math.cos(this.body.yaw + 0.5)
    this.hurl(2.6 * sin, -5.2, 2.6 * cos)
  }
  // What is left to say about it.
  if (ends > 0) {
    const no = ends * (1 - smooth((this.age - 3.6) / 0.5))
    this.body.touch('armL', 'hips', 0.2, 1.02, 0.04, no, 0.1)
    this.body.touch('armR', 'hips', -0.2, 1.02, 0.04, no, 0.1)
  }
}

// To whoever is looking: nothing has happened.
export function onWave(this: ActsSession) {
  this.face(this.view.x, this.view.z)
  this.over = this.age > 5.6
  const up = smooth((this.age - 0.3) / 0.4) * (1 - smooth((this.age - 4.6) / 0.5)),
    swing = Math.sin(8.5 * this.age)
  this.rig.turn('chest', 0, 0, 0.05 * up * swing)
  this.rig.turn('head', -0.06 * up, 0, 0.12 * up)
  this.rig.turn('upperArmR', 0, 0, -(2.5 + 0.12 * swing) * up)
  this.rig.turn('foreArmR', 0, 0, -(0.25 + 0.38 * swing) * up)
  this.rig.turn('upperArmL', -0.25 * up, 0, 0.1 * up)
  this.rig.turn('foreArmL', -1.2 * up)
  this.body.stand(this.seconds)
}
