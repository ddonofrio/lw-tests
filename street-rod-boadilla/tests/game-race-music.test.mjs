import assert from 'node:assert/strict'
import test from 'node:test'
import { raceMusic } from '../src/game/race-music.ts'

function mockPlayback(t) {
  const original = globalThis.Audio
  const ramps = []
  const cancellations = []
  const level = mockLevel(ramps, cancellations)
  const playbacks = []
  const tracks = []
  let blocked = false
  let disconnects = 0
  const context = {
    currentTime: 1,
    createMediaElementSource: () => ({
      connect() {},
      disconnect() {
        disconnects++
      },
    }),
    createGain: () => ({
      context,
      gain: level,
      connect() {},
      disconnect() {
        disconnects++
      },
    }),
  }
  mockAudio(level, playbacks, tracks, () => blocked)

  const owner = new AbortController()
  t.after(() => {
    owner.abort()
    if (original === undefined) delete globalThis.Audio
    else globalThis.Audio = original
  })
  return {
    owner,
    context,
    level,
    tracks,
    playbacks,
    ramps,
    cancellations,
    setBlocked(value) {
      blocked = value
    },
    disconnects: () => disconnects,
  }
}

function mockLevel(ramps, cancellations) {
  const level = {
    value: 1,
    cancelScheduledValues(time) {
      cancellations.push(time)
    },
    setTargetAtTime(value, time, smoothing) {
      ramps.push({ value, time, smoothing })
    },
  }
  return level
}

function mockAudio(level, playbacks, tracks, blocked) {
  globalThis.Audio = class {
    constructor(url) {
      tracks.push(this)
      this.url = url
      this.paused = true
      this.currentTime = 0
    }
    play() {
      if (blocked()) return Promise.reject(new Error('Autoplay blocked'))
      this.paused = false
      playbacks.push({ level: level.value, position: this.currentTime, url: this.url })
      assert.equal(tracks.filter(track => !track.paused).length, 1)
      return Promise.resolve()
    }
    pause() {
      this.paused = true
    }
    advance(seconds) {
      this.currentTime = seconds
      this.ontimeupdate?.()
    }
    removeAttribute(name) {
      assert.equal(name, 'src')
      this.url = undefined
    }
    load() {
      this.currentTime = 0
    }
  }
}

function mockStorage(t, open) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      get localStorage() {
        return open()
      },
    },
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'window', original)
    else delete globalThis.window
  })
}

test('race music keeps its track through pause and alternates on starts without storage', async t => {
  const { owner, context, level, tracks, playbacks, setBlocked, disconnects } = mockPlayback(t)
  mockStorage(t, () => {
    throw new Error('Storage access denied')
  })
  const original = 'magical-sound-shower-cover.mp3'
  const badTimes = 'bad-times-cover.mp3'
  const draws = [0.499]
  t.mock.method(Math, 'random', () => {
    assert.ok(draws.length > 0, 'unexpected extra draw')
    return draws.shift()
  })
  const music = raceMusic([original, badTimes], owner.signal)
  music.play(context)
  assert.deepEqual(tracks, [])
  assert.equal(draws.length, 1)
  music.start()
  music.play(undefined)
  assert.equal(draws.length, 0)
  assert.deepEqual(playbacks, [])

  await checkBlockedPlayback(context, level, tracks, playbacks, setBlocked, disconnects, original, draws, music)

  for (const url of [badTimes, original, badTimes]) {
    music.start()
    music.play(context)
    const level = url === badTimes ? 0.562 * 1.1 * 0.5 : 0.09
    assert.deepEqual(playbacks.at(-1), { level, position: url === badTimes ? 20 : 0, url })
  }
  assert.deepEqual(draws, [])
  assert.equal(tracks.length, 4)
  owner.abort()
  assert.equal(disconnects(), 8)
  assert.ok(tracks.every(track => track.paused && track.url === undefined))
  music.start()
  music.play(context)
  assert.equal(tracks.length, 4)
})

