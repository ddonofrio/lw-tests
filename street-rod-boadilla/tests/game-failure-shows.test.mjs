import test from 'node:test'
import assert from 'node:assert/strict'
import { enginePartShapes, topParts, lowerParts, blastParts } from '../src/game/engine-parts.ts'
import { catalogue, outcomesIn, bit, failureMoment, engineLife, dyingFraction } from '../src/game/failure.ts'
import { rares, stage, headliners, silentBlast, course, describe } from './game-failure-fixtures.mjs'
import { shows, explode } from '../src/game/failure-shows.ts'
import { createDrivingCar } from '../src/game/vehicle.ts'
import { createFailureEffects } from '../src/game/failure-effects.ts'
import { createProps } from '../src/game/props.ts'
import { createDebris } from '../src/game/debris.ts'
import { createDrive } from '../src/game/course.ts'

test('all 16 failures have a show, a camera move, a felt shake and an explosion of their own size', () => {
  const sizes = {
    limp: 0.45,
    seize: 0.5,
    geyser: 0.5,
    broadside: 0.5,
    engineFire: 0.6,
    backfireBlast: 0.8,
    rodThrow: 0.9,
    bonnetPop: 1,
    fireTrails: 1.2,
    bonnetBlast: 1.4,
    engineEject: 1.5,
    hollywood: 2,
    tankBlast: 2,
  }
  const parts = new Set(enginePartShapes().map(([name]) => name))
  const throwers = []
  assert.deepEqual(
    catalogue.map(({ index }) => index),
    Array.from({ length: 16 }, (_, i) => i),
  )
  assert.equal(outcomesIn(rares).length, 6)
  for (const { id, rare, bit: mask } of catalogue) {
    assert.ok(shows[id], id)
    const { drive, beats, booms, chunks, play } = stage(mask)
    drive.speed = drive.vx = 20
    play(5)
    // The second, smaller blast of Hollywood belongs to its show.
    assert.equal(booms[0], sizes[id], id)
    assert.equal(booms.length, id === 'hollywood' ? 2 : id in sizes ? 1 : 0, id)
    assert.ok(
      beats.some(([beat]) => !beat.shake),
      id,
    )
    assert.ok(
      beats.every(([{ shake }]) => !shake || shake >= 0.5),
      id,
    )
    if (rare && id !== 'broadside') assert.ok(sizes[id] > 1)
    if (!rare) assert.ok(!(sizes[id] > 1))
    assert.ok(
      chunks.every(({ part }) => parts.has(part)),
      id,
    )
    if (chunks.length) throwers.push(id)
  }
  assert.deepEqual(throwers, ['bonnetPop', 'rodThrow', 'hollywood', 'bonnetBlast', 'engineEject'])
})

test('all six rare failures at once play in order and throw no part twice', () => {
  const { effects, drive, booms, flashes, launches, chunks, balls, pieces, play } = stage(rares)
  Object.assign(drive, { speed: 40, vx: 40, frontDrop: 0.113, sideslip: 0.8 })
  play(3)
  assert.deepEqual(
    booms.filter(strength => strength > 0.5),
    [1.4, 1.2, 1.5, 2, 2],
  )
  assert.deepEqual(flashes, [1, 1])
  assert.deepEqual(
    launches.map(([part]) => part),
    ['bonnet', 'engine', 'rearBumper'],
  )
  assert.equal(balls.length, 5)
  const thrown = name => chunks.filter(({ part }) => part === name).length
  for (const name of ['airFilter', 'carburettor', 'rockerCover', 'camshaft']) assert.equal(thrown(name), 1, name)
  assert.equal(chunks.length, topParts.length + lowerParts.length + 8)
  assert.equal(topParts.length + lowerParts.length, blastParts.length)
  pieces.engine.landed = true
  play(0.1)
  assert.ok(chunks.length <= 42)
  effects.reset()
  assert.equal(effects.running, 0)
})

