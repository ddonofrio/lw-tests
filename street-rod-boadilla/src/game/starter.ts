import * as THREE from 'three'
import {
  type FootName,
  type Stand,
  type Moment,
  type Act,
  across,
  turned,
  wave,
  waitMoment,
  farAway,
  greetMoment,
  ease,
  walked,
  startMoment,
  dropped,
  type createStarter,
} from './starter-steps.ts'
import type { Course } from './course.ts'
import { buildFigure } from '../characters/figure.ts'
import { pamela, jacket } from '../characters/pamela.ts'
import { createFootShadow } from '../characters/foot-shadow.ts'
import { createGarment, sized } from '../characters/cloth.ts'
import { pathAt, hang, swingTail, stand, walkIn, turnFeet, poseStarter, poseBones, walkPath, addDepthPass } from './starter-pose.ts'
import { angleBetween } from './chase.ts'
import { type Footing, blend } from '../characters/pose.ts'

export class StarterSession {
  ground
  dx
  dz
  x
  z
  y
  home
  figure
  shadow
  size
  flag
  person
  bones
  group
  solid
  path!: number[][]
  along!: (t: number, i: 0 | 1) => number
  lengths!: number[]
  walkLength!: number
  strides!: number
  time = 0
  yaw!: number
  lookYaw = 0
  lookPitch = 0
  px!: number
  pz!: number
  py!: number
  fade = 1
  lead = 0
  feet!: Record<FootName, Stand>
  names!: readonly ['footL', 'footR']
  step!: { foot: FootName; from: number; turn: number; age: number } | undefined
  stepped: FootName = 'footR'
  inAir = false
  walking!: FootName | undefined
  last!: Moment
  from!: Moment
  mixing = 1
  act: Act['name'] = 'away'
  hand = new THREE.Vector3()
  grip = new THREE.Vector3()
  palm = new THREE.Quaternion()
  breeze = new THREE.Vector3()
  head = new THREE.Vector3()
  before = new THREE.Vector3()
  motion = new THREE.Vector3()
  turn = new THREE.Quaternion()
  swing!: { x: number; z: number; vx: number; vz: number }
  fresh = true
  constructor(course: Course, ground: (x: number, z: number) => number) {
    const owner = this
    this.ground = ground

    const {
      point: [startX, startZ],
      direction: [dx, dz],
    } = course.start
    this.dx = dx
    this.dz = dz
    this.x = startX - this.dz * across
    this.z = startZ + this.dx * across
    this.y = ground(this.x, this.z)
    this.home = Math.atan2(
      -this.dx * Math.cos(turned) - this.dz * Math.sin(turned),
      -this.dz * Math.cos(turned) + this.dx * Math.sin(turned),
    )
    this.figure = buildFigure(pamela)
    this.shadow = createFootShadow()
    // The distances below were measured on her as she is drawn. They grow with her.
    this.size = this.figure.scale
    this.flag = createGarment(sized(jacket, this.size))
    this.shadow.scale.set(0.42 * this.size, 1, 0.34 * this.size)
    const { group: person, bones } = this.figure
    this.person = person
    this.bones = bones
    this.group = new THREE.Group()
    this.group.name = 'Starter'
    const veilOf = this.addDepthPass()
    this.group.add(this.person, this.flag.mesh, this.shadow)
    this.solid = [this.figure.mesh, this.flag.mesh].map(mesh => ({ mesh, veil: veilOf(mesh) }))
    this.walkPath(owner)
  }
  pathAt = pathAt.bind(this)

  hang = hang.bind(this)

  swingTail = swingTail.bind(this)

  stand = stand.bind(this)

  walkIn = walkIn.bind(this)

  turnFeet = turnFeet.bind(this)

  setFade = (amount: number) => {
    for (const { mesh, veil } of this.solid) {
      const material = mesh.material as THREE.MeshStandardMaterial,
        see = amount < 1
      if (material.transparent !== see) {
        material.transparent = see
        material.needsUpdate = true
        mesh.renderOrder = see ? 2 : 0
      }
      material.opacity = see ? amount : 1
      veil.visible = see && amount > 0
      mesh.visible = amount > 0
    }
  }

  show = ({ pose, face }: Moment, seconds: number, look?: THREE.Vector3) => {
    if (look) {
      const away = Math.hypot(look.x - this.px, look.z - this.pz)
      const side = THREE.MathUtils.clamp(angleBetween(this.yaw, Math.atan2(look.x - this.px, look.z - this.pz)), -1.1, 1.1)
      const down = THREE.MathUtils.clamp(-Math.atan2(look.y - this.py - 1.55 * this.size, Math.max(1, away)), -0.35, 0.3)
      this.lookYaw = THREE.MathUtils.damp(this.lookYaw, side, 7, seconds)
      this.lookPitch = THREE.MathUtils.damp(this.lookPitch, down, 7, seconds)
    }
    const degrees = 180 / Math.PI,
      breath = wave(0.28, this.time),
      giggle = face === 'laugh' ? wave(5.5, this.time) : 0
    const blinking = (this.time + 1.2) % 3.7 < 0.11 || (this.time + 2.6) % 8.9 < 0.11
    this.figure.setFace(face === 'laugh' ? (blinking ? 'laughBlink' : 'laugh') : blinking ? 'blink' : 'smile')

    // Each foot keeps its place on the ground while the body moves and turns over it.
    const grounds = this.names.map(name => this.ground(this.feet[name].x, this.feet[name].z))
    const level = (grounds[0] + grounds[1]) / 2
    this.py = this.fresh ? level : THREE.MathUtils.damp(this.py, level, 14, seconds)
    const footing: Record<string, Footing> = {},
      steps: Record<string, readonly [number, number, number]> = {}
    const turns: Record<string, readonly [number, number, number]> = {}
    this.poseStarter(pose, face, degrees, breath, giggle, grounds, footing, steps, turns)
    // The shadow follows her weight.
    this.bones.hips.getWorldPosition(this.hand)
    this.shadow.position.set(this.hand.x, this.ground(this.hand.x, this.hand.z) + 0.02, this.hand.z)
    this.swingTail(seconds)
    this.hang(seconds)
    this.fresh = false
  }

