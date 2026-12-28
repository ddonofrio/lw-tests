import type { Drive } from './course.ts'
import type { Particle, Particles } from './particles.ts'

type Vec = { x: number; y: number; z: number }
type Pop = { delay: number; strength: number; both: boolean }
export type ExhaustFrame = Pick<Drive, 'rpm' | 'throttle' | 'limiterCut' | 'engineFailed' | 'damage' | 'shudder' | 'gear' | 'speed'> & {
  cylinders?: number
  harm?: Pick<Drive['harm'], 'dead'>
}

const smokeCap = 12
const popCap = 4
const queueCap = 8
const puff = 5
// Misfire smoke leaves during this share of each beat.
const chuffShare = 0.35
// Keep the light flashes below three per second.
const flashGap = 0.34

function clamp(value: number) {
  return Math.max(0, Math.min(1, value))
}

// Smoke leaving each pipe. The look is the mean of its sources, weighted by their rates.
export function exhaustLevels(
  { rpm, throttle, engineFailed, damage = 0, shudder = 0, speed, cylinders = 4, harm }: ExhaustFrame,
  pipe = 0,
) {
  // Misfire smoke has its own rate and look, because it leaves in chuffs.
  const levels = { rate: 0, misfire: 0, shade: 0, blue: 0, alpha: 0, oil: 0 }
  if (engineFailed || harm?.dead) return levels
  const oil = clamp((damage - 0.15) / 0.85)
  // A standing car sits in its own smoke, so it needs far less than one that drives away from it.
  const away = 0.25 + 0.75 * clamp(speed / 15)
  levels.oil = oil * away
  function add(rate: number, shade: number, blue: number, alpha: number) {
    levels.rate += rate
    levels.shade += rate * shade
    levels.blue += rate * blue
    levels.alpha += rate * alpha
  }
  add(5 * (1 - oil) * clamp(1 - speed / 4) * clamp((1600 - rpm) / 500), 0.78, 0, 0.16)
  // A misfire also shakes the engine, but has its own smoke.
  if (cylinders === 4) add(16 * clamp((Math.abs(shudder) - 0.15) / 0.5), 0.02, 0, 0.6)
  if (throttle > 0 && rpm > 6200) add(3, 0.5, 0, 0.1)
  // A limping engine leaves room for its chuffs.
  add(34 * oil * away * (cylinders < 4 ? 0.5 : 1), 0.42, 0.08, (0.4 + 0.5 * oil) * away)
  if (cylinders === 2) levels.misfire = 16
  else if (cylinders === 3 && pipe === 0) levels.misfire = 10
  if (levels.rate) {
    levels.shade /= levels.rate
    levels.blue /= levels.rate
    levels.alpha /= levels.rate
  }
  return levels
}

export function emitSparks(
  particles: Pick<Particles, 'emit'>,
  random: () => number,
  { x, y, z }: Vec,
  backward: Vec,
  vx: number,
  vz: number,
  count: number,
) {
  for (let i = 0; i < count; i++) {
    const push = 4 + 7 * random(),
      side = (random() * 2 - 1) * 2
    particles.emit({
      x,
      y,
      z,
      vx: vx + backward.x * push - backward.z * side,
      vy: backward.y * push + 0.5 + 2 * random(),
      vz: vz + backward.z * push + backward.x * side,
      shape: 1,
      glow: 1,
      r: 1,
      g: 0.7,
      b: 0.3,
      alpha: 1,
      size: 0.025,
      grow: 0.025,
      life: 0.3 + 0.4 * random(),
      drag: 0.6,
      lift: -9.8,
    })
  }
}

// Presentation only. It reads the drive once per tick and draws once per frame.
export function createExhaust(...args: ConstructorParameters<typeof ExhaustSession>) {
  return new ExhaustSession(...args).api()
}

class ExhaustSession {
  particles
  hooks
  random
  queue: Pop[] = []
  fired: { strength: number; left: boolean; right: boolean }[] = []
  trail
  particle: Particle
  pipes
  chuff = 0
  misfireShade = 0
  misfireAlpha = 0
  puffs = 0
  cooldown = 0
  flash = 0
  previous!: { throttle: number; gear: number; rpm: number } | undefined
  placed = false
  right = false
  constructor(particles: Pick<Particles, 'emit'>, hooks: { pop(strength: number): void }, random: () => number = Math.random) {
    this.particles = particles
    this.hooks = hooks
    this.random = random

    this.trail = [0, 1].map(() => ({ x: 0, y: 0, z: 0 }))
    this.particle = {
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 1,
      age: 0,
      size: 1,
      grow: 1,
      r: 1,
      g: 1,
      b: 1,
      alpha: 1,
      drag: 0,
      lift: 0,
      shape: 0,
      glow: 0,
    }
    this.pipes = [0, 1].map(() => ({ debt: 0, chuffs: 0, levels: { rate: 0, misfire: 0, shade: 0, blue: 0, alpha: 0, oil: 0 } }))
  }

