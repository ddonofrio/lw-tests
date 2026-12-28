import * as T from 'three'
import { artwork, disposeSet } from './sets.ts'
import { ease, v, up, type Actor } from './cast.ts'

export function shoot(camera: T.PerspectiveCamera, eye: T.Vector3, aim: T.Vector3, fov: number, near = 0.09) {
  camera.position.copy(eye)
  camera.lookAt(aim)
  if (camera.fov === fov && camera.near === near) return
  camera.near = near
  camera.fov = fov
  camera.updateProjectionMatrix()
}

function money() {
  const paper = artwork(512, 256, c => {
    const wash = c.createLinearGradient(0, 0, 500, 190)
    wash.addColorStop(0, '#e1f3eb')
    wash.addColorStop(0.52, '#77c5e1')
    wash.addColorStop(1, '#2576b3')
    c.fillStyle = wash
    c.fillRect(0, 0, 512, 256)
    c.strokeStyle = '#286391'
    for (let i = 0; i < 60; i++) {
      c.beginPath()
      c.ellipse(319, 136, 68 + i, 107 - i, i * 0.031, 0, Math.PI * 2)
      c.stroke()
    }
    c.fillStyle = '#153977'
    c.font = 'bold 142px Georgia'
    c.fillText('20', 47, 154)
    c.font = 'bold 31px sans-serif'
    c.fillText('EURO', 68, 201)
    c.fillStyle = '#fff7c0'
    c.font = 'bold 74px Georgia'
    c.fillText('€', 294, 153)
    c.fillText('20', 384, 210)
  })
  return new T.Mesh(new T.PlaneGeometry(0.206, 0.103), new T.MeshBasicMaterial({ map: paper, side: T.DoubleSide }))
}

function keyring() {
  const keys = new T.Group()
  function metal(shape: T.BufferGeometry, x: number, y: number, z: number, color = 0xefe3b6) {
    const part = new T.Mesh(shape, new T.MeshStandardMaterial({ color, roughness: 0.36, metalness: 0.2 }))
    part.position.set(x, y, z)
    keys.add(part)
    return part
  }
  metal(new T.TorusGeometry(0.041, 0.005, 8, 24), 0, 0, 0)
  metal(new T.BoxGeometry(0.061, 0.083, 0.016), 0.029, -0.075, 0, 0xb02418).rotation.z = 0.22
  metal(new T.BoxGeometry(0.046, 0.044, 0.014), -0.026, -0.05, 0.014, 0x151920)
  metal(new T.BoxGeometry(0.015, 0.083, 0.009), -0.026, -0.109, 0.014)
  for (let i = 0; i < 3; i++) metal(new T.BoxGeometry(0.019, 0.009, 0.009), -0.031, -0.112 - i * 0.015, 0.014)
  return keys
}

function envelope() {
  const packet = new T.Group()
  packet.name = 'loan'
  const stack = new T.Mesh(new T.BoxGeometry(0.215, 0.109, 0.043), new T.MeshStandardMaterial({ color: 0xb9cdb5 }))
  const band = new T.Mesh(new T.BoxGeometry(0.046, 0.114, 0.048), new T.MeshStandardMaterial({ color: 0xf4dd9e }))
  const bill = money()
  bill.position.z = 0.022
  packet.add(stack, bill, band)
  return packet
}

function pool() {
  const outline = new T.Shape()
  for (let i = 0; i <= 64; i++) {
    const angle = (Math.PI * i) / 32
    const radius = 0.46 + 0.021 * Math.sin(angle * 5) + 0.04 * Math.sin(angle * 3) + 0.017 * Math.cos(angle * 11)
    const x = radius * Math.cos(angle),
      y = radius * Math.sin(angle) * 0.74
    if (i === 0) outline.moveTo(x, y)
    else outline.lineTo(x, y)
  }
  const mesh = new T.Mesh(
    new T.ShapeGeometry(outline),
    new T.MeshStandardMaterial({ color: 0x650916, roughness: 0.31, side: T.DoubleSide }),
  )
  mesh.rotation.x = -Math.PI / 2
  return mesh
}

export function props() {
  const cash = money(),
    keys = keyring(),
    loan = envelope(),
    blood = pool(),
    stain = pool()
  loan.visible = blood.visible = false
  return {
    cash,
    keys,
    loan,
    blood,
    stain,
    dispose() {
      disposeSet(cash)
      disposeSet(keys)
      disposeSet(loan)
      disposeSet(blood)
      disposeSet(stain)
    },
  }
}

// A shared target keeps the wrists and the object together when the camera cuts in.
export function exchange(camera: T.PerspectiveCamera, prop: T.Object3D, giver: Actor, receiver: Actor, t: number) {
  const a = giver.group.position,
    b = receiver.group.position
  const direction = b.clone().sub(a).setY(0).normalize()
  const normal = direction.clone().cross(up)
  const centre = a.clone().lerp(b, 0.5).addScaledVector(normal, 0.17)
  centre.y += 0.21
  const offer = ease(t, 0, 0.4),
    take = ease(t, 0.59, 1)
  const object = centre.clone().addScaledVector(direction, 0.39 * (offer + take - 1))
  object.y -= 0.26 * (1 - offer + take)
  prop.visible = t > 0.035 && t < 0.97
  prop.position.copy(object)
  const paper = prop instanceof T.Mesh || prop.name === 'loan'
  if (paper) prop.position.y += 0.036
  prop.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(direction, up, normal))
  prop.rotateX(-0.32)
  prop.rotateZ(0.08 * (offer - take))
  const reach = paper ? 0.243 : 0.19
  grip(giver, 'R', object, direction, reach, 1 - ease(t, 0.54, 0.79))
  grip(receiver, 'L', object, direction, -reach, ease(t, 0.19, 0.47))
  shoot(
    camera,
    centre
      .clone()
      .addScaledVector(normal, 0.78)
      .add(v(0, 0.29, 0)),
    centre,
    31,
    0.025,
  )
}

function grip(person: Actor, side: 'R' | 'L', object: T.Vector3, direction: T.Vector3, sign: number, weight: number) {
  const { rig } = person.body
  const target = object.clone().addScaledVector(direction, -sign)
  const pole = direction
    .clone()
    .cross(up)
    .add(v(0, -2, 0))
  rig.reach(side === 'R' ? 'armR' : 'armL', target, pole, weight)
  const attitude = new T.Quaternion().setFromUnitVectors(v(0, -1, 0), direction.clone().multiplyScalar(Math.sign(sign)))
  rig.face('hand' + side, attitude, weight)
}
