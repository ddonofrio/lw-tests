import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { student, perform, v } from './cast.ts'

export function artwork(width: number, height: number, draw: (pen: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}
function plaque(text: string, paint: string, ink: string) {
  return artwork(1024, 128, c => {
    c.fillStyle = paint
    c.fillRect(0, 0, 1024, 128)
    c.strokeStyle = c.fillStyle = ink
    c.lineWidth = 3
    c.strokeRect(7, 7, 1010, 114)
    c.font = 'bold 86px Georgia'
    c.textAlign = 'center'
    c.fillText(text, 512, 91, 940)
  })
}
export function disposeSet(root: T.Object3D) {
  root.removeFromParent()
  root.traverse(node => {
    if (node instanceof T.Mesh) {
      node.material.map?.dispose()
      node.material.dispose()
      node.geometry.dispose()
    }
  })
  root.clear()
}

function scenery(root: T.Object3D) {
  const shapes: T.BufferGeometry[] = []
  const cube = new T.BoxGeometry()
  function block(x: number, y: number, z: number, w: number, h: number, d: number, paint: number, angle = 0) {
    const g = cube.clone().scale(w, h, d).rotateY(angle).translate(x, y, z)
    const colour = new T.Color(paint)
    const colors = new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3)
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, colour.r, colour.g, colour.b)
    shapes.push(g.setAttribute('color', colors))
  }
  function sign(x: number, y: number, z: number, w: number, h: number, map: T.Texture, angle = 0) {
    const mesh = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map }))
    mesh.position.set(x, y, z)
    mesh.rotation.y = angle
    root.add(mesh)
  }
  function build() {
    const shell = new T.Mesh(mergeGeometries(shapes), new T.MeshLambertMaterial({ vertexColors: true }))
    shell.receiveShadow = true
    root.add(shell)
    cube.dispose()
    shapes.forEach(shape => shape.dispose())
  }
  return { block, sign, build }
}

type SetBuilder = ReturnType<typeof scenery>
const brass = 0xd5a45d,
  wood = 0x875138,
  navy = 0x183a40,
  stone = 0xb9aa93

function door({ block }: SetBuilder, s: number, z: number) {
  block(s * 2.59, 1.42, z, 0.18, 2.84, 1.55, wood)
  block(s * 2.48, 2, z, 0.05, 0.97, 1, 0x597379)
  block(s * 2.46, 1.15, z + 0.52, 0.075, 0.22, 0.07, brass)
  block(s * 2.5, 2.87, z, 0.14, 0.12, 1.7, navy)
  for (const j of [-1, 1]) block(s * 2.5, 1.42, z + 0.8 * j, 0.14, 2.9, 0.09, navy)
}
function lockers({ block }: SetBuilder, s: number, z: number, i: number) {
  const paint = [0x347179, 0x3e7980, 0x2d6872, 0x407980][i % 4]
  block(s * 2.46, 1.17, z, 0.43, 2.16, 0.485, paint)
  block(s * 2.235, 1.2, z - 0.14, 0.035, 0.23, 0.055, 0xadada1)
  block(s * 2.235, 1.86, z, 0.02, 0.065, 0.126, 0xced0c1)
  for (let j = 0; j < 4; j++) block(s * 2.235, 1.7 - j * 0.042, z, 0.02, 0.019, 0.24, navy)
}
function board({ block }: SetBuilder, s: number, z: number) {
  block(s * 2.53, 1.73, z, 0.18, 1.52, 2.56, wood)
  block(s * 2.42, 1.73, z, 0.05, 1.4, 2.42, 0xba8350)
  for (let i = 0; i < 10; i++) {
    const y = 1.38 + Math.floor(i / 5) * 0.62 + 0.07 * Math.sin(i * 12),
      a = z + 0.46 * ((i % 5) - 2)
    block(s * 2.37, y, a, 0.02, 0.54, 0.39, [0xefa959, 0xeeece5, 0xaecbcb, 0xe68c76][i % 4])
    for (let j = 0; j < 4; j++) block(s * 2.35, y + 0.16 - 0.084 * j, a, 0.02, j ? 0.017 : 0.08, 0.29, navy)
  }
}
function corridor(set: SetBuilder) {
  const { block, sign } = set
  block(0, -0.08, -10, 5.5, 0.16, 39, 0xd3c9b9)
  block(0, 3.8, -10, 5.6, 0.2, 39, 0xdedacc)
  for (let i = -29; i < 9; i++) {
    block(0, 0.002, i, 5.4, 0.003, 0.012, 0x929287)
    if (i % 3 === 0) block(0, 3.64, i, 1.5, 0.13, 0.5, 0xffffee)
  }
  for (const s of [-1, 1]) {
    block(s * 2.73, 1.85, -10, 0.2, 3.8, 39, 0xe3cdab)
    block(s * 2.6, 0.6, -10, 0.1, 1.2, 39, 0x507578)
    block(s * 2.57, 1.22, -10, 0.14, 0.1, 39, navy)
    block(s * 1.8, 0.004, -10, 0.16, 0.006, 39, navy)
    for (let i = -3; i <= 3; i++) block(i * 0.67, 0.002, -10, 0.012, 0.003, 39, 0xa59786)
    for (let i = 0; i < 4; i++) {
      const z = -25 + i * 9 + (s > 0 ? 1 : 0)
      door(set, s, z)
      for (let n = 0; n < 9; n++) lockers(set, s, z + 1.23 + n * 0.5, n)
      board(set, s, z + 7)
    }
  }
  block(0, 1.9, -29, 5.6, 4, 0.2, navy)
  sign(0, 2.15, -28.87, 4.7, 0.67, plaque('Universidad Boadilla', '#153742', '#f1cb80'))
  block(0, 3.29, 8.5, 5.6, 1.08, 0.2, 0x24434e)
  block(0, 2.8, 8.37, 3.36, 0.12, 0.17, wood)
  block(0, 2.75, 8.29, 3.25, 0.035, 0.04, brass)
  sign(0, 3.2, 8.34, 1.1, 0.34, plaque('E X I T', '#7a2422', '#fcf8c7'), Math.PI)
  for (const s of [-1, 1]) {
    block(s * 2.17, 1.4, 8.5, 1.17, 2.8, 0.2, 0x24434e)
    block(s * 1.63, 1.38, 8.37, 0.12, 2.76, 0.17, wood)
    block(s * 1.58, 1.38, 8.29, 0.03, 2.76, 0.04, brass)
  }
  block(0, 0.01, 8.31, 3.22, 0.02, 0.15, brass)
  block(0, 0.009, 7.5, 3.02, 0.016, 1.44, navy)
  for (let i = 0; i < 14; i++) block(0, 0.02, 6.86 + i * 0.098, 2.89, 0.006, 0.02, 0x436161)
  set.build()
}

