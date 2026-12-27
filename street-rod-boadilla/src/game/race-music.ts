const magicalSoundShowerLevel = .18
const badTimesStart = 20
const badTimesBoost = 1.1
// Source seconds and base gains. The cue falls one second before the opening fade ends.
const badTimesEnvelope = [
  [badTimesStart, .562], [21, .418], [122, .418], [126, .62],
] as const
const envelopeSmoothing = .12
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
    return startLevel + (endLevel - startLevel) * (seconds - start) / (end - start)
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

export function raceMusic(urls: readonly [string, string], signal: AbortSignal, random = Math.random) {
  const stations = [...urls, undefined] as const
  let lastTrack = readLastTrack()
  let station: Track | 2 | undefined
  let playingContext: AudioContext | undefined
  let audio: HTMLAudioElement | undefined
  let source: MediaElementAudioSourceNode | undefined
  let gain: GainNode | undefined
  let volume = 1

  function remember(track: Track) {
    lastTrack = track
    try { window.localStorage.setItem(historyKey, trackIds[track]) } catch {}
  }

  function prepare() {
    const url = station === undefined ? undefined : stations[station]
    if (!url) return
    if (audio) return audio
    try {
      const track = new Audio(url)
      track.loop = station === 0
      if (station === 1) {
        track.currentTime = badTimesStart
        track.onended = () => {
          track.currentTime = badTimesStart
          play(playingContext)
        }
        track.ontimeupdate = () => {
          if (!track.paused) updateGain(true)
        }
      }
      return audio = track
    } catch {
      return
    }
  }

  function pauseTrack() {
    setGain(0)
    audio?.pause()
  }

  function releaseTrack() {
    pauseTrack()
    source?.disconnect()
    gain?.disconnect()
    if (audio) {
      audio.onended = null
      audio.ontimeupdate = null
      audio.removeAttribute('src')
      audio.load()
    }
    audio = source = gain = undefined
  }

  function setGain(level: number) {
    if (!gain) return
    gain.gain.cancelScheduledValues(0)
    gain.gain.value = level
  }

  function updateGain(smooth = false) {
    if (!gain || !audio) return
    const level = (station === 1 ? badTimesLevel(audio.currentTime) * badTimesBoost : magicalSoundShowerLevel) * volume
    if (smooth) gain.gain.setTargetAtTime(level, gain.context.currentTime, envelopeSmoothing)
    else setGain(level)
  }

  function stop() {
    station = playingContext = undefined
    releaseTrack()
  }

  function play(context: AudioContext | undefined) {
    if (!context || station === undefined || signal.aborted) return
    playingContext = context
    const track = prepare()
    if (!track) return
    if (!gain) {
      try {
        const output = context.createGain()
        const input = context.createMediaElementSource(track)
        input.connect(output)
        output.connect(context.destination)
        source = input
        gain = output
      } catch {
        return
      }
    }
    if (track.paused) {
      updateGain()
      void track.play().catch(() => {})
    }
  }

  signal.addEventListener('abort', stop, { once: true })

  return {
    get station() { return station },
    start() {
      if (signal.aborted) return
      stop()
      let track: Track
      if (lastTrack === undefined) track = random() < .5 ? 0 : 1
      else track = lastTrack === 0 ? 1 : 0
      station = track
      remember(track)
    },
    cycle(direction: 1 | -1 = 1) {
      if (station === undefined) return
      releaseTrack()
      station = direction === 1 ? nextStation[station] : previousStation[station]
      if (station !== 2) remember(station)
      play(playingContext)
      return station
    },
    play,
    setVolume(level: number) {
      volume = Math.max(0, Math.min(1, level))
      if (audio && !audio.paused) updateGain()
    },
    pause() {
      playingContext = undefined
      pauseTrack()
    },
    stop,
  }
}
