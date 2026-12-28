import type { DrivingCarSession } from './vehicle.ts'
import { centre } from './chassis.ts'

// The shadow of a car that hangs at any angle: the outline of its box on the ground, softer the higher it is.
export function castShadow(this: DrivingCarSession) {
  const { matrixWorld, quaternion } = this.car.group
  const middle = this.shadowPoint.set(0, centre + 0.2, 0).applyMatrix4(matrixWorld),
    mx = middle.x,
    my = middle.y,
    mz = middle.z
  const surface = this.shadowGround(mx, mz)
  this.shadow.visible = Number.isFinite(surface)
  if (!this.shadow.visible) return
  this.along.set(0, 0, -1).applyQuaternion(quaternion)
  this.upward.set(0, 1, 0).applyQuaternion(quaternion)
  // Standing on its nose, the car shows its roof to the sun.
  const lying = Math.hypot(this.along.x, this.along.z)
  const flat = lying > 0.1 ? this.along : this.upward,
    long = Math.hypot(flat.x, flat.z) || 1,
    dx = flat.x / long,
    dz = flat.z / long
  this.across.set(1, 0, 0).applyQuaternion(quaternion)
  const reach = (x: number, z: number) =>
    2.05 * Math.abs(this.along.x * x + this.along.z * z) +
    0.66 * Math.abs(this.upward.x * x + this.upward.z * z) +
    0.91 * Math.abs(this.across.x * x + this.across.z * z)
  const height = Math.max(0, my - surface - centre * this.scale),
    blur = (1.12 + 0.1 * height) * this.scale
  const length = (reach(dx, dz) * blur) / 2.275,
    width = (reach(-dz, dx) * blur) / 1.175
  this.shadow.material.opacity = 1 / (1 + height * 0.8)
  this.inverse.copy(matrixWorld).invert()
  for (let i = 0; i < this.positions.count; i++) {
    const a = -this.outline[3 * i + 2] * length,
      b = this.outline[3 * i] * width,
      x = mx + a * dx - b * dz,
      z = mz + a * dz + b * dx
    const floor = this.shadowGround(x, z)
    this.shadowPoint.set(x, (Number.isFinite(floor) ? floor : surface) + 0.02, z).applyMatrix4(this.inverse)
    this.positions.setXYZ(i, this.shadowPoint.x, this.shadowPoint.y, this.shadowPoint.z)
  }
  this.warped = true
  this.positions.needsUpdate = true
  this.geometry.computeBoundingSphere()
}

export function updateShadow(this: DrivingCarSession) {
  if (this.warped) this.positions.array.set(this.outline)
  this.warped = false
  const { x, y, z } = this.car.group.position
  const surface = this.shadowGround(x, z)
  this.shadow.visible = Number.isFinite(surface)
  if (!this.shadow.visible) return
  this.shadow.material.opacity = 1 / (1 + Math.max(0, y - surface) * 1.8)
  for (let i = 0; i < this.positions.count; i++) {
    this.shadowPoint.set(this.positions.getX(i), 0, this.positions.getZ(i)).applyMatrix4(this.car.group.matrixWorld)
    const sample = this.shadowGround(this.shadowPoint.x, this.shadowPoint.z)
    const height = Number.isFinite(sample) ? sample : surface
    this.positions.setY(i, (height - this.shadowPoint.y + 0.012) / (Math.max(0.25, this.car.group.up.y) * this.scale))
  }
  this.positions.needsUpdate = true
  this.geometry.computeBoundingSphere()
}

export function setExhaustHeat(this: DrivingCarSession, level: number) {
  this.car.parts.exhausts.material.emissive.setRGB(1, 0.22, 0.04).multiplyScalar(this.car.parts.exhausts.visible ? 1.6 * level : 0)
}
