import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { roomService } from '../game/rooms.mjs'

const track = 'track-2'
const profiles = Array.from({ length: 7 }, (_, index) => ({
  id: `1587965143-2656770703-3780739952-${index}`,
  nickname: `Driver ${index + 1}`,
  plate: `B ${index + 1}`,
}))
const [host, guest, rival, newcomer] = profiles
const pose = {
  id: 'ignored',
  car: 'hatch',
  x: 880,
  z: 70,
  y: 1,
  heading: -0.25,
  vx: 10,
  vz: -2,
  speed: 10.2,
  steering: 0,
  grace: true,
}

function setup(t) {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 })
  const worker = new EventEmitter(),
    messages = []
  worker.postMessage = data => messages.push(data)
  worker.terminate = () => {}
  const service = roomService(new URL('../public/tracks/index.json', import.meta.url), () => worker)
  t.after(() => service.close())
  async function send(data, options = {}) {
    const body = options.body ?? JSON.stringify(data)
    const req = Object.assign(Readable.from([Buffer.from(body)]), {
      method: options.method ?? 'POST',
      url: options.url ?? '/api/rooms',
      headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', ...options.headers },
    })
    const headers = {}
    let response
    await service.handle(
      req,
      {
        setHeader(name, value) {
          headers[name] = value
        },
        end(value) {
          response = { status: this.statusCode, data: JSON.parse(value), headers }
        },
      },
      () => {
        response = { next: true }
      },
    )
    return response
  }
  async function act(profile, action, fields = {}, expected = 200) {
    const response = await send({ profile, action, ...fields })
    assert.equal(response.status, expected, JSON.stringify(response.data))
    if (expected !== 200) assert.equal(typeof response.data.error, 'string')
    return response.data
  }
  return { send, act, worker, messages, advance: ms => t.mock.timers.setTime(Date.now() + ms) }
}

test('AI drivers share capacity and the grid but never own a room or a human session', async t => {
  const { act, worker, messages, advance } = setup(t)
  const {
    room: { id },
  } = await act(host, 'create', { value: track })
  const added = await act(host, 'addAI')
  await act(host, 'rtc', { value: 'not an offer' }, 400)
  const bot = added.room.players[1]
  assert.ok(bot.ai && bot.plate && bot.nickname)
  assert.equal(bot.ready, false)
  assert.equal(bot.car, 'mini')
  assert.ok(messages.some(message => message.type === 'prepare' && message.track === track))
  const joined = await act(guest, 'join', { value: id })
  await act(guest, 'addAI', {}, 403)
  await act(guest, 'kick', { value: bot.id }, 403)
  await act(host, 'leave')
  const transferred = await act(guest, 'poll')
  assert.equal(transferred.room.host, joined.self)
  await act(guest, 'ready')
  await act(guest, 'start', {}, 409)
  worker.emit('message', { type: 'ready', track })
  for (let i = 0; i < 4; i++) await act(guest, 'addAI')
  await act(guest, 'addAI', {}, 409)
  const full = await act(guest, 'poll')
  assert.equal(new Set(full.room.players.map(p => p.plate)).size, 6)
  for (const extra of full.room.players.slice(2)) await act(guest, 'kick', { value: extra.id })
  const grid = await act(guest, 'start')
  assert.deepEqual(
    grid.room.players.map(p => p.id),
    [joined.self, bot.id],
  )
  await act(guest, 'addAI', {}, 409)
  await act(guest, 'kick', { value: bot.id }, 409)
  advance(9000)
  await act(guest, 'drive', { pose })
  assert.ok(messages.some(p => p.type === 'human' && p.driver === joined.self && p.pose.id === joined.self))
  const result = { outcome: 'finish', elapsed: 60 }
  worker.emit('message', { type: 'update', id, players: [{ id: bot.id, pose: { ...pose, id: bot.id }, poseAt: Date.now(), result }] })
  const end = await act(guest, 'poll')
  assert.deepEqual(end.room.players[1].result, result)
  assert.equal(end.room.players[1].pose.id, bot.id)
  const live = await act(guest, 'poll', { udp: true })
  assert.equal(live.room.players[1].pose, undefined)
  assert.deepEqual(live.room.players[1].result, result)
  assert.equal((await act(guest, 'poll')).room.players[1].pose.id, bot.id)
  await act(guest, 'leave')
  assert.ok(messages.some(message => message.type === 'stop' && message.id === id))
})