async function checkBlockedPlayback(context, level, tracks, playbacks, setBlocked, disconnects, original, draws, music) {
  setBlocked(true)
  music.play(context)
  await Promise.resolve()
  assert.deepEqual(playbacks, [])
  setBlocked(false)
  music.play(context)
  assert.equal(tracks.length, 1)
  const [audio] = tracks
  assert.equal(audio.url, original)
  assert.equal(audio.loop, true)
  assert.equal(audio.paused, false)
  assert.equal(playbacks.length, 1)
  assert.ok(playbacks[0].level > 0 && playbacks[0].level < 0.4)
  assert.equal(playbacks[0].position, 0)
  audio.currentTime = 0.75
  await Promise.resolve()
  music.play(context)
  assert.equal(playbacks.length, 1)
  assert.equal(audio.currentTime, 0.75)
  music.pause()
  assert.equal(level.value, 0)
  assert.equal(audio.currentTime, 0.75)
  music.setVolume(0)
  music.play(context)
  assert.equal(playbacks.at(-1).position, 0.75)
  assert.equal(level.value, 0)
  music.setVolume(0.5)
  assert.equal(level.value, playbacks[0].level * 0.5)
  assert.equal(draws.length, 0)

  music.stop()
  assert.equal(audio.paused, true)
  assert.equal(audio.currentTime, 0)
  assert.equal(audio.url, undefined)
  music.play(context)
  assert.equal(tracks.length, 1)
  assert.equal(disconnects(), 2)
}

test('Bad Times starts and repeats at 20 seconds but resumes where paused', t => {
  const { owner, context, tracks, playbacks } = mockPlayback(t)
  const music = raceMusic(['magical', 'bad-times'], owner.signal, () => 0.5)
  music.start()
  music.play(context)
  const [track] = tracks
  assert.deepEqual(playbacks[0], { level: 0.562 * 1.1, position: 20, url: 'bad-times' })
  assert.equal(track.loop, false)
  track.advance(45)
  music.pause()
  music.play(context)
  assert.deepEqual(playbacks[1], { level: 0.418 * 1.1, position: 45, url: 'bad-times' })
  track.paused = true
  track.onended()
  assert.deepEqual(playbacks[2], playbacks[0])
  music.stop()
  assert.equal(track.onended, null)
})

test('race radio cycles from the current track, releases Off, and starts each selection at its cue', t => {
  const { owner, context, tracks, level, playbacks, disconnects } = mockPlayback(t)
  const original = 'magical-sound-shower-cover.mp3'
  const badTimes = 'bad-times-cover.mp3'
  let draws = 0
  const music = raceMusic([original, badTimes], owner.signal, () => {
    draws++
    return 0.5
  })

  checkCycle(context, tracks, level, playbacks, disconnects, original, badTimes, () => draws, music)

  music.stop()
  assert.equal(music.cycle(), undefined)
  music.play(context)
  assert.equal(tracks.length, 4)
  assert.equal(disconnects(), 8)

  music.start()
  assert.equal(music.cycle(), 2) // Select Off before playback is available.
  music.play(context)
  assert.equal(tracks.length, 4)
  music.pause()
  music.cycle() // Changing from a paused Off still waits for play.
  assert.equal(tracks.length, 4)
  music.play(context)
  assert.deepEqual(playbacks.at(-1), { level: 0.09, position: 0, url: original })
  assert.equal(draws, 1)
})

function checkCycle(context, tracks, level, playbacks, disconnects, original, badTimes, draws, music) {
  assert.equal(music.cycle(), undefined)
  music.play(context)
  assert.equal(draws(), 0)
  assert.deepEqual(tracks, [])

  music.start()
  music.play(context)
  assert.deepEqual(playbacks.at(-1), { level: 0.562 * 1.1, position: 20, url: badTimes })
  const first = tracks[0]
  first.currentTime = 32
  assert.equal(music.cycle(), 2) // Off
  assert.equal(first.paused, true)
  assert.equal(first.url, undefined)
  assert.equal(disconnects(), 2)
  music.play(context)
  assert.equal(tracks.length, 1)

  music.setVolume(0)
  assert.equal(music.cycle(), 0) // Magical Sound Shower, still muted
  assert.deepEqual(playbacks.at(-1), { level: 0, position: 0, url: original })
  tracks[1].currentTime = 7
  music.setVolume(0.5)
  assert.equal(level.value, 0.09)
  assert.equal(music.cycle(), 1) // Bad Times, from its cue
  assert.deepEqual(playbacks.at(-1), { level: 0.562 * 1.1 * 0.5, position: 20, url: badTimes })
  music.setVolume(0.25)
  assert.equal(level.value, 0.562 * 1.1 * 0.25)
  music.setVolume(0.5)

  music.pause()
  music.cycle() // Off
  music.cycle() // Magical Sound Shower, still paused
  assert.equal(tracks.length, 3)
  assert.equal(disconnects(), 6)
  assert.ok(tracks.every(track => track.paused && track.url === undefined))
  music.play(context)
  assert.deepEqual(playbacks.at(-1), { level: 0.09, position: 0, url: original })
  tracks[3].currentTime = 4
  music.pause()
  music.play(context)
  assert.equal(playbacks.at(-1).position, 4)
  assert.equal(draws(), 1)
}

