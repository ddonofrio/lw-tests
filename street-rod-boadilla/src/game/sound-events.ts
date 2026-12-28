import type { VoicesSession } from './sound-voices.ts'
import {
  type BangLevels,
  louderBang,
  type SoundFrame,
  audioLevels,
  misfireLevels,
  stopped,
  tyreLevels,
  boomLevels,
  type LastingVoice,
  lastingLevels,
  beepNotes,
  popLevels,
  slowLevels,
} from './sound.ts'

export function engineParameters(this: VoicesSession) {
  return [
    this.pulse.frequency,
    this.rumble.frequency,
    this.lower.frequency,
    this.upper.frequency,
    this.exhaust.frequency,
    this.hiss.frequency,
  ]
}

export function automationParameters(this: VoicesSession) {
  return [
    ...this.engineParameters(),
    this.motor.gain,
    this.mechanical.gain,
    this.intake.gain,
    this.scrub.gain,
    this.squeal.gain,
    this.impact.gain,
    this.crack.gain,
    this.thump.gain,
    this.grind.gain,
    this.clang.gain,
    this.hot.gain,
    this.tick.gain,
    this.whistle.gain,
    this.spout.frequency,
    this.drag.gain,
    this.fire.gain,
    this.beep.gain,
    this.knock.gain,
    this.thud.gain,
    this.grate.gain,
    this.screech.gain,
    this.cobbles.gain,
    this.crunch.gain,
    this.turf.gain,
    this.kerb.gain,
    this.leaves.gain,
    this.tube.gain,
    this.iron.gain,
    this.glass.gain,
    this.tinkle.gain,
    this.wood.gain,
    ...this.tones.map(tone => tone.frequency),
    this.skip.frequency,
    this.missDepth.gain,
    this.sub.frequency,
    this.roar.frequency,
    this.subGain.gain,
    this.blast.gain,
    this.debris.gain,
    this.echo.gain,
    this.bed.gain,
  ]
}

export function gain(this: VoicesSession, output: AudioNode) {
  const node = this.ctx.createGain()
  node.gain.value = 0
  node.connect(output)
  return node
}

export function filter(this: VoicesSession, type: BiquadFilterType, frequency: number, output: AudioNode) {
  const node = this.ctx.createBiquadFilter()
  this.filters.push(node)
  node.type = type
  node.frequency.value = frequency
  node.Q.value = 0.7
  node.connect(output)
  return node
}

export function bang(this: VoicesSession, levels: BangLevels, time = this.ctx.currentTime) {
  const at = Math.max(time, this.last)
  // Bangs that start together share the two gains.
  const together = at === this.ringing.at
  const loudest = together ? louderBang(this.ringing, levels) : { hold: 0, ...levels }
  if (together) for (const { gain: param } of [this.crack, this.thump]) param.cancelScheduledValues(at)
  this.ringing = { ...loudest, at }
  const { decay, hold } = loudest
  this.crack.gain.setTargetAtTime(loudest.crack, at, 0.001)
  this.crack.gain.setTargetAtTime(0, at + 0.004 + hold, decay)
  this.thump.gain.setTargetAtTime(loudest.thump, at, 0.002)
  this.thump.gain.setTargetAtTime(0, at + 0.012 + hold, 0.05 + decay)
}

export function onStart(this: VoicesSession, count: number, rpm = 900) {
  this.startMotor(count, rpm)
  for (const node of [
    this.motor,
    this.mechanical,
    this.intake,
    this.scrub,
    this.squeal,
    this.impact,
    this.crack,
    this.thump,
    this.grind,
    this.clang,
    this.hot,
    this.tick,
    this.whistle,
    this.drag,
    this.fire,
    this.beep,
    this.knock,
    this.thud,
    this.grate,
    this.screech,
    this.cobbles,
    this.crunch,
    this.turf,
    this.kerb,
    this.leaves,
    this.tube,
    this.iron,
    this.glass,
    this.tinkle,
    this.wood,
    ...Object.values(this.lasting),
    this.subGain,
    this.blast,
    this.debris,
    this.echo,
  ])
    node.gain.setValueAtTime(0, this.last)
  this.bed.gain.setValueAtTime(1, this.last)
  this.boomed = { at: -1, strength: 0 }
  this.ringing.at = -1
  this.volume.gain.setTargetAtTime(this.outputLevel, this.last, 0.018)
}

