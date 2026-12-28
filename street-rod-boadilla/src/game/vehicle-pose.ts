import * as THREE from 'three'
import type { Drive } from './course.ts'
import type { createRallyCar } from '../rally-car.ts'
import type { TrackPoint } from '../track.ts'

export type Ground = (x: number, z: number) => number

const angles = new THREE.Euler()

// The hatch faces local -Z. Positive pitch raises its nose, positive roll its right side.
export function turnOf({ flight, heading, pitch, roll }: Drive, out: THREE.Quaternion) {
  if (flight?.flying) return out.set(flight.qx, flight.qy, flight.qz, flight.qw)
  return out.setFromEuler(angles.set(pitch, -Math.PI / 2 - heading, roll, 'YXZ'))
}

export function capturePose(drive: Drive) {
  const { point, bodyY, pitch, roll, heading, steering, wheels } = drive
  return {
    x: point[0],
    z: point[1],
    bodyY,
    pitch,
    roll,
    heading,
    steering,
    shudder: drive.shudder,
    frontDrop: drive.frontDrop ?? 0,
    wheels: wheels.map(({ offset, spin }) => ({ offset, spin })),
    // Off its wheels the car can point anywhere, which three angles cannot follow without a jump.
    flying: drive.flight?.flying ?? false,
    turn: turnOf(drive, new THREE.Quaternion()),
  }
}

export function placeCar(
  car: ReturnType<typeof createRallyCar>,
  tyreRadius: number,
  ground: Ground,
  point: TrackPoint,
  forward: TrackPoint,
) {
  const [x, z] = point
  const [dx, dz] = forward
  const back = new THREE.Vector3(-dx, 0, -dz)
  const right = new THREE.Vector3(-dz, 0, dx)
  const { group, wheels } = car
  const base = 1.22 * group.scale.z,
    track = 0.754 * group.scale.x
  back.y = (ground(x + back.x * base, z + back.z * base) - ground(x - back.x * base, z - back.z * base)) / (2 * base)
  right.y = (ground(x + right.x * track, z + right.z * track) - ground(x - right.x * track, z - right.z * track)) / (2 * track)
  group.position.set(x, ground(x, z), z)
  group.up.crossVectors(back, right).normalize()
  group.lookAt(back.add(group.position))
  group.updateMatrixWorld(true)
  const mount = new THREE.Vector3()
  for (const { pivot } of wheels) {
    mount.copy(pivot.position).setY(0).applyMatrix4(group.matrixWorld)
    pivot.position.y = tyreRadius + (ground(mount.x, mount.z) - mount.y) / (group.up.y * group.scale.y)
  }
}
