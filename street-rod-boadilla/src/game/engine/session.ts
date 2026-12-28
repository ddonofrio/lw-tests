// A caller supplies the road, controls and clock. Each step advances the same fixed tick.
import type { CarModel } from '../car-physics.ts'
import { tickSeconds } from '../clock.ts'
import { createDrive, requestShift, stepDrive, type DriveInput, type Gear, type Course, type Drive } from '../course.ts'

// The v1 frame of docs/architecture/drive-replays.md.
export type Frame = Required<DriveInput> & { shift?: Gear }
export type SessionWorld = { course: Course; ground: Drive['ground']; obstacles?: Drive['obstacles']; terrain?: Drive['terrain'] }

export const idleFrame: Readonly<Frame> = Object.freeze({ steer: 0, throttle: false, brake: false, handbrake: false, clutch: false })

export function createSession({ course, ground, obstacles, terrain }: SessionWorld, seed: number, model: CarModel = 'hatch') {
  const drive = createDrive(course, ground, seed, obstacles, terrain, model)
  let ticks = 0
  return {
    drive,
    seed,
    get ticks() {
      return ticks
    },
    // Returns the metres travelled.
    step(frame: DriveInput & { shift?: Gear }) {
      if (drive.finishedAt !== undefined) return 0
      ticks++
      if (frame.shift !== undefined) requestShift(drive, frame.shift)
      return stepDrive(course, drive, frame, tickSeconds)
    },
  }
}
export type Session = ReturnType<typeof createSession>