export function onUpdate(this: VoicesSession, frame: SoundFrame, time = this.ctx.currentTime) {
  // Separate ticks pumped in the same audio quantum while bounding latency
  // after a long frame. No stale events survive a pause.
  const at = (this.last = Math.min(time + 0.055, Math.max(time, this.last + 0.003)))
  const { frequency, engine, skid, miss: missing, grind: scraping, rasp } = audioLevels(frame)
  this.pulse.frequency.setTargetAtTime(frequency, at, 0.012)
  this.rumble.frequency.setTargetAtTime(frequency / 2, at, 0.018)
  this.skip.frequency.setTargetAtTime(frame.rpm / misfireLevels(frame.cylinders).divisor, at, 0.012)
  this.missDepth.gain.setTargetAtTime(missing, at, 0.05)
  this.exhaust.frequency.setTargetAtTime((190 + frequency * 1.6 + frame.throttle * 2100) * rasp, at, 0.02)
  this.motor.gain.setTargetAtTime(engine, at, engine ? 0.012 : 0.005)
  this.intake.gain.setTargetAtTime(engine * frame.throttle * 0.26, at, 0.012)
  this.mechanical.gain.setTargetAtTime(stopped(frame) ? 0 : 0.035, at, stopped(frame) ? 0.065 : 0.015)
  this.grind.gain.setTargetAtTime(scraping, at, 0.03)
  const tyre = tyreLevels(skid, frame.speed)
  this.hiss.frequency.setTargetAtTime(480 + 640 * tyre.slip, at, 0.026)
  this.lower.frequency.setTargetAtTime(620 + 235 * tyre.slip, at, 0.032)
  this.upper.frequency.setTargetAtTime(1090 + 290 * tyre.slip, at, 0.042)
  this.scrub.gain.setTargetAtTime(tyre.scrub, at, 0.019)
  this.squeal.gain.setTargetAtTime(tyre.squeal, at, 0.028)
  if (frame.landingCount !== this.landings && frame.landingSpeed > 1.5) {
    this.impact.gain.setTargetAtTime(Math.min(0.68, frame.landingSpeed * 0.13), at, 0.003)
    this.impact.gain.setTargetAtTime(0, at + 0.015, 0.048)
  }
  this.landings = frame.landingCount
}

