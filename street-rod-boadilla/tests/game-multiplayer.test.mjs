import assert from 'node:assert/strict'
import test from 'node:test'
import { gridArrival, projectRival, raceConnection, sendRoom } from '../src/game/multiplayer.ts'

test('all columns roll forward together, settle exactly at the slot and report wheel travel', () => {
  const approach = gridArrival([1, 0], [0, -1])
  const first = approach.sample(0),
    last = approach.sample(1)
  assert.deepEqual(last.point, [1, 0])
  assert.deepEqual(last.forward, [0, -1])
  assert.equal(first.distance, 0)
  assert.ok(first.point[1] > 1)
  assert.equal(last.distance, first.point[1])
  assert.ok(approach.sample(0.1).distance < last.distance * 0.1)
  assert.ok(approach.sample(0.9).distance > last.distance * 0.9)
})

test('remote motion predicts only a short gap, discards stale collisions and respects recovery', () => {
  const pose = { x: 10, z: 16, vx: 10, vz: -20, grace: false }
  assert.equal(projectRival(pose, 0.1).z, 14)
  assert.ok(projectRival(pose, 2).x <= 13)
  assert.equal(projectRival(pose, 2).grace, true)
  assert.equal(projectRival({ ...pose, grace: true }, 0.05).grace, true)
  assert.equal(pose.x, 10)
})

test('a multiplayer request sends the identity privately and compensates for server clock offset', async () => {
  const profile = { id: 'secret', nickname: 'Sam', plate: '001' }
  let now = 100
  const send = async (url, init) => {
    assert.equal(url, './api/rooms')
    assert.equal(init.method, 'POST')
    assert.deepEqual(JSON.parse(init.body), { profile, action: 'join', value: 'r' })
    now = 180
    return Response.json({ now: 210000, room: { startAt: 213000 } })
  }
  const reply = await sendRoom(profile, { action: 'join', value: 'r' }, send, () => now)
  assert.equal(reply.start, 3140)
  await assert.rejects(
    sendRoom(profile, { action: 'start' }, async () => Response.json({ error: 'Not ready' }, { status: 409 })),
    /Not ready/,
  )
})

test('if a room expires during a race the next request checks membership instead of streaming more positions', async t => {
  const events = new EventTarget()
  const controller = new AbortController()
  const profile = { id: 'guest' }
  const seen = []
  globalThis.window = events
  t.after(() => {
    controller.abort()
    delete globalThis.window
  })
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    const { action } = JSON.parse(init.body)
    seen.push(action)
    if (action === 'drive') return Response.json({ error: 'Join a room first.' }, { status: 409 })
    return Response.json({ now: 1, self: 'guest', rooms: [] })
  })
  const { promise, resolve } = Promise.withResolvers()
  raceConnection(controller.signal, {
    identity: () => profile,
    pose: () => ({}),
    inMenu: () => false,
    receive: () => resolve(),
    error: () => {},
  })
  await Promise.race([promise, new Promise(done => setTimeout(done, 400).unref())])
  assert.deepEqual(seen, ['drive', 'poll'])
})

test('each rival rolls into its slot with a seated driver and leaves the scene after the race', async () => {
  const { Scene } = await import('three')
  const { raceRivals } = await import('../src/game/rivals.ts')
  const { gridSlot } = await import('../src/game/multiplayer-physics.ts')
  const course = { start: { point: [4, 0], direction: [1, 0] } }
  const room = { players: [{ id: 'me' }, { id: 'guest', car: 'mini', plate: '' }] }
  const scene = new Scene()
  const fleet = raceRivals(scene, () => 0, course, room, 'me')
  fleet.draw(0.05, 0)
  assert.equal(scene.children.length, 1)
  const car = scene.children[0]
  const before = car.position.x
  fleet.draw(0.05, 1)
  assert.ok(car.position.x > before)
  assert.deepEqual([car.position.x, car.position.z], gridSlot(course, 1).point)
  assert.ok(car.getObjectByProperty('isSkinnedMesh', true), 'the remote car must have a driver')
  room.players[1].result = { outcome: 'left', elapsed: 0 }
  fleet.receive(room, 1)
  fleet.draw(0.05)
  assert.equal(car.visible, false)
  fleet.dispose()
  assert.equal(scene.children.length, 0)
})
