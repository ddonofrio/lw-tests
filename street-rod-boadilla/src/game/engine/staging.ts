import * as THREE from 'three'
import type { TrackPoint } from '../../track.ts'
import { sampleCar, type Drive } from '../course.ts'

// Staging and giving the signal are independent. Without a signal the start gate starts the clock.
export function startCountdown(drive: Drive, seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Invalid countdown duration.')
  drive.signalAt = drive.activeTime + seconds
}

export function departure(drive: Drive, parked: THREE.Group, fromGrid = false) {
  const target = sampleCar(drive)
  return fromGrid ? gridArrival(target.point, target.forward) : pullOut(parked, target)
}

export function pullOut(from: THREE.Group, to: { point: TrackPoint; forward: TrackPoint }) {
  const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(from.quaternion)
  const start = new THREE.Vector2(from.position.x, from.position.z)
  const target = new THREE.Vector2(...to.point)
  const curve = new THREE.CubicBezierCurve(
    start,
    start.clone().add(new THREE.Vector2(nose.x, nose.z).normalize().multiplyScalar(3.2)),
    target.clone().addScaledVector(new THREE.Vector2(...to.forward), -2.25),
    target,
  )
  const total = curve.getLength()
  return {
    sample(progress: number) {
      const fraction = progress ** 2 * (3 - 2 * progress)
      const point = curve.getPointAt(fraction)
      const tangent = curve.getTangentAt(fraction)
      const ahead = curve.getTangentAt(Math.min(1, fraction + 0.13))
      const turn = Math.atan2(tangent.x * ahead.y - tangent.y * ahead.x, tangent.dot(ahead))
      return {
        point: [point.x, point.y] as TrackPoint,
        forward: [tangent.x, tangent.y] as TrackPoint,
        distance: total * fraction,
        steering: THREE.MathUtils.clamp(-turn * 1.65, -0.59, 0.59) * Math.sin(Math.PI * progress),
      }
    },
  }
}

export function gridArrival(target: TrackPoint, forward: TrackPoint) {
  return {
    sample(progress: number) {
      const distance = 2.4 * progress ** 2 * (3 - 2 * progress)
      const point: TrackPoint = [target[0] + forward[0] * (distance - 2.4), target[1] + forward[1] * (distance - 2.4)]
      return { point, forward, distance, steering: 0 }
    },
  }
}