export function onBoom(this: VoicesSession, strength: number, time = this.ctx.currentTime) {
  const at = Math.max(time, this.last)
  // A smaller explosion during a bigger one only adds its crack.
  const since = at - this.boomed.at
  if (strength < this.boomed.strength ? since < 1.2 : strength === this.boomed.strength && since < 0.1) {
    return this.bang({ crack: 1.2 * strength, thump: 0.8 * strength, decay: 0.06 }, at)
  }
  this.boomed = { at, strength }
  const levels = boomLevels(strength)
  for (const { gain: param } of [this.subGain, this.blast, this.debris, this.echo, this.bed]) param.cancelScheduledValues(at)
  for (const param of [this.sub.frequency, this.roar.frequency]) param.cancelScheduledValues(at)
  this.sub.frequency.setValueAtTime(levels.pitch, at)
  this.sub.frequency.exponentialRampToValueAtTime(levels.floor, at + levels.drop)
  this.roar.frequency.setValueAtTime(7000, at)
  this.roar.frequency.exponentialRampToValueAtTime(900, at + 0.18)
  if (levels.second) {
    this.roar.frequency.setValueAtTime(900, at + 0.21)
    this.roar.frequency.exponentialRampToValueAtTime(3500, at + 0.22)
  }
  this.roar.frequency.exponentialRampToValueAtTime(140, at + levels.roll)
  this.subGain.gain.setTargetAtTime(levels.sub, at, 0.004)
  this.subGain.gain.setTargetAtTime(0, at + 0.09, levels.body)
  this.blast.gain.setTargetAtTime(levels.blast, at, 0.002)
  this.blast.gain.setTargetAtTime(0, at + 0.08, levels.tail)
  this.debris.gain.setTargetAtTime(levels.debris, at + 0.06, 0.04)
  this.debris.gain.setTargetAtTime(0, at + (levels.second ? 0.62 : 0.3), 0.8 * levels.tail)
  if (levels.second) {
    this.blast.gain.setTargetAtTime(levels.second * levels.blast, at + 0.22, 0.003)
    this.blast.gain.setTargetAtTime(0, at + 0.3, levels.tail)
  }
  this.echo.gain.setTargetAtTime(levels.echo, at, 0.01)
  this.echo.gain.setTargetAtTime(0, at + levels.ring, 0.5)
  this.bed.gain.setTargetAtTime(levels.duck, at, 0.008)
  this.bed.gain.setTargetAtTime(1, at + levels.lull, 0.35)
}

// A steel panel hitting its stops.
export function onClang(this: VoicesSession, level: number, time = this.ctx.currentTime) {
  const at = Math.max(time, this.last)
  this.clang.gain.setTargetAtTime(0.25 * level, at, 0.001)
  this.clang.gain.setTargetAtTime(0, at + 0.005, 0.18)
}

export function onKnock(this: VoicesSession, level: number, time = this.ctx.currentTime) {
  const at = Math.max(time, this.last)
  this.knock.gain.setTargetAtTime(0.55 * level, at, 0.001)
  this.knock.gain.setTargetAtTime(0, at + 0.006, 0.03 + 0.03 * level)
}

export function onThud(this: VoicesSession, level: number, time = this.ctx.currentTime) {
  const at = Math.max(time, this.last)
  this.thud.gain.setTargetAtTime(1.3 * level, at, 0.004)
  this.thud.gain.setTargetAtTime(0, at + 0.03, 0.07 + 0.08 * level)
}

// With `seconds` it dies away by itself. Without, it holds its level.
export function onGrate(this: VoicesSession, level: number, seconds = 0, time = this.ctx.currentTime) {
  const at = Math.max(time, this.last)
  this.grate.gain.setTargetAtTime(0.34 * level, at, 0.008)
  if (seconds) this.grate.gain.setTargetAtTime(0, at + 0.3 * seconds, 0.35 * seconds)
}

// Bodywork sliding over the road. It holds its level.
export function onScreech(this: VoicesSession, level: number, time = this.ctx.currentTime) {
  this.screech.gain.setTargetAtTime(0.5 * level, Math.max(time, this.last), 0.03)
}

// How loud the tyres roll over paving stones, gravel and grass.
export function onRoll(this: VoicesSession, stone: number, gravel: number, grass: number, time = this.ctx.currentTime) {
  const at = Math.max(time, this.last)
  this.cobbles.gain.setTargetAtTime(1.3 * stone, at, 0.05)
  this.crunch.gain.setTargetAtTime(0.55 * gravel, at, 0.04)
  this.turf.gain.setTargetAtTime(0.3 * grass, at, 0.05)
}

export function onBrush(this: VoicesSession, level: number, time = this.ctx.currentTime) {
  const at = Math.max(time, this.last)
  this.leaves.gain.setTargetAtTime(0.32 * level, at, 0.012)
  this.leaves.gain.setTargetAtTime(0, at + 0.09, 0.09)
}

