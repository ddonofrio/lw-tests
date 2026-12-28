import { tickSeconds } from '../clock.ts'
import { lockedRpm, type Drive, type Gear } from '../course.ts'
import { carPhysics } from '../car-physics.ts'
import type { RivalPose } from '../multiplayer-physics.ts'
import { rejoin } from '../track-limits.ts'
import { createSectorPolicy, type SectorModel } from './sector-policy.ts'
import { idleFrame, type Frame } from '../engine/session.ts'
import { wrap, type Hint, type Route } from './route.ts'
import type { Track } from '../../track.ts'

export type PackModel = Pick<SectorModel, 'version' | 'track' | 'sectors'> & {
  spacing?: number
  pass?: number
  cover?: number
  duel?: { clearance: number; reach: number; margin: number; response: number; release: number; launch: number; braking: number }
}

// Keep the engine pulling to the top of the perfect window without waiting
// for the limiter. Use the same landing band as the player's shift judge.
export function racingShift(drive: Drive, frame: Frame) {
  const { gear, forwardSpeed: speed, model } = drive
  if (gear <= 0 || drive.shiftTime) return
  delete frame.shift
  const { maxRpm, perfectMargin, downshiftBand } = carPhysics[model]
  const shaft = lockedRpm(speed, gear, model)
  if (gear < 5 && shaft >= maxRpm - perfectMargin[gear] * 0.55) {
    frame.shift = (gear + 1) as Gear
  } else if (gear > 1 && lockedRpm(speed, (gear - 1) as Gear, model) <= downshiftBand[1]) {
    frame.shift = (gear - 1) as Gear
  }
}

// Use the trained racing line when clear and commit to one side during a pass.
export function packDriver(...args: ConstructorParameters<typeof PackDriverSession>) {
  return new PackDriverSession(...args).api()
}

class PackDriverSession {
  route
  drive
  model
  policy
  steer
  lane = 0
  pass = 0
  hold = 0
  stuck = 0
  contacts = 0
  since
  cover = 0
  side
  committed = 0
  hint!: Hint | undefined
  covers = 0
  constructor(track: Track, route: Route, drive: Drive, model: PackModel, index: number) {
    this.route = route
    this.drive = drive
    this.model = model

    this.policy = () => createSectorPolicy(track, drive.terrain!, model)
    this.steer = this.policy()

    this.since = Infinity

    this.side = index % 2 ? 1 : -1
  }

  reset = () => {
    this.steer = this.policy()
    this.lane = this.pass = this.hold = this.stuck = this.cover = 0
    this.contacts = this.drive.contactCount
    this.committed = 0
    this.hint = undefined
    this.since = Infinity
  }

  duelFrame = (attack: NonNullable<PackModel['duel']>, traffic: RivalPose[], id: string, dx: number, dz: number) => {
    const rival = traffic.find(p => p.id !== id && !p.grace)
    const rx = rival ? rival.x - this.drive.point[0] : Infinity,
      rz = rival ? rival.z - this.drive.point[1] : Infinity
    let target = 0,
      brake = false
    if (rival && rx * rx + rz * rz < 40 * 40) {
      const ahead = rx * dx + rz * dz,
        across = rz * dx - rx * dz
      const closing = this.drive.forwardSpeed - (rival.vx * dx + rival.vz * dz)
      const opening = Math.min(attack.reach, 4.5 + Math.max(0, closing) * 1.2)
      if (ahead < -attack.release || ahead > opening + 1.2) this.committed = 0
      if (!this.committed && ahead >= -0.5 && ahead < opening) {
        this.committed = Math.abs(across) < 0.35 ? this.side : -Math.sign(across)
      }
      if (this.committed) {
        const place = this.route.locate(this.drive.point, this.hint)
        this.hint = place
        const { distance, branch, offset } = place
        const road = this.committed > 0 ? this.route.rightAt : this.route.leftAt
        const width = Math.min(road(branch, distance), road(branch, distance + 8), road(branch, distance + 16))
        const space = Math.max(1, width - attack.margin)
        const line = this.model.sectors[this.drive.checkpoint][8]
        const needed = this.committed * (offset + across) + attack.clearance
        const room = Math.min(space, Math.max(attack.launch, needed))
        target = this.committed * (distance < 0.1 ? attack.launch : room) - line
        // Stay on the throttle alongside. Brake only when the bumpers
        // would meet before we can clear the other car laterally.
        brake = ahead > 3 && ahead < 4.5 + 0.24 * closing && closing > 1 && Math.abs(across) < 1.94
      } else if (ahead < -6 && ahead > -10 && closing < -2 && Math.abs(this.drive.yawRate) < 0.1) {
        target = Math.max(-0.25, Math.min(0.25, across))
      }
    } else this.committed = 0
    this.lane += (target - this.lane) * attack.response
    if (!this.committed) this.hint = undefined
    const frame = this.steer(this.drive, this.lane, this.committed ? attack.braking : 0)
    // Keep the front wheels straight while launching from the staggered grid.
    if (this.drive.activeTime < this.drive.signalAt! + 1.15) frame.steer = 0
    if (brake) {
      frame.throttle = false
      frame.brake = true
    }
    racingShift(this.drive, frame)
    return frame
  }

