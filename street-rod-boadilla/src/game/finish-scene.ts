import { Group, MathUtils, type Vector3 } from 'three'
import { createClaudia } from '../characters/claudia.ts'
import { createFootShadow } from '../characters/foot-shadow.ts'
import type { Elevation } from '../editor/corridor-profile.ts'
import type { CorridorSurfaces } from '../editor/corridor-surfaces.ts'
import type { Track } from '../track.ts'
import { wrap, type Hint, type Route } from './ai/route.ts'
import type { LineOfSight } from './collision.ts'
import { gateDistance, gateHalfWidth, type Course, type Drive } from './course.ts'
import { createFinishBanner } from './finish-banner.ts'
import { createFinishCue, finishStraightMetres } from './finish-cue.ts'
import type { createDrivingCar } from './vehicle.ts'

export function finishPaintSpan(gate: Track['finish'], surfaces: readonly CorridorSurfaces[]): [number, number] {
  const { point: [x, z], direction: [dx, dz] } = gate
  let left = Infinity, right = -Infinity
  for (const { paint } of surfaces) for (const stripe of paint ?? []) {
    // The exported crossing bars are split into polygons. Ignore road paint
    // outside the crossing, and read the outer bars right on the gate plane.
    const nearby = stripe.every(([px, pz]) => Math.abs((px - x) * dz - (pz - z) * dx) <= gateHalfWidth &&
      Math.abs(gateDistance(gate, [px, pz])) <= 2.5)
    if (!nearby) continue
    for (let i = 0, j = stripe.length - 1; i < stripe.length; j = i++) {
      const a = stripe[j], b = stripe[i]
      const before = gateDistance(gate, a), after = gateDistance(gate, b)
      if ((before < 0) === (after < 0)) continue
      const fraction = -before / (after - before)
      const across = (MathUtils.lerp(a[1], b[1], fraction) - z) * dx - (MathUtils.lerp(a[0], b[0], fraction) - x) * dz
      left = Math.min(left, across)
      right = Math.max(right, across)
    }
  }
  return left < 0 && right > 0 ? [left, right] : [-gateHalfWidth, gateHalfWidth]
}

export function createFinishScene(course: Course, route: Route, ground: Elevation,
  surfaces: readonly CorridorSurfaces[], sight: LineOfSight) {
  const { point: [x, z], direction: [dx, dz] } = course.finish
  const across = finishPaintSpan(course.finish, surfaces)
  const samples = Math.ceil((across[1] - across[0]) / .25)
  let roadY = ground(x, z)
  for (let i = 0; i <= samples; i++) {
    const side = MathUtils.lerp(across[0], across[1], i / samples)
    roadY = Math.max(roadY, ground(x - dz * side, z + dx * side))
  }
  const banner = createFinishBanner(course.finish, { across, roadY })
  const claudia = createClaudia()
  const edge = across[1] + .18
  const px = x - dz * edge, pz = z + dx * edge
  const py = ground(px, pz)
  const facing = Math.atan2(x - 8 * dx - px, z - 8 * dz - pz)
  claudia.group.position.set(px, py, pz)
  claudia.group.rotation.y = facing
  claudia.group.visible = false
  const shadow = createFootShadow(), { position } = shadow.geometry.attributes
  const size = claudia.figure.scale
  shadow.geometry.scale(.46 * size, 1, .37 * size)
  const sin = Math.sin(facing), cos = Math.cos(facing)
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i), v = position.getZ(i)
    position.setY(i, ground(px + u * cos + v * sin, pz - u * sin + v * cos) - py + .02)
  }
  claudia.group.add(shadow)
  const group = new Group()
  group.name = 'Finish scene'
  group.add(banner.mesh, claudia.group)
  group.visible = false
  const cue = createFinishCue(course, route)

  return {
    group,
    breakSweep: cue.breakSweep,
    stop: cue.stop,
    reset() {
      cue.reset()
      claudia.group.visible = false
    },
    observe(drive: Drive, position: Hint, car: Pick<ReturnType<typeof createDrivingCar>, 'noseAt'>) {
      if (!cue.eligible(drive, position)) return cue.observe(drive, position, undefined, false)
      const [cx, cz] = drive.point
      const close = route.branches[position.branch].length - position.distance <= finishStraightMetres
      const clear = close && sight(px, py + 1.65, pz, cx, drive.bodyY + .85, cz) >= 1
      cue.observe(drive, position, car.noseAt(drive), clear)
    },
    update(time: number, car: Vector3, reduced: boolean) {
      const { visible, wave, lowering } = cue.frame(time)
      claudia.group.visible = visible
      if (!visible) return
      claudia.setPose(reduced ? 0 : time, wave, lowering)
      const yaw = Math.atan2(car.x - px, car.z - pz)
      claudia.figure.bones.head.rotation.y += MathUtils.clamp(wrap(yaw - facing), -.65, .65)
    },
    dispose() {
      shadow.geometry.dispose()
      shadow.material.dispose()
      banner.dispose()
      claudia.dispose()
      group.removeFromParent()
    },
  }
}
