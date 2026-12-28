import test from 'node:test'
import assert from 'node:assert/strict'
import { createParticles } from '../src/game/particles.ts'
import { createFailureEffects } from '../src/game/failure-effects.ts'
import { silentBlast, course, stage, rares } from './game-failure-fixtures.mjs'
import { createDebris } from '../src/game/debris.ts'
import { createDrivingCar } from '../src/game/vehicle.ts'
import { createDrive } from '../src/game/course.ts'
import { bit, catalogue, drawFailure, broadsideThrow, failureMoment } from '../src/game/failure.ts'
import { fireIntensity } from '../src/game/failure-shows.ts'
import { blastParts, topParts } from '../src/game/engine-parts.ts'
import { createFlash } from '../src/game/flash.ts'

for (const mix of [
  ['smokeScreen', 'geyser', 'rodThrow'],
  ['engineFire', 'exhaustDrop', 'smokeScreen'],
])
  test(`${mix.join(', ')} together stay within the particle budget`, () => {
    const quiet = () => {},
      particles = createParticles()
    const effects = createFailureEffects({
      ...silentBlast(),
      particles,
      debris: createDebris(() => 0),
      ground: () => 0,
      camera: { direct: quiet },
      car: createDrivingCar(
        () => 0,
        () => 0,
      ),
      oil: { lay: quiet, lift: quiet, advance: quiet, clear: quiet },
      sound: { bang: quiet, boom: quiet, pop: quiet, clang: quiet, steam: quiet, tick: quiet, whistle: quiet, scrape: quiet, fire: quiet },
    })
    const drive = createDrive(course)
    drive.failures = mix.reduce((mask, id) => mask | bit[id], 0)
    drive.speed = 20
    effects.observe(drive)
    let peak = 0
    for (let i = 0; i < 60 * 8; i++) {
      particles.advance(1 / 60)
      effects.render(drive, 1 / 60, false)
      peak = Math.max(peak, particles.stats().live)
    }
    assert.ok(peak > 300 && peak < 700, `${peak}`)
  })

test('a dropped exhaust hangs, and sparks and scrapes only while it moves', () => {
  const { effects, drive, particles, drops, scrapes, play } = stage(bit.exhaustDrop)
  const sparks = () => particles.filter(p => p.shape === 1).length
  play(0.5)
  assert.ok(Math.abs(drops.at(-1) - 0.43) < 0.05)
  assert.equal(sparks(), 0)
  assert.ok(scrapes.every(level => level === 0))
  drive.speed = 20
  play(1)
  assert.ok(sparks() > 150 && sparks() < 300, `${sparks()}`)
  assert.equal(scrapes.at(-1), 0.8)
  drive.airborne = true
  const count = particles.length
  play(1)
  assert.equal(particles.length, count)
  assert.equal(scrapes.at(-1), 0)
  assert.ok(Math.max(...drops) <= 0.47)
  assert.equal(effects.running, 1)
  effects.reset()
  assert.equal(effects.running, 0)
})

test('the engine fire builds, burns, smoulders and blackens the nose once', () => {
  for (const [age, level] of [
    [0, 0],
    [3, 1],
    [25, 1],
    [31, 0.12],
    [60, 0.12],
  ])
    assert.ok(Math.abs(fireIntensity(age) - level) < 1e-9)
  for (const reduced of [false, true]) {
    const { particles, fires, soots, play } = stage(bit.engineFire, reduced)
    play(1.9)
    assert.deepEqual(soots, [])
    play(2)
    assert.deepEqual(soots, ['front'])
    assert.equal(fires.at(-1), 1)
    assert.ok(particles.filter(p => p.glow && !p.shape).length > 90)
    assert.equal(
      particles.some(p => p.shape === 2),
      !reduced,
    )
    play(30)
    assert.equal(fires.at(-1), 0.12)
    assert.equal(soots.length, 1)
  }
})

test('only an extreme failure can draw a rare outcome', () => {
  for (const { rare, weights } of catalogue) if (rare) assert.deepEqual(weights.slice(0, 2), [0, 0])
  for (const severity of [0.1, 0.35, 0.5, 0.6, 0.69])
    for (let seed = 1; seed <= 4000; seed++) {
      assert.equal(drawFailure({ rng: seed, cylinders: 4 }, severity) & rares, 0)
    }
  assert.ok(drawFailure({ rng: 1, cylinders: 4 }, 0.8) & rares)
})

test('a dropped exhaust only ever joins another failure', () => {
  let joined = 0
  for (const severity of [0.1, 0.5, 0.9, 1])
    for (let seed = 1; seed <= 2000; seed++) {
      const mask = drawFailure({ rng: seed, cylinders: 4 }, severity)
      assert.notEqual(mask, bit.exhaustDrop)
      if (mask & bit.limp) assert.equal(mask & ~(bit.limp | bit.exhaustDrop), 0)
      if (mask === (bit.limp | bit.exhaustDrop)) joined++
    }
  assert.ok(joined > 0)
})

