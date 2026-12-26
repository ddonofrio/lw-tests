const musicLevel = .18
const nextStation = [1, 2, 0] as const

export function raceMusic(urls: readonly [string, string], signal: AbortSignal, random = Math.random) {
  const stations = [...urls, undefined] as const
  let station: 0 | 1 | 2 | undefined
  let playingContext: AudioContext | undefined
  let audio: HTMLAudioElement | undefined
  let source: MediaElementAudioSourceNode | undefined
  let gain: GainNode | undefined
  let volume = 1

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
    gain.gain.value = musicLevel * volume
    if (track.paused) void track.play().catch(() => {})
  }

  signal.addEventListener('abort', stop, { once: true })

  return {
    start() {
      if (signal.aborted) return
      stop()
      station = random() < .5 ? 0 : 1
    },
    cycle() {
      if (station === undefined) return
      releaseTrack()
      station = nextStation[station]
      play(playingContext)
      return station
    },
    play,
    setVolume(level: number) {
      volume = Math.max(0, Math.min(1, level))
      if (gain && audio && !audio.paused) gain.gain.value = musicLevel * volume
    },
    pause() {
      playingContext = undefined
      pauseTrack()
    },
    stop,
  }
}