test('restart votes need a strict majority, expire safely and restart the shared grid once approved', async t => {
  const { act, advance } = setup(t)
  const {
    room: { id },
  } = await act(host, 'create', { value: track })
  await act(guest, 'join', { value: id })
  await act(rival, 'join', { value: id })
  for (const profile of [host, guest, rival]) await act(profile, 'ready')
  await act(host, 'start')
  advance(3_000)
  await act(host, 'voteRestart')
  await act(guest, 'castRestartVote', { value: 'no' })
  const duplicate = await act(guest, 'castRestartVote', { value: 'yes' })
  assert.equal(duplicate.room.vote.votes.find(vote => vote.nickname === guest.nickname).choice, 'no')
  const rejected = await act(rival, 'castRestartVote', { value: 'no' })
  assert.equal(rejected.room.vote.status, 'rejected')
  assert.equal(rejected.room.restartVersion, 0)
  await act(host, 'voteRestart')
  const approved = await act(guest, 'castRestartVote', { value: 'yes' })
  assert.equal(approved.room.vote.status, 'approved')
  assert.equal(approved.room.restartVersion, 1)
  assert.ok(approved.room.startAt > Date.now())
  assert.ok(approved.room.players.every(player => !player.result))
  const stale = await act(rival, 'drive', { pose, restartVersion: 0 })
  assert.equal(stale.room.restartVersion, 1)
  advance(4000)
  const late = await act(rival, 'finish', { result: { outcome: 'wreck', elapsed: 1 }, restartVersion: 0 })
  assert.ok(late.room.players.every(player => !player.result && !player.pose))
  assert.ok((await act(rival, 'drive', { pose, restartVersion: 1 })).room.players[2].pose)
})

test('all bots vote yes on each proposal and a single human can restart against them', async t => {
  const { act, worker, advance } = setup(t)
  await act(host, 'create', { value: track })
  await act(host, 'addAI')
  await act(host, 'addAI')
  worker.emit('message', { type: 'ready', track })
  await act(host, 'ready')
  const { room } = await act(host, 'start')
  for (const version of [1, 2]) {
    advance(3000)
    const result = await act(host, 'voteRestart')
    assert.equal(result.room.vote.status, 'approved')
    assert.equal(result.room.restartVersion, version)
    assert.equal(result.room.vote.eligible, 3)
    assert.deepEqual(
      result.room.vote.votes,
      room.players.map(({ id, nickname }) => ({ id, nickname, choice: 'yes' })),
    )
  }
})

test('a bot counts once towards a strict majority while remaining humans can still tie', async t => {
  const { act, worker, advance } = setup(t)
  const { room } = await act(host, 'create', { value: track })
  const bot = (await act(host, 'addAI')).room.players[1]
  worker.emit('message', { type: 'ready', track })
  for (const profile of [guest, rival]) await act(profile, 'join', { value: room.id })
  for (const profile of [host, guest, rival]) await act(profile, 'ready')
  await act(host, 'start')
  advance(3000)
  const { room: proposal } = await act(guest, 'voteRestart')
  assert.equal(proposal.vote.status, 'open')
  assert.equal(proposal.vote.eligible, 4)
  assert.equal(proposal.vote.votes.find(row => row.id === bot.id)?.choice, 'yes')
  assert.deepEqual((await act(host, 'voteRestart')).room.vote, proposal.vote)
  await act(host, 'castRestartVote', { value: 'no' })
  assert.equal((await act(rival, 'castRestartVote', { value: 'no' })).room.vote.status, 'rejected')
  await act(guest, 'voteRestart')
  await act(rival, 'leave')
  assert.equal((await act(host, 'poll')).room.vote.status, 'approved')
})

test('a late AI worker message cannot finish the replacement race', async t => {
  const { act, worker, messages, advance } = setup(t)
  const {
    room: { id },
  } = await act(host, 'create', { value: track })
  const bot = (await act(host, 'addAI')).room.players[1]
  worker.emit('message', { type: 'ready', track })
  await act(guest, 'join', { value: id })
  for (const profile of [host, guest]) await act(profile, 'ready')
  await act(host, 'start')
  advance(3000)
  assert.equal((await act(host, 'voteRestart')).room.vote.status, 'approved')
  assert.equal(messages.at(-1).restartVersion, 1)
  const update = { type: 'update', id, players: [{ id: bot.id, result: { outcome: 'finish', elapsed: 60 } }] }
  worker.emit('message', { ...update, restartVersion: 0 })
  assert.equal((await act(host, 'poll')).room.players[1].result, undefined)
  worker.emit('message', { ...update, restartVersion: 1 })
  assert.equal((await act(host, 'poll')).room.players[1].result.elapsed, 60)
})

