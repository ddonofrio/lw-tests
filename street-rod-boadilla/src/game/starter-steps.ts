import * as THREE from 'three'
import { type Pose, add, tiptoe, blend } from '../characters/pose.ts'
import { pamela, poses } from '../characters/pamela.ts'
import { StarterSession } from './starter.ts'

// Seconds of driving until the jacket comes down and the clock starts.
export const signalSeconds = 3

// The beep that sounds between two moments of the drive: two to count in, a second apart, and the third with the jacket.
export function startBeep(from: number, to: number) {
  const falls = (time: number) => from < time - 1e-6 && to >= time - 1e-6
  return falls(signalSeconds) ? 'go' : falls(signalSeconds - 1) || falls(signalSeconds - 2) ? 'ready' : undefined
}

// Metres to the right of the start point, so on the left end of the crossing, and her turn from the car towards the road.
export const across = -3.6

export const turned = (25 * Math.PI) / 180

export const raising = 0.55,
  waving = 2.2,
  stretched = 2.6,
  dropping = signalSeconds - 0.14,
  dropped = signalSeconds + 0.1

export const farAway = 150

// She walks in from the pavement while the car pulls out. These are parts of that pull-out, from 0 to 1.
export const walked = 0.74,
  shown = 0.3

// Where the walk starts, in metres ahead of her place and to its left, and how far behind her the path straightens.
export const walkFrom = [1.6, -2.6],
  runUp = 1.5

// A turn on the spot starts once she is this far off, and one step turns a foot by no more than `stepTurn`.
export const turnSlack = (20 * Math.PI) / 180,
  stepTurn = (55 * Math.PI) / 180,
  stepSeconds = 0.24

export const ease = (from: number, to: number, x: number) => THREE.MathUtils.smootherstep(x, from, to)

export const wave = (hertz: number, time: number) => Math.sin(2 * Math.PI * hertz * time)

export type Face = 'smile' | 'laugh'

export type Moment = { pose: Pose; face: Face }

export const ankleHeight = pamela.joints.footL.at[1],
  toeAhead = Math.max(...pamela.soles.map(({ at }) => at[2]))

export const hipHeight = pamela.joints.thighL.at[1],
  legLength = hipHeight - ankleHeight

// A dance step on the spot. `weight` goes from -1, all of it on her right foot, to 1, on her left. `late` is the same beat a
// moment later. The hips lead and carry the pelvis over the standing foot, the free heel lifts and its knee bends, the
// trunk leans back the other way after them and the head stays level. `flat` takes her down from her toes, in degrees.
function danceStep(pose: Pose, weight: number, late: number, amount: number, flat = 0): Pose {
  const side = weight * (1.5 - 0.5 * weight * weight) * amount,
    after = late * amount
  const heelL = 14 * Math.max(0, -side),
    heelR = 14 * Math.max(0, side)
  return add(
    pose,
    {
      hips: [0, 5 * side, 7 * side],
      spine: [2 * amount, -2 * after, -6 * after],
      chest: [3 * amount, -6 * after, -4 * after],
      neck: [0, 0, 1.5 * after],
      head: [0, 0, 1.5 * after],
      footL: [heelL - flat * amount, 0, 0],
      footR: [heelR - flat * amount, 0, 0],
    },
    [0.075 * side, -0.006 * amount - 0.008 * side * side, 0],
    {
      footL: tiptoe(heelL, ankleHeight, toeAhead),
      footR: tiptoe(heelR, ankleHeight, toeAhead),
    },
  )
}

