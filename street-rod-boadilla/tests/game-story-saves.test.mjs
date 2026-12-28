import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { createMotion } from '../src/game/dynamics.ts'
import { drop } from '../src/game/damage.ts'
import { Chapter, lapRecord, newCampaign } from '../src/game/story/chapter.ts'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import test from 'node:test'
import { storySaveService } from '../game/story-saves.mjs'

const first = { id: '1587965143-2656770703-3780739952-9', nickname: 'Alex', plate: 'B 9' }
const second = { id: '1587965143-2656770703-3780739952-10', nickname: 'Rulo', plate: 'R 10' }
const save = {
  savedAt: 1,
  state: {
    ...newCampaign(first.id),
    funding: 'first',
    answer: 'careful',
    resumeBeat: 'drive',
    car: { model: 'hatch', owner: 'Rulo', plate: 'RULO-001' },
    cashChange: -20,
    debtToDani: 0,
    complete: false,
  },
}

async function setup(t) {
  const folder = await mkdtemp(join(tmpdir(), 'srb-story-'))
  const path = join(folder, 'game.sqlite')
  let service = storySaveService(path)
  t.after(async () => {
    service.close()
    await rm(folder, { recursive: true, force: true })
  })
  async function send(data, options = {}) {
    const request = Object.assign(Readable.from([Buffer.from(options.body ?? JSON.stringify(data))]), {
      method: options.method ?? 'POST',
      url: options.url ?? '/api/story-save',
      headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', ...options.headers },
    })
    let response
    await service.handle(
      request,
      {
        setHeader() {},
        end(body) {
          response = { status: this.statusCode, data: JSON.parse(body) }
        },
      },
      () => (response = { next: true }),
    )
    return response
  }
  const act = async (profile, action, fields = {}, expected = 200) => {
    const response = await send({ profile, action, ...(action === 'load' ? {} : { slot: 1 }), ...fields })
    assert.equal(response.status, expected, JSON.stringify(response.data))
    return response.data
  }
  return {
    act,
    send,
    reopen() {
      service.close()
      service = storySaveService(path)
    },
    corrupt() {
      const db = new DatabaseSync(path)
      db.prepare("UPDATE story_saves SET save_json='{' ").run()
      db.close()
    },
  }
}

test('Story saves are isolated by profile and survive an API restart', async t => {
  const { act, reopen } = await setup(t)
  assert.deepEqual(await act(first, 'load'), { saves: [], save: null })
  assert.deepEqual(await act(first, 'save', { save }), { saved: true, revision: 1 })
  await act(first, 'save', { save: { ...save, savedAt: 2 } })
  assert.equal((await act(first, 'load')).save.revision, 2)
  assert.deepEqual(await act(second, 'load'), { saves: [], save: null })
  reopen()
  assert.equal((await act(first, 'load')).save.state.profile, first.id)
  assert.equal((await act(first, 'load')).save.savedAt, 2)
  assert.deepEqual(await act(first, 'delete'), { deleted: true })
  assert.deepEqual(await act(first, 'load'), { saves: [], save: null })
})

test('a paid retry survives server restart with its obligations and original damage', async t => {
  const { act, reopen } = await setup(t)
  const drive = createMotion([0, 0], 0, () => 0)
  drive.damage = 0.54
  drop(drive.harm, 'mirrorRight')
  const chapter = new Chapter(first.id, () => {}, save.state)
  chapter.finish(lapRecord({ elapsed: 84, splits: [27, 38, 53, 66], distance: 2200, topSpeed: 45 }, drive, [24, 13, 16, 13, 13]))
  chapter.parked()
  chapter.advance(6)
  chapter.advance(120)
  await act(first, 'save', { save: { savedAt: 5, state: chapter.state } })
  reopen()
  const restored = (await act(first, 'load')).save.state
  assert.equal(restored.resumeBeat, 'drive')
  assert.equal(restored.retryFees, 20)
  assert.equal(restored.retryCar.damage, 0.54)
  assert.equal(restored.retryCar.harm.parts.mirrorRight.state, 'gone')
  assert.deepEqual(restored.repairs, { body: true, engine: true })
  assert.equal(restored.carLoan, false)
  assert.equal(restored.lap, undefined)
})

test('Story save endpoint rejects cross-origin, malformed and oversized writes', async t => {
  const { send, act } = await setup(t)
  assert.equal((await send({ profile: first, action: 'load' }, { headers: { 'sec-fetch-site': 'cross-site' } })).status, 403)
  assert.equal(
    (await send({ profile: first, action: 'save', save: { ...save, state: { ...save.state, resumeBeat: 'invalid' } } })).status,
    400,
  )
  assert.equal((await send({ profile: first, action: 'save', save }, { body: 'x'.repeat(131_073) })).status, 413)
  await act(first, 'save', { save })
})

test('a corrupt server snapshot is discarded and Story can start without old progress', async t => {
  const { act, corrupt } = await setup(t)
  await act(first, 'save', { save })
  corrupt()
  assert.deepEqual(await act(first, 'load'), { saves: [], save: null })
})

test('activating a campaign keeps its latest contents and revision even when the list is stale', async t => {
  const { act, reopen } = await setup(t)
  await act(first, 'save', { save })
  await act(first, 'save', { save: { ...save, savedAt: 2 } })
  await act(first, 'save', { slot: 2, save })
  const selected = await act(first, 'activate', { slot: 1 })
  assert.equal(selected.save.savedAt, 2)
  assert.equal(selected.save.revision, 2)
  reopen()
  assert.equal((await act(first, 'load')).save.slot, 1)
  await act(first, 'save', { slot: 1, save, expectedRevision: 1 }, 409)
  await act(first, 'save', { slot: 1, save, expectedRevision: 0 }, 409)
  assert.equal((await act(first, 'load')).save.savedAt, 2)
  await act(second, 'activate', { slot: 1 }, 404)
})

test('three independent campaign slots sort by last played and delete independently', async t => {
  const { act } = await setup(t)
  for (const slot of [1, 2, 3]) await act(first, 'save', { slot, save: { ...save, savedAt: slot } })
  const loaded = await act(first, 'load')
  assert.deepEqual(
    loaded.saves.map(row => row.slot),
    [3, 2, 1],
  )
  assert.equal(loaded.save.slot, 3)
  await act(first, 'delete', { slot: 2 })
  assert.deepEqual(
    (await act(first, 'load')).saves.map(row => row.slot),
    [3, 1],
  )
  await act(first, 'save', { slot: 4, save }, 400)
})
