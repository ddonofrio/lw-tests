import type * as THREE from 'three'
import type { Dent } from './game/damage.ts'

// How short each end is and how low each side of the roof, in metres.
export type Crush = { noseCrush: number; tailCrush: number; roofLeft: number; roofRight: number }

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))
const smooth = (value: number, from: number, to: number) => {
  const t = clamp((value - from) / (to - from))
  return t * t * (3 - 2 * t)
}
// The ends fold up from here on, in metres from the middle of the car.
const folds = { from: 1.38, long: 0.7 }

// How far a place on the car can be pushed in. The cabin keeps its shape, and the doors stop short of the seats.
function give(y: number, z: number) {
  const cabin = smooth(y, 0.92, 1.1),
    door = 1 - smooth(Math.abs(z), 0.7, 1.25)
  return (0.44 - 0.24 * door) * (1 - 0.88 * cabin)
}

type Point = { x: number; y: number; z: number; dark: number }

// Shorten the ends and lower the roof. Every panel follows the same field, so nothing comes apart.
function crumple(at: Point, { noseCrush, tailCrush, roofLeft, roofRight }: Crush) {
  const end = at.z < 0 ? noseCrush : tailCrush,
    along = Math.abs(at.z)
  if (end && along > folds.from) {
    const t = (along - folds.from) / folds.long,
      s = smooth(t, 0, 1),
      swell = Math.sin(Math.PI * Math.min(1, t))
    const low = 1 - 0.7 * smooth(at.y, 0.9, 1.2)
    // The sheet folds like an accordion: ridges across the car, each one a little askew.
    const fold = Math.sin(21 * along + 2.4 * at.x + 3 * at.y)
    at.z -= Math.sign(at.z) * end * low * (s + 0.16 * swell * fold)
    at.y += end * low * (0.34 * swell * clamp((at.y - 0.55) / 0.3) + 0.13 * swell * fold - 0.1 * s)
    at.x += Math.sign(at.x) * end * low * (0.17 * swell + 0.1 * swell * fold) * Math.min(1, Math.abs(at.x) / 0.6)
    at.dark += Math.min(1, end / 0.2) * low * swell * (0.28 + 0.5 * Math.max(0, -fold))
  }
  if (roofLeft || roofRight) {
    const across = clamp(0.5 + 0.7 * at.x),
      low = smooth(at.y, 0.95, 1.44)
    at.y -= low * (roofLeft + (roofRight - roofLeft) * across) * (1 + 0.22 * Math.sin(5 * at.z + 7 * at.x))
  }
}

// Where every vertex of a panel is in car space before anything touches it.
export function restOf({
  geometry: {
    attributes: { position },
  },
  position: { x, y, z },
}: THREE.Mesh) {
  const rest = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++) {
    rest[3 * i] = position.getX(i) + x
    rest[3 * i + 1] = position.getY(i) + y
    rest[3 * i + 2] = position.getZ(i) + z
  }
  return rest
}

// Move the vertices of the panels where blows have pushed them. Each is moved from its first place, so many blows add up without drifting.
export function bodywork(...args: ConstructorParameters<typeof BodyworkSession>) {
  return new BodyworkSession(...args).api()
}

class BodyworkSession {
  shade
  panels
  crush: Crush
  at: Point
  constructor(meshes: readonly THREE.Mesh[], rests: readonly Float32Array[], shade: (panel: number, vertex: number, dark: number) => void) {
    this.shade = shade

    this.panels = meshes.map((mesh, p) => {
      const { position } = mesh.geometry.attributes
      return {
        position,
        first: position.array.slice(),
        rest: rests[p],
        home: mesh.position.clone(),
        push: new Float32Array(position.count * 3),
        dark: new Float32Array(position.count),
      }
    })
    this.crush = { noseCrush: 0, tailCrush: 0, roofLeft: 0, roofRight: 0 }
    this.at = { x: 0, y: 0, z: 0, dark: 0 }
  }