test('any four, five or six rare failures keep the same order', () => {
  const six = outcomesIn(rares).map(outcome => outcome.bit)
  const masks = Array.from({ length: 64 }, (_, pick) => six.reduce((mask, one, i) => ((pick >> i) & 1 ? mask | one : mask), 0)).filter(
    mask => headliners(mask) >= 4,
  )
  assert.equal(masks.length, 22)
  for (const mask of masks) {
    const has = id => Boolean(mask & bit[id])
    const { drive, booms, launches, chunks, pieces, play } = stage(mask)
    if (has('hollywood')) assert.equal(failureMoment(mask, drive.failureSeed, 'hollywood'), 0.45)
    if (has('engineEject')) assert.equal(failureMoment(mask, drive.failureSeed, 'engineEject'), has('bonnetBlast') ? 0.15 : 0)
    Object.assign(drive, { speed: 40, vx: 40, frontDrop: has('bonnetBlast') ? 0.113 : 0, sideslip: has('broadside') ? 0.8 : 0 })
    play(3)
    if (pieces.engine) pieces.engine.landed = true
    play(0.1)
    const names = outcomesIn(mask)
      .map(({ id }) => id)
      .join(', ')
    const order = [
      ['bonnetBlast', 1.4],
      ['fireTrails', 1.2],
      ['engineEject', 1.5],
      ['hollywood', 2],
      ['tankBlast', 2],
    ]
    assert.deepEqual(
      booms.filter(strength => strength > 0.5),
      order.filter(([id]) => has(id)).map(([, strength]) => strength),
      names,
    )
    assert.deepEqual(
      launches.map(([part]) => part),
      ['bonnet', has('engineEject') && 'engine', has('tankBlast') && 'rearBumper'].filter(Boolean),
      names,
    )
    for (const part of ['airFilter', 'carburettor', 'rockerCover', 'camshaft']) {
      assert.ok(chunks.filter(chunk => chunk.part === part).length <= 1, `${names}: ${part}`)
    }
    assert.ok(chunks.length <= 42, `${names}: ${chunks.length}`)
  }
})

test('lasting smoke thins out in a crowded picture and bursts do not', () => {
  const count = (mask, live) => {
    const { drive, particles, play } = stage(mask, false, live)
    Object.assign(drive, { speed: 20, vx: 20, seized: true })
    const burst = particles.length
    play(2)
    return { burst, steady: particles.length - burst }
  }
  for (const id of ['seize', 'bonnetPop', 'engineFire', 'smokeScreen']) {
    const free = count(bit[id], 1000),
      full = count(bit[id], 1500)
    assert.equal(full.burst, free.burst, id)
    assert.ok(full.steady < 0.5 * free.steady, `${id}: ${full.steady} of ${free.steady}`)
  }
})

test('two fires in the same place burn like the stronger one', () => {
  const flames = mask => {
    const { drive, particles, play } = stage(mask)
    drive.failureSeed = 1
    play(6)
    const before = particles.length
    play(2)
    return particles.slice(before).filter(p => p.glow && !p.shape).length
  }
  const one = flames(bit.engineFire),
    both = flames(bit.engineFire | bit.hollywood)
  assert.ok(both < 1.25 * one, `${both} against ${one}`)
})

test('a stronger explosion shakes harder and holds it for longer', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9)
  for (const [strength, amount, hold] of [
    [0.45, 0.835, 0],
    [1, 1, 0],
    [1.5, 1.15, 0.125],
    [2, 1.3, 0.25],
  ]) {
    let sent
    explode(
      {
        sound: { boom() {} },
        beat() {},
        shake: (...args) => {
          sent = args
        },
      },
      strength,
    )
    near(sent[0], amount)
    near(sent[1], hold)
  }
})

test('a failure leans to one side, fixed by its seed', t => {
  const sides = []
  t.mock.method(shows.puff, 'start', ({ side }) => sides.push(side))
  const { effects, drive } = stage(0)
  drive.failures = bit.puff
  for (let seed = 1; seed <= 50; seed++)
    for (let i = 0; i < 2; i++) {
      effects.reset()
      drive.failureSeed = seed
      effects.observe(drive)
    }
  for (let i = 0; i < 100; i += 2) assert.equal(sides[i], sides[i + 1])
  assert.deepEqual([...new Set(sides)].sort(), [-1, 1])
})

test('a seizure throws sparks once and smokes only while the wheels are locked and moving', () => {
  const { drive, particles, bangs, play } = stage(bit.seize)
  assert.equal(bangs.length, 1)
  assert.equal(particles.filter(p => p.glow && p.shape === 1).length, 20)
  function smoke(seized, speed) {
    Object.assign(drive, { seized, speed })
    const before = particles.length
    play(1)
    return particles.length - before
  }
  assert.equal(smoke(false, 20), 0)
  const locked = smoke(true, 20)
  assert.ok(locked > 100 && locked < 200, `${locked}`)
  assert.ok(particles.slice(-locked).every(p => !p.glow && Math.abs(p.r - 0.8) < 0.1))
  assert.equal(smoke(true, 1), 0)
  assert.equal(smoke(false, 20), 0)
  assert.ok(smoke(true, 20) > 50)
  assert.equal(bangs.length, 1)
})