  onFrame = (traffic: RivalPose[], id: string) => {
    if (this.drive.activeTime < this.drive.signalAt! - 1e-6) return idleFrame
    const dx = Math.cos(this.drive.heading),
      dz = Math.sin(this.drive.heading)
    if (this.model.duel) return this.duelFrame(this.model.duel, traffic, id, dx, dz)
    let closing = 0,
      gap = Infinity,
      across = 0,
      rear = 14,
      defend = 0
    for (const other of traffic) {
      if (other.id === id || other.grace) continue
      const rx = other.x - this.drive.point[0],
        rz = other.z - this.drive.point[1]
      const ahead = rx * dx + rz * dz,
        offset = rz * dx - rx * dz
      // Cover the line once while a faster car is still behind. Leave
      // room once it reaches our rear bumper or the road bends sharply.
      if (
        ahead < -4.7 &&
        -ahead < rear &&
        Math.abs(offset) < 3 &&
        Math.abs(this.drive.yawRate) < 0.22 &&
        other.vx * dx + other.vz * dz > this.drive.forwardSpeed + 0.8
      ) {
        rear = -ahead
        defend = Math.max(-1, Math.min(1, offset)) * (this.model.cover ?? 0.8)
      }
      if (ahead <= 0 || ahead >= gap || ahead > 17 || Math.abs(offset) > 2) continue
      gap = ahead
      across = offset
      closing = this.drive.forwardSpeed - (other.vx * dx + other.vz * dz)
    }
    return this.nextControls(closing, gap, across, defend)
  }

  // Let a glancing blow play out. Only recover a grounded, drivable car
  // that has lost forward progress or is still pointing away after impact.
  onRecover = () => {
    if (this.drive.contactCount !== this.contacts) {
      this.contacts = this.drive.contactCount
      this.since = 0
    }
    this.since += tickSeconds
    if (
      this.drive.flight.flying ||
      this.drive.harm.dead ||
      this.drive.engineFailed ||
      this.drive.wreck.rest ||
      this.drive.activeTime < this.drive.signalAt! ||
      (this.since > 3 && this.drive.speed > 2)
    ) {
      this.stuck = 0
      return false
    }
    const place = this.route.locate(this.drive.point)
    const spun = Math.abs(wrap(this.drive.heading - place.heading)) > 1.2
    if ((this.drive.forwardSpeed > 2 && !spun) || place.distance < 0.1) {
      this.stuck = 0
      return false
    }
    this.stuck += tickSeconds
    if (this.stuck < (spun ? 0.35 : 0.65)) return false
    rejoin(this.drive, this.route, { branch: place.branch, distance: Math.max(0, place.distance - 2) })
    this.reset()
    return true
  }

  api() {
    const owner = this
    return {
      reset: owner.reset,
      get covers() {
        return owner.covers
      },
      frame: this.onFrame,
      recover: this.onRecover,
    }
  }

  nextControls(closing: number, gap: number, across: number, defend: number) {
    this.hold -= tickSeconds
    this.cover -= tickSeconds
    if (closing > 1 && gap < 8 + closing * 0.55 && this.hold <= 0) {
      this.pass = (Math.abs(across) < 0.25 ? this.side : -Math.sign(across)) * (this.model.pass ?? 1.25)
      this.hold = 0.65
    } else if (defend && this.cover <= 0 && this.hold <= 0 && gap > 10) {
      this.pass = defend
      this.covers++
      this.hold = 0.36
      this.cover = 1.4
    }
    const desired = this.hold > 0 ? this.pass : 0
    this.lane += (desired - this.lane) * 0.045
    const frame = this.steer(this.drive, this.lane)
    if (closing > 0 && gap < (this.model.spacing ?? 4.8) + 0.06 * this.drive.speed + closing * 0.3) {
      frame.throttle = false
      frame.brake = closing > 2
    }
    racingShift(this.drive, frame)
    return frame
  }
}
