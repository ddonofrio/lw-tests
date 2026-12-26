import { tickSeconds } from '../clock.ts'
import { lockedRpm, type Drive, type Gear } from '../course.ts'
import { carPhysics } from '../car-physics.ts'
import type { RivalPose } from '../multiplayer-physics.ts'
import { rejoin } from '../track-limits.ts'
import { createSectorPolicy, type SectorModel } from './sector-policy.ts'
import { idleFrame, type Frame } from './session.ts'
import { wrap, type Hint, type Route } from './route.ts'
import type { Track } from '../../track.ts'

export type PackModel = Pick<SectorModel, 'version' | 'track' | 'sectors'> & {
  spacing?: number; pass?: number; cover?: number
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
  if (gear < 5 && shaft >= maxRpm - perfectMargin[gear] * .55) {
    frame.shift = (gear + 1) as Gear
  } else if (gear > 1 && lockedRpm(speed, (gear - 1) as Gear, model) <= downshiftBand[1]) {
    frame.shift = (gear - 1) as Gear
  }
}

// Use the trained racing line when clear and commit to one side during a pass.
export function packDriver(track: Track, route: Route, drive: Drive, model: PackModel, index: number) {
  const policy = () => createSectorPolicy(track, drive.terrain!, model)
  let steer = policy(), lane = 0, pass = 0, hold = 0, stuck = 0, contacts = 0, since = Infinity, cover = 0
  const side = index % 2 ? 1 : -1
  let committed = 0
  let hint: Hint | undefined
  let covers = 0
  function reset() {
    steer = policy()
    lane = pass = hold = stuck = cover = 0
    contacts = drive.contactCount
    committed = 0
    hint = undefined
    since = Infinity
  }
  function duelFrame(attack: NonNullable<PackModel['duel']>, traffic: RivalPose[], id: string, dx: number, dz: number) {
    const rival = traffic.find(p => p.id !== id && !p.grace)
    const rx = rival ? rival.x - drive.point[0] : Infinity, rz = rival ? rival.z - drive.point[1] : Infinity
    let target = 0, brake = false
    if (rival && rx * rx + rz * rz < 40 * 40) {
      const ahead = rx * dx + rz * dz, across = rz * dx - rx * dz
      const closing = drive.forwardSpeed - (rival.vx * dx + rival.vz * dz)
      const opening = Math.min(attack.reach, 4.5 + Math.max(0, closing) * 1.2)
      if (ahead < -attack.release || ahead > opening + 1.2) committed = 0
      if (!committed && ahead >= -.5 && ahead < opening) {
        committed = Math.abs(across) < .35 ? side : -Math.sign(across)
      }
      if (committed) {
        const place = route.locate(drive.point, hint)
        hint = place
        const { distance, branch, offset } = place
        const road = committed > 0 ? route.rightAt : route.leftAt
        const width = Math.min(road(branch, distance), road(branch, distance + 8), road(branch, distance + 16))
        const space = Math.max(1, width - attack.margin)
        const line = model.sectors[drive.checkpoint][8]
        const needed = committed * (offset + across) + attack.clearance
        const room = Math.min(space, Math.max(attack.launch, needed))
        target = committed * (distance < .1 ? attack.launch : room) - line
        // Stay on the throttle alongside. Brake only when the bumpers
        // would meet before we can clear the other car laterally.
        brake = ahead > 3 && ahead < 4.5 + .24 * closing && closing > 1 && Math.abs(across) < 1.94
      } else if (ahead < -6 && ahead > -10 && closing < -2 && Math.abs(drive.yawRate) < .1) {
        target = Math.max(-.25, Math.min(.25, across))
      }
    } else committed = 0
    lane += (target - lane) * attack.response
    if (!committed) hint = undefined
    const frame = steer(drive, lane, committed ? attack.braking : 0)
    // Keep the front wheels straight while launching from the staggered grid.
    if (drive.activeTime < drive.signalAt! + 1.15) frame.steer = 0
    if (brake) { frame.throttle = false; frame.brake = true }
    racingShift(drive, frame)
    return frame
  }

  return {
    reset,
    get covers() { return covers },
    frame(traffic: RivalPose[], id: string) {
      if (drive.activeTime < drive.signalAt! - 1e-6) return idleFrame
      const dx = Math.cos(drive.heading), dz = Math.sin(drive.heading)
      if (model.duel) return duelFrame(model.duel, traffic, id, dx, dz)
      let closing = 0, gap = Infinity, across = 0, rear = 14, defend = 0
      for (const other of traffic) {
        if (other.id === id || other.grace) continue
        const rx = other.x - drive.point[0], rz = other.z - drive.point[1]
        const ahead = rx * dx + rz * dz, offset = rz * dx - rx * dz
        // Cover the line once while a faster car is still behind. Leave
        // room once it reaches our rear bumper or the road bends sharply.
        if (ahead < -4.7 && -ahead < rear && Math.abs(offset) < 3 &&
            Math.abs(drive.yawRate) < .22 && other.vx * dx + other.vz * dz > drive.forwardSpeed + .8) {
          rear = -ahead
          defend = Math.max(-1, Math.min(1, offset)) * (model.cover ?? .8)
        }
        if (ahead <= 0 || ahead >= gap || ahead > 17 || Math.abs(offset) > 2) continue
        gap = ahead
        across = offset
        closing = drive.forwardSpeed - (other.vx * dx + other.vz * dz)
      }
      hold -= tickSeconds
      cover -= tickSeconds
      if (closing > 1 && gap < 8 + closing * .55 && hold <= 0) {
        pass = (Math.abs(across) < .25 ? side : -Math.sign(across)) * (model.pass ?? 1.25)
        hold = .65
      } else if (defend && cover <= 0 && hold <= 0 && gap > 10) {
        pass = defend
        covers++
        hold = .36
        cover = 1.4
      }
      const desired = hold > 0 ? pass : 0
      lane += (desired - lane) * .045
      const frame = steer(drive, lane)
      if (closing > 0 && gap < (model.spacing ?? 4.8) + .06 * drive.speed + closing * .3) {
        frame.throttle = false
        frame.brake = closing > 2
      }
      racingShift(drive, frame)
      return frame
    },
    // Let a glancing blow play out. Only recover a grounded, drivable car
    // that has lost forward progress or is still pointing away after impact.
    recover() {
      if (drive.contactCount !== contacts) {
        contacts = drive.contactCount
        since = 0
      }
      since += tickSeconds
      if (drive.flight.flying || drive.harm.dead || drive.engineFailed || drive.wreck.rest ||
          drive.activeTime < drive.signalAt! || since > 3 && drive.speed > 2) {
        stuck = 0
        return false
      }
      const place = route.locate(drive.point)
      const spun = Math.abs(wrap(drive.heading - place.heading)) > 1.2
      if (drive.forwardSpeed > 2 && !spun || place.distance < .1) {
        stuck = 0
        return false
      }
      stuck += tickSeconds
      if (stuck < (spun ? .35 : .65)) return false
      rejoin(drive, route, { branch: place.branch, distance: Math.max(0, place.distance - 2) })
      reset()
      return true
    },
  }
}
