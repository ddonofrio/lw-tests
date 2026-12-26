const musicLevel = .18

export function raceMusic(urls: readonly [string, string], signal: AbortSignal, random = Math.random) {
  let url: string | undefined
  let audio: HTMLAudioElement | undefined
  let source: MediaElementAudioSourceNode | undefined
  let gain: GainNode | undefined
  let volume = 1

  function prepare() {
    if (!url || signal.aborted) return
    if (audio) return audio
    try {
      const track = new Audio(url)
      track.loop = true
      return audio = track
    } catch {
      return
    }
  }

  function pause() {
    if (gain) gain.gain.value = 0
    audio?.pause()
  }

  function stop() {
    pause()
    source?.disconnect()
    gain?.disconnect()
    audio?.removeAttribute('src')
    audio?.load()
    url = undefined
    audio = source = gain = undefined
  }

  signal.addEventListener('abort', stop, { once: true })

  return {
    start() {
      if (signal.aborted) return
      stop()
      url = urls[random() < .5 ? 0 : 1]
    },
    play(context: AudioContext | undefined) {
      if (!context) return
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
    },
    setVolume(level: number) {
      volume = Math.max(0, Math.min(1, level))
      if (gain && audio && !audio.paused) gain.gain.value = musicLevel * volume
    },
    pause,
    stop,
  }
}
