const magicalSoundShowerLevel = 0.18
const badTimesStart = 20
const badTimesBoost = 1.1
// Source seconds and base gains. The cue falls one second before the opening fade ends.
const badTimesEnvelope = [
  [badTimesStart, 0.562],
  [21, 0.418],
  [122, 0.418],
  [126, 0.62],
] as const
const envelopeSmoothing = 0.12
const nextStation = [1, 2, 0] as const
const previousStation = [2, 0, 1] as const
const trackIds = ['magical-sound-shower', 'bad-times'] as const
const historyKey = 'srb-race-radio-last-track'
type Track = 0 | 1

function badTimesLevel(seconds: number) {
  for (let i = 1; i < badTimesEnvelope.length; i++) {
    const [end, endLevel] = badTimesEnvelope[i]
    if (seconds >= end) continue
    const [start, startLevel] = badTimesEnvelope[i - 1]
    return startLevel + ((endLevel - startLevel) * (seconds - start)) / (end - start)
  }
  return badTimesEnvelope[badTimesEnvelope.length - 1][1]
}

function readLastTrack(): Track | undefined {
  try {
    const saved = window.localStorage.getItem(historyKey)
    if (saved === trackIds[0]) return 0
    if (saved === trackIds[1]) return 1
  } catch {
    // Storage may be unavailable; keep track of selections for this session.
  }
}

export function raceMusic(...args: ConstructorParameters<typeof RaceMusicSession>) {
  return new RaceMusicSession(...args).api()
}

class RaceMusicSession {
  signal
  random
  stations
  lastTrack
  station!: Track | 2 | undefined
  playingContext!: AudioContext | undefined
  audio!: HTMLAudioElement | undefined
  source!: MediaElementAudioSourceNode | undefined
  gain!: GainNode | undefined
  volume = 1
  constructor(urls: readonly [string, string], signal: AbortSignal, random = Math.random) {
    this.signal = signal
    this.random = random

    this.stations = [...urls, undefined] as const
    this.lastTrack = readLastTrack()

    signal.addEventListener('abort', this.stop, { once: true })
  }

  remember = (track: Track) => {
    this.lastTrack = track
    try {
      window.localStorage.setItem(historyKey, trackIds[track])
    } catch {}
  }

  prepare = () => {
    const url = this.station === undefined ? undefined : this.stations[this.station]
    if (!url) return
    if (this.audio) return this.audio
    try {
      const track = new Audio(url)
      track.loop = this.station === 0
      if (this.station === 1) {
        track.currentTime = badTimesStart
        track.onended = () => {
          track.currentTime = badTimesStart
          this.play(this.playingContext)
        }
        track.ontimeupdate = () => {
          if (!track.paused) this.updateGain(true)
        }
      }
      return (this.audio = track)
    } catch {
      return
    }
  }

  pauseTrack = () => {
    this.setGain(0)
    this.audio?.pause()
  }

  releaseTrack = () => {
    this.pauseTrack()
    this.source?.disconnect()
    this.gain?.disconnect()
    if (this.audio) {
      this.audio.onended = null
      this.audio.ontimeupdate = null
      this.audio.removeAttribute('src')
      this.audio.load()
    }
    this.audio = this.source = this.gain = undefined
  }

  setGain = (level: number) => {
    if (!this.gain) return
    this.gain.gain.cancelScheduledValues(0)
    this.gain.gain.value = level
  }

  updateGain = (smooth = false) => {
    if (!this.gain || !this.audio) return
    const level = (this.station === 1 ? badTimesLevel(this.audio.currentTime) * badTimesBoost : magicalSoundShowerLevel) * this.volume
    if (smooth) this.gain.gain.setTargetAtTime(level, this.gain.context.currentTime, envelopeSmoothing)
    else this.setGain(level)
  }

  stop = () => {
    this.station = this.playingContext = undefined
    this.releaseTrack()
  }

  play = (context: AudioContext | undefined) => {
    if (!context || this.station === undefined || this.signal.aborted) return
    this.playingContext = context
    const track = this.prepare()
    if (!track) return
    if (!this.gain) {
      try {
        const output = context.createGain()
        const input = context.createMediaElementSource(track)
        input.connect(output)
        output.connect(context.destination)
        this.source = input
        this.gain = output
      } catch {
        return
      }
    }
    if (track.paused) {
      this.updateGain()
      void track.play().catch(() => {})
    }
  }

  api() {
    const owner = this
    return {
      get station() {
        return owner.station
      },
      start() {
        if (owner.signal.aborted) return
        owner.stop()
        let track: Track
        if (owner.lastTrack === undefined) track = owner.random() < 0.5 ? 0 : 1
        else track = owner.lastTrack === 0 ? 1 : 0
        owner.station = track
        owner.remember(track)
      },
      cycle(direction: 1 | -1 = 1) {
        if (owner.station === undefined) return
        owner.releaseTrack()
        owner.station = direction === 1 ? nextStation[owner.station] : previousStation[owner.station]
        if (owner.station !== 2) owner.remember(owner.station)
        owner.play(owner.playingContext)
        return owner.station
      },
      play: owner.play,
      setVolume(level: number) {
        owner.volume = Math.max(0, Math.min(1, level))
        if (owner.audio && !owner.audio.paused) owner.updateGain()
      },
      pause() {
        owner.playingContext = undefined
        owner.pauseTrack()
      },
      stop: owner.stop,
    }
  }
}
