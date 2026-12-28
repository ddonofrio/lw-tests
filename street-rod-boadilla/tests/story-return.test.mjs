import test from 'node:test'
import assert from 'node:assert/strict'
import { Chapter, newCampaign, lapRecord } from '../src/game/story/chapter.ts'
import { validSave } from '../src/game/story/checkpoint.ts'
import { assess } from '../src/game/story/return.ts'
import { observeRoll, prepareHatch } from '../src/game/story/condition.ts'
import { script } from '../src/game/story/dialogue.ts'
import { createMotion } from '../src/game/dynamics.ts'
import { createHarm, drop, weigh } from '../src/game/damage.ts'
import { initialFailures } from '../src/game/powertrain.ts'

const early = [24, 37, 70, 80],
  late = [24, 37.001, 49, 60]
const scratch = { x: -0.88, z: 0, normalX: -1, normalZ: 0, from: 0, to: 0.17, low: 0.2, high: 0.4, spread: 0.1, depth: 0.62, seed: 2 }
function run(damage = 0, splits = early, harm = createHarm()) {
  const drive = { ...initialFailures(1), damage, harm, engineFailed: false }
  return lapRecord({ elapsed: 100, splits, distance: 2200, topSpeed: 40 }, drive, [24, 13, 16, 13, 13])
}

function campaign(present = false, save = () => {}, variant = 0) {
  const state = { ...newCampaign('alex'), funding: 'loan', debtToDani: 20, answer: present ? 'careful' : 'cocky', resumeBeat: 'drive' }
  return new Chapter('alex', save, state, variant)
}

test('exactly 20% engine damage and both first deadlines earn the loan without a repair', () => {
  const chapter = campaign()
  chapter.finish(run(0.2))
  chapter.parked()
  chapter.advance(6)
  assert.equal(chapter.beat, 'meeting')
  assert.equal(chapter.scene.outcome, 'loan')
  chapter.advance(100)
  assert.equal(chapter.state.carLoan, true)
  assert.deepEqual(chapter.state.repairs, { body: false, engine: false })
  assert.equal(chapter.state.debtToDani, 20)
  assert.match(chapter.scene.cues.find(c => c.action === 'reply').text, /fantastic/)
})

function meeting(chapter, lap) {
  chapter.finish(lap)
  chapter.finish(run())
  chapter.parked()
  chapter.advance(6)
  assert.equal(chapter.beat, 'meeting')
  return chapter.scene
}
function bodyLap(engine, body, fast) {
  const lap = run([0, 0.2, 0.5, 0.50001][engine], fast ? early : late)
  if (body === 1) lap.marks.push(scratch)
  if (body === 2) lap.marks.push({ ...scratch, depth: 0.7 })
  if (body === 3) drop(lap.harm, 'mirrorLeft')
  return lap
}

