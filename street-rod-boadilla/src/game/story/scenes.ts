import { CatmullRomCurve3, MathUtils } from 'three'
import { createClaudia } from '../../characters/claudia.ts'
import { angleBetween } from '../chase.ts'
import type { Director } from './director.ts'
import { perform, ease, v, walk, clamp, yawTo } from './cast.ts'
import { shoot, exchange } from './props.ts'
import { board } from './car.ts'

export function favour(stage: Director) {
  const {
    chapter,
    game: { camera },
    dani,
    protagonist,
    props,
  } = stage
  const { time, age, beat } = chapter
  const walking = beat === 'walk'
  const z = walking ? -16 + time * 1.35 : 4.25 + (beat === 'exit' ? time * 1.32 : 0)
  const turn = walking ? ease(time, 13.8, 15) : beat === 'exit' ? 1 - ease(time, 0, 0.7) : 1
  const a = v(-0.54, 0, z),
    b = v(0.54, 0, z)
  const distance = walking ? z + 16 : beat === 'exit' ? z - 4.25 : 0
  const excited = walking && time < 6.8
  const appeal = beat === 'appeal'
  perform(
    protagonist,
    a,
    turn * 1.39,
    age,
    { stride: 1 - turn, look: (1 - turn) * (0.64 + 0.36 * Math.sin(age)), smile: excited, nod: 0.072 * Math.cos(age * 3) },
    distance,
  )
  perform(
    dani,
    b,
    -turn * 1.39,
    age,
    {
      stride: 1 - turn,
      talk: walking || appeal || beat === 'loan',
      look: -(1 - turn) * (0.73 + 0.36 * Math.sin(age + 1)),
      smile: excited,
      gesture: excited ? 0.85 : appeal ? 1 : beat === 'pay' ? 0 : 0.4,
      surprise: appeal ? 1 - ease(time, 1, 3) : 0,
      nod: 0.066 * Math.sin(4 * age),
    },
    distance,
  )
  if (beat === 'pay') return exchange(camera, props.cash, protagonist, dani, time / 3)
  if (beat === 'exit') return leaving(stage, z)
  if (walking && time < 3) return shoot(camera, v(-1.72, 2.52, -8.5 + time * 0.33), v(0, 1.19, z), 49)
  if (walking && time < 6.8) return shoot(camera, v(0.2, 1.72, z + 2.67), v(0, 1.54, z), 40)
  if (walking && time < 9.3) return shoot(camera, v(2.07, 1.61, z + 1.3), v(0, 1.45, z), 49)
  if (walking && time < 11.2) return shoot(camera, v(0.35, 1.83, z + 1.03), v(-0.54, 1.75, z), 36)
  if ((walking && time < 13.2) || appeal || beat === 'loan') return shoot(camera, v(-0.32, 1.85, z + 0.76), v(0.54, 1.76, z), 39)
  shoot(camera, v(0.2, 1.8, z + 2.7), v(0, 1.58, z), 38)
}

function leaving(stage: Director, z: number) {
  regulars(stage, 0, stage.claudia)
  shoot(stage.game.camera, v(-0.28, 2.09, z - 2.98), v(0, 1.52, 8.45), 46)
}

export function approach(stage: Director) {
  const start = stage.point(-1.7, 0, 1.34)
  const { position, home } = stage.game.starter
  const end = v(position.x, start.y, position.z)
  const curve = new CatmullRomCurve3([start, stage.point(-2.1, 0, -1.7), end.clone().sub(v(Math.sin(home), 0, Math.cos(home))), end])
  const facing = yawTo(start, stage.point(1, 0, 2.5))
  const path = (p: number) => {
    const t = clamp(p),
      { x, z } = curve.getPointAt(t),
      tangent = curve.getTangentAt(t)
    const yaw = Math.atan2(tangent.x, tangent.z)
    return { x, z, yaw: facing + angleBetween(facing, yaw) * ease(t, 0, 0.09) }
  }
  return { path, steps: Math.round(curve.getLength() / 0.6) + 1 }
}

function emerge(stage: Director, t: number) {
  const {
    chapter: { age },
    gate,
    protagonist,
    dani,
  } = stage
  for (const s of [-1, 1]) {
    const actor = s < 0 ? protagonist : dani
    const door = gate.localToWorld(v(0.54 * s, 0.48, 1.47))
    const beyond = gate.localToWorld(v(0.54 * s, 0, 4.12))
    const target = s < 0 ? stage.floor(1.47, 3.31) : stage.floor(2.62, 2.6)
    if (t < 7.9) {
      const turn = ease(t, 2.38, 3.31)
      const yaw = yawTo(door, beyond)
      const progress = clamp((t - 2.8) / 5.1)
      const at = t < 2.8 ? door.lerp(beyond, t / 2.8) : beyond.clone().lerp(target, progress)
      const pavement = stage.game.surface(at.x, at.z) + 0.05 * (1 - ease(progress, 0.21, 0.33))
      const stair = gate.position.y + 0.48 - 0.105 * ease(t, 0.18, 0.47) - 0.105 * ease(t, 0.54, 0.87)
      at.y = t < 1.25 ? Math.max(pavement, stair - 0.12 * ease(t, 0.95, 1.25)) : pavement
      const heading = yaw + turn * angleBetween(yaw, yawTo(beyond, target))
      const distance = 4.35 + Math.min(t, 2.8) * 0.95 + beyond.distanceTo(target) * progress
      perform(actor, at, heading, age, { stride: 1 - ease(t, 7.36, 7.9), look: -s * 0.22 * turn }, distance)
    } else
      perform(actor, target, yawTo(target, stage.floor(1.6, 2.25)), age, {
        talk: s > 0 && t > 12 && t < 15,
        nod: 0.045 * Math.sin(age * 3),
      })
  }
}

