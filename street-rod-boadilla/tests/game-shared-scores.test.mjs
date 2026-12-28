import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import test from 'node:test'
import { scoreService } from '../game/scores.mjs'
import { sharedPlayer } from '../src/game/player.ts'
import { raceScore } from '../src/game/score.ts'

const track = 'track-2',
  credits = [18, 16, 8, 12, 14]
const splits = [17.293, 33.01, 40.782, 52.533]
const key = 'street-rod-boadilla:driver:v1'
function browser() {
  const values = new Map()
  return {
    values,
    get length() {
      return values.size
    },
    key: i => [...values.keys()][i],
    setItem: (key, value) => values.set(key, value),
    getItem: key => values.get(key) ?? null,
    removeItem: key => values.delete(key),
  }
}

function setup(t) {
  const folder = mkdtempSync('.tmp/scores-test-')
  const path = join(folder, 'scores.sqlite')
  let service = scoreService(path)
  t.after(() => {
    service.close()
    rmSync(folder, { recursive: true })
  })
  async function send(url, init) {
    const req = Object.assign(Readable.from([Buffer.from(init.body)]), {
      method: init.method,
      url: new URL(url, 'https://game.test/').pathname,
      headers: { 'content-type': new Headers(init.headers).get('content-type'), 'sec-fetch-site': 'same-origin', ...init.extraHeaders },
    })
    let result
    await service.handle(
      req,
      {
        statusCode: 200,
        setHeader() {},
        end(body) {
          result = new Response(body, { status: this.statusCode })
        },
      },
      () => assert.fail('API path missed'),
    )
    return result
  }
  return {
    send,
    reopen() {
      service.close()
      service = scoreService(path)
    },
  }
}

const own = board => board.after.find(entry => entry.player)?.value
const mark = (pages, title, name) =>
  pages
    .flatMap(p => p.tables)
    .find(t => t.title === title)
    ?.board.after.find(e => e.nickname === name)?.value

test('two browsers share ranked times, points and sectors across a database restart', async t => {
  const api = setup(t),
    a = browser(),
    b = browser()
  const first = sharedPlayer(a, api.send),
    second = sharedPlayer(b, api.send)
  first.register('First', 'AA')
  second.register('Second', 'BB')
  await Promise.all([first.sync(track), second.sync(track)])
  const score = raceScore()
  score.shift('perfect')
  const result = first.finish(track, score, 65.62, credits, splits, 30)
  await first.sync(track)
  assert.deepEqual([...a.values.keys()], [key])
  api.reopen()
  await second.sync(track)
  const pages = second.menu(track, credits)
  assert.equal(mark(pages, 'Best Time Ever', 'First'), 65620)
  assert.equal(mark(pages, 'Top Players', 'First'), result.total)
  assert.equal(mark(pages, 'Sector 3', 'First'), 7772)
  assert.equal(mark(pages, 'Best Time Today', 'First'), 65620)
  assert.equal(mark(pages, 'Finish Speed', 'First'), 108)
  assert.ok(!JSON.stringify(pages).includes(first.profile.id))
  const other = second.finish(track, raceScore(), 64, credits, splits, 25)
  assert.equal(other.times.after[0].nickname, 'Second')
  assert.equal(other.scores.after[0].nickname, 'First')
  await second.sync(track)
  const reload = sharedPlayer(a, api.send)
  await reload.sync(track)
  const updated = reload.menu(track, credits)
  assert.equal(mark(updated, 'Best Time Ever', 'Second'), 64000)
  assert.equal(own(updated[0].tables[0].board), 65620)
  await reload.sync('track-1-v1-draft')
  assert.equal(mark(reload.menu('track-1-v1-draft', [24, 13, 16, 13, 13]), 'Best Time Ever', 'Second'), undefined)
})

test('old marks migrate once after acknowledgement and assisted finishes never replace them', async t => {
  const api = setup(t),
    a = browser()
  let online = false
  const first = sharedPlayer(a, (...args) => (online ? api.send(...args) : Promise.reject(Error('offline'))))
  const profile = first.register('First', 'AA')
  const legacy = key + ':' + profile.id + ':' + track
  a.setItem(legacy, JSON.stringify({ time: 65111, score: 1900 }))
  await first.sync(track)
  assert.ok(a.getItem(legacy))
  online = true
  await first.sync(track)
  assert.equal(a.getItem(legacy), null)
  first.finish(track, raceScore(), 57, credits, splits, 30, { ranked: false })
  await first.sync(track)
  const second = sharedPlayer(browser(), api.send)
  second.register('Guest', 'BB')
  await second.sync(track)
  assert.equal(mark(second.menu(track, credits), 'Best Time Ever', 'First'), 65111)
  assert.equal(mark(second.menu(track, credits), 'Top Players', 'First'), 1900)
})

test('a timed-out reply retries the same finish once and cannot overwrite a faster time', async t => {
  const api = setup(t),
    store = browser()
  let lost = true
  const p = sharedPlayer(store, async (...args) => {
    const response = await api.send(...args)
    if (lost) {
      lost = false
      throw Error('reply lost')
    }
    return response
  })
  p.register('Pilot', 'ONE')
  p.finish(track, raceScore(), 64, credits, splits)
  await p.sync(track)
  await p.sync(track)
  const other = sharedPlayer(browser(), api.send)
  other.register('Other', 'TWO')
  await other.sync(track)
  assert.equal(mark(other.menu(track, credits), 'Closest Laps', 'Pilot'), undefined)
  const score = raceScore()
  score.shift('perfect')
  const later = p.finish(track, score, 67, credits, splits)
  await p.sync(track)
  await other.sync(track)
  const page = other.menu(track, credits)
  assert.equal(mark(page, 'Best Time Ever', 'Pilot'), 64000)
  assert.equal(mark(page, 'Top Players', 'Pilot'), later.total)
  assert.equal(mark(page, 'Closest Laps', 'Pilot'), 3000)
  assert.ok(await p.removeRemote())
  await other.sync(track)
  assert.equal(mark(other.menu(track, credits), 'Best Time Ever', 'Pilot'), undefined)
})

test('the score endpoint rejects invalid tracks, late crossings and invalid identity tokens', async t => {
  const { send } = setup(t)
  const profile = { id: '1-2-3-4', nickname: 'Pilot', plate: 'X' }
  const submit = (data, extraHeaders) =>
    send('./api/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile, track, ...data }),
      extraHeaders,
    })
  assert.equal((await submit({}, { 'sec-fetch-site': undefined, host: 'game.test', origin: 'https://other.test' })).status, 403)
  assert.equal((await submit({}, { 'sec-fetch-site': undefined, host: 'game.test:5174', origin: 'http://game.test:5174' })).status, 200)
  assert.equal((await submit({ track: 'unavailable' })).status, 400)
  assert.equal((await submit({ profile: { ...profile, id: 'bad' } })).status, 400)
  const run = {
    id: '4-3-2-1',
    splits: [19000, 30000, 40000, 50000],
    time: 65111,
    score: 200,
    clean: true,
    untouched: true,
    drift: false,
    streak: 0,
    finishKmh: 90,
  }
  assert.equal((await submit({ run })).status, 400)
  const snapshot = await (await submit({})).json()
  assert.equal(snapshot.own, undefined)
  assert.deepEqual(snapshot.peers, [])
})
