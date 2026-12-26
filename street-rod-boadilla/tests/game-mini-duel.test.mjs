import assert from 'node:assert/strict'
import test from 'node:test'
import { prepareGrid } from '../game/ai-grid.mjs'
import { duel } from '../tools/ai/duel.mjs'
import { packModel } from '../src/game/ai/pack-model.ts'

const town = await prepareGrid('track-2')

test('only a two-seat Track 2 room with one bot uses the duel policy', () => {
  assert.ok(packModel('track-2', 1, 2).duel)
  assert.equal(packModel('track-2', 1, 3).duel, undefined)
  assert.equal(packModel('track-2', 2, 2).duel, undefined)
  assert.equal(packModel('track-1-v1-draft', 1, 2).duel, undefined)
})

test('a Mini overtakes the other Mini and finishes before it on Track 2', () => {
  for (const settings of [{}, { cap: 115 }, { cap: 100, delay: 3 }]) {
    const run = duel(town, undefined, settings)
    assert.equal(run.outcome, 'finish', JSON.stringify(run))
    assert.ok(run.passed > 0 && run.passed < 3, JSON.stringify(run))
    assert.notEqual(run.opponent, 'finish')
    if (!settings.cap) assert.equal(run.opponent, 'running')
    assert.equal(run.contacts, 0)
    assert.ok(run.time < 51)
  }
})

test('the challenger can pass after a fast launch without a reset', () => {
  const run = duel(town, undefined, { straight: 2.4 })
  assert.equal(run.outcome, 'finish', JSON.stringify(run))
  assert.ok(run.passed > 3 && run.passed < 10)
  assert.equal(run.recoveries, 0)
  assert.ok(run.time < 51 && run.impacts <= 1)
})
