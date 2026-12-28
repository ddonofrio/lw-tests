import { Matrix4, Quaternion } from 'three'
import { pieceIndex } from '../../car-parts.ts'
import { cockpit } from '../../rally-car.ts'
import { departure } from '../engine/staging.ts'
import { poses } from '../driver-body.ts'
import type { ArcadeSession } from '../arcade-session.ts'
import { ease, v, up, perform, walk, type Actor } from './cast.ts'
import { shoot } from './props.ts'
import type { Chapter } from './chapter.ts'

// The hatch faces the road. Roll back within the bay, then use the shared forward path.
export function leaveBay(game: ArcadeSession): ReturnType<typeof departure> {
  const back = game.parked.clone(false)
  const nose = v(0, 0, -1).applyQuaternion(back.quaternion).setY(0).normalize()
  const reverse = 0.64
  back.position.addScaledVector(nose, -reverse)
  const path = departure(game.drive, back)
  return {
    sample(progress: number) {
      if (progress < 0.23) {
        const distance = -reverse * ease(progress, 0, 0.23)
        const { x, z } = game.parked.position
        return { point: [x + nose.x * distance, z + nose.z * distance], forward: [nose.x, nose.z], distance, steering: 0 }
      }
      const now = path.sample((progress - 0.23) / 0.77)
      return { ...now, distance: now.distance - reverse }
    },
  }
}

export function pane(game: ArcadeSession, open: boolean) {
  const glass = game.car.skin.poses[pieceIndex.leftFront]
  if (open) glass.makeScale(0, 0, 0)
  else glass.identity()
}

// Use the shell's door hinge. Preserve missing panels and the pose of any loose pieces.
export function hinge(game: ArcadeSession) {
  const carried = (['doorLeft', 'frameLeft', 'mirrorLeft', 'leftFront'] as const).map(part => {
    const pose = game.car.skin.poses[pieceIndex[part]]
    return { pose, home: pose.clone() }
  })
  return (fraction: number) => {
    const transform = new Matrix4()
      .makeTranslation(-0.85, 0, -0.7)
      .multiply(new Matrix4().makeRotationY(-1.22 * fraction))
      .multiply(new Matrix4().makeTranslation(0.85, 0, 0.7))
    for (const { pose, home } of carried) pose.multiplyMatrices(transform, home)
    return v(-0.88, 0.82, 0.29).applyMatrix4(transform)
  }
}

// Sample the same movement in reverse for a normal exit. The leading foot passes the sill first.
export function board(game: ArcadeSession, person: Actor, door: ReturnType<typeof hinge>, t: number) {
  const {
    group,
    body: { rig },
    shadow,
  } = person
  const car = game.car.group
  if (group.parent !== car) car.add(group)
  const open = ease(t, 0.06, 0.27) - ease(t, 0.78, 1)
  const handle = door(open)
  const sit = ease(t, 0.32, 0.73),
    duck = ease(t, 0.26, 0.45) - ease(t, 0.58, 0.76)
  const slide = ease(t, 0.38, 0.72)
  group.visible = true
  shadow.visible = t < 0.51
  group.scale.setScalar(1 - 0.13 * sit)
  group.position
    .copy(v(-1.39, person.body.hipHeight - 0.02, 0.72))
    .lerp(v(-1.19, 0.83, 0.3), ease(t, 0.13, 0.4))
    .lerp(v(...cockpit.hips), slide)
  shadow.position.copy(car.localToWorld(v(-1.39, 0.02, 0.72)))
  group.rotation.set(0, 1.98 + 1.16 * ease(t, 0.09, 0.38) + 1.12 * duck, 0)
  rig.pose(poses.stand)
  rig.pose(poses.seat, sit)
  rig.turn('spine', 0.68 * duck)
  rig.turn('chest', 0.32 * duck)
  rig.turn('neck', -0.23 * duck)
  rig.write()
  for (const s of [-1, 1]) {
    const lift = ease(t, s < 0 ? 0.46 : 0.27, s < 0 ? 0.79 : 0.54)
    const foot = v(-1.4 + 0.12 * s, 0.11, 0.73 + 0.1 * s).lerp(v(-0.38 + s * 0.15, 0.22, -0.12), lift)
    foot.y += 0.39 * Math.sin(lift * Math.PI)
    rig.reach(
      s < 0 ? 'legL' : 'legR',
      car.localToWorld(foot),
      v(-0.2, 0.95, -0.5).transformDirection(car.matrixWorld),
      1 - ease(t, 0.75, 0.88),
    )
    rig.face(s < 0 ? 'footL' : 'footR', car.quaternion.clone().multiply(new Quaternion().setFromAxisAngle(up, 2.4)), 1 - lift)
  }
  holdDoor(game, person, handle, t)
}