  settle = (p: number, i: number) => {
    const { position, rest, push, home, dark } = this.panels[p],
      k = 3 * i
    this.at.x = rest[k] + push[k]
    this.at.y = rest[k + 1] + push[k + 1]
    this.at.z = rest[k + 2] + push[k + 2]
    this.at.dark = dark[i]
    crumple(this.at, this.crush)
    position.setXYZ(i, this.at.x - home.x, this.at.y - home.y, this.at.z - home.z)
    this.shade(p, i, Math.min(1, this.at.dark))
  }

  onDent = ({ x, y, z, inX, inY, inZ, depth, wide, tall, seed }: Dent) => {
    // Along the panel, level and upright. A blow from above has its two ways across the car.
    const level = Math.hypot(inX, inZ),
      flat = level < 0.4
    const aX = flat ? 1 : -inZ / level,
      aZ = flat ? 0 : inX / level
    const bX = inY * aZ,
      bY = inZ * aX - inX * aZ,
      bZ = -inY * aX
    const turn = (seed % 628) / 100,
      reach = 1.4,
      soft = 1.7 * depth + 0.28
    this.panels.forEach(({ rest, push, dark, position }, p) => {
      let moved = false
      for (let i = 0; i < position.count; i++) {
        const k = 3 * i,
          dx = rest[k] - x,
          dy = rest[k + 1] - y,
          dz = rest[k + 2] - z
        const a = (dx * aX + dz * aZ) / wide
        if (a > reach || a < -reach) continue
        const b = (dx * bX + dy * bY + dz * bZ) / tall,
          r = Math.hypot(a, b)
        if (r > reach) continue
        const into = dx * inX + dy * inY + dz * inZ
        if (into > soft) continue
        const through = into > 0 ? 1 - into / soft : 1
        // Folds run out from the middle like the creases of a crushed can. The rim stands up a little.
        const crease = Math.sin(5 * Math.atan2(b, a) + turn + 3 * r)
        const hollow = r < 1 ? (1 - r * r) ** 1.5 : 0
        const amount = depth * through * (r < 1 ? hollow * (1 + 0.3 * r * crease) : -0.12 * Math.sin((Math.PI * (r - 1)) / (reach - 1)))
        this.displacePanel(inX, inY, inZ, rest, push, k, amount)
        if (r < 1.1)
          dark[i] = Math.min(
            0.85,
            dark[i] + through * Math.min(1, depth / 0.2) * (0.5 * hollow + 0.7 * Math.max(0, -crease) * r * (1.1 - r) * 2.2),
          )
        this.settle(p, i)
        moved = true
      }
      if (moved) position.needsUpdate = true
    })
  }

  onCrush = (next: Crush) => {
    const old = this.crush
    this.crush = { ...next }
    const roof = old.roofLeft !== next.roofLeft || old.roofRight !== next.roofRight
    this.panels.forEach(({ rest, position }, p) => {
      for (let i = 0; i < position.count; i++)
        if (Math.abs(rest[3 * i + 2]) > folds.from - 0.3 || (roof && rest[3 * i + 1] > 0.9)) this.settle(p, i)
      position.needsUpdate = true
    })
  }

  // Back to the shape of a new car.
  onBeat = () => {
    this.crush = { noseCrush: 0, tailCrush: 0, roofLeft: 0, roofRight: 0 }
    this.panels.forEach(({ position, first, push, dark }, p) => {
      ;(position.array as Float32Array).set(first)
      position.needsUpdate = true
      push.fill(0)
      dark.fill(0)
      for (let i = 0; i < position.count; i++) this.shade(p, i, 0)
    })
  }

  api() {
    return { dent: this.onDent, crush: this.onCrush, beat: this.onBeat }
  }

  displacePanel(
    inX: number,
    inY: number,
    inZ: number,
    rest: Float32Array<ArrayBufferLike>,
    push: Float32Array<ArrayBuffer>,
    k: number,
    amount: number,
  ) {
    const most = give(rest[k + 1], rest[k + 2])
    let px = push[k] + amount * inX,
      py = push[k + 1] + amount * inY,
      pz = push[k + 2] + amount * inZ
    const far = Math.hypot(px, py, pz)
    if (far > most) {
      px *= most / far
      py *= most / far
      pz *= most / far
    }
    push[k] = px
    push[k + 1] = py
    push[k + 2] = pz
  }
}