test('the Bad Times envelope follows playback and leaves mute, pause and station changes in control', t => {
  const { owner, context, level, tracks, ramps, cancellations } = mockPlayback(t)
  const music = raceMusic(['magical-sound-shower-cover.mp3', 'bad-times-cover.mp3'], owner.signal, () => 0.5)
  music.start()
  music.play(context)
  const [badTimes] = tracks

  badTimes.advance(20.5)
  assert.deepEqual(ramps.at(-1), { value: 0.49 * 1.1, time: 1, smoothing: 0.12 })
  badTimes.advance(30)
  assert.equal(ramps.at(-1).value, 0.418 * 1.1)
  badTimes.advance(124)
  assert.equal(ramps.at(-1).value, 0.519 * 1.1)
  badTimes.advance(140)
  assert.equal(ramps.at(-1).value, 0.62 * 1.1)

  music.setVolume(0)
  assert.equal(cancellations.at(-1), 0)
  assert.equal(level.value, 0)
  badTimes.advance(141)
  assert.equal(ramps.at(-1).value, 0)
  music.setVolume(0.5)
  assert.equal(level.value, 0.62 * 1.1 * 0.5)
  music.pause()
  assert.equal(level.value, 0)
  const scheduled = ramps.length
  badTimes.advance(40)
  assert.equal(ramps.length, scheduled)
  music.play(context)
  assert.equal(level.value, 0.418 * 1.1 * 0.5)

  assert.equal(music.cycle(), 2) // Off
  assert.equal(level.value, 0)
  assert.equal(badTimes.ontimeupdate, null)
  assert.equal(music.cycle(), 0) // Magical Sound Shower has a constant level.
  tracks[1].advance(14)
  assert.equal(level.value, 0.09)
  assert.equal(ramps.length, scheduled)
})

test('race music remembers the last selected track across reloads in both directions, including Radio Off', t => {
  const { owner, context, playbacks } = mockPlayback(t)
  const key = 'srb-race-radio-last-track'
  const values = new Map([[key, 'off']])
  mockStorage(t, () => ({
    getItem: key => values.get(key),
    setItem: (key, value) => values.set(key, value),
  }))

  const urls = ['magical-sound-shower-cover.mp3', 'bad-times-cover.mp3']
  const music = raceMusic(urls, owner.signal, () => 0.499)
  music.start()
  music.play(context)
  assert.equal(playbacks.at(-1).url, urls[0])
  assert.equal(values.get(key), 'magical-sound-shower')
  assert.equal(music.station, 0)
  assert.equal(music.cycle(-1), 2)
  assert.equal(music.station, 2)
  assert.equal(values.get(key), 'magical-sound-shower')
  assert.equal(music.cycle(-1), 1)
  assert.deepEqual(playbacks.at(-1), { level: 0.562 * 1.1, position: 20, url: urls[1] })
  assert.equal(values.get(key), 'bad-times')
  assert.equal(music.cycle(-1), 0)
  assert.deepEqual(playbacks.at(-1), { level: 0.18, position: 0, url: urls[0] })
  music.stop()
  assert.equal(music.station, undefined)

  const reloaded = raceMusic(urls, owner.signal, () => assert.fail('storage should replace the draw'))
  for (const url of [urls[1], urls[0], urls[1]]) {
    reloaded.start()
    reloaded.play(context)
    assert.equal(playbacks.at(-1).url, url)
  }
})

test('race music keeps using memory when storage writes fail', t => {
  const { owner, context, playbacks } = mockPlayback(t)
  mockStorage(t, () => ({
    getItem: () => 'magical-sound-shower',
    setItem: () => {
      throw new Error('Storage quota exceeded')
    },
  }))

  const urls = ['magical-sound-shower-cover.mp3', 'bad-times-cover.mp3']
  const music = raceMusic(urls, owner.signal, () => assert.fail('the stored track should seed memory'))
  for (const url of [urls[1], urls[0], urls[1]]) {
    music.start()
    music.play(context)
    assert.equal(playbacks.at(-1).url, url)
    music.stop()
  }
})
