import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { drop, loosen, loosenOne } from '../src/game/damage-panels.ts'
import { Group, Matrix4 } from 'three'
import { costume } from '../src/game/story/cast.ts'
import { buildFigure } from '../src/characters/figure.ts'
import { Chapter, borrowed, lapRecord, responses } from '../src/game/story/chapter.ts'
import { validSave } from '../src/game/story/checkpoint.ts'
import { crowdLevel, shoe } from '../src/game/story/sound.ts'
import { script } from '../src/game/story/dialogue.ts'
import { leaveBay, hinge, pane } from '../src/game/story/car.ts'
import { armRace, tick } from '../src/game/arcade-race.ts'
import { createTrack } from '../src/track.ts'
import { createSession, idleFrame } from '../src/game/engine/session.ts'
import { automaticParking } from '../src/game/engine/parking.ts'
import { createAiDriver } from '../src/game/dev/ai-driver.ts'
import { loadWorld } from '../tools/ai/node-world.mjs'
import { createCourse } from '../src/game/course.ts'
import { prepareRace } from '../src/game/race-control.ts'
import { createCheckpointLight } from '../src/game/checkpoint-light.ts'
import { surfaceNumber } from '../src/game/surfaces.ts'
import { find, findAll, mount } from './game-race-hud-fixtures.mjs'

const read = path => JSON.parse(readFileSync(path, 'utf8'))
const { id, race: plan, garage } = read('public/tracks/index.json').tracks[0]
const parked = new Group()
const [x, z] = garage.bays[0].point
parked.position.set(x, 0, z)
parked.rotation.y = Math.atan2(-garage.forward[0], -garage.forward[1])
const course = createCourse(prepareRace(createTrack(read('public/tracks/' + id + '.json')), plan))

test('Dani gets more time to speak and the lines break at the end of a thought', () => {
  const chapter = new Chapter('test', () => {})
  const line = script('Alex')
  chapter.advance(4)
  assert.equal(line(chapter)[2].split('\n')[0], 'My buddy Rulo brought his car.')
  chapter.advance(11)
  assert.equal(chapter.beat, 'walk')
  chapter.advance(2.5)
  assert.equal(chapter.beat, 'offer')
  chapter.choose(1)
  chapter.advance(5)
  assert.equal(chapter.beat, 'appeal')
  chapter.advance(1)
  assert.equal(chapter.beat, 'again')
})

test('the crowd stays up during the offers and fades all the way out at Rulo’s greeting', () => {
  for (const beat of ['walk', 'offer', 'again', 'pay', 'loan', 'exit']) assert.equal(crowdLevel(beat, 60), 1)
  const levels = Array.from({ length: 9 }, (_, i) => crowdLevel('lot', i))
  assert.equal(levels[0], 1)
  for (let i = 1; i < levels.length; i++) assert.ok(levels[i] < levels[i - 1])
  assert.equal(levels.at(-1), 0)
  const line = script('Alex')
  assert.equal(line({ beat: 'lot', time: 7.99 })[1], '')
  assert.equal(line({ beat: 'lot', time: 8 })[1], 'Rulo')
  for (const beat of ['window', 'answer', 'drive', 'outside', 'end']) assert.equal(crowdLevel(beat, 0), 0)
})

test('shoes have distinct floor sounds with a quiet tail and headroom for two walkers', () => {
  const indoors = shoe(48000, true, 1)
  const outdoors = shoe(48000, false, 1)
  assert.notDeepEqual(indoors, outdoors)
  const roughness = step =>
    Math.sqrt(step.slice(1).reduce((sum, sample, index) => sum + (sample - step[index]) ** 2, 0) / (step.length - 1))
  assert.ok(roughness(outdoors) > roughness(indoors) * 1.5, 'outside steps should have a rougher attack')
  for (const step of [indoors, outdoors, shoe(44100, true, 4)]) {
    assert.ok(step.some(x => Math.abs(x) > 0.08))
    assert.ok(
      step.every(x => Math.abs(x) < 0.16),
      'footstep peaks should be at most half the former level',
    )
    assert.ok(step.slice(-200).every(x => Math.abs(x) < 0.002))
  }
})

test("Rulo's hair follows his head at the roots and settles on the jacket at the ends", t => {
  const plan = costume('Rulo')
  assert.ok(!plan.pieces.some(piece => piece.bone === 'head' && piece.color === 'hair' && 'box' in piece))
  const hair = plan.lofts.filter(part => part.color.startsWith('hair'))
  assert.ok(hair.some(part => part.rings.some(r => r.at[1] > 1.78 && (r.bones ?? part.bones) === 'head')))
  assert.ok(hair.some(part => part.rings.some(r => r.at[1] < 1.45 && r.bones === 'chest')))
  const figure = buildFigure(plan)
  t.after(() => figure.dispose())
  assert.equal(figure.group.getObjectsByProperty('isSkinnedMesh', true).length, 1)
  assert.ok(figure.triangles < 12000)
})

