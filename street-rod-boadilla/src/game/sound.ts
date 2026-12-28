import type { Drive } from './course.ts'
import { bit, dyingFraction } from './failure.ts'
import { VoicesSession } from './sound-voices.ts'

type Motor = Pick<Drive, 'rpm' | 'throttle' | 'limiterCut' | 'engineFailed' | 'skid' | 'airborne' | 'shudder'> &
  Partial<Pick<Drive, 'cylinders' | 'seized' | 'speed' | 'failures' | 'failureSeed' | 'failureAge'>> & {
    harm?: Pick<Drive['harm'], 'dead'>
  }

export type SoundFrame = Motor & Pick<Drive, 'speed' | 'landingCount' | 'landingSpeed'>

// One beat in four goes missing on three cylinders, and two in four on two.
export function misfireLevels(cylinders = 4) {
  return cylinders === 3
    ? { depth: 0.45, divisor: 120, level: 0.85 }
    : cylinders === 2
      ? { depth: 0.7, divisor: 60, level: 0.7 }
      : { depth: 0, divisor: 120, level: 1 }
}

// Blown up, or stopped by a crash.
export const stopped = ({ engineFailed, harm }: Motor) => engineFailed || harm?.dead === true

export function audioLevels(frame: Motor) {
  const { engineFailed, failures = 0, failureSeed = 0, failureAge = 0 } = frame
  const open = Boolean(failures & bit.exhaustDrop)
  return {
    // Two firings per revolution in a four-stroke inline four.
    frequency: frame.rpm / 30,
    engine:
      stopped(frame) || frame.limiterCut
        ? 0
        : (0.125 + 0.15 * frame.throttle) * (1 + 0.55 * (frame.shudder ?? 0)) * misfireLevels(frame.cylinders).level * (open ? 1.35 : 1),
    // Without its silencer the engine rasps.
    rasp: open ? 1.8 : 1,
    skid: frame.airborne ? 0 : frame.skid,
    // A dying engine stumbles more and more.
    miss: Math.max(misfireLevels(frame.cylinders).depth, 0.5 * dyingFraction({ engineFailed, failures, failureSeed, failureAge })),
    // Metal dragging inside a locked engine and gearbox.
    grind: frame.seized ? 0.12 * Math.min(1, (frame.speed ?? 0) / 20) : 0,
  }
}

export function tyreLevels(skid: number, speed: number) {
  const slip = Math.min(1, (speed * skid) / 25)
  return {
    slip,
    scrub: 0.17 * skid * Math.sqrt(Math.min(1, speed / 12)),
    squeal: 0.76 * skid * Math.sqrt(slip),
  }
}

export type BangLevels = { crack: number; thump: number; decay: number; hold?: number }

export function popLevels(strength: number): BangLevels {
  return { crack: 0.5 * strength, thump: 0.35 * strength, decay: 0.028 + 0.03 * strength }
}

// A bigger explosion starts lower and rolls on for longer. Above 1 it does not get louder:
// it gets deeper and longer, and a second report follows the first.
// The louder of each part of two bangs that start together.
export function louderBang(one: BangLevels, other: BangLevels): Required<BangLevels> {
  return {
    crack: Math.max(one.crack, other.crack),
    thump: Math.max(one.thump, other.thump),
    decay: Math.max(one.decay, other.decay),
    hold: Math.max(one.hold ?? 0, other.hold ?? 0),
  }
}

export function boomLevels(strength: number) {
  const level = Math.max(0, Math.min(1, strength)),
    over = Math.max(0, Math.min(1, strength - 1))
  return {
    sub: 1.1 * level,
    blast: 1.2 * level,
    debris: 0.9 * level,
    echo: 0.55 * level,
    pitch: 95 - 25 * level - 14 * over,
    floor: 28 - 6 * over,
    drop: 0.7 + 0.6 * over,
    body: 0.16 + 0.16 * level + 0.3 * over,
    tail: 0.25 + 0.35 * level + 0.7 * over,
    roll: 1.6 + 1.2 * over,
    ring: 1.2 + over,
    duck: 1 - 0.75 * level,
    lull: 0.25 + 0.5 * over,
    second: over ? 0.55 + 0.3 * over : 0,
  }
}

// How far slow motion pulls every pitch down, and the frequency above which it swallows the sound, at a share of the normal speed.
export function slowLevels(rate: number) {
  return { cents: Math.round(540 * Math.log2(rate)), open: rate >= 1 ? Infinity : 700 * 24 ** Math.max(0, (rate - 0.15) / 0.85) }
}

// Two low notes count her in. The third is an octave higher and long: the jacket comes down and the clock starts.
export const beepNotes = { ready: { pitch: 523.25, seconds: 0.35 }, go: { pitch: 1046.5, seconds: 0.95 } }

// How loud each lasting voice of a damaged car is at its full level.
export const lastingLevels = { rasp: 0.3, howl: 1.3, rim: 0.5, jet: 0.16 }

export type LastingVoice = keyof typeof lastingLevels

// All sources run continuously. This also lets an OfflineAudioContext render the
// exact same graph as the client, including fast changes between video frames.
export function createVoices(...args: ConstructorParameters<typeof VoicesSession>) {
  return new VoicesSession(...args).api()
}

