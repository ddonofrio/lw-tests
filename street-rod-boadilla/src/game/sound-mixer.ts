import type { VoicesSession } from './sound-voices.ts'

export function startMotor(this: VoicesSession, count: number, rpm: number) {
  this.last = this.ctx.currentTime
  this.landings = count
  for (const param of this.parameters) param.cancelScheduledValues(this.last)
  this.pulse.frequency.setValueAtTime(rpm / 30, this.last)
  this.rumble.frequency.setValueAtTime(rpm / 60, this.last)
  this.skip.frequency.setValueAtTime(rpm / 120, this.last)
  this.missDepth.gain.setValueAtTime(0, this.last)
}

export function buildMixer(this: VoicesSession, ctx: BaseAudioContext) {
  this.master = ctx.createDynamicsCompressor()
  this.master.threshold.value = -10
  this.master.knee.value = 8
  this.master.ratio.value = 3
  this.master.attack.value = 0.003
  this.master.release.value = 0.1
  // Leave headroom for the compressor's automatic makeup gain.
  this.output = this.gain(ctx.destination)
  this.output.gain.value = 0.58
  // Closed in slow motion. Fully open it lets everything pass.
  this.veil = this.filter('lowpass', ctx.sampleRate / 2, this.output)
  this.veil.Q.value = 0
  this.master.connect(this.veil)
  this.volume = this.gain(this.master)
  // Everything but the explosions. It ducks under each one, as ears do.
  this.bed = this.gain(this.volume)
  this.bed.gain.value = 1
  this.motor = this.gain(this.bed)
  this.mechanical = this.gain(this.bed)
  this.intake = this.gain(this.bed)
  this.scrub = this.gain(this.bed)
  this.squeal = this.gain(this.bed)
  this.impact = this.gain(this.bed)
  this.crack = this.gain(this.bed)
  this.thump = this.gain(this.bed)
  this.grind = this.gain(this.bed)
  this.clang = this.gain(this.bed)
  this.hot = this.gain(this.bed)
  this.tick = this.gain(this.bed)
  this.whistle = this.gain(this.bed)
  this.knock = this.gain(this.bed)
  this.thud = this.gain(this.bed)
  this.grate = this.gain(this.bed)
  this.screech = this.gain(this.bed)
  this.cobbles = this.gain(this.bed)
  this.crunch = this.gain(this.bed)
  this.turf = this.gain(this.bed)
  this.kerb = this.gain(this.bed)
  this.leaves = this.gain(this.bed)
  this.tube = this.gain(this.bed)
  this.iron = this.gain(this.bed)
  this.glass = this.gain(this.bed)
  this.tinkle = this.gain(this.bed)
  this.wood = this.gain(this.bed)
}

export function buildScrape(this: VoicesSession, ctx: BaseAudioContext, noise: AudioBufferSourceNode) {
  // Bodywork scraping along stone.
  noise.connect(this.filter('bandpass', 1050, this.grate))
  const shriek = this.filter('bandpass', 2750, this.grate)
  shriek.Q.value = 5
  noise.connect(shriek)
  // A whole car sliding over the road on its bodywork: a tearing roar with a scream on top that wanders and flutters.
  const steel = ctx.createGain()
  const wander = ctx.createOscillator()
  const roam = ctx.createGain()
  const chatter = ctx.createGain()
  steel.gain.value = 0.8
  steel.connect(this.screech)
  noise.connect(this.filter('bandpass', 620, steel))
  for (const [pitch, sharp] of [
    [1720, 9],
    [2380, 13],
    [3650, 11],
  ]) {
    const cry = this.filter('bandpass', pitch, steel)
    cry.Q.value = sharp
    noise.connect(cry)
    roam.connect(cry.detune)
  }
  wander.frequency.value = 3.1
  wander.connect(roam)
  roam.gain.value = 190
  chatter.gain.value = 3
  noise.connect(this.filter('lowpass', 24, chatter))
  chatter.connect(steel.gain)
  // Tyres on paving stones: a low drone whose level flutters with the stones.
  const stones = ctx.createGain()
  const patter = ctx.createGain()
  stones.gain.value = 0.5
  stones.connect(this.cobbles)
  noise.connect(this.filter('lowpass', 170, stones))
  noise.connect(this.filter('bandpass', 310, stones))
  patter.gain.value = 5
  noise.connect(this.filter('lowpass', 34, patter))
  patter.connect(stones.gain)
  // Tyres pressing through grass and soil.
  noise.connect(this.filter('lowpass', 290, this.turf))
  noise.connect(this.filter('bandpass', 1900, this.turf))
  return wander
}

