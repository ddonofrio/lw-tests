import type { Scene } from 'three'
import { driver } from '../characters/driver.ts'
import { driverPoses, driverTouches } from '../characters/driver-poses.ts'
import { buildFigure } from '../characters/figure.ts'
import { createRig } from '../characters/rig.ts'
import { seatFigure } from './driver-show.ts'
import { setCarRegistration } from '../car-registration.ts'
import { angleBetween } from './chase.ts'
import type { Course, Drive } from './course.ts'
import { carFactories } from './garage.ts'
import { gridArrival, projectRival, type Party } from './multiplayer.ts'
import { collideRivals, gridSlot, type RivalPose } from './multiplayer-physics.ts'
import { createDrivingCar } from './vehicle.ts'

// A remote car has a single pose for drawing and contact. Extrapolate between packets,
// discard stale contacts and snap immediately to the next valid pose after a recovery.
export function raceRivals(scene: Scene, ground: Drive['ground'], course: Course, room: Party, self: string) {
  const others = room.players.flatMap(({ id, car, plate, result }, index) => {
    if (id === self || result) return []
    const { point, heading } = gridSlot(course, index)
    const approach = gridArrival(point, [Math.cos(heading), Math.sin(heading)])
    const vehicle = createDrivingCar(ground, ground, carFactories[car](true))
    setCarRegistration(vehicle.group, plate)
    vehicle.restore()
    const figure = buildFigure(driver)
    const rig = createRig(driver, figure, driverTouches)
    figure.setFace('helmet')
    seatFigure(figure.group)
    rig.pose(driverPoses.seat)
    rig.write()
    vehicle.group.add(figure.group)
    scene.add(vehicle.group)
    const pose: RivalPose = { id, car, x: point[0], z: point[1], y: ground(...point), heading,
      vx: 0, vz: 0, steering: 0, speed: 0, grace: false }
    return [{ vehicle, figure, approach, pose, from: { ...pose }, distance: 0, received: 0, finished: false }]
  })
  const solid: RivalPose[] = []
  let previous = 0
  function move(now: number) {
    const dt = Math.min(.1, Math.max(0, now - previous) / 1000)
    previous = now
    solid.length = 0
    for (const other of others) {
      if (other.finished) continue
      const { from, pose } = other
      if (!other.received) other.received = now
      const age = (now - other.received) / 1000
      const target = projectRival(from, age)
      const dx = target.x - pose.x, dz = target.z - pose.z
      const blend = target.grace || dx * dx + dz * dz > 25 ? 1 : 1 - Math.exp(-34 * dt)
      const x = pose.x + dx * blend + (1 - blend) * target.vx * dt
      const z = pose.z + dz * blend + (1 - blend) * target.vz * dt
      const heading = pose.heading + angleBetween(pose.heading, target.heading) * blend
      Object.assign(pose, target, { x, z, heading })
      if (!pose.grace) solid.push(pose)
    }
  }
  return {
    receive(party: Party, serverTime: number) {
      const now = performance.now()
      for (const other of others) {
        const driver = party.players.find(p => p.id === other.pose.id)
        other.finished = !driver || !!driver.result
        if (!driver?.pose) continue
        other.from = driver.pose
        other.received = now - Math.max(0, serverTime - (driver.poseAt ?? serverTime))
      }
    },
    tick(drive: Drive, dt: number) {
      move(performance.now())
      collideRivals(drive, solid, dt)
    },
    draw(seconds: number, gridProgress?: number) {
      for (const other of others) {
        const { vehicle, pose } = other
        vehicle.group.visible = !other.finished && (!other.received || performance.now() - other.received < 2200)
        if (!vehicle.group.visible) continue
        if (gridProgress !== undefined) {
          const { point, forward, distance } = other.approach.sample(gridProgress)
          vehicle.move(point, forward, distance - other.distance, 0)
          other.distance = distance
        } else {
          const dx = Math.cos(pose.heading), dz = Math.sin(pose.heading)
          vehicle.move([pose.x, pose.z], [dx, dz], (pose.vx * dx + pose.vz * dz) * seconds, pose.steering)
          vehicle.group.position.y = pose.y
          if (pose.grace) vehicle.group.visible = Math.floor(performance.now() / 120) % 2 === 0
        }
      }
    },
    dispose() {
      for (const { vehicle, figure } of others) {
        figure.dispose()
        vehicle.dispose()
      }
    },
  }
}
