import type { Director } from './director.ts'
import { angleBetween } from '../chase.ts'
import { poses } from '../driver-body.ts'
import { board } from './car.ts'
import { ease, perform, v, yawTo } from './cast.ts'
import { exchange, shoot } from './props.ts'

export function pamela(stage: Director, seconds: number) {
  const spot = stage.floor(-3.48, -0.65)
  const { game, chapter } = stage
  const focus = chapter.beat === 'return' ? game.car.group.position : stage.protagonist.group.getWorldPosition(v(0, 0, 0))
  const yaw = yawTo(spot, focus)
  game.starter.approach(() => ({ x: spot.x, z: spot.z, yaw }), 4, 0, seconds, focus)
}

function cousin(stage: Director, step: number, talk = false) {
  const { chapter, dani, floor } = stage
  if (!chapter.scene!.dani) {
    dani.group.visible = dani.shadow.visible = false
    return
  }
  const at = floor(-2.01, -1.98).lerp(floor(-1.96, -0.42), step)
  const yaw = yawTo(at, chapter.beat === 'return' ? stage.game.car.group.position : floor(-2.35, 0.68))
  perform(
    dani,
    at,
    yaw,
    chapter.age,
    {
      stride: 1 - ease(step, 0.7, 1),
      talk,
      gesture: talk ? 0.76 : 0,
      lean: talk ? 0.12 : 0,
      nod: talk ? 0.06 * Math.sin(chapter.time * 5) : 0,
      look: talk ? 0.27 * Math.sin(chapter.time * 2) : 0,
    },
    1.56 * step,
  )
}

export function waitForCar(stage: Director, left: number) {
  const { game, chapter, floor, rulo } = stage
  stage.claudia.group.visible = false
  const start = floor(-3.48, 0.82)
  perform(rulo, start, yawTo(start, game.car.group.position), chapter.age, { tilt: 0.035 })
  cousin(stage, 0)
  if (left > 0 && left <= 3.8) {
    const focus = stage.point(-2.2, 1.1, 0).lerp(game.car.group.position, 0.22)
    shoot(game.camera, stage.point(-1.25, 2.4, 6.45), focus, 47)
  }
}

function hero(stage: Director) {
  const { protagonist, game } = stage
  if (protagonist.group.parent !== game.map.scene) game.map.scene.add(protagonist.group)
  return stage.floor(-1.39, 0.72)
}

function approach(stage: Director, step: number) {
  const { chapter, floor, rulo } = stage
  const at = floor(-3.48, 0.82).lerp(floor(-2.35, 0.68), step)
  if (chapter.scene!.variant) at.addScaledVector(floor(0, 0.22).sub(floor(0, 0)), Math.sin(step * Math.PI))
  const focus = floor(-1.39, 0.72)
  perform(rulo, at, yawTo(at, focus), chapter.age, { stride: 1 - ease(step, 0.7, 1), lean: 0.075 * step, nod: 0.1 * step }, 1.14 * step)
}

export function exitCar(stage: Director) {
  const { chapter, point, game, protagonist } = stage
  const { time, scene } = chapter
  const step = scene!.variant ? ease(time, 3.8, 5.55) : ease(time, 4.35, 5.78)
  approach(stage, step)
  cousin(stage, 0)
  if (time < 5.12) return
  const at = hero(stage)
  const start = yawTo(point(0, 0, 0), point(Math.sin(1.98), 0, Math.cos(1.98)))
  const turn = angleBetween(start, yawTo(at, stage.floor(-2.35, 0.68)))
  const weight = ease(time, 5.12, 5.8)
  perform(protagonist, at, start + turn * weight, chapter.age, { look: 0.54 * Math.sin(weight * Math.PI), surprise: 0.45 * weight })
  shoot(game.camera, point(-1.94, 1.81, 3.27), point(-1.87, 1.66, 0.64), 39)
}