export function onTube(this: VoicesSession, level: number, pitch = 1, time = this.ctx.currentTime) {
  const at = Math.max(time, this.last)
  this.pipe.forEach((partial, i) => partial.frequency.setValueAtTime(this.pipes[i] * pitch, at))
  this.tube.gain.setTargetAtTime(0.2 * level, at, 0.001)
  this.tube.gain.setTargetAtTime(0, at + 0.008, 0.1 + 0.16 * level)
}

export function onIron(this: VoicesSession, level: number, time = this.ctx.currentTime) {
  const at = Math.max(time, this.last)
  this.iron.gain.setTargetAtTime(0.3 * level, at, 0.001)
  this.iron.gain.setTargetAtTime(0, at + 0.012, 0.12 + 0.22 * level)
}

export function onGlass(this: VoicesSession, level: number, time = this.ctx.currentTime) {
  const at = Math.max(time, this.last)
  this.glass.gain.setTargetAtTime(1.1 * level, at, 0.001)
  this.glass.gain.setTargetAtTime(0, at + 0.03, 0.13)
}

// A whole window: a sharp crash, and lumps that go on falling for a second and more.
export function onShatter(this: VoicesSession, level: number, time = this.ctx.currentTime) {
  const at = Math.max(time, this.last)
  this.crack.gain.setTargetAtTime(0.7 * level, at, 0.001)
  this.crack.gain.setTargetAtTime(0, at + 0.012, 0.03)
  this.glass.gain.setTargetAtTime(2.4 * level, at, 0.001)
  this.glass.gain.setTargetAtTime(0.5 * level, at + 0.04, 0.05)
  this.glass.gain.setTargetAtTime(0, at + 0.3, 0.25)
  this.tinkle.gain.setTargetAtTime(6 * level, at + 0.06, 0.05)
  this.tinkle.gain.setTargetAtTime(0, at + 0.4, 0.55)
}

// The harder it is, the longer it goes on splitting.
export function onWood(this: VoicesSession, level: number, time = this.ctx.currentTime) {
  const at = Math.max(time, this.last)
  this.wood.gain.setTargetAtTime(0.8 * level, at, 0.001)
  this.wood.gain.setTargetAtTime(0.12 * level, at + 0.015, 0.02)
  if (level > 0.5) this.wood.gain.setTargetAtTime(0.6 * level, at + 0.09, 0.002)
  this.wood.gain.setTargetAtTime(0, at + 0.11, 0.03 + 0.05 * level)
}

// A tyre running over a kerb. Short and quiet, because it is no impact.
export function onKerb(this: VoicesSession, level: number, time = this.ctx.currentTime) {
  const at = Math.max(time, this.last)
  this.kerb.gain.setTargetAtTime(0.35 + 0.5 * level, at, 0.001)
  this.kerb.gain.setTargetAtTime(0, at + 0.006, 0.011)
}

export function onSteam(this: VoicesSession, level: number, time = this.ctx.currentTime) {
  this.hot.gain.setTargetAtTime(0.1 * level, Math.max(time, this.last), 0.1)
}

// Loose metal dragging along the road.
export function onScrape(this: VoicesSession, level: number, time = this.ctx.currentTime) {
  this.drag.gain.setTargetAtTime(0.15 * level, Math.max(time, this.last), 0.04)
}

export function onHold(this: VoicesSession, voice: LastingVoice, level: number, time = this.ctx.currentTime) {
  this.lasting[voice].gain.setTargetAtTime(lastingLevels[voice] * level, Math.max(time, this.last), 0.04)
}

// It holds its level. A tired battery lets the pitch sink below 1.
export function onHorn(this: VoicesSession, level: number, pitch = 1, time = this.ctx.currentTime) {
  const at = Math.max(time, this.last)
  this.horn.gain.setTargetAtTime(0.34 * level, at, 0.012)
  this.reeds.forEach((reed, i) => reed.frequency.setTargetAtTime([415, 522][i] * pitch, at, 0.03))
}