  silence = () => {
    this.queue.length = this.fired.length = 0
    for (const pipe of this.pipes) pipe.debt = pipe.chuffs = 0
    this.puffs = 0
  }

  fire = (strength: number, both = false) => {
    this.hooks.pop(strength)
    if (this.fired.length === popCap) return
    if (both || strength >= 0.75) this.fired.push({ strength, left: true, right: true })
    else {
      this.fired.push({ strength, left: !this.right, right: this.right })
      this.right = !this.right
    }
  }

  schedule = (delay: number, strength: number, both = false) => {
    if (this.queue.length < queueCap) this.queue.push({ delay, strength, both })
  }

  spread = (amount: number) => {
    return (this.random() * 2 - 1) * amount
  }

  place = ({ x, y, z }: Vec, vx: number, vy: number, vz: number) => {
    this.particle.x = x
    this.particle.y = y
    this.particle.z = z
    this.particle.vx = vx
    this.particle.vy = vy
    this.particle.vz = vz
    this.particle.age = 0
  }

  look = (shape: 0 | 2, glow: number, r: number, g: number, b: number, alpha: number) => {
    this.particle.shape = shape
    this.particle.glow = glow
    this.particle.r = r
    this.particle.g = g
    this.particle.b = b
    this.particle.alpha = alpha
  }

  send = (size: number, grow: number, life: number, drag = 0, lift = 0) => {
    this.particle.size = size
    this.particle.grow = grow
    this.particle.life = life
    this.particle.drag = drag
    this.particle.lift = lift
    this.particles.emit(this.particle)
  }

  smoke = (
    from: Vec,
    to: Vec,
    backward: Vec,
    vx: number,
    vz: number,
    seconds: number,
    shade: number,
    blue: number,
    alpha: number,
    oil: number,
  ) => {
    const u = this.random()
    const push = 1.5 + 2 * this.random()
    this.place(
      to,
      0.2 * vx + backward.x * push + this.spread(0.3),
      backward.y * push + 0.3 + this.spread(0.3),
      0.2 * vz + backward.z * push + this.spread(0.3),
    )
    // Spread the births over the frame so the trail has no gaps at speed.
    this.particle.x = from.x + (to.x - from.x) * u
    this.particle.y = from.y + (to.y - from.y) * u
    this.particle.z = from.z + (to.z - from.z) * u
    this.particle.age = (1 - u) * seconds
    this.look(0, 0, shade, shade, shade + blue, alpha)
    this.send(0.14 + 0.26 * oil, 0.7 + 0.9 * this.random() + 0.6 * oil, 1.6 + 1.2 * this.random() + 0.8 * oil, 3, 0.35)
  }

  backfire = (outlet: Vec, backward: Vec, vx: number, vz: number, s: number, reduced: boolean) => {
    for (let i = Math.round(4 + 6 * s); i > 0; i--) {
      const push = (6 + 8 * this.random()) * (0.6 + 0.6 * s)
      this.place(
        outlet,
        vx + backward.x * push + this.spread(0.8),
        backward.y * push + this.spread(0.8),
        vz + backward.z * push + this.spread(0.8),
      )
      this.look(0, 1, 1, 0.5 + 0.3 * this.random(), 0.12, 1)
      this.send(0.09 + 0.07 * s, 0.26 + 0.3 * s, 0.07 + 0.11 * this.random() + 0.05 * s)
    }
    this.place(outlet, vx + backward.x * 4, backward.y * 4, vz + backward.z * 4)
    this.look(0, 1, 1, 0.9, 0.6, 1)
    this.send(0.1, 0.18, 0.06)
    if (s >= 0.6) emitSparks(this.particles, this.random, outlet, backward, vx, vz, Math.floor(6 * s * this.random()))
    for (let i = 0; i < 2; i++) {
      this.place(outlet, 0.2 * vx + backward.x * 2, backward.y * 2, 0.2 * vz + backward.z * 2)
      this.look(0, 0, 0.03, 0.03, 0.03, 0.5)
      this.send(0.15, 0.8, 0.9 + 0.5 * this.random(), 3, 0.35)
    }
    if (reduced || this.flash > 0) return
    this.flash = flashGap
    this.place(outlet, vx, 0, vz)
    this.look(2, 1, 1, 0.6, 0.25, 0.3 * s)
    this.send(1 + 0.8 * s, 1 + 0.8 * s, 0.07)
  }