function reachWindow(funding, save) {
  const chapter = new Chapter('test', save)
  assert.match(script('Alex')(chapter)[2], /Alex/)
  chapter.advance(17.5)
  assert.equal(chapter.beat, 'offer')
  if (funding !== 'first') {
    chapter.choose(1)
    chapter.choose(1)
    assert.equal(chapter.beat, 'appeal')
    assert.equal(chapter.state.funding, undefined)
    chapter.advance(6)
    assert.equal(chapter.beat, 'again')
  }
  chapter.choose(funding === 'loan' ? 1 : 0)
  chapter.choose(0)
  assert.equal(chapter.beat, funding === 'loan' ? 'loan' : 'pay')
  chapter.advance(5)
  assert.equal(chapter.beat, 'exit')
  chapter.advance(3)
  assert.equal(chapter.beat, 'lot')
  chapter.advance(46.1)
  assert.equal(chapter.beat, 'departure')
  chapter.onGrid()
  chapter.advance(20.1)
  assert.equal(chapter.beat, 'answer')
  return chapter
}

for (const funding of ['first', 'second', 'loan'])
  for (const [index, response] of responses.entries()) {
    test(funding + ' and ' + response.tone + ' keep one transaction through the last shot', () => {
      const ledger = []
      const chapter = reachWindow(funding, state => ledger.push(structuredClone(state)))
      assert.ok(ledger.length > 1)
      assert.equal(chapter.state.funding, funding)
      assert.equal(chapter.state.cashChange, funding === 'loan' ? 0 : -20)
      assert.equal(chapter.state.debtToDani, funding === 'loan' ? 20 : 0)
      assert.equal(chapter.state.car.plate, 'RULO-001')
      chapter.advance(3600)
      assert.equal(chapter.beat, 'answer')
      chapter.choose(index)
      chapter.choose((index + 1) % 3)
      assert.equal(chapter.reaction, ['astonished', 'thumbsUp', 'concerned'][index])
      assert.equal(ledger.find(state => state.answer)?.answer, response.tone)
      chapter.advance(5)
      assert.equal(chapter.beat, 'reaction')
      chapter.advance(0.9)
      assert.equal(chapter.beat, 'drive')
      chapter.onGrid()
      chapter.advance(30)
      assert.equal(chapter.beat, 'drive')
      chapter.finish(
        lapRecord(
          { elapsed: 100, splits: [24, 37, 60, 90], distance: 2200, topSpeed: 40 },
          createSession({ course, ground: () => 0 }, 5).drive,
          plan.seconds,
        ),
      )
      chapter.parked()
      chapter.advance(5.7)
      assert.equal(chapter.state.complete, false)
      chapter.advance(0.2)
      assert.equal(chapter.scene.dani, funding !== 'loan' || response.tone === 'careful')
      chapter.advance(100)
      assert.equal(chapter.beat, 'end')
      assert.ok(ledger.length > 4)
      assert.equal(ledger.at(-1).complete, true)
      assert.equal(ledger.at(-1).cashChange, ledger.find(state => state.funding).cashChange)
    })
  }

test('Escape stops at each unanswered question across reloads without spending money or choosing a reply', () => {
  const saves = []
  const load = () => new Chapter('skip-test', state => saves.push(structuredClone(state)), saves.at(-1))
  let chapter = load()
  chapter.advance(1)
  chapter.skipConversation()
  assert.equal(chapter.beat, 'offer')
  assert.equal(chapter.state.funding, undefined)
  assert.equal(chapter.state.cashChange, 0)
  assert.equal(chapter.state.debtToDani, 0)
  chapter = load()
  chapter.skipConversation()
  assert.equal(chapter.beat, 'offer')
  chapter.choose(1)
  chapter.skipConversation()
  assert.equal(chapter.beat, 'again')
  chapter.skipConversation()
  assert.equal(chapter.state.funding, undefined)
  chapter.choose(1)
  chapter.skipConversation()
  assert.equal(chapter.beat, 'answer')
  chapter = load()
  chapter.skipConversation()
  assert.equal(chapter.beat, 'answer')
  assert.equal(chapter.state.answer, undefined)
  chapter.choose(2)
  chapter.skipConversation()
  assert.equal(chapter.beat, 'drive')
  assert.equal(chapter.state.funding, 'loan')
  assert.equal(chapter.state.debtToDani, 20)
  assert.equal(chapter.state.cashChange, 0)
  assert.equal(chapter.state.answer, 'nervous')
  assert.deepEqual(
    saves.map(save => save.resumeBeat),
    ['walk', 'offer', 'appeal', 'again', 'loan', 'answer', 'reaction', 'drive'],
  )
})