test('the bonnet springs open while parts, steam and oil fly', () => {
  const { effects, particles, chunks, clangs, bangs, bonnet, play } = stage(bit.bonnetPop)
  assert.equal(chunks.length, 17)
  assert.ok(['piston', 'rod', 'carburettor', 'airFilter'].every(part => chunks.some(chunk => chunk.part === part)))
  assert.equal(bangs.length, 1)
  assert.equal(clangs.length, 1)
  assert.equal(particles.filter(p => p.shape === 1 && !p.glow).length, 40)
  play(0.6)
  assert.ok(Math.abs(bonnet.at(-1) - 1.257) < (5 * Math.PI) / 180)
  play(12)
  const count = particles.length
  assert.ok(count > 150 && count < 170, `${count}`)
  play(1)
  assert.equal(particles.length, count)
  assert.equal(effects.running, 1)
  effects.reset()
  assert.equal(bonnet.at(-1), 0)
  assert.equal(chunks.length, 0)
})

test('restore gives back the car as it was before every failure', () => {
  const fresh = createDrivingCar(
      () => 0,
      () => 0,
    ),
    car = createDrivingCar(
      () => 0,
      () => 0,
    )
  const quiet = () => {}
  for (const outcome of catalogue) {
    const effects = createFailureEffects({
      ...silentBlast(),
      props: createProps(() => 0),
      particles: { emit: quiet, stats: () => ({ live: 0 }) },
      debris: createDebris(() => 0),
      ground: () => 0,
      oil: { lay: quiet, lift: quiet, advance: quiet, clear: quiet },
      camera: { direct: quiet },
      car,
      sound: { bang: quiet, boom: quiet, pop: quiet, clang: quiet, steam: quiet, tick: quiet, whistle: quiet, scrape: quiet, fire: quiet },
    })
    const drive = createDrive(course)
    drive.failures = outcome.bit
    drive.failureSeverity = 1
    effects.observe(drive)
    for (let i = 0; i < 180; i++) effects.render(drive, 1 / 60, false)
    if (outcome.id === 'bonnetPop') assert.notDeepEqual(describe(car), describe(fresh))
    car.restore()
    assert.deepEqual(describe(car), describe(fresh), outcome.id)
  }
})

test('only the delayed outcomes leave the engine running down', () => {
  const life = mask => engineLife(mask, 77)
  assert.equal(life(0), Infinity)
  assert.equal(life(bit.seize | bit.limp), Infinity)
  assert.equal(life(bit.geyser), 1.5)
  assert.equal(life(bit.geyser | bit.smokeScreen), 1.5)
  assert.ok(life(bit.smokeScreen) >= 6 && life(bit.smokeScreen) <= 10)
  const state = { failures: bit.geyser, failureSeed: 77, failureAge: 0.75, engineFailed: false }
  assert.equal(dyingFraction(state), 0.5)
  assert.equal(dyingFraction({ ...state, failureAge: 9 }), 1)
  assert.equal(dyingFraction({ ...state, engineFailed: true }), 0)
  assert.equal(dyingFraction({ ...state, failures: bit.puff }), 0)
})

test('the smoke screen pours while the engine dies and clears 8 s later', () => {
  const { effects, drive, beats, particles, play } = stage(bit.smokeScreen)
  const life = engineLife(bit.smokeScreen, drive.failureSeed)
  assert.deepEqual(beats, [[{ rise: 0.6, push: -0.8, attack: 0.8, hold: life, release: 2 }, 0.75]])
  play(4)
  assert.ok(Math.abs(particles.length / 2 / 4 - 45) < 5)
  play(life)
  const count = particles.length
  play(3)
  assert.ok(particles.length > count && particles.length < count + 50)
  play(2)
  assert.equal(effects.running, 0)
  const dead = stage(bit.smokeScreen | bit.seize)
  dead.play(4)
  const poured = dead.particles.length
  dead.play(1)
  assert.ok(dead.particles.length < poured + 20)
})

test('the geyser shoots up from the nose and settles into wisps', () => {
  const { effects, particles, whistles, play } = stage(bit.geyser)
  play(0.5)
  assert.equal(whistles.length, 1)
  assert.ok(particles.length > 30 && particles.every(p => p.vy > 5.5))
  play(2.1)
  const count = particles.length
  play(10)
  assert.ok(particles.length > count + 40 && particles.length < count + 80)
  play(9.5)
  assert.equal(effects.running, 0)
})

test('a thrown rod oils the road only while the car moves', () => {
  for (const speed of [0, 60]) {
    const { drive, laid, chunks, ticks, play, effects } = stage(bit.rodThrow)
    assert.equal(chunks.length, 6)
    drive.speed = drive.vx = speed
    play(1.1)
    assert.equal(ticks.length, 10)
    const trail = laid.filter(([track]) => track === 0)
    if (!speed) assert.equal(laid.length, 0)
    else {
      assert.ok(trail.length > 60)
      assert.ok(trail.every(strip => Math.abs(strip[6] - strip[3] - 0.5) < 1e-9 && strip[7] === 1))
    }
    play(5)
    const drops = laid.filter(([track]) => track === 1)
    assert.equal(drops.length > 20, speed > 0)
    play(15)
    assert.equal(effects.running, 0)
  }
})