export function onFire(this: VoicesSession, level: number, time = this.ctx.currentTime) {
  this.fire.gain.setTargetAtTime(0.22 * level, Math.max(time, this.last), 0.15)
}

// Steam forced through a crack. The pitch falls as the pressure drops.
export function onWhistle(this: VoicesSession, level: number, time = this.ctx.currentTime) {
  const at = Math.max(time, this.last)
  this.spout.frequency.setValueAtTime(2600, at)
  this.spout.frequency.exponentialRampToValueAtTime(1400, at + 2.5)
  this.whistle.gain.setTargetAtTime(0.12 * level, at, 0.02)
  this.whistle.gain.setTargetAtTime(0, at + 2.2, 0.3)
}

export function onBeep(this: VoicesSession, kind: keyof typeof beepNotes, time = this.ctx.currentTime) {
  const at = Math.max(time, this.last),
    { pitch, seconds } = beepNotes[kind]
  this.tones.forEach((tone, i) => tone.frequency.setValueAtTime(pitch * (i + 1), at))
  this.beep.gain.setTargetAtTime(0.3, at, 0.004)
  this.beep.gain.setTargetAtTime(0, at + seconds, 0.03)
}

export function onQuietRoad(this: VoicesSession, time = this.ctx.currentTime) {
  this.bed.gain.cancelScheduledValues(time)
  this.bed.gain.setTargetAtTime(0, time, 0.045)
}

export function onTally(this: VoicesSession, kind: 'count' | 'lock' | 'done', time = this.ctx.currentTime) {
  // The starting signal is over. Reuse its oscillators for short percussive sweeps.
  const at = Math.max(time, this.last)
  const [pitch, duration, level] = kind === 'count' ? [1650, 0.009, 0.083] : kind === 'lock' ? [960, 0.026, 0.15] : [2200, 0.085, 0.19]
  this.tones.forEach((tone, index) => {
    const start = pitch * (index + 1)
    tone.frequency.cancelScheduledValues(at)
    tone.frequency.setValueAtTime(start, at)
    tone.frequency.exponentialRampToValueAtTime(start * 0.46, at + duration)
  })
  this.beep.gain.cancelScheduledValues(at)
  this.beep.gain.setTargetAtTime(level, at, 0.001)
  this.beep.gain.setTargetAtTime(0, at + duration * 0.36, duration * 0.35)
}

// A loose part touching the road.
export function onTick(this: VoicesSession, level: number, time = this.ctx.currentTime) {
  const at = Math.max(time, this.last)
  this.tick.gain.setTargetAtTime(0.2 * level, at, 0.001)
  this.tick.gain.setTargetAtTime(0, at + 0.002, 0.02)
}

export function onPop(this: VoicesSession, strength: number, time?: number) {
  this.bang(popLevels(strength), time)
}

// The voice of slow motion, at a share of the normal speed: everything sinks and goes dark, and snaps back at 1.
export function onSlow(this: VoicesSession, rate: number, time = this.ctx.currentTime) {
  const at = Math.max(time, this.last),
    { cents, open } = slowLevels(rate),
    quick = rate === 1 ? 0.025 : 0.04
  for (const detune of this.pitches) detune.setTargetAtTime(cents, at, quick)
  this.veil.frequency.setTargetAtTime(Math.min(this.ctx.sampleRate / 2, open), at, quick)
}

export function onFade(this: VoicesSession) {
  this.volume.gain.setTargetAtTime(0, this.ctx.currentTime, 0.009)
}

export function onSetVolume(this: VoicesSession, level: number) {
  this.outputLevel = Math.max(0, Math.min(1, level))
  this.volume.gain.setTargetAtTime(this.outputLevel, this.ctx.currentTime, 0.015)
}

export function onDispose(this: VoicesSession) {
  for (const source of this.sources) {
    source.stop()
    source.disconnect()
  }
  this.master.disconnect()
  this.output.disconnect()
}
