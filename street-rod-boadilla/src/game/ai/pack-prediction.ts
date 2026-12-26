import { createSuspension } from '../suspension.ts'
import { tickSeconds } from '../clock.ts'
import type { Drive } from '../course.ts'
import { drivingPose, projectRival } from '../multiplayer.ts'
import { collideRivals, placeOnGrid, type RivalPose } from '../multiplayer-physics.ts'
import { signalSeconds } from '../starter.ts'
import { createSession, type SessionWorld } from './session.ts'
import { packDriver } from './pack-driver.ts'
import { packModel } from './pack-model.ts'
import { wrap, type Route } from './route.ts'
import type { Track } from '../../track.ts'

export type PredictionWorld = SessionWorld & { track: Track; route: Route }
type State = RivalPose & Pick<Drive, 'gear' | 'rpm' | 'checkpoint' | 'yawRate' | 'forwardSpeed' | 'shiftTime' | 'activeTime'>

// Keep a local driver running at the physics rate between server corrections.
// Only the server decides a finish, failure, checkpoint deadline or recovery.
export function predictDriver(world: PredictionWorld, track: string, id: string, index: number, count: number) {
  const model = packModel(track, count)
  function start() {
    const session = createSession(world, index + 1, 'mini')
    const drive = session.drive
    placeOnGrid(drive, world.course, index)
    drive.signalAt = signalSeconds
    return { session, drive, controls: packDriver(world.track, world.route, drive, model, index) }
  }
  let local = start(), stamp = -Infinity, errorX = 0, errorZ = 0, errorAngle = 0
  return {
    correct(pose: RivalPose, poseAt: number, ageMs: number) {
      if (poseAt <= stamp || ageMs > 500) return
      stamp = poseAt
      const state = pose as State
      const target = projectRival(state, ageMs / 1000)
      const { drive } = local
      errorX = target.x - drive.point[0]
      errorZ = target.z - drive.point[1]
      errorAngle = wrap(target.heading - drive.heading)
      if (target.grace || Math.hypot(errorX, errorZ) > 4 || Math.abs(errorAngle) > .7 ||
          drive.flight.flying || drive.engineFailed || drive.harm.dead || drive.finishedAt !== undefined) {
        local = start()
        const point: [number, number] = [target.x, target.z]
        Object.assign(local.drive, createSuspension(point, target.heading, world.ground, world.terrain, 'mini'),
          { point, heading: target.heading })
        errorX = errorZ = errorAngle = 0
      }
      const { gear, rpm, checkpoint, yawRate, forwardSpeed, shiftTime, vx, vz, speed, steering } = state
      Object.assign(local.drive, { gear, rpm, checkpoint, yawRate, forwardSpeed, shiftTime, vx, vz, speed, steering,
        collisionGrace: state.grace ? .5 : 0, activeTime: state.activeTime + ageMs / 1000 })
    },
    tick(time: number, traffic: RivalPose[]) {
      const { session, drive, controls } = local
      if (drive.finishedAt === undefined) {
        drive.activeTime = Math.max(0, time - tickSeconds)
        const fraction = 1 - Math.exp(-tickSeconds / .065)
        drive.point = [drive.point[0] + errorX * fraction, drive.point[1] + errorZ * fraction]
        drive.heading += errorAngle * fraction
        errorX *= 1 - fraction
        errorZ *= 1 - fraction
        errorAngle *= 1 - fraction
        session.step(controls.frame(traffic, id))
        collideRivals(drive, traffic.filter(p => p.id !== id), tickSeconds)
        controls.recover()
      }
      return drivingPose(id, drive)
    },
  }
}