export function meeting(stage: Director) {
  const { chapter, game, props, rulo, protagonist } = stage
  const { action, duration } = chapter.cue!
  const { variant, outcome } = chapter.scene!
  const progress = chapter.time / duration
  if (action === 'fade') stage.fade(ease(progress, 0, 1))
  if (action === 'board') {
    approach(stage, 1 - ease(progress, 0, 0.48))
    cousin(stage, 1 - ease(progress, 0, 0.56))
    if (progress < 0.15) {
      const at = hero(stage)
      const yaw = yawTo(at, stage.floor(-2.35, 0.68))
      const face = yawTo(stage.point(0, 0, 0), stage.point(Math.sin(1.98), 0, Math.cos(1.98)))
      perform(protagonist, at, yaw + angleBetween(yaw, face) * ease(progress, 0, 0.15), chapter.age)
    } else board(game, protagonist, stage.door, ease(progress, 0.15, 1))
    shoot(game.camera, stage.point(-5, 2.02, 4.7), stage.point(-0.74, 0.91, 0), 44)
    return
  }
  const at = hero(stage)
  const opposite = stage.floor(-2.35, 0.68)
  if (action === 'fall' || (action === 'fade' && outcome === 'fatal')) return collapse(stage, action === 'fade' ? 3.3 : chapter.time)
  if (action === 'impact' || action === 'punch') return confrontation(stage, action === 'punch', progress)
  talking(stage)
  const reply = chapter.cue!.speaker === 'player'
  perform(protagonist, at, yawTo(at, opposite), chapter.age, {
    talk: reply,
    smile: reply && outcome === 'loan',
    gesture: reply && outcome !== 'fatal' ? (variant ? 0.7 : 0.36) : 0,
    nod: reply ? 0.12 * Math.sin(progress * Math.PI * 4) : -0.09,
    lean: reply && variant ? 0.11 : 0,
    surprise: reply && outcome === 'fatal' ? 0.9 : 0,
  })
  if (action === 'handoff') {
    if (outcome === 'retry') return exchange(game.camera, props.cash, protagonist, rulo, progress)
    return exchange(game.camera, props.loan, rulo, protagonist, progress)
  }
  conversationCamera(stage)
}

function talking(stage: Director) {
  const { chapter, rulo, floor } = stage
  const { action, speaker, duration } = chapter.cue!
  const { time, age, scene, cueIndex } = chapter
  const { variant, outcome, cues } = scene!
  const t = time / duration
  const at = floor(-2.35, 0.68)
  const yaw = yawTo(at, floor(-1.39, 0.72))
  const first = cues.findIndex(c => c.action === 'defend')
  const step = first < 0 || cueIndex < first ? 0 : cueIndex === first ? ease(time, 0, 1.28) : 1
  cousin(stage, step, speaker === 'Dani')
  const listening = action === 'defend' || action === 'listen'
  const turn = listening ? step : action === 'relent' ? 1 - ease(time, 0, 0.8) : 0
  const glance = action === 'inspect' ? Math.sin(Math.PI * t) : 0
  const look = angleBetween(yaw, yawTo(at, floor(-1.96, -0.42))) * turn
  const friendly = action === 'offer' && outcome === 'loan'
  perform(rulo, at, yaw + look * 0.44, age, {
    talk: speaker === 'Rulo',
    smile: friendly,
    lean: action === 'confront' ? 0.21 : 0.04 + glance * 0.13,
    gesture: speaker === 'Rulo' ? (variant ? 0.64 : 0.32) * (0.72 + 0.28 * Math.sin(time * 4)) : 0,
    look: look * 0.56 + glance * (variant ? 0.88 : 0.55),
    tilt: (variant ? 0.09 : -0.04) * glance,
    nod: 0.07 + glance * 0.29 + (action === 'listen' ? Math.sin(t * 6.28) * 0.18 : 0.04 * Math.sin(age * 3)),
  })
}

function conversationCamera(stage: Director) {
  const { game, point, chapter } = stage
  const { action, speaker } = chapter.cue!
  const variant = chapter.scene!.variant
  if (action === 'inspect') {
    shoot(game.camera, point(-4.42, 2.08, 3.49), point(-1.38, 1.29, 0.43), 44)
  } else if (speaker === 'Dani' || action === 'listen') {
    shoot(game.camera, point(-1.92, 1.94, 2.42), point(-1.93, 1.65, -0.15), 48)
  } else if (speaker === 'player') {
    shoot(game.camera, point(-2.51, 1.91, 1.29), point(-1.39, 1.78, 0.72), 42)
  } else {
    shoot(game.camera, point(variant ? -1.27 : -1.55, 1.86, variant ? 1.64 : 2.28), point(-2.18, 1.76, 0.7), 42)
  }
}