// The start, by the time of the drive. The same time always gives the same pose.
export function startMoment(time: number): Moment {
  if (time < waving) {
    let pose = blend(poses.idle, poses.raised, THREE.MathUtils.smoothstep(time, 0, raising))
    const swing = ease(raising - 0.1, raising + 0.25, time) * (1 - ease(waving - 0.25, waving, time))
    // She dances with the wave. Each part follows the one below it: hips, trunk, arm, forearm, hand.
    const beat = (delay: number) => wave(1.82, time - raising - delay)
    pose = danceStep(pose, beat(0), beat(0.07), swing, 23)
    pose = add(pose, {
      upperArmL: [0, 0, 24 * beat(0.12) * swing],
      foreArmL: [0, 0, 18 * beat(0.19) * swing],
      handL: [0, 0, 16 * beat(0.25) * swing],
      upperArmR: [0, 0, 10 * beat(0.12) * swing],
      foreArmR: [-10 * swing * (1 + beat(0.19)), 0, 0],
    })
    return { pose, face: time > 0.8 ? 'laugh' : 'smile' }
  }
  if (time < dropping) return { pose: blend(poses.raised, poses.ready, ease(waving, stretched, time)), face: 'smile' }
  if (time < dropped + 0.15)
    return { pose: blend(poses.ready, poses.drop, THREE.MathUtils.clamp((time - dropping) / (dropped - dropping), 0, 1)), face: 'laugh' }
  const after = time - dropped - 0.15
  // Out of the crouch into a jump, then a goodbye with the jacket overhead.
  if (after < 1) {
    const air = THREE.MathUtils.clamp((after - 0.3) / 0.5, 0, 1)
    const pose = after < 0.3 ? blend(poses.drop, poses.cheer, ease(0, 0.3, after)) : blend(poses.cheer, poses.raised, ease(0.75, 1, after))
    return { pose: { ...pose, lift: 0.8 * air * (1 - air) }, face: 'laugh' }
  }
  const goodbye = Math.min(1, after - 1) * (1 - ease(6, 7, after))
  const beat = (delay: number) => wave(1.2, after - 1 - delay)
  const pose = danceStep(blend(poses.raised, poses.idle, ease(6, 7, after)), beat(0), beat(0.1), 0.75 * goodbye, 23)
  return {
    pose: add(pose, {
      upperArmL: [0, 0, 20 * beat(0.16) * goodbye],
      foreArmL: [0, 0, 14 * beat(0.26) * goodbye],
      handL: [0, 0, 10 * beat(0.34) * goodbye],
    }),
    face: after < 5 ? 'laugh' : 'smile',
  }
}

// Relaxed, now and then on the other leg.
export function waitMoment(time: number): Moment {
  const cycle = time % 11
  const other = ease(5, 5.8, cycle) * (1 - ease(10.2, 11, cycle))
  const bounce = Math.max(0, wave(1.6, cycle - 2)) * (cycle > 2 && cycle < 3.25 ? 1 : 0)
  return { pose: add(blend(poses.idle, poses.idleOther, other), { footL: [14 * bounce, 0, 0], footR: [14 * bounce, 0, 0] }), face: 'smile' }
}

// Waves the car in while it pulls out of its bay.
export function greetMoment(progress: number, time: number): Moment {
  // The hand comes up on her last step.
  const up = ease(0.58, 0.76, progress) * (1 - ease(0.9, 1, progress))
  // Her body rocks with the hand, at half its pace.
  const pose = danceStep(blend(poses.idle, poses.greet, up), wave(1.1, time), wave(1.1, time - 0.1), 0.35 * up)
  return {
    pose: add(pose, { foreArmR: [0, 0, 24 * wave(2.2, time) * up], handR: [0, 0, 14 * wave(2.2, time - 0.06) * up] }),
    face: up > 0.3 ? 'laugh' : 'smile',
  }
}

export type Act =
  { name: 'away' } | { name: 'wait' } | { name: 'home' } | { name: 'greet'; progress: number } | { name: 'start'; time: number }

export type FootName = 'footL' | 'footR'

// Where the whole body would stand for a foot to be where it is. A planted foot keeps this while the body moves on.
export type Stand = { x: number; z: number; yaw: number; lift: number; pitch: number }

// One stride of a walk. `left` runs from -1, the right foot ahead, to 1, the left foot ahead, and `swing` from 0 to 1
// through the step. The pelvis turns with the leading leg and sits over the standing one, the shoulders turn against
// it, the free arm swings against the legs and the arm with the jacket swings less.
export function stride(left: number, swing: number, standing: number, drop: number): Pose {
  const over = Math.sin(Math.PI * swing) * standing
  return add(
    poses.walk,
    {
      hips: [0, -6 * left, 3 * over],
      spine: [0, 5 * left, -3 * over],
      chest: [0, 7 * left, 0],
      head: [0, -6 * left, 0],
      upperArmR: [-20 * left, 0, 0],
      foreArmR: [-8 * Math.max(0, left), 0, 0],
      upperArmL: [8 * left, 0, 0],
    },
    [0.028 * over, -drop, 0],
  )
}

// Pamela, on the start crossing with her jacket. Presentation only: she reads the drive and never changes it.
export function createStarter(...args: ConstructorParameters<typeof StarterSession>) {
  return new StarterSession(...args).api()
}