test('skipping Rulo or Dani at the window keeps the payment and waits for a personal answer', () => {
  for (const atWindow of [false, true]) {
    const chapter = new Chapter('test', () => {})
    chapter.skipConversation()
    chapter.choose(0)
    chapter.advance(4)
    chapter.advance(4)
    if (atWindow) {
      chapter.advance(50)
      chapter.onGrid()
    }
    chapter.advance(10)
    assert.equal(chapter.beat, atWindow ? 'window' : 'lot')
    chapter.skipConversation()
    assert.equal(chapter.beat, 'answer')
    assert.equal(chapter.state.funding, 'first')
    assert.equal(chapter.state.cashChange, -20)
    assert.equal(chapter.state.answer, undefined)
    chapter.choose(0)
    chapter.skipConversation()
    assert.equal(chapter.beat, 'drive')
    assert.equal(chapter.state.answer, 'cocky')
  }
})

test('one click advances a spoken passage past silent gaps and stops at choices', () => {
  const chapter = new Chapter('test', () => {})
  const line = script('Alex')
  for (let i = 0; i < 4; i++) chapter.advanceDialogue()
  assert.match(line(chapter)[2], /gas/)
  chapter.advanceDialogue()
  assert.equal(chapter.beat, 'offer')
  assert.equal(chapter.advanceDialogue(), false)
  chapter.choose(1)
  chapter.advanceDialogue()
  assert.equal(chapter.beat, 'again')
  chapter.choose(1)
  chapter.advanceDialogue()
  assert.equal(chapter.beat, 'exit')
})

test('restoring an answer keeps the reaction and skipping preserves earlier choices in one checkpoint', () => {
  const ledger = []
  const chapter = reachWindow('loan', state => ledger.push(structuredClone(state)))
  chapter.choose(0)
  const restored = new Chapter('test', () => {}, chapter.state)
  assert.equal(restored.reaction, 'astonished')
  restored.advanceDialogue()
  assert.equal(script('Alex')(restored), undefined)
  chapter.skipConversation()
  assert.equal(chapter.state.answer, 'cocky')
  assert.equal(chapter.state.debtToDani, 20)
  assert.deepEqual(
    ledger.filter(row => row.answer).map(row => row.resumeBeat),
    ['reaction', 'drive'],
  )
})

test('restarting after a finish clears the lap and keeps the existing campaign decisions', () => {
  const chapter = reachWindow('loan', () => {})
  chapter.choose(2)
  chapter.advance(7)
  const before = structuredClone(chapter.state)
  const record = lapRecord(
    { elapsed: 77, splits: [24, 37, 53, 66], distance: 2200, topSpeed: 40 },
    createSession({ course, ground: () => 0 }, 5).drive,
    plan.seconds,
  )
  chapter.finish(record)
  chapter.restartRace()
  assert.deepEqual(chapter.state, before)
  chapter.finish({ ...record, elapsed: 65 })
  assert.equal(chapter.state.lap.elapsed, 65)
  assert.equal(chapter.beat, 'return')
})

test('Story allows immediate throttle and early crossings while Arcade still enforces the signal', () => {
  for (const story of [true, false]) {
    const run = createSession({ course, ground: () => 0 }, 5, borrowed.model)
    const { drive } = run
    const game = {
      story,
      run,
      drive,
      plan,
      limits: { step: () => false },
      sound: { beep() {} },
      observeCar() {},
      observeFinish() {},
    }
    armRace(game, true)
    const gas = { ...idleFrame, throttle: true }
    tick(game, gas)
    assert.ok(drive.throttle > 0)
    tick(game, gas, 1)
    while (!game.race.result && drive.activeTime < drive.signalAt + 0.1) tick(game, gas)
    assert.ok(drive.falseStartAt < drive.signalAt)
    if (story) {
      assert.equal(game.race.result, undefined)
      assert.equal(drive.startedAt, drive.signalAt)
      assert.ok(game.race.frame().elapsed > 0)
    } else assert.equal(game.race.result?.outcome, 'falseStart')
  }
})

test('reverse inside the bay, then pull forward to the grid without starting the clock', () => {
  const session = createSession({ course, ground: () => 0 }, 5)
  const path = leaveBay({ parked, drive: session.drive })
  assert.deepEqual(path.sample(0).point, [x, z])
  assert.ok(path.sample(0.22).distance < 0)
  assert.deepEqual(path.sample(1).point, session.drive.point)
  assert.equal(session.drive.signalAt, undefined)
  assert.equal(session.ticks, 0)
})

