import type { VoicesSession } from './sound-voices.ts'
import { beepNotes } from './sound.ts'

export function buildGlass(
  this: VoicesSession,
  ctx: BaseAudioContext,
  noise: AudioBufferSourceNode,
  explosion: WaveShaperNode,
  crackle: AudioBufferSourceNode,
) {
  // A pane that breaks: bright grains over a high ring.
  const splinters = this.filter('highpass', 4600, this.glass)
  crackle.connect(splinters)
  const pane = this.filter('bandpass', 6800, this.glass)
  pane.Q.value = 9
  noise.connect(pane)
  // Lumps of glass that rain on the road, each with a note of its own.
  for (const [pitch, sharp] of [
    [3900, 26],
    [5300, 34],
    [7400, 38],
  ]) {
    const note = this.filter('bandpass', pitch, this.tinkle)
    note.Q.value = sharp
    crackle.connect(note)
  }
  // Gravel is the same grains, denser, over a hiss.
  const grit = ctx.createGain()
  grit.gain.value = 1.5
  grit.connect(this.crunch)
  crackle.connect(this.filter('bandpass', 2400, grit))
  noise.connect(this.filter('bandpass', 1300, this.crunch))
  for (const [seconds, side] of [
    [0.17, -0.8],
    [0.29, 0.8],
  ]) {
    const delay = ctx.createDelay(0.5),
      again = ctx.createGain(),
      pan = ctx.createStereoPanner()
    delay.delayTime.value = seconds
    again.gain.value = 0.42
    pan.pan.value = side
    pan.connect(this.echo)
    const wall = this.filter('lowpass', 900, pan)
    explosion.connect(delay)
    delay.connect(again)
    again.connect(delay)
    delay.connect(wall)
  }
}

export function buildPole(this: VoicesSession, ctx: BaseAudioContext, noise: AudioBufferSourceNode) {
  // A hollow steel pole: higher, longer partials than a panel has.
  this.pipes = [623, 1716, 3364]
  this.pipe = this.pipes.map((frequency, i) => {
    const partial = ctx.createOscillator(),
      share = ctx.createGain()
    partial.frequency.value = frequency
    share.gain.value = [1, 0.6, 0.35][i]
    partial.connect(share)
    share.connect(this.tube)
    return partial
  })
  // Cast iron: a low toll that dies slowly, with a harsh edge.
  const toll = [146, 391, 803, 1370].map((frequency, i) => {
    const partial = ctx.createOscillator(),
      share = ctx.createGain()
    partial.type = 'triangle'
    partial.frequency.value = frequency
    share.gain.value = [1, 0.8, 0.45, 0.25][i]
    partial.connect(share)
    share.connect(this.iron)
    return partial
  })
  // Wood that splits: a hollow knock under a tearing crack.
  const trunk = [118, 263, 512].map(frequency => {
    const partial = ctx.createOscillator()
    partial.type = 'triangle'
    partial.frequency.value = frequency
    partial.connect(this.wood)
    return partial
  })
  noise.connect(this.filter('bandpass', 1500, this.wood))
  // The start signal: a clear note with its octave.
  this.tones = [
    [1, 1],
    [2, 0.35],
  ].map(([octave, level]) => {
    const tone = ctx.createOscillator(),
      share = ctx.createGain()
    tone.frequency.value = beepNotes.go.pitch * octave
    share.gain.value = level
    tone.connect(share)
    share.connect(this.beep)
    return tone
  })
  return { toll, trunk }
}

export function buildBlast(
  this: VoicesSession,
  ctx: BaseAudioContext,
  noise: AudioBufferSourceNode,
  sheet: OscillatorNode[],
  stone: OscillatorNode[],
  weight: OscillatorNode,
  wander: OscillatorNode,
  toll: OscillatorNode[],
  trunk: OscillatorNode[],
) {
  const crackle = this.explosionSources(ctx, noise)
  this.sources = [
    this.pulse,
    this.rumble,
    this.skip,
    noise,
    this.sub,
    crackle,
    ...sheet,
    ...stone,
    ...this.pipe,
    ...toll,
    ...trunk,
    ...this.reeds,
    weight,
    wander,
    ...this.tones,
  ]
  for (const source of this.sources) source.start()
}