function regulars(stage: Director, t: number, claudia: ReturnType<typeof createClaudia>) {
  const {
    rulo,
    chapter: { age },
  } = stage
  const spot = stage.floor(1.61, 2.18)
  const focus = stage
    .floor(2.94, 1.27)
    .lerp(stage.floor(2.62, 2.6), ease(t, 6, 7.3))
    .lerp(stage.floor(1.47, 3.31), ease(t, 14.4, 15.4))
    .lerp(stage.floor(0, 0), ease(t, 34.6, 37))
  const point = t >= 24 && t < 27 ? stage.floor(-1.7, 1.34) : t >= 27 && t < 31 ? stage.floor(2.94, 1.27) : stage.floor(0, 1)
  const pointing = ease(t, 15, 16) - ease(t, 18.3, 19.5) + ease(t, 23.6, 24.5) - ease(t, 30.2, 31.2)
  const yaw = yawTo(spot, focus)
  perform(rulo, spot, yaw, age, {
    smile: t < 11 || t > 31,
    talk: t >= 8 && t < 34.6 && (t < 12 || t >= 15),
    look: MathUtils.clamp(angleBetween(yaw, yawTo(spot, point)), -1, 1) * pointing,
    tilt: 0.09,
    nod: -0.08,
    gesture: 0.14,
  })
  const side = angleBetween(yaw, yawTo(spot, point)) > 0 ? 1 : -1
  const arm = side > 0 ? 'armL' : 'armR'
  const gesture = point.clone().setY(spot.y + 1.42)
  rulo.body.rig.reach(arm, gesture, v(0, -1, 0.1), pointing)
  claudia.group.position.copy(stage.floor(2.94, 1.27))
  claudia.group.rotation.y = yawTo(claudia.group.position, spot)
  claudia.setPose(age, 0.56 * (ease(t, 27, 27.7) - ease(t, 29.3, 30)), 0)
  claudia.figure.bones.head.rotation.y += 0.36 * Math.sin(age)
}

function moveToDoor(stage: Director, t: number) {
  const {
    protagonist,
    dani,
    game,
    chapter: { age },
  } = stage
  if (t < 36.7) walk(protagonist, stage.floor(1.47, 3.31), stage.floor(-1.39, 2.86), clamp((t - 34.6) / 2.1), age)
  else if (t < 38.3) walk(protagonist, stage.floor(-1.39, 2.86), stage.floor(-1.39, 0.72), (t - 36.7) / 1.6, age)
  else board(game, protagonist, stage.door, clamp((t - 38.3) / 3.6))
  if (t > 35.8 && t < 39.4) walk(dani, stage.floor(2.62, 2.6), stage.floor(-3.65, 3.17), (t - 35.8) / 3.6, age)
  else if (t >= 39.4) walk(dani, stage.floor(-3.65, 3.17), stage.floor(-3.65, -0.25), clamp((t - 39.4) / 2.45), age)
}

export function hotshot(stage: Director) {
  const {
    game: { camera },
    props,
    gate,
    dani,
    rulo,
    protagonist,
    chapter: { time: t },
    claudia,
    point,
  } = stage
  regulars(stage, t, claudia)
  if (t < 34.6) emerge(stage, t)
  else moveToDoor(stage, t)
  if (t < 3.7)
    return shoot(
      camera,
      gate.localToWorld(v(0.48 + t * 0.23, 2.24, 8.48 + t * 0.86)),
      gate.localToWorld(v(0, 2.14 - 0.14 * t, 1.25 + t * 0.48)),
      44,
    )
  if (t < 6.4) return shoot(camera, point(4.5, 2.59, 6.35), point(0.57, 1.14, 1.16), 47)
  if (t < 8) return shoot(camera, point(0.18, 0.79, 3.75), point(0, 0.69, 2), 30)
  if (t < 12) return shoot(camera, point(2.38, 1.72, 3.97), point(1.67, 1.63, 2.16), 40)
  if (t < 15) return exchange(camera, props.cash, dani, rulo, (t - 12) / 3)
  if (t < 19.9) return shoot(camera, point(-0.28, 1.78, 2.36), point(1.67, 1.74, 2.2), 41)
  if (t < 23.8) return shoot(camera, point(4.2, 2.48, 4.51), point(0.68, 1.2, 1.35), 50)
  if (t < 26.9) {
    const p = stage.route.path(clamp((t - 24.65) / 9.25))
    return shoot(camera, point(-0.43, 1.9, 2.96), v(p.x, stage.game.surface(p.x, p.z) + 1.58, p.z), 44)
  }
  if (t < 31.3) return shoot(camera, point(1.49, 1.91, 2.87), point(2.94, 1.54, 1.27), 45)
  if (t < 34.6) return exchange(camera, props.keys, rulo, protagonist, (t - 31.3) / 3.3)
  if (t < 38.3) return shoot(camera, point(-4.2, 2.13, 3.92), point(-0.64, 1.03, 1.24), 47)
  shoot(camera, point(-3.37, 1.51, 2.83), point(-0.73, 0.95, 0.16), 41)
}

export function lastShot(stage: Director, t: number) {
  const { game, point, protagonist, door } = stage
  board(game, protagonist, door, 1 - ease(t, 1.25, 5.8))
  shoot(game.camera, point(-5.65 + 0.13 * t, 1.73, 4.24 - 0.13 * t), point(-0.93, 1, 0.17), 46)
}