test('the Hollywood blast plays each step once and in order, however long the frames are', () => {
  for (const frame of [1 / 60, 0.4]) {
    const { effects, drive, booms, balls, stamps, flashes, launches, soots, chunks, particles } = stage(bit.hollywood)
    for (let age = 0; age < 22; age += frame) effects.render(drive, frame, false)
    assert.deepEqual(booms, [2, 0.5])
    assert.deepEqual(flashes, [1])
    assert.deepEqual(
      balls.map(({ radius }) => radius),
      [2.5, 1.4],
    )
    assert.deepEqual(stamps, ['scorch', 'glow', 'ring'])
    assert.deepEqual(soots, ['front'])
    assert.deepEqual(
      launches.map(([part, { guide }]) => [part, guide.back]),
      [['bonnet', 3.4]],
    )
    assert.deepEqual(
      chunks.map(({ part }) => part),
      blastParts,
    )
    const columns = particles.filter(p => p.size === 1 && p.r < 0.1).length
    assert.ok(columns > 35 && columns < 45, `${columns}`)
  }
  const waiting = stage(bit.hollywood | bit.bonnetBlast)
  waiting.play(0.4)
  assert.equal(waiting.flashes.length, 0)
  waiting.play(0.2)
  assert.equal(waiting.flashes.length, 1)
})

test('no explosion flashes on any frame under reduced motion', () => {
  for (const mask of [bit.hollywood, bit.tankBlast])
    for (const reduced of [false, true]) {
      const flash = createFlash()
      const { effects, drive } = stage(mask, reduced, 0, flash)
      let lit = 0
      for (let i = 0; i < 300; i++) {
        effects.render(drive, 1 / 60, reduced)
        if (flash.mesh.visible) lit++
      }
      if (reduced) assert.equal(lit, 0)
      else assert.ok(lit > 5)
      flash.dispose()
    }
})

test('the bonnet blast throws the bonnet once with the top of the engine', () => {
  const { booms, launches, chunks, beats, drive, scrapes, particles, play } = stage(bit.bonnetBlast)
  play(3)
  assert.deepEqual(booms, [1.4])
  assert.deepEqual(
    launches.map(([part, { guide }]) => [part, guide.back, Math.abs(guide.side)]),
    [['bonnet', 3.4, 0.8]],
  )
  assert.deepEqual(
    chunks.map(({ part }) => part),
    topParts,
  )
  assert.equal(beats.filter(([{ shake }]) => !shake).length, 1)
  assert.ok(scrapes.every(level => level === 0))
  Object.assign(drive, { frontDrop: 0.113, speed: 25 })
  const before = particles.length
  play(1)
  assert.equal(scrapes.at(-1), 1)
  assert.ok(particles.slice(before).filter(p => p.shape === 1).length > 100)
})

test('the engine leaves after the bonnet, sheds its top and burns where it lands', () => {
  const small = ['sparkPlug', 'valve', 'sparkPlug', 'valve', 'sparkPlug', 'valve', 'sparkPlug', 'valve']
  for (const [mask, launched, thrown, shed] of [
    [bit.engineEject, ['bonnet', 'engine'], [], ['rockerCover', 'carburettor', 'airFilter']],
    [bit.engineEject | bit.bonnetBlast, ['bonnet', 'engine'], topParts, []],
  ])
    for (let round = 0; round < 2; round++) {
      const { effects, drive, booms, launches, chunks, beats, stamps, pieces, particles, play } = stage(mask)
      // The same show can run again in a later failure.
      if (round) {
        effects.reset()
        for (const list of [booms, launches, beats, stamps, chunks]) list.length = 0
        delete pieces.bonnet
        delete pieces.engine
        drive.failureAge = 0
        effects.observe(drive)
      }
      play(2)
      assert.deepEqual(booms, thrown.length ? [1.4, 1.5] : [1.5])
      assert.deepEqual(
        launches.map(([part]) => part),
        launched,
      )
      assert.deepEqual(
        chunks.map(({ part }) => part),
        [...thrown, ...small, ...shed],
      )
      const moves = beats.filter(([{ shake }]) => !shake).length
      assert.ok(!stamps.includes('scorch'))
      pieces.engine.landed = true
      play(1)
      assert.equal(beats.filter(([{ shake }]) => !shake).length, moves + 1)
      assert.equal(beats.filter(([{ shake }]) => shake === 0.5).length, 1)
      assert.equal(stamps.filter(kind => kind === 'scorch').length, 1)
      assert.deepEqual(
        chunks.slice(-4).map(({ part }) => part),
        ['piston', 'rod', 'piston', 'rod'],
      )
      assert.equal(booms.length, thrown.length ? 2 : 1)
      const onBlock = () => particles.filter(({ x, y }) => y > 1.5 && Math.abs(x) < 1).length
      const burning = onBlock()
      play(1)
      assert.ok(onBlock() > burning + 20)
    }
})

