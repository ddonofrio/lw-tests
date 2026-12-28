import * as THREE from 'three'
import { comboShows } from './combo-shows.ts'
import { combosIn, comboSlot } from './combos.ts'
import type { Debris } from './debris.ts'
import type { Drive } from './course.ts'
import { extraShows } from './extra-shows.ts'
import { extraSlot, extrasIn } from './extras.ts'
import { bit, catalogue, failureParam } from './failure.ts'
import { explode, shows, type FailureCamera, type FailureCar, type FailureSound, type Show, type ShowContext } from './failure-shows.ts'
import type { Fireballs } from './fireball.ts'
import type { Flash } from './flash.ts'
import type { GroundDecals } from './ground-decals.ts'
import type { GroundRibbon } from './ground-ribbon.ts'
import type { Particles } from './particles.ts'
import type { Props } from './props.ts'

// Presentation only. It watches the drive for new outcomes and plays one show for each.
export function createFailureEffects(...args: ConstructorParameters<typeof FailureEffectsSession>) {
  return new FailureEffectsSession(...args).api()
}

class FailureEffectsSession {
  particles
  debris
  props
  oil
  fire
  fireballs
  decals
  flash
  scene!: THREE.Object3D<THREE.Object3DEventMap>
  ground!: (x: number, z: number) => number
  sound!: FailureSound
  car!: FailureCar
  camera!: FailureCamera
  random!: () => number
  wanted: Partial<Record<'steam' | 'scrape' | 'fire', number>> = {}
  mixed!: FailureSound
  backward = new THREE.Vector3()
  running: { show: Show; context: ShowContext; age: number }[] = []
  seen = 0
  seenCombos = 0
  cylinders = 4
  reducedMotion = false
  tickRest = 0
  burnt!: Map<unknown, number>
  room = 1
  stream: ShowContext['stream']
  constructor({
    particles,
    debris,
    props,
    oil,
    fire,
    fireballs,
    decals,
    flash,
    scene,
    ground,
    sound,
    car,
    camera,
    random = Math.random,
  }: FailureDependencies) {
    const owner = this
    this.particles = particles
    this.debris = debris
    this.props = props
    this.oil = oil
    this.fire = fire
    this.fireballs = fireballs
    this.decals = decals
    this.flash = flash
    this.setupEffects(scene, ground, sound, car, camera, random)

    let credit = 0
    this.stream = {
      emit(particle) {
        credit += owner.room
        if (credit < 1) return
        credit -= 1
        particles.emit(particle)
      },
    }
  }

  mix = () => {
    for (const name of ['steam', 'scrape', 'fire'] as const) {
      const level = this.wanted[name]
      if (level !== undefined) this.sound[name](level)
      this.wanted[name] = undefined
    }
  }

  aim = () => {
    this.car.outlets.forEach((outlet, i) => this.car.tailpipe(i, outlet, this.backward))
  }

  // Combos take their fixed details from slots of their own, after the outcomes.
  begin = (drive: Drive, show: Show | undefined, index: number) => {
    if (!show) return
    const { failureSeed: seed, failureSeverity: severity } = drive
    const context: ShowContext = {
      drive,
      severity,
      param: slot => failureParam(seed, index, slot),
      flash: {
        flash: (strength: number) => {
          if (!this.reducedMotion) this.flash.flash(strength)
        },
      },
      particles: this.particles,
      stream: this.stream,
      burnt: this.burnt,
      debris: this.debris,
      props: this.props,
      oil: this.oil,
      fire: this.fire,
      fireballs: this.fireballs,
      decals: this.decals,
      scene: this.scene,
      ground: this.ground,
      sound: this.mixed,
      car: this.car,
      outlets: this.car.outlets,
      backward: this.backward,
      reduced: this.reducedMotion,
      random: this.random,
      beat: beat => this.camera.direct(beat, 0.5 + 0.5 * severity),
      shake: (shake, shakeHold = 0) => this.camera.direct({ shake, shakeHold }),
      side: failureParam(seed, index, 7) < 0.5 ? -1 : 1,
    }
    show.start?.(context)
    if (show.frame) this.running.push({ show, context, age: 0 })
  }

  // Parts strike sparks from the road. The ticks are rationed, so a shower of parts does not turn into noise.
  bounce = (x: number, y: number, z: number, speed: number, heavy = false) => {
    if (speed > 3 || heavy)
      for (let i = heavy ? 12 : 3; i > 0; i--)
        this.particles.emit({
          x,
          y,
          z,
          vx: (this.random() * 2 - 1) * 3,
          vy: 1 + 2 * this.random(),
          vz: (this.random() * 2 - 1) * 3,
          shape: 1,
          glow: 1,
          r: 1,
          g: 0.7,
          b: 0.3,
          alpha: 1,
          size: 0.02,
          grow: 0.02,
          life: 0.2 + 0.2 * this.random(),
          drag: 0.6,
          lift: -9.8,
        })
    if (heavy) {
      this.sound.clang(Math.min(1, speed / 6))
      this.sound.bang({ crack: 0, thump: Math.min(1, speed / 6), decay: 0.08 })
      return
    }
    if (this.tickRest > 0) return
    this.tickRest = 1 / 12
    this.sound.tick(Math.min(1, speed / 8))
  }

