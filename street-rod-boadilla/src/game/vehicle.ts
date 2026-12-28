import * as THREE from 'three'
import { type SootArea, createRallyCar, type Scratch, type Graze } from '../rally-car.ts'
import { type Ground, turnOf, placeCar, type capturePose } from './vehicle-pose.ts'
import { pieceIndex, type Piece } from '../car-parts.ts'
import { castShadow, updateShadow, setExhaustHeat } from './vehicle-shadows.ts'
import { foldedReach, foldedDrop } from './dynamics.ts'
import type { Crush } from '../car-bodywork.ts'
import type { Drive } from './course.ts'
import type { TrackPoint } from '../track.ts'
import type { Panel } from './loose-parts.ts'
import { looseRegistrationMaterial } from '../car-registration.ts'
import { angleBetween } from './chase.ts'

export function createDrivingCar(...args: ConstructorParameters<typeof DrivingCarSession>) {
  return new DrivingCarSession(...args).api()
}

export class DrivingCarSession {
  ground
  shadowGround
  car
  tyreRadius
  scale
  hanger
  visual = new THREE.Vector3()
  simulated = new THREE.Vector3()
  geometry
  positions
  shadow
  shadowPoint = new THREE.Vector3()
  now = new THREE.Quaternion()
  across = new THREE.Vector3()
  outline
  inverse
  along = new THREE.Vector3()
  upward = new THREE.Vector3()
  departureSpin = 0
  warped = false
  order
  homes
  tracks
  soot: SootArea = 'none'
  roof
  tail = 0
  shell
  bumper
  nose = new THREE.Vector3()
  worldNose = new THREE.Vector3()
  noseTurn = new THREE.Quaternion()
  noseVersion = -1
  swung
  whole = new THREE.Vector3()
  constructor(ground: Ground, shadowGround: Ground, car = createRallyCar(true)) {
    this.ground = ground
    this.shadowGround = shadowGround
    this.car = car

    this.tyreRadius = car.wheels[0].pivot.position.y
    this.scale = car.group.scale.x
    this.hanger = car.parts.exhausts.position.clone()

    this.geometry = new THREE.PlaneGeometry(2.35, 4.55, 6, 8).rotateX(-Math.PI / 2)
    this.positions = this.geometry.attributes.position
    const colors = new THREE.BufferAttribute(new Float32Array(this.positions.count * 4), 4)
    for (let i = 0; i < this.positions.count; i++) {
      const edge = Math.max(Math.abs(this.positions.getX(i)) / 1.175, Math.abs(this.positions.getZ(i)) / 2.275)
      colors.setXYZW(i, 0, 0, 0, Math.min(0.51, (1 - edge) * 1.6))
    }
    this.geometry.setAttribute('color', colors)
    this.shadow = new THREE.Mesh(this.geometry, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }))
    car.group.add(this.shadow)

    this.outline = Float32Array.from(this.positions.array)
    this.inverse = new THREE.Matrix4()

    // Where every part belongs. Failures can blow some of them off.
    this.order = [...car.group.children]
    this.homes = Object.values(car.parts).map(part => ({
      part,
      position: part.position.clone(),
      rotation: part.rotation.clone(),
      scale: part.scale.clone(),
    }))

    this.tracks = car.wheels.map(({ pivot }) => pivot.position.x)

    // Repainting takes a pass over every vertex, so do it only on a change.
    // Soot at both ends adds up. Only 'none' cleans it.

    // Put the engine that comes back on the roof, askew.
    this.roof = [0.12, 1.62, 0.35] as const

    // The pipes go in with the tail.

    // The parts that a blow tears off. The mesh of the car hides, and a copy of it flies away.
    this.shell = this.order[0] as THREE.Mesh
    this.bumper = car.ranges[pieceIndex.frontBumper]

    this.swung = new THREE.Matrix4()
  }
  castShadow = castShadow.bind(this)

  updateShadow = updateShadow.bind(this)

  setExhaustHeat = setExhaustHeat.bind(this)

  // Fold the front wheels outward, from 0 upright to 1 lying out at 70 degrees.
  splay = (amount: number) => {
    this.car.wheels.forEach(({ pivot }, i) => {
      if (pivot.position.z > 0) return
      const side = Math.sign(this.tracks[i])
      pivot.rotation.z = amount && side * 1.22 * amount
      pivot.position.x = this.tracks[i] + side * foldedReach * amount
    })
  }

  // Hand over a part that is about to fly off, or nothing if the car has already lost it.
  detach = (part: 'bonnet' | 'engine' | 'rearBumper' | 'exhausts') => {
    const mesh = this.car.parts[part]
    if (mesh.parent !== this.car.group || (!mesh.visible && part !== 'engine')) return
    if (part === 'exhausts') this.car.silencer.visible = true
    else if (part !== 'rearBumper') this.car.parts.engine.visible = true
    return mesh
  }

  // Radians that the pipes hang down from their front hanger. At .43 the tips almost touch the road.
  // An exhaust that has left the car keeps its own turn.
  setExhaustDrop = (angle: number) => {
    if (this.car.parts.exhausts.parent === this.car.group) this.car.parts.exhausts.rotation.x = angle
  }

  setSoot = (added: SootArea) => {
    const area = added === 'none' || this.soot === 'none' || added === this.soot ? added : 'all'
    if (area === this.soot) return
    this.soot = area
    this.car.setSoot(area)
  }

  // Scratches outlast a repair of the engine. Only polish() takes them off.
  scratch = (mark: Scratch | Graze) => {
    // A bumper lying on the road is no longer part of the car.
    const attached = (mesh: THREE.Object3D) => mesh.parent === this.car.group
    return 'wayX' in mark ? this.car.graze(mark, attached) : this.car.scratch(mark, attached)
  }

  carryEngine = (mesh: THREE.Mesh) => {
    this.car.group.add(mesh)
    mesh.scale.copy(this.homes.find(home => home.part === this.car.parts.engine)!.scale)
    mesh.rotation.set(0.12, 0.5, 1.45)
    mesh.geometry.computeBoundingBox()
    const centre = mesh.geometry.boundingBox!.getCenter(new THREE.Vector3()).applyEuler(mesh.rotation)
    mesh.position.fromArray(this.roof).sub(centre)
  }

  crush = (crushed: Crush) => {
    this.car.crush(crushed)
    this.tail = crushed.tailCrush
    this.tuckPipes()
  }

  tuckPipes = () => {
    if (this.car.parts.exhausts.parent === this.car.group) this.car.parts.exhausts.position.z = this.hanger.z - 0.85 * this.tail
  }

  beat = () => {
    this.car.beat()
    this.tail = 0
    this.tuckPipes()
  }

  noseAt = (drive: Drive): TrackPoint => {
    const position = this.shell.geometry.attributes.position as THREE.BufferAttribute
    if (this.noseVersion !== position.version) {
      // Take the centre of the frontmost face from the same vertices that the car draws.
      let front = Infinity,
        bottom = Infinity,
        top = -Infinity
      for (let i = this.bumper.start; i < this.bumper.start + this.bumper.count; i++) front = Math.min(front, position.getZ(i))
      for (let i = this.bumper.start; i < this.bumper.start + this.bumper.count; i++) {
        if (position.getZ(i) > front + 0.001) continue
        bottom = Math.min(bottom, position.getY(i))
        top = Math.max(top, position.getY(i))
      }
      this.nose.set(0, (bottom + top) / 2, front)
      this.noseVersion = position.version
    }
    this.worldNose.copy(this.nose).multiply(this.car.group.scale).applyQuaternion(turnOf(drive, this.noseTurn))
    return [drive.point[0] + this.worldNose.x, drive.point[1] + this.worldNose.z]
  }

  copyPiece = (name: Piece | Panel) => {
    if (name in this.car.parts) {
      const part = this.car.parts[name as Panel]
      if (name === 'exhausts') this.car.silencer.visible = true
      const copy = part.clone()
      this.car.silencer.visible = false
      part.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale)
      return copy
    }
    const { start, count } = this.car.ranges[pieceIndex[name as Piece]],
      geometry = new THREE.BufferGeometry()
    const attributes = name === 'plate' ? ['position', 'normal', 'color', 'tag'] : ['position', 'normal', 'color']
    for (const attribute of attributes) {
      geometry.setAttribute(
        attribute,
        new THREE.BufferAttribute(
          (this.shell.geometry.attributes[attribute].array as Float32Array).slice(3 * start, 3 * (start + count)),
          3,
        ),
      )
    }
    const paint = this.car.parts.bonnet.material
    const copy = new THREE.Mesh(geometry, name === 'plate' ? looseRegistrationMaterial(this.car.group, paint) : paint)
    copy.userData.own = true
    return copy
  }

  // A wheel that has come off, on its own.
  copyWheel = (index: number) => {
    const copy = new THREE.Mesh(this.car.wheels[index].axle.geometry, this.car.wheels[index].axle.material)
    this.car.wheels[index].axle.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale)
    copy.scale.setScalar(this.scale)
    return copy
  }

  // Bent wheels lean, and wobble as they turn.
  limp = ({ harm: { limbs }, wheels, speed }: Drive) => {
    this.car.wheels.forEach(({ pivot }, i) => {
      const { bent, lost } = limbs[i],
        front = pivot.position.z < 0
      const wobble = bent ? 0.06 * Math.sin(wheels[i].spin) * Math.min(1, speed / 3) : 0
      // Leaning to the right is a negative turn about the axis that points back.
      // A wheel that has folded out lies beside its arch.
      const out = lost ? 0 : Math.max(0, (Math.abs(bent) - 0.5) / 0.62)
      if (out || pivot.userData.out) pivot.position.x = this.tracks[i] + Math.sign(this.tracks[i]) * foldedReach * out
      pivot.userData.out = out
      pivot.rotation.z = (front ? pivot.rotation.z : 0) - (lost ? 0 : bent + wobble)
      pivot.rotation.y = (front ? pivot.rotation.y : 0) - (lost ? 0 : 0.45 * bent - wobble)
    })
  }

  // A wheel that is bent, flat or gone shakes the body as it turns. -1 to 1, more or less.
  shakeOf = ({ harm: { limbs }, wheels, speed, flight }: Drive) => {
    if (flight.flying) return 0
    let shake = 0
    limbs.forEach(({ bent, flat, rim, lost }, i) => {
      const { spin } = wheels[i]
      if (lost || rim) shake += 0.5 * Math.sin(1.7 * spin)
      else if (bent || flat) shake += 0.6 * Math.sin(spin)
    })
    return shake * Math.min(1, speed / 20)
  }

  mendWheels = () => {
    this.car.wheels.forEach(({ pivot }, i) => {
      this.car.setWheel(i, 'whole')
      pivot.rotation.set(0, 0, 0)
    })
  }

  hang = (panel: Panel, pose: THREE.Matrix4 | undefined) => {
    const part = this.car.parts[panel],
      { position, rotation } = this.homes.find(home => home.part === part)!
    if (part.parent !== this.car.group) return
    part.position.copy(position)
    part.rotation.copy(rotation)
    if (pose) {
      part.updateMatrix()
      this.swung.multiplyMatrices(pose, part.matrix).decompose(part.position, part.quaternion, this.whole)
    }
    if (panel === 'bonnet') this.car.parts.engine.visible = pose !== undefined
    if (panel === 'exhausts') part.position.z -= 0.85 * this.tail
  }

  hide = (panel: Panel, hidden: boolean) => {
    this.car.parts[panel].visible = !hidden
    if (panel === 'bonnet') this.car.parts.engine.visible = hidden
  }

  // Undo everything a failed engine did to the car.
  restore = () => {
    if (this.homes.some(({ part }) => part.parent !== this.car.group)) for (const child of this.order) this.car.group.add(child)
    for (const { part, position, rotation, scale } of this.homes) {
      part.position.copy(position)
      part.rotation.copy(rotation)
      part.scale.copy(scale)
    }
    this.car.silencer.visible = false
    this.setExhaustHeat(0)
    this.car.setBonnet(0)
    this.setExhaustDrop(0)
    this.splay(0)
    this.setSoot('none')
    this.tuckPipes()
  }

  onTakeOver = (parked: THREE.Group) => {
    this.restore()
    this.car.group.position.copy(parked.position)
    this.car.group.quaternion.copy(parked.quaternion)
    this.car.group.up.copy(parked.up)
    const parkedWheels = parked.children.filter(child => child instanceof THREE.Group)
    this.car.wheels.forEach(({ pivot, axle }, i) => {
      pivot.position.y = parkedWheels[i].position.y
      axle.rotation.x = 0
    })
    this.car.setSteering(0)
    this.car.group.updateMatrixWorld(true)
    this.updateShadow()
  }

  onMove = (point: TrackPoint, forward: TrackPoint, travel: number, steering: number) => {
    placeCar(this.car, this.tyreRadius, this.ground, point, forward)
    this.car.setSteering(steering)
    this.car.roll(travel)
    this.departureSpin = this.car.wheels[0].axle.rotation.x
    this.updateShadow()
  }

  onRender = (previous: ReturnType<typeof capturePose>, drive: Drive, fraction: number, reducedMotion = false) => {
    const blend = (from: number, to: number) => THREE.MathUtils.lerp(from, to, fraction)
    const heading = previous.heading + angleBetween(previous.heading, drive.heading) * fraction
    const { group, wheels } = this.car
    group.position.set(blend(previous.x, drive.point[0]), blend(previous.bodyY, drive.bodyY), blend(previous.z, drive.point[1]))
    const rock = reducedMotion
      ? 0
      : 0.012 * blend(previous.shudder ?? 0, drive.shudder ?? 0) + (drive.harm?.lame ? 0.008 * this.shakeOf(drive) : 0)
    const aloft = previous.flying || drive.flight?.flying
    if (aloft) group.quaternion.slerpQuaternions(previous.turn, turnOf(drive, this.now), fraction)
    else group.rotation.set(blend(previous.pitch, drive.pitch) + rock, -Math.PI / 2 - heading, blend(previous.roll, drive.roll), 'YXZ')
    group.up.set(0, 1, 0).applyQuaternion(group.quaternion)
    this.car.setSteering(blend(previous.steering, drive.steering))
    this.splay(blend(previous.frontDrop ?? 0, drive.frontDrop ?? 0) / foldedDrop)
    if (drive.harm?.lame) this.limp(drive)
    wheels.forEach(({ pivot, axle }, i) => {
      const from = previous.wheels[i],
        to = drive.wheels[i]
      // The extra engine vibration moves only the sprung body.
      pivot.position.y = this.tyreRadius + blend(from.offset, to.offset) / this.scale + rock * pivot.position.z
      // The visible wheel can be on a different part of a slope than the suspension probe.
      // Move only the mesh, preserving the suspension travel and wheel slip in the simulation.
      if (this.scale !== 1 && !aloft && to.contact && group.up.y > 0.5) {
        this.simulated.set(pivot.position.x, 0, pivot.position.z).applyQuaternion(group.quaternion)
        this.visual.copy(this.simulated).multiplyScalar(this.scale).add(group.position)
        this.simulated.add(group.position)
        const delta =
          this.ground(this.visual.x, this.visual.z) - this.ground(this.simulated.x, this.simulated.z) - (this.visual.y - this.simulated.y)
        if (Number.isFinite(delta)) pivot.position.y += THREE.MathUtils.clamp(delta, -0.14, 0.14) / (this.scale * group.up.y)
      }
      axle.rotation.x = this.departureSpin + blend(from.spin, to.spin) / this.scale
    })
    group.updateMatrixWorld(true)
    if (aloft) this.castShadow()
    else this.updateShadow()
    return heading
  }

  onAnchor = (point: readonly [number, number, number], target: THREE.Vector3) => {
    return this.car.group.localToWorld(target.fromArray(point))
  }

  // World position of a tailpipe outlet and the unit vector pointing out of it.
  onTailpipe = (index: number, position: THREE.Vector3, backward: THREE.Vector3) => {
    const { exhausts } = this.car.parts
    const [x, y, z] = this.car.outlets[index]
    if (exhausts.parent !== this.car.group || !exhausts.visible) {
      // Without the exhaust, the engine breathes out under the middle of the car.
      this.car.group.localToWorld(position.set(0.4 * x, y + 0.03, z - 0.9))
      backward.set(0, 0, 1).transformDirection(this.car.group.matrixWorld)
      return
    }
    exhausts.localToWorld(position.set(x, y, z).sub(this.hanger))
    backward.set(0, 0, 1).transformDirection(exhausts.matrixWorld)
  }

  onDispose = () => {
    this.restore()
    this.car.group.removeFromParent()
    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    this.car.group.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return
      geometries.add(object.geometry)
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material)
    })
    for (const shape of geometries) shape.dispose()
    for (const material of materials) material.dispose()
  }

  api() {
    const owner = this
    return {
      group: owner.car.group,
      noseAt: owner.noseAt,
      detach: owner.detach,
      setExhaustHeat: owner.setExhaustHeat,
      setExhaustDrop: owner.setExhaustDrop,
      setSoot: owner.setSoot,
      scratch: owner.scratch,
      char: owner.car.char,
      polish: owner.car.polish,
      skin: owner.car.skin!,
      pieceOf: (name: Piece) => pieceIndex[name],
      copyPiece: owner.copyPiece,
      copyWheel: owner.copyWheel,
      setWheel: owner.car.setWheel,
      mendWheels: owner.mendWheels,
      hang: owner.hang,
      hide: owner.hide,
      dent: owner.car.dent,
      crush: owner.crush,
      beat: owner.beat,
      restore: owner.restore,
      carryEngine: owner.carryEngine,
      setBonnet: owner.car.setBonnet,
      takeOver: this.onTakeOver,
      move: this.onMove,
      render: this.onRender,
      anchor: this.onAnchor,
      outlets: owner.car.outlets.map(() => new THREE.Vector3()),
      tailpipe: this.onTailpipe,
      dispose: this.onDispose,
    }
  }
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

export { capturePose, placeCar } from './vehicle-pose.ts'
