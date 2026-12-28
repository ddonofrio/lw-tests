import * as THREE from 'three'
import type { Drive } from './course.ts'
import { foldedDrop, foldedReach } from './dynamics.ts'
import { surfaces } from './surfaces.ts'

// Enough for all four wheels at 120 Hz throughout the eight-second fade.
const capacity = 4096
const lifetime = 8
const halfWidth = 0.11

export function createSkidMarks(...args: ConstructorParameters<typeof SkidMarksSession>) {
  return new SkidMarksSession(...args).api()
}

class SkidMarksSession {
  geometry
  buffer
  now
  material
  mesh
  previous
  next = 0
  lastMark = 0
  constructor() {
    this.geometry = new THREE.BufferGeometry()
    const indices = new Uint16Array(capacity * 6)
    for (let i = 0; i < capacity; i++) {
      const j = i * 4
      indices.set([j, j + 1, j + 2, j + 2, j + 1, j + 3], i * 6)
    }
    this.geometry.setIndex(new THREE.BufferAttribute(indices, 1))
    this.buffer = new THREE.InterleavedBuffer(new Float32Array(capacity * 4 * 6), 6)
    this.buffer.setUsage(THREE.DynamicDrawUsage)
    this.geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(this.buffer, 3, 0))
    this.geometry.setAttribute('trace', new THREE.InterleavedBufferAttribute(this.buffer, 3, 3))
    this.now = { value: 0 }
    this.material = new THREE.ShaderMaterial({
      uniforms: { now: this.now, lifetime: { value: lifetime } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
      vertexShader: `
      attribute vec3 trace;
      uniform float now, lifetime;
      varying vec2 tread, road;
      void main() {
        float fade = 1.0 - smoothstep(lifetime - 3.0, lifetime, now - trace.y);
        tread = vec2(trace.x, trace.z * fade);
        road = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
      fragmentShader: `
      varying vec2 tread, road;
      void main() {
        float width = abs(tread.x);
        float edge = 1.0 - smoothstep(0.72, 1.0, width);
        float groove = smoothstep(0.01, 0.1, abs(width - 0.38));
        float grain = fract(dot(floor(road * 70.0), vec2(0.7549, 0.5698)));
        float alpha = tread.y * edge * (0.32 + 0.15 * groove + 0.12 * grain);
        gl_FragColor = vec4(0.005, 0.004, 0.004, alpha);
        #include <colorspace_fragment>
      }`,
    })
    this.mesh = new THREE.Mesh(this.geometry, this.material)
    this.mesh.frustumCulled = false
    this.previous = Array.from({ length: 4 }, () => new Float32Array(12))

    this.clear()
  }

  clear = () => {
    this.mesh.visible = false
    this.next = 0
    this.geometry.setDrawRange(0, 0)
    for (const pair of this.previous) pair.fill(0)
    this.buffer.clearUpdateRanges()
  }

  update = (car: Drive) => {
    this.now.value = car.activeTime
    if (this.mesh.visible && this.now.value - this.lastMark >= lifetime) this.clear()
    const dx = Math.cos(car.heading),
      dz = Math.sin(car.heading)
    for (let i = 0; i < car.wheels.length; i++) {
      const { ahead, skid, contact, recovering, load, surface } = car.wheels[i]
      // A folded front wheel lies outside its usual track.
      const reach = ahead > 0 ? (foldedReach * car.frontDrop) / foldedDrop : 0
      const right = car.wheels[i].right + Math.sign(car.wheels[i].right) * reach
      const pair = this.previous[i]
      if (car.airborne || !contact || recovering || !load || skid < 0.08 || surfaces[surface].loose) {
        pair[5] = 0
        continue
      }
      const x = car.point[0] + ahead * dx - right * dz
      const z = car.point[1] + ahead * dz + right * dx
      const yaw = car.heading - (ahead > 0 ? car.steering : 0)
      const wx = -halfWidth * Math.sin(yaw),
        wz = halfWidth * Math.cos(yaw)
      const left = car.ground(x - wx, z - wz),
        rightY = car.ground(x + wx, z + wz)
      if (!Number.isFinite(left + rightY) || left === -50 || rightY === -50) {
        pair[5] = 0
        continue
      }
      // Reuse the exact previous cross section so bends have no seams.
      const distance = Math.hypot(x - wx - pair[0], z - wz - pair[2])
      if (pair[5] && distance < 0.12) continue
      const join = pair[5] && distance < 1
      const start = this.next * 24
      if (join) this.buffer.array.set(pair, start)
      pair.set([x - wx, left + 0.012, z - wz, -1, this.now.value, skid, x + wx, rightY + 0.012, z + wz, 1, this.now.value, skid])
      if (!join) continue
      this.buffer.array.set(pair, start + 12)
      // Physics can take many steps between renders. Keep one dirty range,
      // uploading the full buffer only if it wraps before the next draw.
      const dirty = this.buffer.updateRanges[0]
      if (!dirty) this.buffer.addUpdateRange(start, 24)
      else if (start === 0) {
        dirty.start = 0
        dirty.count = this.buffer.array.length
      } else dirty.count = Math.max(dirty.count, start + 24 - dirty.start)
      this.buffer.needsUpdate = true
      this.geometry.drawRange.count = Math.min(capacity * 6, this.geometry.drawRange.count + 6)
      this.mesh.visible = true
      this.lastMark = this.now.value
      this.next = (this.next + 1) % capacity
    }
  }

  api() {
    const owner = this
    return {
      mesh: owner.mesh,
      update: owner.update,
      clear: owner.clear,
      dispose() {
        owner.mesh.removeFromParent()
        owner.geometry.dispose()
        owner.material.dispose()
      },
    }
  }
}