  reset = () => {
    this.time = this.lookYaw = this.lookPitch = 0
    this.stand()
    this.fade = 1
    this.mixing = 1
    this.act = 'away'
    this.last = waitMoment(0)
    Object.assign(this.swing, { x: 0, z: 0, vx: 0, vz: 0 })
    this.fresh = true
    this.flag.reset()
    this.show(this.last, 1 / 60)
  }

  // `look` is what she keeps her eyes on, and `eye` is where the camera is.
  onUpdate = (next: Act, seconds: number, look: THREE.Vector3, eye: THREE.Vector3) => {
    this.group.visible = next.name === 'home' || (next.name !== 'away' && Math.hypot(eye.x - this.x, eye.z - this.z) < farAway)
    if (!this.group.visible) return
    this.time += seconds
    if (next.name !== this.act) {
      // She arrives walking, so there is nothing to blend from.
      this.mixing = this.act === 'away' ? 1 : 0
      if (this.act === 'away' || this.act === 'greet') {
        this.stand()
        this.fade = 1
      }
      if (next.name === 'greet') {
        this.fresh = true
        this.flag.reset()
      }
      this.act = next.name
      this.from = this.last
    }
    let target: Moment
    if (next.name === 'greet') {
      const walk = this.walkIn(next.progress),
        greeting = greetMoment(next.progress, this.time)
      const arrived = ease(walked - walked / this.strides, walked + 0.03, next.progress)
      target = { pose: blend(walk, greeting.pose, arrived), face: greeting.face }
      if (next.progress >= walked + 0.05) this.stand()
    } else {
      target = next.name === 'start' ? startMoment(next.time) : waitMoment(this.time)
      this.inAir = (target.pose.lift ?? 0) > 0.02
      // She turns after the car once it has gone.
      const watching = next.name === 'home' || (next.name === 'start' && next.time > dropped + 0.4)
      this.turnFeet(seconds, watching ? Math.atan2(look.x - this.x, look.z - this.z) : this.home)
    }
    this.mixing = Math.min(1, this.mixing + seconds / 0.35)
    this.last = this.mixing < 1 ? { pose: blend(this.from.pose, target.pose, ease(0, 1, this.mixing)), face: target.face } : target
    this.show(this.last, seconds, look)
  }

  approach = (path: typeof this.pathAt, steps: number, progress: number, seconds: number, look: THREE.Vector3) => {
    this.group.visible = true
    this.time += seconds
    const walking = this.walkIn(progress * walked, path, steps)
    this.fade = 1
    const share = ease(0, 0.08, progress) * (1 - ease(0.91, 1, progress))
    const idle = waitMoment(this.time)
    this.last = { pose: blend(idle.pose, walking, share), face: 'smile' }
    this.show(this.last, seconds, look)
  }

  // Freezes a moment at her place, for photographs.
  onFreeze = (moment: Moment, seconds = 0) => {
    this.group.visible = true
    this.stand()
    this.fade = 1
    this.show(moment, 1 / 60)
    for (let i = 0; i < seconds * 60; i++) this.hang(1 / 60)
  }

  onDispose = () => {
    this.group.removeFromParent()
    this.figure.dispose()
    this.flag.dispose()
    this.shadow.geometry.dispose()
    this.shadow.material.dispose()
    for (const { veil } of this.solid) (veil.material as THREE.Material).dispose()
  }

  api() {
    const owner = this
    return {
      group: owner.group,
      figure: owner.figure,
      home: owner.home,
      triangles: owner.figure.triangles + owner.flag.triangles,
      reset: owner.reset,
      // How solid she is, from 0 to 1, and the feet that are off the ground.
      get opacity() {
        return owner.fade
      },
      get lifted(): readonly FootName[] {
        return owner.inAir ? owner.names : owner.step ? [owner.step.foot] : owner.walking ? [owner.walking] : []
      },
      update: this.onUpdate,
      freeze: this.onFreeze,
      approach: this.approach,
      position: { x: owner.x, z: owner.z },
      dispose: this.onDispose,
    }
  }
  poseStarter = poseStarter.bind(this)

  poseBones = poseBones.bind(this)

  walkPath = walkPath.bind(this)

  addDepthPass = addDepthPass.bind(this)
}

export type Starter = ReturnType<typeof createStarter>

export { signalSeconds, startBeep, startMoment, type Act, createStarter } from './starter-steps.ts'