export function hallway() {
  const scene = new T.Scene()
  scene.background = new T.Color(0xf9d9a1)
  scene.fog = new T.Fog(0xc9bbab, 8, 36)
  scene.add(new T.HemisphereLight(0xfff9ea, 0xddb89e, 1.8))
  const key = new T.DirectionalLight(0xffe6bd, 1.7)
  key.position.set(-4, 6, 6)
  scene.add(key)
  for (let i = -18; i < 9; i += 6) {
    const lamp = new T.PointLight(0xf4ffff, 6, 6)
    lamp.position.set(0, 3.4, i)
    scene.add(lamp)
  }
  const daylight = new T.PointLight(0xffdfad, 26, 7)
  daylight.position.set(-0.4, 2.32, 8.2)
  scene.add(daylight)
  corridor(scenery(scene))
  const students = [-18, -11, -5, 2, 6].map((z, i) => {
    const person = student(i)
    scene.add(person.group, person.shadow)
    return { person, at: v((i % 2 ? 1 : -1) * 1.83, 0, z), yaw: (i % 2 ? 1 : -1) * 1.24 }
  })
  return {
    scene,
    update(time: number) {
      students.forEach(({ person, at, yaw }, i) =>
        perform(person, at, yaw, time + i, { look: 0.5 * Math.sin(i + time), gesture: 0.6, nod: 0.18 }),
      )
    },
    dispose() {
      students.forEach(({ person }) => person.dispose())
      disposeSet(scene)
    },
  }
}

function openDoor(block: SetBuilder['block'], s: number) {
  const angle = s * 0.57
  function panel(y: number, along: number, w: number, h: number, d: number, paint: number, inset = 0) {
    block(
      1.57 * s + along * Math.sin(angle) - s * inset * Math.cos(angle),
      y,
      1.31 + along * Math.cos(angle) + inset * Math.sin(0.57),
      w,
      h,
      d,
      paint,
      angle,
    )
  }
  panel(1.82, 0.76, 0.1, 2.67, 1.52, wood)
  panel(2.15, 0.76, 0.12, 1.67, 1.28, brass)
  panel(2.15, 0.76, 0.13, 1.59, 1.2, 0x355868)
  panel(2.15, 0.76, 0.14, 0.06, 1.25, wood)
  panel(0.91, 0.76, 0.12, 0.59, 1.26, 0x633827)
  panel(0.61, 0.76, 0.13, 0.19, 1.49, brass)
  panel(1.59, 1.31, 0.07, 0.63, 0.055, brass, 0.135)
  for (const y of [1.32, 1.86]) panel(y, 1.31, 0.13, 0.045, 0.045, brass, 0.088)
}

// The centre of the three-storey frontage of 6030004VK2762N, facing the gap in the garden wall.
export function university(ground: (x: number, z: number) => number) {
  const root = new T.Group()
  root.position.set(883.62, ground(883.62, 80.82), 80.82)
  root.rotation.y = Math.atan2(0.806, -0.592)
  const { block, sign, build } = scenery(root)
  block(0, 3.98, 0.75, 8, 0.95, 1.49, navy)
  sign(0, 3.98, 1.51, 7.88, 0.89, plaque('Universidad Boadilla', '#10363e', '#ffdf97'))
  block(0, 1.87, 0.59, 3.6, 3.23, 1.19, 0x151f25)
  block(0, 0.477, 1.37, 3.35, 0.02, 0.27, brass)
  block(0, 3.21, 1.3, 3.57, 0.09, 0.16, wood)
  block(0, 3.16, 1.38, 3.33, 0.03, 0.055, brass)
  block(0, 3.34, 0.73, 4.6, 0.23, 1.96, stone)
  for (const s of [-1, 1]) {
    block(1.94 * s, 1.6, 0.63, 0.37, 3.38, 1.27, stone)
    block(1.63 * s, 1.83, 1.29, 0.13, 2.76, 0.16, wood)
    openDoor(block, s)
  }
  for (let i = 0; i < 3; i++) {
    const top = 0.48 - i * 0.105
    block(0, top / 2, 1.58 + i * 0.35, 3.85, top, 0.38, stone)
    block(0, top - 0.023, 1.78 + i * 0.35, 3.88, 0.046, 0.065, 0xe6d6bc)
  }
  block(0, 0.19, 0.67, 4.18, 0.58, 1.53, stone)
  build()
  root.updateMatrixWorld()
  return root
}
