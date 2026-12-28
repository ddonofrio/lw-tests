import * as THREE from 'three'
import { skinnedAssembly, type Loft, type Piece, type Point } from './loft.ts'
import type { Pose } from './pose.ts'

// Everything that makes one character. Metres, Y up, facing +Z, with the character's left along +X.
export type Figure = {
  name: string
  height: number // in metres. The tables are drawn for `drawnHeight` and scaled to this
  drawnHeight: number
  detail: number // 1 draws the rings as they are, 2 rounds them with twice as many
  tone: number // multiplies every colour, to fit the light of the scene
  palette: Record<string, number>
  joints: Record<string, { parent?: string; at: Point }>
  scales?: Record<string, number> // joints drawn larger or smaller, with everything they carry
  lofts: readonly Loft[]
  pieces: readonly Piece[]
  faces: Record<string, readonly string[]> // the joints that show for each expression. All others of these joints hide
  soles: readonly { joint: string; at: Point }[] // the points that can touch the ground
  pelvis?: string // the joint a pose moves with `sway`
  legs?: readonly { thigh: string; shin: string; foot: string }[] // straight down in the bind pose. They keep their feet in place
  tail?: readonly string[] // joints of the hair that swings, from the root to the tip
  tailTip?: Point
}

const degrees = Math.PI / 180
const hidden = 1e-4

export function buildFigure(...args: ConstructorParameters<typeof BuildFigureSession>) {
  return new BuildFigureSession(...args).api()
}

class BuildFigureSession {
  figure
  names
  geometry
  group
  body
  bones
  mesh
  switches
  sole = new THREE.Vector3()
  pelvis
  pelvisHome
  legs
  reach = new THREE.Vector3()
  bent = new THREE.Vector3()
  up
  across
  swing = new THREE.Quaternion()
  twist = new THREE.Quaternion()
  frame = new THREE.Quaternion()
  knee = new THREE.Quaternion()
  constructor(figure: Figure) {
    this.figure = figure

    this.names = Object.keys(figure.joints)
    const { geometry, group, body, bones, mesh } = assembleFigure(figure, this.names)
    this.geometry = geometry
    this.group = group
    this.body = body
    this.bones = bones
    this.mesh = mesh

    this.switches = new Set(Object.values(figure.faces).flat())

    this.pelvis = figure.pelvis ? this.bones[figure.pelvis] : undefined
    this.pelvisHome = this.pelvis?.position.clone()
    this.legs = makeLegs(figure, this.bones)

    this.up = new THREE.Vector3(0, 1, 0)
    this.across = new THREE.Vector3(1, 0, 0)

    this.setFace(Object.keys(figure.faces)[0])
  }

  // The legs of the pose say where the feet stand, with the pelvis level. Then the pelvis moves and turns,
  // and each leg bends to keep its foot there. Without this the body would hang from a fixed pelvis.
  plant = (pose: Pose) => {
    if (!this.pelvis || !this.pelvisHome) return
    const turned = this.pelvis.quaternion.clone()
    this.pelvis.quaternion.identity()
    this.pelvis.position.copy(this.pelvisHome)
    this.group.updateMatrixWorld(true)
    for (const leg of this.legs) {
      const [x, y, z] = pose.steps?.[leg.name] ?? [0, 0, 0]
      this.body.worldToLocal(leg.foot.getWorldPosition(leg.ankle)).add(this.reach.set(x, y, z))
      leg.foot.getWorldQuaternion(leg.flat)
      const footing = pose.feet?.[leg.name]
      leg.ground = footing ? footing.at[1] + (footing.lift ?? 0) : 0
      if (footing) {
        this.twist.setFromAxisAngle(this.up, footing.yaw * degrees)
        leg.ankle.applyQuaternion(this.twist).add(this.reach.set(footing.at[0], leg.ground, footing.at[2]))
        leg.flat.premultiply(this.twist)
      }
    }
    const [x, y, z] = pose.sway ?? [0, 0, 0]
    this.pelvis.quaternion.copy(turned)
    this.pelvis.position.set(this.pelvisHome.x + x, this.pelvisHome.y + y, this.pelvisHome.z + z)
    this.group.updateMatrixWorld(true)
    this.pelvis.getWorldQuaternion(this.frame)
    for (const leg of this.legs) {
      this.pelvis.worldToLocal(this.body.localToWorld(this.reach.copy(leg.ankle))).sub(leg.thigh.position)
      const { upper, lower } = leg
      const far = THREE.MathUtils.clamp(this.reach.length(), Math.abs(upper - lower) + 1e-4, upper + lower - 1e-4)
      const flex = Math.PI - Math.acos(THREE.MathUtils.clamp((upper * upper + lower * lower - far * far) / (2 * upper * lower), -1, 1))
      // Where the ankle is from the hip with the thigh straight down and the knee bent.
      this.twist.setFromAxisAngle(this.up, (pose.turns[leg.twist]?.[1] ?? 0) * degrees)
      this.bent
        .set(0, -upper - lower * Math.cos(flex), -lower * Math.sin(flex))
        .applyQuaternion(this.twist)
        .normalize()
      leg.thigh.quaternion.copy(this.swing.setFromUnitVectors(this.bent, this.reach.normalize())).multiply(this.twist)
      leg.shin.quaternion.copy(this.knee.setFromAxisAngle(this.across, flex))
      // The sole stays as flat as the pose left it.
      leg.foot.quaternion.copy(this.frame).multiply(leg.thigh.quaternion).multiply(this.knee).invert().multiply(leg.flat)
    }
  }