test('burning fuel is laid behind both rear tyres only while the car moves on the road', () => {
  const { effects, drive, burning, booms, beats, chunks, fires, particles, play } = stage(bit.fireTrails)
  play(0.5)
  assert.equal(burning.length, 0)
  drive.speed = 30
  drive.vx = 30
  play(1)
  const rows = burning.length
  assert.deepEqual([...new Set(burning.map(([track]) => track))].sort(), [0, 1])
  assert.ok(particles.filter(p => p.glow && p.vx > 20).length > 150)
  drive.airborne = true
  play(0.5)
  assert.equal(burning.length, rows)
  drive.airborne = false
  play(4)
  const done = burning.length
  assert.ok(done > rows)
  assert.equal(fires.at(-1), 0.25)
  play(5.5)
  assert.equal(burning.length, done)
  assert.equal(fires.at(-1), 0)
  play(6)
  assert.equal(effects.running, 0)
  assert.deepEqual(booms, [1.2])
  assert.equal(beats.filter(([{ shake }]) => !shake).length, 1)
  assert.equal(chunks.length, 0)
})

test('the broadside smokes on all four tyres while the car is sideways', () => {
  const { drive, particles, booms, beats, chunks, play } = stage(bit.broadside)
  const { side, seconds } = broadsideThrow(drive.failureSeed)
  const [{ yaw, roll, hold }] = beats.find(([{ shake }]) => !shake)
  assert.ok(Math.sign(yaw) === -side && Math.sign(roll) === side && hold === seconds)
  Object.assign(drive, { speed: 20, sideslip: 0.6 })
  const before = particles.length
  play(1)
  const sideways = particles.length - before
  assert.ok(sideways > 200, `${sideways}`)
  Object.assign(drive, { sideslip: 0, seized: true })
  play(1)
  const locked = particles.length - before - sideways
  assert.ok(locked > 0.4 * sideways && locked < 0.6 * sideways)
  assert.deepEqual(booms, [0.5])
  assert.equal(chunks.length, 0)
})

test('the tank goes off once, after its fuse, and throws the bumper back', () => {
  for (const frame of [1 / 60, 0.4]) {
    const { effects, drive, booms, beats, balls, flashes, stamps, soots, launches, chunks } = stage(bit.tankBlast)
    const fuse = failureMoment(drive.failures, drive.failureSeed, 'tankBlast')
    assert.ok(fuse >= 1.2 && fuse <= 2.5)
    let age = 0
    for (; age + frame < fuse; age += frame) effects.render(drive, frame, false)
    assert.equal(booms.length + balls.length + launches.length, 0)
    const moves = () => beats.filter(([{ shake }]) => !shake).map(([{ push }]) => push)
    assert.deepEqual(moves(), [1.5])
    for (; age < 20; age += frame) effects.render(drive, frame, false)
    assert.deepEqual(moves(), [1.5, -2.5])
    assert.deepEqual([booms, flashes, soots, stamps], [[2], [1], ['rear'], ['scorch', 'glow', 'ring']])
    assert.equal(balls.length, 1)
    assert.equal(chunks.length, 0)
    const [[part, { vx, vz, guide }], ...others] = launches
    assert.equal(others.length, 0)
    assert.equal(part, 'rearBumper')
    assert.equal(guide, undefined)
    assert.ok(vx * Math.cos(drive.heading) + vz * Math.sin(drive.heading) < -5)
  }
})

test('the loudest of two fires is the one that sounds', () => {
  const { fires, play } = stage(bit.fireTrails | bit.engineFire)
  play(5)
  assert.equal(fires.length, 300)
  assert.equal(fires.at(-1), 1)
})

test('the three last failures together stay within the particle budget', () => {
  const { drive, particles, play } = stage(bit.fireTrails | bit.broadside | bit.tankBlast)
  Object.assign(drive, { speed: 40, vx: 40, sideslip: 0.8 })
  let births = []
  for (let time = 0; time < 5; time += 0.1) {
    const before = particles.length
    play(0.1)
    births.push(...particles.slice(before).map(({ life, age = 0 }) => ({ time, end: time + life - age })))
    const alive = births.filter(({ end }) => end > time).length
    assert.ok(alive < 1200, `${alive} at ${time}`)
  }
})

test('a blast throws the whole top of the engine', () => {
  const count = part => blastParts.filter(name => name === part).length
  assert.deepEqual(
    ['airFilter', 'carburettor', 'rockerCover', 'camshaft', 'piston', 'rod', 'sparkPlug', 'valve'].map(count),
    [1, 1, 1, 1, 4, 4, 4, 14],
  )
})

test('losing a second cylinder plays the limp show again', () => {
  const { effects, drive, bangs } = stage(0)
  drive.failures = bit.limp
  drive.cylinders = 3
  effects.observe(drive)
  effects.observe(drive)
  assert.equal(bangs.length, 1)
  drive.cylinders = 2
  drive.failureSeed = 9
  effects.observe(drive)
  effects.observe(drive)
  assert.equal(bangs.length, 2)
})

test('reset stops every show and lets the same outcome play again', () => {
  const { effects, drive, particles, bangs, heat, play } = stage(bit.puff | bit.backfireBlast)
  assert.equal(effects.running, 2)
  play(0.1)
  effects.reset()
  assert.equal(effects.running, 0)
  assert.equal(heat.at(-1), 0)
  const count = particles.length
  play(1)
  assert.equal(particles.length, count)
  effects.observe(drive)
  assert.equal(effects.running, 2)
  assert.equal(bangs.length, 4)
})
