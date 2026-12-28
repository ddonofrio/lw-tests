import { greeting, type Beat, type Chapter } from './chapter.ts'

export function crowdLevel(beat: Beat, time: number) {
  if (beat === 'lot') {
    const t = Math.min(1, time / greeting)
    return 1 - t * t * (3 - 2 * t)
  }
  return ['walk', 'offer', 'appeal', 'again', 'loan', 'pay', 'exit'].includes(beat) ? 1 : 0
}

// Heel impact, then a softer rubber sole and a short reflection off the lockers.
export function shoe(rate: number, indoor: boolean, seed: number) {
  const samples = new Float32Array(Math.ceil(0.32 * rate))
  let grain = 0,
    floor = 0
  const pitch = 86 + seed * 7
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate,
      toe = Math.max(0, t - 0.061)
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    grain += (noise - grain) * 0.27
    floor += (grain - floor) * 0.062
    const tap = Math.min(1, t * 800) * Math.exp(-t * 38)
    const sole = Math.min(1, toe * 250) * Math.exp(-toe * 28)
    const body = Math.sin(2 * Math.PI * (pitch * t + 1.5 * (1 - Math.exp(-45 * t))))
    samples[i] =
      0.4 * ((body * 0.11 + floor * 0.9 + grain * 0.14) * tap + (grain * 0.26 + floor * 0.52 + noise * (indoor ? 0.013 : 0.1)) * sole)
    if (indoor && i > rate * 0.043) samples[i] += 0.18 * samples[i - Math.round(rate * 0.043)]
  }
  return samples
}

function shoes(ctx: AudioContext, indoor: boolean) {
  return [1, 2, 3, 4].map(seed => {
    const data = shoe(ctx.sampleRate, indoor, seed)
    const buffer = ctx.createBuffer(1, data.length, ctx.sampleRate)
    buffer.getChannelData(0).set(data)
    return buffer
  })
}

async function murmur(ctx: AudioContext, signal: AbortSignal) {
  const url = new URL('../../../game/assets/audio/freetimhortons-18701.mp3', import.meta.url)
  const response = await fetch(url, { signal })
  const buffer = await ctx.decodeAudioData(await response.arrayBuffer())
  for (let i = 0; i < buffer.numberOfChannels; i++) {
    const samples = buffer.getChannelData(i)
    const fade = Math.floor(buffer.sampleRate * 0.015)
    for (let n = 0; n < fade; n++) {
      samples[n] *= n / fade
      samples[samples.length - 1 - n] *= n / fade
    }
  }
  return buffer
}

function ambience(ctx: AudioContext, output: GainNode) {
  const room = ctx.createGain()
  room.gain.value = 0
  room.connect(output)
  const life = new AbortController()
  let crowd: AudioBufferSourceNode | undefined
  void murmur(ctx, life.signal)
    .then(buffer => {
      if (life.signal.aborted) return
      crowd = ctx.createBufferSource()
      crowd.buffer = buffer
      crowd.loop = true
      crowd.connect(room)
      crowd.start()
    })
    .catch(() => {}) // A missing recording must leave the steps and choices usable.
  function stop() {
    if (life.signal.aborted) return
    life.abort()
    crowd?.stop()
    crowd?.disconnect()
    crowd = undefined
    room.disconnect()
  }
  return {
    stop,
    level(value: number) {
      if (!value) stop()
      else room.gain.setTargetAtTime(0.57 * value, ctx.currentTime, 0.025)
    },
  }
}

export function chapterSound(ctx: AudioContext, chapter: Chapter, volumes: { master: number; effects: number }) {
  const output = ctx.createGain()
  output.connect(ctx.destination)
  const crowd = ambience(ctx, output)
  const inside = shoes(ctx, true),
    outside = shoes(ctx, false)
  let index = 0,
    paused = false
  return {
    step(side: number) {
      const source = ctx.createBufferSource()
      const buffers = chapter.beat === 'walk' || chapter.beat === 'exit' ? inside : outside
      source.buffer = buffers[index++ % buffers.length]
      source.playbackRate.value = 0.965 + Math.random() * 0.07
      const pan = ctx.createStereoPanner()
      pan.pan.value = side * 0.24
      source.connect(pan).connect(output)
      source.onended = () => {
        source.disconnect()
        pan.disconnect()
      }
      source.start()
    },
    update() {
      if (paused && ctx.state === 'suspended') void ctx.resume().catch(() => {})
      paused = false
      output.gain.value = volumes.master * volumes.effects
      crowd.level(crowdLevel(chapter.beat, chapter.time))
    },
    pause() {
      paused = true
      output.gain.value = 0
    },
    dispose() {
      crowd.stop()
      output.disconnect()
      if (ctx.state === 'running') void ctx.suspend().catch(() => {})
    },
  }
}