test('restart vote timeout leaves the running session and disconnects recalculate the electorate', async t => {
  const { act, advance } = setup(t)
  const {
    room: { id },
  } = await act(host, 'create', { value: track })
  await act(guest, 'join', { value: id })
  await act(rival, 'join', { value: id })
  await act(host, 'ready')
  await act(guest, 'ready')
  await act(rival, 'ready')
  await act(host, 'start')
  advance(3_000)
  const proposal = await act(host, 'voteRestart')
  assert.equal(proposal.room.vote.status, 'open')
  advance(10_000)
  await act(host, 'poll')
  await act(guest, 'poll')
  await act(rival, 'poll')
  advance(10_001)
  const expired = await act(host, 'poll')
  await act(guest, 'poll')
  await act(rival, 'poll')
  assert.equal(expired.room.vote.status, 'expired')
  assert.equal(expired.room.restartVersion, 0)
  await act(host, 'voteRestart')
  await act(guest, 'leave')
  const pending = await act(host, 'poll')
  assert.equal(pending.room.vote.status, 'open')
  await act(rival, 'castRestartVote', { value: 'yes' })
  const approved = await act(host, 'poll')
  assert.equal(approved.room.vote.status, 'approved')
  assert.equal(approved.room.restartVersion, 1)
})

test('an expired restart cannot pass when a disconnect changes the majority', async t => {
  const { act, advance } = setup(t)
  const { room } = await act(host, 'create', { value: track })
  const members = [host, guest, rival, newcomer]
  for (const profile of members.slice(1)) await act(profile, 'join', { value: room.id })
  for (const profile of members) await act(profile, 'ready')
  await act(host, 'start')
  advance(3000)
  await act(host, 'voteRestart')
  await act(guest, 'castRestartVote', { value: 'yes' })
  advance(10000)
  for (const profile of members.slice(0, 3)) await act(profile, 'poll')
  advance(10000)
  const expired = await act(host, 'poll')
  assert.equal(expired.room.vote.status, 'expired')
  assert.equal(expired.room.restartVersion, 0)
})

test('an unattended AI lobby closes with its last human', async t => {
  const { act } = setup(t)
  await act(host, 'create', { value: track })
  await act(host, 'addAI')
  await act(host, 'leave')
  assert.deepEqual((await act(guest, 'poll')).rooms, [])
})

test('only present players receive new-room news and lobby operations preserve the grid', async t => {
  const { act } = setup(t)
  const waiting = await act(guest, 'poll')
  const created = await act(host, 'create', { value: track })
  const id = created.room.id
  assert.notEqual(created.self, host.id)
  assert.equal(created.room.host, created.self)
  assert.deepEqual(created.rooms, [{ id, host: host.nickname, track, count: 1 }])
  assert.equal(created.notice, undefined)
  const news = await act(guest, 'poll')
  assert.equal(news.self, waiting.self)
  assert.deepEqual(news.notice, { id, nickname: host.nickname })
  assert.equal((await act(guest, 'poll')).notice, undefined)
  assert.equal((await act(newcomer, 'poll')).notice, undefined)
  await act(host, 'start', {}, 409)

  const joined = []
  for (const profile of profiles.slice(1, 6)) joined.push((await act(profile, 'join', { value: id })).self)
  await act(profiles[6], 'join', { value: id }, 409)
  const full = await act(host, 'poll')
  assert.deepEqual(
    full.room.players.map(player => player.id),
    [created.self, ...joined],
  )
  assert.equal(full.rooms[0].count, 6)
  assert.equal(full.rooms[0].full, true)
  assert.ok(profiles.every(profile => !JSON.stringify(full).includes(profile.id)))

  for (const profile of profiles.slice(0, 6)) await act(profile, 'ready')
  await act(guest, 'car', { value: 'mini' })
  await act(host, 'start', {}, 409)
  const ready = await act(guest, 'ready')
  assert.deepEqual(ready.room.players[1], { id: joined[0], nickname: guest.nickname, plate: guest.plate, ready: true, car: 'mini' })
  await act(guest, 'start', {}, 403)
  const started = await act(host, 'start')
  assert.equal(started.room.startAt, started.now + 3000)
  assert.deepEqual(started.rooms, [])
  assert.deepEqual(
    started.room.players.map(player => player.id),
    [created.self, ...joined],
  )
  await act(profiles[6], 'join', { value: id }, 409)
  await act(guest, 'car', { value: 'torino' }, 409)
  await act(host, 'kick', { value: joined[0] }, 409)
})

test('kicking blocks reentry and an expired lobby host yields to the next connected player', async t => {
  const { act, advance } = setup(t)
  const id = (await act(host, 'create', { value: track })).room.id
  const joined = await act(guest, 'join', { value: id })
  const remaining = await act(rival, 'join', { value: id })
  await act(guest, 'kick', { value: remaining.self }, 403)
  await act(host, 'kick', { value: joined.self })
  const kicked = await act(guest, 'poll')
  assert.equal(kicked.kicked, true)
  assert.equal(kicked.room, undefined)
  assert.equal((await act(guest, 'poll')).kicked, undefined)
  await act(guest, 'join', { value: id }, 403)

  advance(10_000)
  await act(rival, 'poll')
  advance(6_000)
  const promoted = await act(rival, 'poll')
  assert.equal(promoted.room.host, remaining.self)
  assert.deepEqual(
    promoted.room.players.map(player => player.id),
    [remaining.self],
  )
  assert.equal(promoted.rooms[0].host, rival.nickname)
  await act(guest, 'join', { value: id }, 403)
  const reconnected = await act(host, 'poll')
  assert.notEqual(reconnected.self, joined.room.host)
  assert.equal(reconnected.room, undefined)
  assert.deepEqual((await act(rival, 'leave')).rooms, [])
})

