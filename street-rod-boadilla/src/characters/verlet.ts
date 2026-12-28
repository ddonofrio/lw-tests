import type { Vector3 } from 'three'

const step = 1 / 120

// Points joined by links, for cloth and hair. World space, presentation only.
export function createVerlet(...args: ConstructorParameters<typeof VerletSession>) {
  return new VerletSession(...args).api()
}

class VerletSession {
  count
  links
  options
  at
  before
  pins
  owed = 0
  constructor(count: number, links: readonly (readonly [number, number, number])[], options: { drag: number; rounds: number }) {
    this.count = count
    this.links = links
    this.options = options

    this.at = new Float32Array(count * 3)
    this.before = new Float32Array(count * 3)
    this.pins = new Map<number, Vector3>()
  }

  hold = () => {
    for (const [i, { x, y, z }] of this.pins) {
      this.at[3 * i] = x
      this.at[3 * i + 1] = y
      this.at[3 * i + 2] = z
    }
  }

  // Puts every point somewhere, at rest.
  onSeat = (place: (i: number) => readonly [number, number, number]) => {
    for (let i = 0; i < this.count; i++) this.at.set(place(i), 3 * i)
    this.hold()
    this.before.set(this.at)
    this.owed = 0
  }

  onAdvance = (
    seconds: number,
    wind: (i: number) => readonly [number, number, number],
    collide: (at: Float32Array, i: number) => void,
    most = 6,
  ) => {
    this.owed = Math.min(this.owed + seconds, most * step)
    for (; this.owed >= step; this.owed -= step) {
      for (let i = 0; i < this.count; i++) {
        if (this.pins.has(i)) continue
        const push = wind(i)
        for (let axis = 0; axis < 3; axis++) {
          const j = 3 * i + axis,
            now = this.at[j]
          this.at[j] += (now - this.before[j]) * this.options.drag + (push[axis] - (axis === 1 ? 9.8 : 0)) * step * step
          this.before[j] = now
        }
      }
      for (let round = 0; round < this.options.rounds; round++) {
        this.hold()
        for (const [a, b, length] of this.links) {
          const i = 3 * a,
            j = 3 * b
          const dx = this.at[j] - this.at[i],
            dy = this.at[j + 1] - this.at[i + 1],
            dz = this.at[j + 2] - this.at[i + 2]
          const pull = (1 - length / Math.max(1e-6, Math.hypot(dx, dy, dz))) / 2
          this.at[i] += dx * pull
          this.at[i + 1] += dy * pull
          this.at[i + 2] += dz * pull
          this.at[j] -= dx * pull
          this.at[j + 1] -= dy * pull
          this.at[j + 2] -= dz * pull
        }
        for (let i = 0; i < this.count; i++) if (!this.pins.has(i)) collide(this.at, i)
      }
      this.hold()
    }
  }

  api() {
    const owner = this
    return {
      at: owner.at,
      pins: owner.pins,
      seat: this.onSeat,
      advance: this.onAdvance,
    }
  }
}
