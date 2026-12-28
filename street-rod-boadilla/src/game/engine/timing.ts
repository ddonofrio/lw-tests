import type { Drive } from '../course.ts'

export type Timing = {
  elapsed: number
  splits: readonly number[]
  distance: number
  topSpeed: number
}

// Physics records absolute crossing times, interpolated inside each tick.
// Keep the full set of splits even when a competition accepts only a prefix.
export function driveTiming(drive: Drive) {
  const splits: number[] = []
  let distance = 0,
    topSpeed = 0
  function elapsed(at: number) {
    const origin = drive.startedAt ?? drive.signalAt
    return origin === undefined ? 0 : Math.max(0, at - origin)
  }
  return {
    get splits(): readonly number[] {
      return splits
    },
    observe(metres: number) {
      distance += Math.abs(metres)
      topSpeed = Math.max(topSpeed, Math.abs(drive.finishSpeed ?? drive.speed))
      while (splits.length < drive.checkpointTimes.length) splits.push(elapsed(drive.checkpointTimes[splits.length]))
    },
    snapshot(at = drive.finishedAt ?? drive.activeTime, count = splits.length): Timing {
      return { elapsed: elapsed(at), splits: splits.slice(0, count), distance, topSpeed }
    },
  }
}