test('pose updates cannot impersonate drivers and finished results survive the host leaving', async t => {
  const { act, advance } = setup(t)
  const created = await act(host, 'create', { value: track })
  const id = created.room.id
  const joined = await act(guest, 'join', { value: id })
  await act(rival, 'join', { value: id })
  await act(guest, 'car', { value: 'torino' })
  await act(guest, 'drive', { pose }, 409)
  for (const profile of [host, guest, rival]) await act(profile, 'ready')
  const started = await act(host, 'start')
  assert.equal(started.room.players[1].poseAt, undefined)

  await act(guest, 'drive', { pose }, 409)
  await act(host, 'finish', { result: { outcome: 'finish', elapsed: 24.5 } }, 409)
  advance(3_000)
  const sent = await act(guest, 'drive', { pose: { ...pose, id: created.self, internal: 'ignored' } })
  assert.deepEqual(sent.room.players[1].pose, { ...pose, id: joined.self, car: 'torino' })
  assert.equal(sent.room.players[1].poseAt, sent.now)
  await act(guest, 'drive', { pose: { ...pose, x: 1e100 } }, 400)
  await act(guest, 'drive', { pose: { ...pose, speed: null } }, 400)
  await act(guest, 'drive', { pose: { ...pose, grace: 'false' } }, 400)
  assert.deepEqual((await act(host, 'poll')).room.players[1].pose, sent.room.players[1].pose)
  const result = { outcome: 'finish', elapsed: 24.5 }
  await act(host, 'finish', { result: { outcome: 'unknown', elapsed: 0 } }, 400)
  await act(host, 'finish', { result: { outcome: 'finish', elapsed: -1 } }, 400)
  await act(host, 'finish', { result })
  await act(host, 'finish', { result: { ...result, elapsed: 25 } }, 409)
  await act(host, 'drive', { pose }, 409)
  assert.equal((await act(host, 'leave')).room, undefined)
  const racing = await act(guest, 'drive', { pose })
  assert.equal(racing.room.host, created.self)
  assert.deepEqual(racing.room.players[0].result, result)
  assert.deepEqual(
    racing.room.players.map(player => player.nickname),
    [host.nickname, guest.nickname, rival.nickname],
  )
  await act(host, 'drive', { pose }, 409)

  await checkExpiry(act, advance, result)
})

async function checkExpiry(act, advance, result) {
  advance(14_000)
  await act(guest, 'drive', { pose })
  advance(2_000)
  const stillRacing = await act(guest, 'poll')
  assert.deepEqual(stillRacing.room.players[2].result, { outcome: 'left', elapsed: 0 })
  assert.equal(stillRacing.room.players[2].pose, undefined)
  await act(rival, 'finish', { result }, 409)
  const final = await act(guest, 'finish', { result: { outcome: 'wreck', elapsed: 16 } })
  assert.ok(final.room.players.every(player => player.result))
  for (let i = 0; i < 12; i++) {
    advance(10_000)
    await act(guest, 'poll')
  }
  assert.equal((await act(guest, 'poll')).room, undefined)
}

test('the room middleware rejects invalid requests without joining or creating a room', async t => {
  const { act, send } = setup(t)
  const data = { profile: host, action: 'create', value: track }
  assert.deepEqual(await send(data, { url: '/api/scores' }), { next: true })
  for (const [options, expected] of [
    [{ method: 'GET' }, 405],
    [{ headers: { 'sec-fetch-site': 'same-site' } }, 403],
    [{ headers: { 'sec-fetch-site': undefined, origin: 'https://other.test', host: 'game.test' } }, 403],
    [{ headers: { 'content-type': 'text/plain' } }, 415],
    [{ body: '{' }, 400],
    [{ body: ' '.repeat(16_385) }, 413],
  ]) {
    const { status, data: body, headers } = await send(data, options)
    assert.equal(status, expected)
    assert.equal(typeof body.error, 'string')
    assert.equal(headers['Cache-Control'], 'no-store')
  }
  await act(host, 'create', { value: 'other-track' }, 400)
  await act(host, 'toString', {}, 400)
  await act({ ...host, id: 'public-id' }, 'create', { value: track }, 400)
  assert.deepEqual((await act(host, 'poll')).rooms, [])
})