  onObserve = (frame: ExhaustFrame, seconds: number) => {
    const { throttle, gear, rpm, damage = 0, cylinders = 4 } = frame
    const before = this.previous ?? { throttle, gear, rpm }
    this.previous = { throttle, gear, rpm }
    this.pipes.forEach((pipe, i) => {
      pipe.levels = exhaustLevels(frame, i)
    })
    if (frame.engineFailed || frame.harm?.dead) return this.silence()

    this.chuff = (this.chuff + seconds * Math.max(2.5, Math.min(9, rpm / 360))) % 1
    this.misfireShade = cylinders === 2 ? 0.02 : 0.35
    this.misfireAlpha = cylinders === 2 ? 0.5 : 0.35
    for (const pipe of this.pipes) {
      pipe.debt += pipe.levels.rate * seconds
      if (this.chuff < chuffShare) pipe.chuffs += (pipe.levels.misfire / chuffShare) * seconds
    }
    if (throttle > 0 && before.throttle === 0 && rpm < 4000) this.puffs += puff
    this.cooldown -= seconds
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const pop = this.queue[i]
      pop.delay -= seconds
      if (pop.delay > 0) continue
      this.queue.splice(i, 1)
      this.fire(pop.strength, pop.both)
    }
    if (rpm > 8000 && this.cooldown <= 0) {
      this.fire(0.8 + 0.2 * this.random())
      this.cooldown = 0.06 + 0.05 * this.random()
    } else if (frame.limiterCut && this.cooldown <= 0) {
      this.fire(0.45 + 0.25 * this.random())
      this.cooldown = 0.11 + 0.08 * this.random()
    }
    // Engaging a gear also closes the throttle for a moment. Only a lift in the same gear crackles.
    if (throttle === 0 && before.throttle > 0 && gear === before.gear && rpm > 5200) {
      const pops = 1 + Math.floor(3 * this.random()) + (rpm > 6500 ? 1 : 0)
      for (let i = 0; i < pops; i++) this.schedule(0.08 + 0.62 * this.random(), 0.25 + 0.25 * this.random())
    }
    if (before.gear > 0 && gear > before.gear && before.rpm > 6300 && before.throttle > 0) this.schedule(0.05, 0.8, true)
    if (damage > 0.5 && throttle > 0 && this.random() < seconds * (0.5 + 3 * (damage - 0.5))) this.fire(0.3 + 0.3 * this.random())
    if (cylinders < 4 && throttle > 0 && this.random() < seconds * (cylinders === 3 ? 1.2 : 4)) this.fire(0.3 + 0.3 * this.random())
  }

  onEmit = (outlets: readonly Vec[], backward: Vec, vx: number, vz: number, seconds: number, reduced: boolean) => {
    this.flash -= seconds
    for (let i = 0; i < outlets.length; i++) {
      const from = this.trail[i],
        to = outlets[i],
        pipe = this.pipes[i]
      const { shade, blue, alpha, oil } = pipe.levels
      const dark = Math.min(smokeCap, this.puffs + Math.floor(pipe.chuffs))
      const count = Math.min(smokeCap, dark + Math.floor(pipe.debt))
      if (!this.placed || Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) > 5) {
        from.x = to.x
        from.y = to.y
        from.z = to.z
      }
      for (let j = 0; j < count; j++) {
        if (j < this.puffs) this.smoke(from, to, backward, vx, vz, seconds, 0.03, 0, 0.6, oil)
        else if (j < dark) this.smoke(from, to, backward, vx, vz, seconds, this.misfireShade, 0, this.misfireAlpha, oil)
        else this.smoke(from, to, backward, vx, vz, seconds, shade, blue, alpha, oil)
      }
      // A stalled frame drops the smoke above its cap instead of saving it up.
      pipe.debt %= 1
      pipe.chuffs %= 1
      from.x = to.x
      from.y = to.y
      from.z = to.z
    }
    this.placed = true
    this.puffs = 0
    for (const { strength, left, right } of this.fired) {
      if (left || outlets.length === 1) this.backfire(outlets[0], backward, vx, vz, strength, reduced)
      if (right && outlets.length > 1) this.backfire(outlets[1], backward, vx, vz, strength, reduced)
    }
    this.fired.length = 0
  }

  onReset = () => {
    this.silence()
    this.previous = undefined
    this.placed = this.right = false
    this.cooldown = this.flash = this.chuff = 0
  }

  api() {
    return { observe: this.onObserve, emit: this.onEmit, reset: this.onReset }
  }
}