function checkActions(scene, outcome, level, dani, damaged) {
  const { cues } = scene
  const actions = cues.map(c => c.action)
  const count = action => actions.filter(a => a === action).length
  assert.equal(count('fade'), Number(outcome !== 'retry'))
  assert.equal(count('impact'), Number(outcome === 'fatal'))
  assert.equal(count('handoff'), Number(outcome !== 'fatal'))
  assert.equal(count('board'), Number(outcome === 'retry'))
  assert.equal(count('listen'), Number(dani && damaged))
  assert.doesNotMatch(cues.map(c => c.text).join(' '), /where.*Dani/i)
  if (dani && damaged) {
    assert.equal(cues[0].speaker, 'Rulo')
    assert.ok(actions.indexOf('inspect') < actions.indexOf('defend'))
    assert.ok(actions.indexOf('listen') > actions.indexOf('defend'))
    assert.equal(cues[actions.indexOf('defend')].speaker, 'Dani')
    assert.match(cues[actions.indexOf('relent')].text, /Dani/)
    assert.ok(actions.indexOf('relent') > actions.indexOf('listen'))
    assert.ok(actions.indexOf('relent') < actions.indexOf('offer'))
  }
  if (outcome === 'retry') {
    assert.match(cues.findLast(c => c.speaker === 'Rulo').text, /twenty/i)
    if (level === 2) {
      assert.ok(actions.indexOf('warning') > actions.lastIndexOf('bill'))
      assert.ok(actions.indexOf('warning') < actions.indexOf('handoff'))
      assert.match(cues[actions.indexOf('warning')].text, /damage is on you/)
    }
  }
  if (outcome === 'fatal') {
    assert.equal(count('offer'), 0)
    assert.deepEqual(actions.slice(-3), ['impact', 'fall', 'fade'])
  }
}
function checkOutcome(engine, body, fast, dani, variant) {
  const saves = []
  const chapter = campaign(dani, s => saves.push(JSON.parse(JSON.stringify(s))), variant)
  const lap = bodyLap(engine, body, fast)
  const scene = meeting(chapter, lap)
  const real = Math.max(engine, body)
  const effective = dani && real > 1 ? real - 1 : real
  const outcome = effective === 3 ? 'fatal' : fast ? 'loan' : 'retry'
  assert.deepEqual(
    [scene.engine, scene.body.level, scene.fast, scene.effective, scene.outcome, scene.variant],
    [engine, body, fast, effective, outcome, variant],
  )
  checkActions(scene, outcome, effective, dani, real > 0)
  chapter.advance(120)
  chapter.advance(120)
  const { state } = chapter
  assert.equal(state.retryFees, outcome === 'retry' ? 20 : 0)
  assert.equal(state.complete, outcome !== 'retry')
  assert.equal(state.carLoan, outcome === 'loan')
  assert.equal(state.debtToDani, 20)
  assert.equal(state.cashChange, 0)
  assert.deepEqual(state.repairs, { engine: effective === 2 && engine >= 2, body: effective === 2 && body >= 2 })
  assert.equal(saves.filter(s => s.settled).length, 1)
  for (const s of saves) assert.ok(validSave({ state: s, slot: 1, savedAt: 1 }, 'alex'))
  const settled = saves.find(s => s.settled)
  const resumed = new Chapter('alex', () => {}, settled)
  assert.equal(resumed.cue.action, settled.settled)
  resumed.advance(100)
  assert.deepEqual(JSON.parse(JSON.stringify(resumed.state)), saves.at(-1))
  assert.equal(new Chapter('alex', () => {}, resumed.state).cue, undefined)
  return saves
}

for (let engine = 0; engine <= 3; engine++)
  for (let body = 0; body <= 3; body++) {
    for (const fast of [true, false])
      for (const dani of [true, false]) {
        test(
          'engine ' + engine + ', body ' + body + ', fast ' + fast + ', Dani ' + dani + ' settle identically in both performances',
          () => {
            assert.deepEqual(checkOutcome(engine, body, fast, dani, 0), checkOutcome(engine, body, fast, dani, 1))
          },
        )
      }
  }

test('only CP1 and CP2 qualify, at their own inclusive deadlines', () => {
  const results = [early, [24.001, 37, 45, 57], late, [25, 38, 53, 66]].map(s => assess(campaign().state, run(0, s)).fast)
  assert.deepEqual(results, [true, false, false, false])
  const levels = [0, 0.00001, 0.2, 0.200001, 0.5, 0.500001, 1].map(d => assess(campaign().state, run(d)).engine)
  assert.deepEqual(levels, [0, 1, 1, 2, 2, 3, 3])
})

test('visible marks, dents and roof grazes use the returned paint and metal', () => {
  const lap = run()
  const check = (...marks) => assess(campaign().state, { ...lap, marks }).body.level
  assert.equal(check(), 0)
  assert.equal(check(scratch), 1)
  assert.equal(check({ ...scratch, to: 1 }), 2)
  assert.equal(check(scratch, { ...scratch, normalX: 1 }), 2)
  assert.equal(check(scratch, { ...scratch, normalX: 1 }, { ...scratch, normalX: 0, normalZ: 1 }), 3)
  assert.equal(check({ y: 1.46, normalY: 1, long: 0.21, depth: 0.1 }), 3)
  lap.harm.dentCount = 1
  assert.equal(check(), 2)
  lap.harm.roofLeft = 0.01
  assert.equal(check(), 3)
  lap.harm.roofLeft = 0
  observeRoll(lap, { flight: { flying: true, qx: 0, qz: 1 } })
  observeRoll(lap, { flight: { flying: true, qx: 0, qz: 0 } })
  assert.equal(check(), 3)
  const fatal = meeting(campaign(), lap)
  assert.deepEqual(
    fatal.cues.map(c => c.action),
    ['impact', 'fall', 'fade'],
  )
})

