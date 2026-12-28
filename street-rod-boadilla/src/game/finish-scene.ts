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
  const {
    point: [x, z],
    direction: [dx, dz],
  } = gate
  let left = Infinity,
    right = -Infinity
  for (const { paint } of surfaces)
    for (const stripe of paint ?? []) {
      // The exported crossing bars are split into polygons. Ignore road paint
      // outside the crossing, and read the outer bars right on the gate plane.
      const nearby = stripe.every(
        ([px, pz]) => Math.abs((px - x) * dz - (pz - z) * dx) <= gateHalfWidth && Math.abs(gateDistance(gate, [px, pz])) <= 2.5,
      )
      if (!nearby) continue
      for (let i = 0, j = stripe.length - 1; i < stripe.length; j = i++) {
        const a = stripe[j],
          b = stripe[i]
        const before = gateDistance(gate, a),
          after = gateDistance(gate, b)
        if (before < 0 === after < 0) continue
        const fraction = -before / (after - before)
        const across = (MathUtils.lerp(a[1], b[1], fraction) - z) * dx - (MathUtils.lerp(a[0], b[0], fraction) - x) * dz
        left = Math.min(left, across)
        right = Math.max(right, across)
      }
    }
  return left < 0 && right > 0 ? [left, right] : [-gateHalfWidth, gateHalfWidth]
}

export function createFinishScene(...args: ConstructorParameters<typeof FinishSceneSession>) {
  return new FinishSceneSession(...args).api()
}

class FinishSceneSession {
  route
  sight
  banner
  claudia
  px
  pz
  py
  facing
  shadow
  group
  cue
  constructor(course: Course, route: Route, ground: Elevation, surfaces: readonly CorridorSurfaces[], sight: LineOfSight) {
    this.route = route
    this.sight = sight

    const {
      point: [x, z],
      direction: [dx, dz],
    } = course.finish
    const across = finishPaintSpan(course.finish, surfaces)
    const samples = Math.ceil((across[1] - across[0]) / 0.25)
    let roadY = ground(x, z)
    for (let i = 0; i <= samples; i++) {
      const side = MathUtils.lerp(across[0], across[1], i / samples)
      roadY = Math.max(roadY, ground(x - dz * side, z + dx * side))
    }
    this.banner = createFinishBanner(course.finish, { across, roadY })
    this.claudia = createClaudia()
    const edge = across[1] + 0.18
    this.px = x - dz * edge
    this.pz = z + dx * edge
    this.py = ground(this.px, this.pz)
    this.facing = Math.atan2(x - 8 * dx - this.px, z - 8 * dz - this.pz)
    this.claudia.group.position.set(this.px, this.py, this.pz)
    this.claudia.group.rotation.y = this.facing
    this.claudia.group.visible = false
    this.shadow = createFootShadow()
    const { position } = this.shadow.geometry.attributes
    const size = this.claudia.figure.scale
    this.shadow.geometry.scale(0.46 * size, 1, 0.37 * size)
    const sin = Math.sin(this.facing)
    const cos = Math.cos(this.facing)
    for (let i = 0; i < position.count; i++) {
      const u = position.getX(i),
        v = position.getZ(i)
      position.setY(i, ground(this.px + u * cos + v * sin, this.pz - u * sin + v * cos) - this.py + 0.02)
    }
    this.claudia.group.add(this.shadow)
    this.group = new Group()
    this.group.name = 'Finish scene'
    this.group.add(this.banner.mesh, this.claudia.group)
    this.group.visible = false
    this.cue = createFinishCue(course, route)
  }

  api() {
    const owner = this
    return {
      group: owner.group,
      breakSweep: owner.cue.breakSweep,
      stop: owner.cue.stop,
      reset() {
        owner.cue.reset()
        owner.claudia.group.visible = false
      },
      observe(drive: Drive, position: Hint, car: Pick<ReturnType<typeof createDrivingCar>, 'noseAt'>) {
        if (!owner.cue.eligible(drive, position)) return owner.cue.observe(drive, position, undefined, false)
        const [cx, cz] = drive.point
        const close = owner.route.branches[position.branch].length - position.distance <= finishStraightMetres
        const clear = close && owner.sight(owner.px, owner.py + 1.65, owner.pz, cx, drive.bodyY + 0.85, cz) >= 1
        owner.cue.observe(drive, position, car.noseAt(drive), clear)
      },
      update(time: number, car: Vector3, reduced: boolean) {
        const { visible, wave, lowering } = owner.cue.frame(time)
        owner.claudia.group.visible = visible
        if (!visible) return
        owner.claudia.setPose(reduced ? 0 : time, wave, lowering)
        const yaw = Math.atan2(car.x - owner.px, car.z - owner.pz)
        owner.claudia.figure.bones.head.rotation.y += MathUtils.clamp(wrap(yaw - owner.facing), -0.65, 0.65)
      },
      dispose() {
        owner.shadow.geometry.dispose()
        owner.shadow.material.dispose()
        owner.banner.dispose()
        owner.claudia.dispose()
        owner.group.removeFromParent()
      },
    }
  }
}