export function explosionSources(this: VoicesSession, ctx: BaseAudioContext, noise: AudioBufferSourceNode) {
  // An explosion: a falling sub, a blast of noise that closes down, crackling
  // debris, and echoes from the buildings on both sides. Soft clipping makes it dense.
  const explosion = ctx.createWaveShaper()
  explosion.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(2.4 * (i / 512 - 1)))
  const loud = this.gain(this.volume)
  loud.gain.value = 1.4
  explosion.connect(loud)
  this.subGain = this.gain(explosion)
  this.blast = this.gain(explosion)
  this.debris = this.gain(explosion)
  this.echo = this.gain(this.volume)
  this.sub = ctx.createOscillator()
  this.sub.frequency.value = 70
  this.sub.connect(this.subGain)
  this.roar = this.filter('lowpass', 180, this.blast)
  noise.connect(this.roar)
  const crackle = ctx.createBufferSource()
  crackle.buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const grains = crackle.buffer.getChannelData(0)
  for (let i = 0; i < grains.length; i++) {
    // About 90 grains a second, each a click that dies within a millisecond or two.
    const born = Math.random() < 90 / ctx.sampleRate
    grains[i] = born ? (Math.random() < 0.5 ? -1 : 1) * (0.4 + 0.6 * Math.random()) : (grains[i - 1] ?? 0) * -0.94
  }
  crackle.loop = true
  crackle.connect(this.filter('lowpass', 5200, this.debris))
  this.buildGlass(ctx, noise, explosion, crackle)
  return crackle
}

export function buildSources(this: VoicesSession, ctx: BaseAudioContext) {
  const { noise, sheet } = this.createNoise(ctx)
  // Stone against bodywork: low partials that die at once, over a dull burst of noise.
  const stone = [172, 407, 731].map(frequency => {
    const partial = ctx.createOscillator()
    partial.type = 'triangle'
    partial.frequency.value = frequency
    partial.connect(this.knock)
    return partial
  })
  noise.connect(this.filter('bandpass', 520, this.knock))
  // A heavy stone falling on the ground.
  const weight = ctx.createOscillator()
  weight.frequency.value = 58
  weight.connect(this.thud)
  noise.connect(this.filter('lowpass', 130, this.thud))
  const wander = this.buildScrape(ctx, noise)
  // Rubber over the edge of a kerb: a low, muffled tap with no note in it.
  noise.connect(this.filter('lowpass', 110, this.kerb))
  noise.connect(this.filter('lowpass', 230, this.kerb))
  // Leaves and twigs whipping along the car: a dry rush.
  noise.connect(this.filter('bandpass', 2600, this.leaves))
  noise.connect(this.filter('highpass', 4200, this.leaves))
  const { toll, trunk } = this.buildPole(ctx, noise)
  // The horn of a small car: two reeds a third apart, sharp and nasal.
  this.horn = this.gain(this.bed)
  this.reeds = [415, 522].map(frequency => {
    const reed = ctx.createOscillator()
    reed.type = 'sawtooth'
    reed.frequency.value = frequency
    reed.connect(this.filter('bandpass', 1150, this.horn))
    return reed
  })
  this.buildBlast(ctx, noise, sheet, stone, weight, wander, toll, trunk)
}

export function buildVoices(this: VoicesSession, ctx: BaseAudioContext) {
  this.ctx = ctx
  this.buildMixer(ctx)
  // What lasts as long as the car is in that state. rasp: a loose part on the road. howl: a wing on a tyre. rim: a wheel without its tyre. jet: steam from the radiator.
  this.lasting = { rasp: this.gain(this.bed), howl: this.gain(this.bed), rim: this.gain(this.bed), jet: this.gain(this.bed) }
  this.drag = this.gain(this.bed)
  this.fire = this.gain(this.bed)
  this.beep = this.gain(this.volume)
  const miss = this.gain(this.motor)
  miss.gain.value = 1
  this.exhaust = this.filter('lowpass', 240, miss)
  this.pulse = ctx.createOscillator()
  this.rumble = ctx.createOscillator()
  this.skip = ctx.createOscillator()
  this.missDepth = ctx.createGain()
  this.missDepth.gain.value = 0
  this.missDepth.connect(miss.gain)
  const harmonics = new Float32Array([0, 1, 0.52, 0.31, 0.19, 0.11, 0.13, 0.07, 0.04, 0.06, 0.02, 0.03, 0.02])
  this.pulse.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(harmonics.length), harmonics))
  this.pulse.connect(this.exhaust)
  this.rumble.connect(this.mechanical)
  this.skip.connect(this.missDepth)
  this.buildSources(ctx)
}