test('a single missing part is silent and fatal with a punch unless Dani intervenes', () => {
  const lap = bodyLap(0, 3, true)
  const fatal = meeting(campaign(), lap)
  assert.deepEqual(
    fatal.cues.map(c => c.action),
    ['punch', 'impact', 'fall', 'fade'],
  )
  assert.ok(fatal.cues.every(c => !c.speaker))
  const saved = meeting(campaign(true), lap)
  assert.equal(saved.outcome, 'loan')
  assert.match(saved.cues.find(c => c.speaker === 'Dani').text, /missing/)
  assert.match(saved.cues.find(c => c.action === 'relent').text, /because you asked/)
  const waived = meeting(campaign(true), bodyLap(2, 2, true))
  assert.match(waived.cues.find(c => c.action === 'relent').text, /slide/)
  assert.match(waived.cues.find(c => c.speaker === 'Dani').text, /paint.*knock/)
})

test('the engine confrontation keeps the automatic reply and reaches the common fall', () => {
  const chapter = campaign()
  const lines = script('Alex')
  meeting(chapter, run(0.51, late))
  assert.match(lines(chapter)[2], /pistons/)
  chapter.skipConversation()
  assert.deepEqual(lines(chapter).slice(1), ['Alex', 'No.'])
  chapter.advanceDialogue()
  assert.equal(chapter.cue.action, 'impact')
  assert.equal(chapter.advanceDialogue(), false)
  chapter.advance(6)
  assert.equal(chapter.beat, 'end')
})

test('retries preserve earlier bills and physical damage, reset timing and alternate performances', () => {
  const chapter = campaign(true)
  let variant
  for (let i = 1; i <= 5; i++) {
    const lap = bodyLap(i >= 3 ? 3 : 1, 3, i === 5)
    const scene = meeting(chapter, lap)
    assert.notEqual(scene.variant, variant)
    variant = scene.variant
    if (i === 2) assert.match(scene.cues.find(c => c.action === 'bill').text, /still/)
    chapter.advance(90)
    const { state } = chapter
    assert.deepEqual(state.repairs, { body: true, engine: i >= 3 })
    assert.equal(state.retryFees, 20 * Math.min(i, 4))
    assert.equal(state.carLoan, i === 5)
    if (i === 5) break
    assert.equal(chapter.beat, 'drive')
    assert.equal(state.lap, undefined)
    assert.equal(state.retryCar.damage, lap.damage)
    assert.deepEqual(state.retryCar.harm, lap.harm)
  }
})

test('the next grid keeps engine wear, handling, missing parts, paint and roof history without stale impact counters', () => {
  const lap = bodyLap(3, 3, false)
  lap.engine.cylinders = 3
  Object.assign(lap.harm, { contacts: 78, slams: 3, roofRight: 0.02, bias: 0.12 })
  lap.harm.limbs[0].flat = true
  weigh(lap.harm)
  lap.marks.push(scratch)
  lap.rolled = true
  const drive = createMotion([0, 0], 0, () => 0)
  const painted = []
  const game = {
    drive,
    car: {},
    garage: { selected: { vehicle: { scratch: m => painted.push(m) } } },
    wounds: {
      observe(_drive, quiet) {
        assert.equal(quiet, true)
      },
    },
    effects: { observe() {} },
  }
  const history = prepareHatch(game, lap)
  assert.deepEqual(painted, [scratch])
  game.car.scratch({ ...scratch, depth: 0.81 })
  assert.equal(history.rolled, true)
  assert.equal(history.marks.length, 2)
  assert.equal(lap.marks.length, 1)
  assert.equal(drive.harm.contacts, 0)
  assert.equal(drive.harm.slams, 0)
  assert.equal(drive.harm.parts.mirrorLeft.state, 'gone')
  assert.equal(drive.cylinders, 3)
  assert.equal(drive.damage, 0.50001)
  assert.equal(drive.harm.push, lap.harm.push)
  assert.equal(drive.harm.limbs[0].hold, 0.55)
  assert.equal(drive.harm.roofRight, 0.02)
  assert.equal(drive.harm.bias, 0.12)
  assert.notEqual(drive.harm, lap.harm)
})

test('saves require a consistent lap, settlement and the current obligations', () => {
  const chapter = campaign()
  meeting(chapter, run(0.3, late))
  const valid = state => validSave({ state, slot: 1, savedAt: 1 }, 'alex')
  assert.ok(valid(chapter.state))
  for (const change of [
    { settled: 'fade' },
    { retryFees: 21 },
    { repairs: undefined },
    { lap: { ...chapter.state.lap, checkpoints: [] } },
  ]) {
    assert.equal(valid({ ...chapter.state, ...change }), false)
  }
})
