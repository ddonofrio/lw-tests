import type { Object3D } from 'three'
import type { Track } from '../../track.ts'
import { sampleCar, type Drive } from '../course.ts'
import { homeDrive, updateHomeDrive } from '../home-drive.ts'
import type { Timing } from './timing.ts'

export type Arrival = Timing & Pick<Drive, 'model' | 'damage' | 'harm'>

export function automaticParking(track: Track, trackId: string, drive: Drive, parked: Object3D, timing: Timing) {
  // Rejoin upright at the crossing after a landing on the roof.
  const from = drive.flight.asleep
    ? { point: track.finish.point, forward: track.finish.direction, speed: 0 }
    : { ...sampleCar(drive), speed: drive.speed ? Math.sign(drive.forwardSpeed) * drive.speed : drive.finishSpeed! }
  const path = homeDrive(track, from, parked, trackId)
  updateHomeDrive(drive, path.sample(0))
  let time = 0,
    previousDistance = 0,
    arrival: Arrival | undefined
  return {
    duration: path.duration,
    get time() {
      return time
    },
    step(seconds: number) {
      time += seconds
      const frame = path.sample(time)
      const travel = frame.distance - previousDistance
      previousDistance = frame.distance
      updateHomeDrive(drive, frame)
      if (!arrival && time >= path.duration) {
        const { elapsed, splits, topSpeed, distance } = timing
        arrival = {
          elapsed,
          splits: [...splits],
          topSpeed,
          distance,
          model: drive.model,
          damage: drive.damage,
          harm: structuredClone(drive.harm),
        }
      }
      return { ...frame, travel, arrival }
    },
  }
}