function holdDoor(game: ArcadeSession, person: Actor, handle: ReturnType<typeof v>, t: number) {
  const car = game.car.group,
    { rig } = person.body
  const rest = v(-1.16, 0.83, 0.03)
  const inner = v(-0.87, 0.81, -0.32).applyMatrix4(game.car.skin.poses[pieceIndex.doorLeft])
  handle.lerp(rest, ease(t, 0.24, 0.43)).lerp(inner, ease(t, 0.58, 0.76))
  const grip = ease(t, 0, 0.085) - ease(t, 0.94, 1)
  rig.reach('armL', car.localToWorld(handle), v(-1, -1, 0.1).transformDirection(car.matrixWorld), grip)
  const support = v(-0.74, 0.94, -0.24).lerp(v(-0.23, 0.99, 0.14), ease(t, 0.48, 0.78))
  rig.reach('armR', car.localToWorld(support), v(0.12, -1, -0.4).transformDirection(car.matrixWorld), ease(t, 0.24, 0.42))
  const palm = new Quaternion().setFromUnitVectors(v(0, -1, 0), v(0.15, -0.35, -1).normalize())
  rig.face('handR', palm.premultiply(car.quaternion), ease(t, 0.29, 0.45))
}

export function atWindow(game: ArcadeSession, dani: Actor, chapter: Chapter, from: ReturnType<typeof v>) {
  const { camera, car, driver } = game
  const local = (x: number, y: number, z: number) => car.group.localToWorld(v(x, y, z))
  const yaw = Math.atan2(local(1, 0, 0).x - car.group.position.x, local(1, 0, 0).z - car.group.position.z)
  const { age, beat, reaction } = chapter
  const t = beat === 'window' ? chapter.time : 18
  const after = beat === 'reaction' ? chapter.time : 0
  const lean = ease(t, 3.05, 4.5) - ease(after, 2.1, 3.15)
  const react = ease(after, 0.14, 0.56) - ease(after, 1.65, 2.18)
  const smile = reaction === 'thumbsUp'
  const bravado = reaction === 'astonished'
  const glance = ease(t, 11, 11.65) - ease(t, 12.4, 13.2)
  const stop = local(-1.63, 0, 0.14)
  stop.y = game.surface(stop.x, stop.z)
  const close = t >= 1.55 && after < 3.19
  driver.group.visible = !close
  if (t < 3.05) walk(dani, from, stop, t / 3.05, age, { look: 0.16 })
  else if (after > 3.15) walk(dani, stop, local(-4.6, 0, 0.14), Math.min(1, (after - 3.15) / 2.3), age, {}, true)
  else {
    perform(dani, stop, yaw, age, {
      lean: 1.19 * lean,
      lower: 0.16 * lean,
      look: glance * 0.95 - 0.1,
      talk: t > 4.5 && t < 18,
      smile: smile && react > 0.3,
      surprise: smile ? 0 : react,
      tilt: !bravado && !smile ? 0.17 * react : 0,
      nod: 0.045 * lean + (bravado ? -0.1 : 0.12) * react,
    })
    restArms(game, dani, lean, smile ? react : 0)
  }
  if (close) shoot(camera, local(-0.35, 1.126, 0.285), local(-1.33, 1.19, 0.15), 70, 0.022)
  else if (after < 3.15) shoot(camera, local(-3.48, 2.07, -7.52), local(-3.24, 1, 0.2), 46)
  else shoot(camera, local(-4.5, 1.68, 3.9), local(-1.32, 1, 0), 49)
}

function restArms(game: ArcadeSession, dani: Actor, lean: number, thumb: number) {
  const { rig } = dani.body
  const car = game.car.group
  for (const s of [-1, 1]) {
    const lift = s < 0 ? thumb : 0
    const wrist = v(-0.873, 0.976, 0.116 + s * 0.123).lerp(v(-0.96, 1.137, -0.073), lift)
    const pole = v(-0.18, -0.82, s * 1.4).transformDirection(car.matrixWorld)
    rig.reach(s > 0 ? 'armR' : 'armL', car.localToWorld(wrist), pole, lean)
    const q = new Quaternion().setFromUnitVectors(v(0, -1, 0), v(0.94, -0.05, -s * 0.43).normalize())
    if (lift > 0.1) {
      rig.bones.handL.scale.setScalar(0.0001)
      rig.bones.fist.scale.setScalar(1)
      const thumbsUp = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(v(1, 0, 0), v(0, 0, -1), up))
      rig.face('fist', thumbsUp.premultiply(car.quaternion))
    }
    rig.face(s > 0 ? 'handR' : 'handL', q.premultiply(car.quaternion), lean)
  }
}
