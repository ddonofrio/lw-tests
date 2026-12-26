// Compensate for Bad Times measuring 7.6 LU quieter than Magical Sound Shower.
const stationLevels = [.18, .432, 0] as const
const nextStation = [1, 2, 0] as const
const trackIds = ['magical-sound-shower', 'bad-times'] as const
const historyKey = 'srb-race-radio-last-track'
type Track = 0 | 1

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
      track.loop = true
      return audio = track
    } catch {
      return
    }
  }

  function pauseTrack() {
    if (gain) gain.gain.value = 0
    audio?.pause()
  }

  function releaseTrack() {
    pauseTrack()
    source?.disconnect()
    gain?.disconnect()
    audio?.removeAttribute('src')
    audio?.load()
    audio = source = gain = undefined
  }

  function updateGain() {
    if (gain && station !== undefined) gain.gain.value = stationLevels[station] * volume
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
    updateGain()
    if (track.paused) void track.play().catch(() => {})
  }

  signal.addEventListener('abort', stop, { once: true })

  return {
    start() {
      if (signal.aborted) return
      stop()
      let track: Track
      if (lastTrack === undefined) track = random() < .5 ? 0 : 1
      else track = lastTrack === 0 ? 1 : 0
      station = track
      remember(track)
    },
    cycle() {
      if (station === undefined) return
      releaseTrack()
      station = nextStation[station]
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
