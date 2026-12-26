import assert from 'node:assert/strict'
import test from 'node:test'
import { raceMusic } from '../src/game/race-music.ts'

test('race music draws once per run and keeps the same track through pause and volume changes', async () => {
  const original = globalThis.Audio
  const level = { value: 1 }
  const playbacks = []
  const tracks = []
  const draws = [0, .5, .499, .999]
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
  try {
    const music = raceMusic(['cover.mp3', 'bad-times.mp3'], owner.signal, () => {
      assert.ok(draws.length > 0, 'unexpected extra draw')
      return draws.shift()
    })
    music.play(context)
    assert.deepEqual(tracks, [])
    assert.equal(draws.length, 4)
    music.start()
    music.play(undefined)
    assert.equal(draws.length, 3)
    assert.deepEqual(playbacks, [])

    blocked = true
    music.play(context)
    await Promise.resolve()
    assert.deepEqual(playbacks, [])
    blocked = false
    music.play(context)
    assert.equal(tracks.length, 1)
    const [audio] = tracks
    assert.equal(audio.url, 'cover.mp3')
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
    assert.equal(disconnects, 2)

    // Every new run, including a retry, makes an independent draw.
    for (const url of ['bad-times.mp3', 'cover.mp3', 'bad-times.mp3']) {
      music.start()
      music.play(context)
      assert.deepEqual(playbacks.at(-1), { level: playbacks[0].level * .5, position: 0, url })
    }
    assert.deepEqual(draws, [])
    assert.equal(tracks.length, 4)
    owner.abort()
    assert.equal(disconnects, 8)
    assert.ok(tracks.every(track => track.paused && track.url === undefined))
    music.start()
    music.play(context)
    assert.equal(tracks.length, 4)
  } finally {
    owner.abort()
    if (original === undefined) delete globalThis.Audio
    else globalThis.Audio = original
  }
})