export class DrivingSoundSession {
  signal
  context!: AudioContext | undefined
  voices!: ReturnType<typeof createVoices> | undefined
  suspendTimer = 0
  playing = false
  volume = 1
  pace = 1
  constructor(signal: AbortSignal) {
    this.signal = signal
    signal.addEventListener('abort', this.dispose, { once: true })
  }
  dispose = () => {
    clearTimeout(this.suspendTimer)
    this.voices?.dispose()
    this.voices = undefined
    void this.context?.close().catch(() => {})
    this.context = undefined
  }
  unlock = (trusted = false) => {
    if (this.signal.aborted) return
    clearTimeout(this.suspendTimer)
    if (!this.context && trusted) {
      try {
        this.context = new AudioContext()
      } catch {
        this.dispose()
        return
      }
    }
    if (!this.context) return
    if (this.context.state !== 'running') void this.context.resume().catch(() => {})
    return this.context
  }
  onPlay = (frame: SoundFrame, trusted = false) => {
    const ctx = this.unlock(trusted)
    if (!ctx) return
    if (!this.voices) {
      try {
        this.voices = createVoices(ctx)
        this.voices.setVolume(this.volume)
        if (this.pace !== 1) this.voices.slow(this.pace)
      } catch {
        this.dispose()
        return
      }
    }
    if (!this.playing) {
      this.playing = true
      this.voices.start(frame.landingCount, frame.rpm)
      this.voices.update(frame)
    }
    return this.context
  }
  onUpdate = (frame: SoundFrame) => {
    if (this.playing && this.context?.state === 'running') this.voices?.update(frame)
  }
  onSetVolume = (level: number) => {
    this.volume = Math.max(0, Math.min(1, level))
    this.voices?.setVolume(this.volume)
  }
  onSlow = (rate: number) => {
    if (rate === this.pace) return
    this.pace = rate
    this.voices?.slow(rate)
  }
  onBang = (levels: BangLevels) => {
    if (this.playing && this.context?.state === 'running') this.voices?.bang(levels)
  }
  onBoom = (strength: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.boom(strength)
  }
  onClang = (level: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.clang(level)
  }
  onKnock = (level: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.knock(level)
  }
  onThud = (level: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.thud(level)
  }
  onGrate = (level: number, seconds?: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.grate(level, seconds)
  }
  onScreech = (level: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.screech(level)
  }
  onRoll = (stone: number, gravel: number, grass: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.roll(stone, gravel, grass)
  }
  onBrush = (level: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.brush(level)
  }
  onTube = (level: number, pitch?: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.tube(level, pitch)
  }
  onIron = (level: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.iron(level)
  }
  onGlass = (level: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.glass(level)
  }
  onShatter = (level: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.shatter(level)
  }
  onWood = (level: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.wood(level)
  }
  onKerb = (level: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.kerb(level)
  }
  onSteam = (level: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.steam(level)
  }
  onScrape = (level: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.scrape(level)
  }
  onHold = (voice: LastingVoice, level: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.hold(voice, level)
  }
  onHorn = (level: number, pitch?: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.horn(level, pitch)
  }
  onFire = (level: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.fire(level)
  }
  onWhistle = (level: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.whistle(level)
  }
  onTick = (level: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.tick(level)
  }
  onBeep = (kind: keyof typeof beepNotes) => {
    if (this.playing && this.context?.state === 'running') this.voices?.beep(kind)
  }
  onQuietRoad = () => {
    this.voices?.quietRoad()
  }
  onTally = (kind: 'count' | 'lock' | 'done') => {
    if (this.playing && this.context?.state === 'running') this.voices?.tally(kind)
  }
  onPop = (strength: number) => {
    if (this.playing && this.context?.state === 'running') this.voices?.pop(strength)
  }
  onPause = () => {
    if (!this.playing) return
    this.playing = false
    this.voices?.fade()
    this.suspendTimer = window.setTimeout(() => {
      void this.context?.suspend().catch(() => {})
    }, 65)
  }
  api() {
    return {
      unlock: this.unlock,
      play: this.onPlay,
      update: this.onUpdate,
      setVolume: this.onSetVolume,
      slow: this.onSlow,
      bang: this.onBang,
      boom: this.onBoom,
      clang: this.onClang,
      knock: this.onKnock,
      thud: this.onThud,
      grate: this.onGrate,
      screech: this.onScreech,
      roll: this.onRoll,
      brush: this.onBrush,
      tube: this.onTube,
      iron: this.onIron,
      glass: this.onGlass,
      shatter: this.onShatter,
      wood: this.onWood,
      kerb: this.onKerb,
      steam: this.onSteam,
      scrape: this.onScrape,
      hold: this.onHold,
      horn: this.onHorn,
      fire: this.onFire,
      whistle: this.onWhistle,
      tick: this.onTick,
      beep: this.onBeep,
      quietRoad: this.onQuietRoad,
      tally: this.onTally,
      pop: this.onPop,
      pause: this.onPause,
    }
  }
}

export { drivingSound } from './sound-voices.ts'
