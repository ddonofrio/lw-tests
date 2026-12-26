import assert from 'node:assert/strict'
import test from 'node:test'
import { raceMusic } from '../src/game/race-music.ts'

function mockPlayback(t) {
  const original = globalThis.Audio
  const level = { value: 1 }
  const playbacks = []
  const tracks = []
  let blocked = false
  let disconnects = 0
  const context = {
    createMediaElementSource: () => ({ connect() {}, disconnect() { disconnects++ } }),
    createGain: () => ({ gain: level, connect() {}, disconnect() { disconnects++ } }),
  }
  globalThis.Audio = class {
    constructor(url) {
      tracks.push(this)
      this.url = url
      this.paused = true
      this.currentTime = 0
    }
    play() {
      if (blocked) return Promise.reject(new Error('Autoplay blocked'))
      this.paused = false
      playbacks.push({ level: level.value, position: this.currentTime, url: this.url })
      assert.equal(tracks.filter(track => !track.paused).length, 1)
      return Promise.resolve()
    }
    pause() { this.paused = true }
    removeAttribute(name) { assert.equal(name, 'src'); this.url = undefined }
    load() { this.currentTime = 0 }
  }

  const owner = new AbortController()
  t.after(() => {
    owner.abort()
    if (original === undefined) delete globalThis.Audio
    else globalThis.Audio = original
  })
  return {
    owner, context, level, tracks, playbacks,
    setBlocked(value) { blocked = value },
    disconnects: () => disconnects,
  }
}

test('race music draws once per run and keeps the same track through pause and volume changes', async t => {
  const { owner, context, level, tracks, playbacks, setBlocked, disconnects } = mockPlayback(t)
  const original = 'magical-sound-shower-cover.mp3'
  const badTimes = 'bad-times-cover.mp3'
  const draws = [0, .499, .5, .999]
  t.mock.method(Math, 'random', () => {
    assert.ok(draws.length > 0, 'unexpected extra draw')
    return draws.shift()
  })
  const music = raceMusic([original, badTimes], owner.signal)
  music.play(context)
  assert.deepEqual(tracks, [])
  assert.equal(draws.length, 4)
  music.start()
  music.play(undefined)
  assert.equal(draws.length, 3)
  assert.deepEqual(playbacks, [])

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
  assert.ok(playbacks[0].level > 0 && playbacks[0].level < .4)
  assert.equal(playbacks[0].position, 0)
  audio.currentTime = .75
  await Promise.resolve()
  music.play(context)
  assert.equal(playbacks.length, 1)
  assert.equal(audio.currentTime, .75)
  music.pause()
  assert.equal(level.value, 0)
  assert.equal(audio.currentTime, .75)
  music.setVolume(0)
  music.play(context)
  assert.equal(playbacks.at(-1).position, .75)
  assert.equal(level.value, 0)
  music.setVolume(.5)
  assert.equal(level.value, playbacks[0].level * .5)
  assert.equal(draws.length, 3)

  music.stop()
  assert.equal(audio.paused, true)
  assert.equal(audio.currentTime, 0)
  assert.equal(audio.url, undefined)
  music.play(context)
  assert.equal(tracks.length, 1)
  assert.equal(disconnects(), 2)

  // Every new run, including a retry, makes an independent draw.
  for (const url of [original, badTimes, badTimes]) {
    music.start()
    music.play(context)
    assert.deepEqual(playbacks.at(-1), { level: playbacks[0].level * .5, position: 0, url })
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

test('race radio cycles from the current track, releases Off, and starts each selection at zero', t => {
  const { owner, context, tracks, level, playbacks, disconnects } = mockPlayback(t)
  const original = 'magical-sound-shower-cover.mp3'
  const badTimes = 'bad-times-cover.mp3'
  let draws = 0
  const music = raceMusic([original, badTimes], owner.signal, () => {
    draws++
    return .5
  })

  assert.equal(music.cycle(), undefined)
  music.play(context)
  assert.equal(draws, 0)
  assert.deepEqual(tracks, [])

  music.start()
  music.play(context)
  assert.equal(playbacks.at(-1).url, badTimes)
  const first = tracks[0]
  first.currentTime = 12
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
  music.setVolume(.5)
  assert.equal(level.value, playbacks[0].level * .5)
  assert.equal(music.cycle(), 1) // Bad Times, from the beginning
  assert.deepEqual(playbacks.at(-1), { level: playbacks[0].level * .5, position: 0, url: badTimes })

  music.pause()
  music.cycle() // Off
  music.cycle() // Magical Sound Shower, still paused
  assert.equal(tracks.length, 3)
  assert.equal(disconnects(), 6)
  assert.ok(tracks.every(track => track.paused && track.url === undefined))
  music.play(context)
  assert.deepEqual(playbacks.at(-1), { level: playbacks[0].level * .5, position: 0, url: original })
  tracks[3].currentTime = 4
  music.pause()
  music.play(context)
  assert.equal(playbacks.at(-1).position, 4)
  assert.equal(draws, 1)

  music.stop()
  assert.equal(music.cycle(), undefined)
  music.play(context)
  assert.equal(tracks.length, 4)
  assert.equal(disconnects(), 8)

  music.start()
  music.cycle() // Select Off before playback is available.
  music.play(context)
  assert.equal(tracks.length, 4)
  music.pause()
  music.cycle() // Changing from a paused Off still waits for play.
  assert.equal(tracks.length, 4)
  music.play(context)
  assert.deepEqual(playbacks.at(-1), { level: playbacks[0].level * .5, position: 0, url: original })
  assert.equal(draws, 2)
})