export function buildFlames(this: VoicesSession, ctx: BaseAudioContext, noise: AudioBufferSourceNode, flutter: GainNode) {
  this.spout.Q.value = 18
  noise.connect(this.spout)
  const metal = this.filter('bandpass', 3100, this.drag)
  metal.Q.value = 4
  noise.connect(metal)
  const body = this.filter('bandpass', 1500, this.lasting.rasp)
  const edge = this.filter('bandpass', 3600, this.lasting.rasp)
  body.Q.value = 2
  edge.Q.value = 5
  noise.connect(body)
  noise.connect(edge)
  noise.connect(this.filter('highpass', 2400, this.lasting.jet))
  // Rubber on sheet metal moans low, and its pitch wanders.
  for (const [frequency, q] of [
    [330, 14],
    [505, 18],
  ]) {
    const moan = this.filter('bandpass', frequency, this.lasting.howl)
    moan.Q.value = q
    noise.connect(moan)
    const drift = ctx.createGain()
    drift.gain.value = 0.16
    flutter.connect(drift)
    drift.connect(moan.frequency)
  }
  for (const [frequency, q] of [
    [240, 3],
    [1250, 7],
    [2900, 9],
  ]) {
    const ring = this.filter('bandpass', frequency, this.lasting.rim)
    ring.Q.value = q
    noise.connect(ring)
  }
  // The level of the flames wanders with slow noise, so they flutter.
  const flames = ctx.createGain()
  const flicker = ctx.createGain()
  flames.connect(this.fire)
  noise.connect(this.filter('lowpass', 380, flames))
  flicker.gain.value = 9
  noise.connect(this.filter('lowpass', 16, flicker))
  flicker.connect(flames.gain)
}

export function createNoise(this: VoicesSession, ctx: BaseAudioContext) {
  const noise = ctx.createBufferSource()
  noise.buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
  const samples = noise.buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  noise.loop = true
  // Broad road friction feeds two tyre resonances. Let them wander with
  // low-frequency noise so even a sustained lock has no fixed pitch.
  this.hiss = this.filter('bandpass', 620, this.scrub)
  noise.connect(this.hiss)
  this.lower = this.filter('bandpass', 690, this.squeal)
  this.upper = this.filter('bandpass', 1170, this.squeal)
  this.lower.Q.value = 16
  this.upper.Q.value = 23
  noise.connect(this.lower)
  noise.connect(this.upper)
  const flutter = ctx.createGain()
  flutter.gain.value = 2600
  noise.connect(this.filter('lowpass', 16, flutter))
  flutter.connect(this.lower.frequency)
  flutter.connect(this.upper.frequency)
  noise.connect(this.filter('bandpass', 540, this.intake))
  noise.connect(this.filter('lowpass', 160, this.impact))
  const snap = this.filter('bandpass', 1400, this.crack)
  snap.Q.value = 1.1
  noise.connect(snap)
  noise.connect(this.filter('lowpass', 220, this.thump))
  const scrape = this.filter('bandpass', 2200, this.grind)
  scrape.Q.value = 3
  noise.connect(scrape)
  noise.connect(this.filter('highpass', 3500, this.hot))
  const tap = this.filter('bandpass', 4200, this.tick)
  tap.Q.value = 6
  noise.connect(tap)
  this.spout = this.filter('bandpass', 2600, this.whistle)
  this.buildFlames(ctx, noise, flutter)
  // Three partials that do not line up ring like sheet metal.
  const sheet = [410, 1132, 2214].map(frequency => {
    const partial = ctx.createOscillator()
    partial.type = 'triangle'
    partial.frequency.value = frequency
    partial.connect(this.clang)
    return partial
  })
  return { noise, sheet }
}
