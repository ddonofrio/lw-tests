import test from 'node:test'
import assert from 'node:assert/strict'
import { deleteStorySave, readStorySave, validSave, writeStorySave } from '../src/game/story/save.ts'

const profile = { id: '1587965143-2656770703-3780739952-9', nickname: 'Alex', plate: 'B 9' }
const state = {
  profile: profile.id,
  car: { owner: 'Rulo', plate: 'RULO-001', model: 'hatch' },
  funding: 'first',
  cashChange: -20,
  debtToDani: 0,
  answer: 'careful',
  resumeBeat: 'offer',
  complete: false,
}

function api(t, response = body => body) {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    requests.push(JSON.parse(options.body))
    const body = response(requests.at(-1))
    return new Response(JSON.stringify(body), { status: 200 })
  })
  return requests
}

test('Story saves load from the server and writes serialize in chapter order', async t => {
  const saved = { state, savedAt: 1, slot: 2, revision: 1 }
  const requests = api(t, request => (request.action === 'load' ? { saves: [saved], save: saved } : { saved: true }))
  assert.deepEqual((await readStorySave(profile)).state, state)
  const first = writeStorySave(profile, state, 2)
  const second = writeStorySave(profile, { ...state, resumeBeat: 'drive' }, 2)
  await Promise.all([first, second])
  assert.deepEqual(
    requests.map(request => request.action),
    ['load', 'save', 'save'],
  )
  assert.deepEqual(
    requests.slice(1).map(request => request.save.state.resumeBeat),
    ['offer', 'drive'],
  )
  assert.deepEqual(
    requests.slice(1).map(request => request.slot),
    [2, 2],
  )
})

test('a missing or invalid server save is ignored and delete is explicit', async t => {
  const requests = api(t, request => (request.action === 'load' ? { saves: [], save: null } : { deleted: true }))
  assert.equal(await readStorySave(profile), undefined)
  assert.equal(await deleteStorySave(profile, 1), true)
  assert.deepEqual(
    requests.map(request => request.action),
    ['load', 'delete'],
  )
  assert.equal(validSave({ state: { ...state, profile: 'another-profile' }, savedAt: 1 }, profile.id), false)
  assert.equal(validSave({ state: { ...state, resumeBeat: 'invalid' }, savedAt: 1 }, profile.id), false)
})

test('queued saves freeze at the cut and an immediate reload waits for them', async t => {
  const requests = api(t, request => (request.action === 'load' ? { saves: [] } : { saved: true }))
  const current = { ...state }
  const saving = writeStorySave(profile, current, 1)
  current.resumeBeat = 'drive'
  await Promise.all([saving, readStorySave(profile)])
  assert.deepEqual(
    requests.map(row => row.action),
    ['save', 'load'],
  )
  assert.equal(requests[0].save.state.resumeBeat, 'offer')
})

test('unplayable checkpoints cannot hide the next valid save', async t => {
  const saved = { state, slot: 2, savedAt: 1 }
  const invalid = [{ resumeBeat: 'reaction', answer: undefined }, { resumeBeat: 'return' }, { complete: true }]
  api(t, () => ({ saves: [...invalid.map(change => ({ ...saved, slot: 1, state: { ...state, ...change } })), saved] }))
  assert.equal((await readStorySave(profile)).slot, 2)
})