test('Story hides the budget, retains four splits, and releases the HUD and gate lights for Arcade', t => {
  const { hud, view, update } = mount(t)
  const light = createCheckpointLight(
    course.checkpoints,
    () => 0,
    () => surfaceNumber.asphalt,
  )
  t.after(() => light.dispose())
  light.update('all', 1)
  assert.equal(light.group.children.filter(mesh => mesh.visible).length, 4)
  update({ hideBudget: true, remaining: Infinity, elapsed: 92, checkpoint: 4, splits: [34, 45, 66, 85] })
  assert.equal(find(view, 'remaining').hidden, true)
  assert.equal(find(view, 'remaining-time').textContent, '')
  assert.equal(find(view, 'remaining').dataset.critical, 'false')
  assert.equal(findAll(view, 'sector-split').length, 4)
  hud.hide()
  update({ remaining: Infinity })
  assert.equal(find(view, 'remaining').hidden, false)
  assert.equal(find(view, 'remaining-time').textContent, '∞')
  light.update(1, 2)
  assert.deepEqual(
    light.group.children.map(mesh => mesh.visible),
    [false, true, false, false],
  )
})

test('Rulo keeps his plate through impacts and a new Arcade hatch still loses it', () => {
  const create = () => createSession({ course, ground: () => 0 }, 5).drive.harm
  const borrowedHarm = create()
  borrowedHarm.parts.plate.secured = true
  loosen(borrowedHarm, 'plate', { tier: 'wreck', right: 0 }, () => 0)
  loosenOne(borrowedHarm, 'plate', 1)
  drop(borrowedHarm, 'plate')
  assert.equal(borrowedHarm.parts.plate.state, 'fixed')
  assert.equal(borrowedHarm.hanging, 0)
  const arcade = create()
  drop(arcade, 'plate')
  assert.equal(arcade.parts.plate.state, 'gone')
})

test('the initial door pose restores every panel and the pane after either close-up', () => {
  const poses = Array.from({ length: 32 }, () => new Matrix4())
  const game = { car: { skin: { poses } } }
  const original = hinge(game)
  original(1)
  assert.equal(poses.filter(p => !p.equals(new Matrix4())).length, 4)
  original(0)
  pane(game, true)
  assert.equal(poses.filter(p => !p.equals(new Matrix4())).length, 1)
  original(0)
  assert.ok(poses.every(p => p.equals(new Matrix4())))
})

test('real Palace laps preserve references, engine condition and damage at the original bay', async t => {
  const world = await loadWorld()
  const model = read('src/game/ai/models/track-1-sectors.json')
  for (const [delay, late] of [
    [0, 0],
    [10, 2],
    [21, 4],
  ]) {
    await t.test(late + ' late checkpoints', () => {
      const session = createSession({ ...world, course }, 1, borrowed.model)
      const { drive } = session
      const game = { drive, plan, warmup: false }
      armRace(game, true)
      const ai = createAiDriver(world.track, world.terrain, model)
      ai.enable(true)
      while (!game.race.result && drive.activeTime < 110) {
        const [input, shift] = drive.activeTime < 3 + delay - 1e-6 ? [idleFrame] : ai.frame(drive, idleFrame)
        game.race.observe(session.step({ ...input, shift }))
      }
      assert.equal(game.race.result?.outcome, 'finish')
      const record = lapRecord(game.race.result, drive, plan.seconds)
      assert.deepEqual(record.seconds, [24, 13, 16, 13, 13])
      assert.deepEqual(
        record.checkpoints.map(c => c.reference),
        [24, 37, 53, 66],
      )
      assert.equal(record.checkpoints.filter(c => c.lateBy > 0).length, late)
      assert.equal(record.elapsed, drive.finishedAt - drive.startedAt)
      assert.ok(record.elapsed > record.splits[3])
      assert.equal(record.engine.cylinders, drive.cylinders)
      assert.notEqual(record.harm, drive.harm)
      const chapter = reachWindow('loan', () => {})
      chapter.choose(1)
      chapter.skipConversation()
      chapter.finish(record)
      const saved = JSON.parse(JSON.stringify({ slot: 1, savedAt: 1, state: chapter.state }))
      assert.equal(validSave(saved, 'test'), true)
      saved.state.lap.harm.parts = {}
      assert.equal(validSave(saved, 'test'), false)
      const home = automaticParking(world.track, id, drive, parked, record)
      const last = home.step(home.duration)
      assert.equal(drive.speed, 0)
      assert.deepEqual(last.arrival.harm, record.harm)
      assert.equal(last.arrival.damage, record.damage)
      assert.ok(Math.hypot(last.point[0] - x, last.point[1] - z) < 1e-5)
    })
  }
})