  // An explosion without a failure, to compare the strengths in the lab.
  onBoom = (strength: number) => {
    explode(
      { sound: this.sound, beat: this.camera.direct, shake: (shake, shakeHold) => this.camera.direct({ shake, shakeHold }) },
      strength,
    )
  }

  onObserve = (drive: Drive, restoring = false) => {
    if (restoring) {
      this.seen = drive.failures
      this.seenCombos = drive.combos
      this.cylinders = drive.cylinders
      return
    }
    let fresh = drive.failures & ~this.seen
    // A limping engine can lose another cylinder. The outcome is the same one again.
    if (drive.cylinders < this.cylinders) fresh |= drive.failures & bit.limp
    this.cylinders = drive.cylinders
    const combos = combosIn(drive.combos & ~this.seenCombos)
    if (!fresh && !combos.length) return
    this.seen |= fresh
    this.seenCombos |= drive.combos
    this.aim()
    const replaced = combos.reduce((mask, combo) => mask | combo.replaces, 0)
    for (const outcome of catalogue) if (fresh & outcome.bit & ~replaced) this.begin(drive, shows[outcome.id], outcome.index)
    for (const combo of combos) this.begin(drive, comboShows[combo.id], comboSlot + combo.index)
    if (fresh) for (const extra of extrasIn(drive.extras)) this.begin(drive, extraShows[extra.id], extraSlot + extra.index)
  }

  onRender = (drive: Drive, seconds: number, reduced: boolean) => {
    this.reducedMotion = reduced
    this.tickRest -= seconds
    this.debris.update(seconds, this.bounce)
    this.props.update(seconds, this.bounce)
    this.fireballs.advance(seconds)
    this.decals.advance(seconds)
    this.flash.advance(seconds, reduced)
    this.oil.advance(seconds)
    this.fire.advance(seconds)
    if (!this.running.length) return
    this.room = Math.max(0.25, Math.min(1, (1800 - this.particles.stats().live) / 700))
    this.burnt.clear()
    this.aim()
    // In the order they started, so a combo has the last word over its ingredients.
    for (let i = 0; i < this.running.length;) {
      const entry = this.running[i]
      entry.age += seconds
      entry.context.drive = drive
      entry.context.reduced = reduced
      if (entry.show.frame!(entry.context, entry.age, seconds)) i++
      else this.running.splice(i, 1)
    }
    this.mix()
  }

  onReset = () => {
    this.running.length = 0
    this.seen = this.seenCombos = 0
    this.cylinders = 4
    this.debris.clear()
    this.props.clear()
    this.fireballs.clear()
    this.decals.clear()
    this.flash.clear()
    this.oil.clear()
    this.fire.clear()
    for (const name of ['steam', 'scrape', 'fire'] as const) this.wanted[name] = undefined
    this.sound.steam(0)
    this.sound.scrape(0)
    this.sound.fire(0)
    this.car.restore()
  }

  api() {
    const owner = this
    return {
      boom: this.onBoom,
      observe: this.onObserve,
      render: this.onRender,
      reset: this.onReset,
      get running() {
        return owner.running.length
      },
    }
  }

  mixSounds(sound: FailureSound) {
    // Shows share these three lasting sounds. The loudest request of each frame wins.

    const want = (name: keyof typeof this.wanted) => (level: number) => {
      this.wanted[name] = Math.max(this.wanted[name] ?? 0, level)
    }
    this.mixed = { ...sound, steam: want('steam'), scrape: want('scrape'), fire: want('fire') }

    // Above 1,100 live particles the lasting smoke and fire thin out, down to a quarter, so bursts always find room.
    this.burnt = new Map<unknown, number>()
  }

  setupEffects(
    scene: THREE.Object3D<THREE.Object3DEventMap>,
    ground: (x: number, z: number) => number,
    sound: FailureSound,
    car: FailureCar,
    camera: FailureCamera,
    random: () => number,
  ) {
    this.scene = scene
    this.ground = ground
    this.sound = sound
    this.car = car
    this.camera = camera
    this.random = random
    this.mixSounds(sound)
  }
}

type FailureDependencies = {
  particles: Pick<Particles, 'emit' | 'stats'>
  debris: Pick<Debris, 'throw' | 'update' | 'clear'>
  props: Pick<Props, 'launch' | 'release' | 'update' | 'clear'>
  oil: Pick<GroundRibbon, 'lay' | 'lift' | 'advance' | 'clear'>
  fire: Pick<GroundRibbon, 'lay' | 'lift' | 'advance' | 'clear'>
  fireballs: Pick<Fireballs, 'ignite' | 'advance' | 'clear'>
  decals: Pick<GroundDecals, 'stamp' | 'advance' | 'clear'>
  flash: Pick<Flash, 'flash' | 'advance' | 'clear'>
  scene: THREE.Object3D
  ground(x: number, z: number): number
  sound: FailureSound
  car: FailureCar
  camera: FailureCamera
  random?: () => number
}