  setFace = (name: string) => {
    for (const joint of this.switches) this.bones[joint].scale.setScalar(this.figure.faces[name].includes(joint) ? 1 : hidden)
  }

  // Applies a pose and stands the figure on its lowest foot, `lift` metres above the ground.
  setPose = (pose: Pose) => {
    applyPose(this.figure, this.names, this.body, this.bones, this.plant, pose)
    this.group.updateMatrixWorld(true)
    let lowest = Infinity
    for (const { joint, at } of this.figure.soles) {
      const from = this.figure.joints[joint].at
      this.bones[joint].localToWorld(this.sole.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]))
      // Each foot stands on its own ground, which matters on a kerb.
      const ground = this.legs.find(leg => leg.name === joint)?.ground ?? 0
      lowest = Math.min(lowest, this.group.worldToLocal(this.sole).y - ground * this.body.scale.y)
    }
    this.body.position.y = (pose.lift ?? 0) * this.body.scale.y - lowest
    this.group.updateMatrixWorld(true)
  }

  api() {
    const owner = this
    return figureControls(owner.figure, owner.geometry, owner.group, owner.bones, owner.mesh, owner.setFace, owner.setPose)
  }
}

function applyPose(
  figure: Figure,
  names: string[],
  body: THREE.Group<THREE.Object3DEventMap>,
  bones: Record<string, THREE.Bone<THREE.Object3DEventMap>>,
  plant: (pose: Pose) => void,
  pose: Pose,
) {
  for (const name of names) {
    if (figure.tail?.includes(name)) continue
    const [x, y, z] = pose.turns[name] ?? [0, 0, 0]
    bones[name].rotation.set(x * degrees, y * degrees, z * degrees)
  }
  body.position.y = 0
  plant(pose)
}

function figureControls(
  figure: Figure,
  geometry: THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>,
  group: THREE.Group<THREE.Object3DEventMap>,
  bones: Record<string, THREE.Bone<THREE.Object3DEventMap>>,
  mesh: THREE.SkinnedMesh<
    THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>,
    THREE.MeshStandardMaterial,
    THREE.Object3DEventMap
  >,
  setFace: (name: string) => void,
  setPose: (pose: Pose) => void,
) {
  return {
    group,
    mesh,
    bones,
    setFace,
    setPose,
    scale: figure.height / figure.drawnHeight,
    triangles: geometry.attributes.position.count / 3,
    dispose() {
      group.removeFromParent()
      geometry.dispose()
      mesh.material.dispose()
      mesh.skeleton.dispose()
    },
  }
}

function makeLegs(figure: Figure, bones: Record<string, THREE.Bone<THREE.Object3DEventMap>>) {
  const legs = (figure.legs ?? []).map(({ thigh, shin, foot }) => ({
    thigh: bones[thigh],
    shin: bones[shin],
    foot: bones[foot],
    name: foot,
    twist: thigh,
    upper: bones[shin].position.length(),
    lower: bones[foot].position.length(),
    ankle: new THREE.Vector3(),
    flat: new THREE.Quaternion(),
    ground: 0,
  }))
  return legs
}

function assembleFigure(figure: Figure, names: string[]) {
  const tints = new Map(Object.entries(figure.palette).map(([name, hex]) => [name, new THREE.Color(hex).multiplyScalar(figure.tone)]))
  const assembly = skinnedAssembly(
    names,
    name => {
      const tint = tints.get(name)
      if (!tint) throw new Error(`${figure.name} has no colour called ${name}.`)
      return tint
    },
    figure.detail,
  )
  figure.lofts.forEach(assembly.loft)
  figure.pieces.forEach(assembly.piece)
  const geometry = assembly.finish()

  const group = new THREE.Group()
  group.name = figure.name
  const body = new THREE.Group()
  body.scale.setScalar(figure.height / figure.drawnHeight)
  group.add(body)
  const bones: Record<string, THREE.Bone> = {}
  for (const name of names) {
    const { parent, at } = figure.joints[name]
    const bone = (bones[name] = new THREE.Bone())
    bone.name = name
    bone.rotation.order = 'ZXY'
    bone.position.set(...at)
    if (parent) {
      const from = figure.joints[parent].at
      bone.position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2])
      bones[parent].add(bone)
    } else body.add(bone)
  }
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }))
  mesh.name = `${figure.name} body`
  // The pose moves the figure out of its bind bounds.
  mesh.frustumCulled = false
  body.add(mesh)
  body.updateMatrixWorld(true)
  mesh.bind(new THREE.Skeleton(names.map(name => bones[name])))

  for (const [name, scale] of Object.entries(figure.scales ?? {})) bones[name].scale.setScalar(scale)
  return { geometry, group, body, bones, mesh }
}

export type BuiltFigure = ReturnType<typeof buildFigure>
