import type { TrackPoint } from '../track.ts'
import type { Hint, Route } from './ai/route.ts'
import { gateCrossing, gateDistance, gateHalfWidth, type Course, type Drive } from './course.ts'

const visibleMetres = 200
export const finishStraightMetres = 38
const raiseSeconds = .4
const lowerSeconds = .2
const unit = (n: number) => Math.max(0, Math.min(1, n))

export function createFinishCue({ finish, checkpoints }: Course, route: Pick<Route, 'branches'>) {
  let visible = false
  let previous: { point: TrackPoint; time: number } | undefined
  let wavingAt: number | undefined, crossedAt: number | undefined

  function remaining({ branch, distance }: Hint) {
    return route.branches[branch].length - distance
  }

  function eligible(drive: Drive, position: Hint) {
    return drive.startedAt !== undefined && drive.checkpoint === checkpoints.length &&
      position.distance >= route.branches[position.branch].length - visibleMetres
  }

  return {
    eligible,
    observe(drive: Drive, position: Hint, nose: TrackPoint | undefined, clear: boolean) {
      if (crossedAt !== undefined) return
      visible = eligible(drive, position)
      if (!visible || !nose) {
        previous = wavingAt = undefined
        return
      }
      const time = drive.activeTime
      if (previous) {
        const fraction = gateCrossing(finish, previous.point, nose)
        if (fraction !== undefined) {
          crossedAt = previous.time + fraction * (time - previous.time)
          return
        }
      }
      previous = { point: nose, time }
      const [dx, dz] = finish.direction
      const [x, z] = finish.point
      const along = gateDistance(finish, drive.point)
      const across = (drive.point[1] - z) * dx - (drive.point[0] - x) * dz
      const approaching = remaining(position) <= finishStraightMetres && along < 0 &&
        Math.abs(across) <= gateHalfWidth && dx * drive.vx + dz * drive.vz > .5 && clear
      if (approaching) wavingAt ??= time
      else wavingAt = undefined
    },
    frame(time: number) {
      const waveTime = Math.min(time, crossedAt ?? time)
      return {
        visible,
        wave: wavingAt === undefined ? 0 : unit((waveTime - wavingAt) / raiseSeconds),
        lowering: crossedAt === undefined ? 0 : unit((time - crossedAt) / lowerSeconds),
      }
    },
    breakSweep() {
      previous = undefined
    },
    stop() {
      if (crossedAt === undefined) wavingAt = undefined
    },
    reset() {
      visible = false
      previous = wavingAt = crossedAt = undefined
    },
  }
}
