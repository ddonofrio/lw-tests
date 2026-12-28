import { createExhaust } from '../src/game/exhaust.ts'
import { Vector3, Matrix4 } from 'three'
import { enginePartShapes } from '../src/game/engine-parts.ts'

export const tick = 1 / 120

const backward = { x: -1, y: 0, z: 0 }

export const outlets = [
  { x: 0, y: 0.2, z: -0.42 },
  { x: 0, y: 0.2, z: 0.42 },
]

export const idle = { rpm: 900, throttle: 0, limiterCut: false, engineFailed: false, damage: 0, shudder: 0, gear: 0, speed: 0 }

const half = () => 0.5

export function rig(random = half) {
  const particles = [],
    pops = []
  const exhaust = createExhaust({ emit: particle => particles.push({ ...particle }) }, { pop: strength => pops.push(strength) }, random)
  return {
    particles,
    pops,
    exhaust,
    run(frame, seconds) {
      for (let i = 0; i < Math.round(seconds * 120); i++) exhaust.observe({ ...idle, ...frame }, tick)
    },
    emit(seconds = 1 / 60, at = outlets, reduced = false) {
      const before = particles.length
      exhaust.emit(at, backward, 0, 0, seconds, reduced)
      return particles.slice(before)
    },
  }
}

export const smoke = list => list.filter(p => !p.glow && p.life >= 1.6)

export const flames = list => list.filter(p => p.glow && p.shape === 0)

export const glows = list => list.filter(p => p.glow && p.shape === 2)

export const left = list => list.filter(p => p.z < 0)

export const chunk = { x: 0, y: 14, z: 0, vx: 1, vy: 0, vz: 0, part: 'piston' }

export function placeOf(debris) {
  return new Vector3().setFromMatrixPosition(debris.mesh.getMatrixAt(0, new Matrix4()))
}

export function partSizes() {
  return Object.fromEntries(
    enginePartShapes().map(([name, geometry]) => {
      geometry.computeBoundingBox()
      const size = geometry.boundingBox.getSize(new Vector3())
      return [
        name,
        { rest: -geometry.boundingBox.min.y, longest: Math.max(...size.toArray()), triangles: geometry.attributes.position.count / 3 },
      ]
    }),
  )
}