function confrontation(stage: Director, punch: boolean, t: number) {
  cousin(stage, 0)
  const { rulo, protagonist, chapter, point, game, floor } = stage
  const variant = chapter.scene!.variant
  const beat = variant ? 0.53 : 0.32
  const hit = ease(t, beat - 0.18, beat) - ease(t, beat + 0.04, beat + 0.38)
  const recoil = ease(t, beat - 0.03, beat + 0.12)
  const at = hero(stage)
  const opposite = floor(-2.35 + 0.23 * hit, 0.68 + (variant ? 0.12 : -0.04) * hit)
  perform(rulo, opposite, yawTo(opposite, at), chapter.age, { lean: 0.09 + 0.21 * hit, tilt: variant ? -0.13 * hit : 0.07 * hit })
  perform(protagonist, at, yawTo(at, opposite), chapter.age, {
    nod: punch ? -0.42 * hit : 0.31 * recoil,
    surprise: recoil,
    look: punch ? hit * 0.69 : 0,
    lean: punch ? -0.16 * hit : 0.35 * recoil,
    gesture: punch ? 0 : recoil * (variant ? 0.7 : 0.46),
  })
  const focus = point(-1.49, punch ? 1.73 : 1.32, 0.72)
  rulo.body.rig.reach(variant ? 'armL' : 'armR', focus, v(0, -1, 0), hit)
  if (!punch) {
    const shock = ease(t, beat, beat + 0.22)
    stain(stage, shock)
    const hold = point(-1.62, 1.36, 0.72)
    protagonist.body.rig.reach('armL', hold, v(0, -1, 0), shock)
    if (t > beat + 0.08) {
      shoot(game.camera, point(-2.39, 1.92, 1.38), point(-1.55, 1.72, 0.72), 33)
      return
    }
  }
  shoot(game.camera, point(-2.16, 1.85, 2.35), point(-1.78, punch ? 1.69 : 1.61, 0.74), punch ? 39 : 34)
}

function stain(stage: Director, amount: number) {
  const { stain } = stage.props
  if (!stain.parent) stage.protagonist.body.figure.bones.chest.add(stain)
  stain.visible = amount > 0
  stain.position.set(0.01, 0.07, 0.151)
  stain.rotation.set(-0.1, 0, 0.69)
  stain.scale.set(0.13 * amount, 0.16 * amount, 1)
}

function collapse(stage: Director, t: number) {
  const { chapter, game, protagonist, rulo, props, point, floor } = stage
  cousin(stage, 0)
  stain(stage, 1)
  const { group, body, shadow } = protagonist
  const sink = ease(t, 0, 0.73),
    tip = ease(t, 0.32, 1.17)
  const at = floor(-1.39 - 0.32 * sink, 0.72 + 0.63 * tip)
  const yaw = yawTo(at, floor(-2.35, 0.68))
  const target = yawTo(at, floor(-1.71, -1))
  const back = floor(-2.35 - 0.56 * ease(t, 0.1, 1.1), 0.68)
  perform(rulo, back, yawTo(back, at), chapter.age, { nod: 0.15 + 0.52 * sink })
  perform(protagonist, at, yaw + angleBetween(yaw, target) * sink, chapter.age, { lean: 0.35 * (1 - tip) })
  body.rig.pose(poses.squat, sink)
  body.rig.pose(poses.slide, tip)
  body.rig.pose(poses.stand, ease(t, 0.8, 1.4))
  body.rig.turn('upperArmL', 0, 0, 0.57 * tip)
  body.rig.turn('thighR', 0, 0, -0.15 * tip)
  body.rig.write()
  group.rotateX(-1.54 * tip)
  group.position.y -= body.rig.clearance(game.surface, at.y)
  shadow.scale.set(0.4 + 0.22 * tip, 1, 0.32 + 0.7 * tip)
  const blood = props.blood
  blood.visible = t > 1.12
  blood.position.copy(floor(-1.92, 1.73)).y += 0.025
  blood.scale.setScalar(ease(t, 1.12, 3.1))
  shoot(game.camera, point(-3.8, 2.1 + 2.6 * tip, 3.47), point(-1.88, 1.35 - 1.18 * sink, 0.82 + 0.58 * tip), 44)
}
