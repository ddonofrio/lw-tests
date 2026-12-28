import test from 'node:test'
import assert from 'node:assert/strict'
import { createTerrainMap, surfaceNumber } from '../src/game/surfaces.ts'
import { kerb, sliding, run, radius, rolling, dt, upright, aloft, plant, painted, watched } from './game-chassis-fixtures.mjs'
import { stageImpact, stageRow, stuntStages } from '../src/game/dev/crash-stage.ts'
import { stunts } from '../src/game/chassis.ts'
import { PerspectiveCamera, Vector3 } from 'three'
import { chaseCamera } from '../src/game/chase.ts'

test('a fast slide into a kerb trips the car, and a slow one or a straight climb does not', () => {
  const terrain = createTerrainMap([], kerb)
  for (const kmh of [70, 100]) {
    const car = sliding(kmh, 1.2, terrain)
    let most = 0
    run(car, 6, () => {
      most = Math.max(most, -car.roll)
    })
    assert.ok(car.flight.launches > 0 && most > 1, `${kmh}: ${most}`)
  }
  for (const [kmh, slip] of [
    [25, 1.2],
    [40, 1.2],
    [120, 0.15],
    [60, 0],
  ])
    assert.equal(run(sliding(kmh, slip, terrain), 4).flight.launches, 0, `${kmh}, ${slip}`)
})

test('wheels that plough sideways through grass dig in and roll the car', () => {
  const lawn = {
    liftAt(_a, _b, _c, _d, out) {
      out.height = 0
    },
    surfaceAt: () => surfaceNumber.grass,
  }
  assert.ok(run(sliding(160, 1.25, lawn), 3).flight.launches > 0)
  assert.equal(run(sliding(60, 1.25, lawn), 3).flight.launches, 0)
  assert.equal(run(sliding(160, 1.25, { ...lawn, surfaceAt: () => surfaceNumber.asphalt }), 3).flight.launches, 0)
})

test('a violent blow on a flank rolls the car over what it hit', () => {
  for (const [zone, side] of [
    ['left', 1],
    ['right', -1],
  ]) {
    const stage = stageImpact(zone, 200, radius)
    let turned = 0
    const car = rolling(0, [stage])
    Object.assign(car, { speed: stage.speed, sideslip: stage.sideslip, forwardSpeed: stage.speed * Math.cos(stage.sideslip) })
    run(car, 8, () => {
      if (car.flight.flying) turned += car.rollRate * dt
    })
    assert.ok(side * turned > 1.5 * Math.PI, `${zone}: ${turned}`)
  }
})

test('below the speed of a rollover the car stays on its wheels, whatever it hits', () => {
  const over = (car, seconds = 8) => {
    let tipped = false
    run(car, seconds, () => {
      tipped ||= upright(car) < 0
    })
    return tipped
  }
  for (let seed = 1; seed <= 8; seed++) {
    for (const kmh of [70, 100, 125]) {
      assert.ok(!over(rolling(kmh, stageRow(kmh, radius), seed)), `a row at ${kmh}, seed ${seed}`)
      for (const zone of ['front', 'front-left', 'front-right'])
        assert.ok(!over(rolling(kmh, [stageImpact(zone, kmh, radius)], seed)), `${zone} at ${kmh}, seed ${seed}`)
    }
    const stage = stageImpact('left', 90, radius),
      car = rolling(0, [stage], seed)
    Object.assign(car, { speed: stage.speed, sideslip: stage.sideslip, forwardSpeed: stage.speed * Math.cos(stage.sideslip) })
    assert.ok(!over(car), `a flank at 90, seed ${seed}`)
    assert.ok(over(rolling(230, [stageImpact('front-left', 230, radius)], seed)), `a corner at 230, seed ${seed}`)
  }
})

test('each forced stunt does what its name says', () => {
  for (const id of stunts)
    for (let seed = 1; seed <= 12; seed++) {
      const { zone, kmh } = stuntStages[id],
        car = rolling(kmh, [stageImpact(zone, kmh, radius)], seed)
      car.flight.plan = id
      let rolled = 0,
        over = 0,
        was = 1,
        first,
        rocked = 0,
        turns = 0,
        side = 0
      run(car, 14, () => {
        const { flight } = car,
          up = upright(car)
        if (flight.teeter > 0) {
          rocked += dt
          if (side * car.rollRate < 0) turns++
          side = Math.sign(car.rollRate)
        }
        if (flight.flying && !flight.asleep) rolled += car.rollRate * dt
        if (Math.abs(up) > 0.3 && Math.sign(up) !== was) {
          was = Math.sign(up)
          over++
        }
        if (first === undefined && flight.slams && flight.age > 0.3) first = up
      })
      const name = `${id}, seed ${seed}: ${rolled}, ${over}, ${upright(car)}`
      if (id === 'barrel' || id === 'corkscrew') assert.ok(Math.abs(rolled) > 1.7 * Math.PI && Math.abs(rolled) < 9.2 * Math.PI, name)
      if (id === 'flip') assert.ok(over >= 1 && over <= 6, name)
      if (id === 'side') assert.ok(car.flight.asleep && Math.abs(upright(car)) < 0.5, name)
      if (id === 'roof') assert.ok(car.flight.asleep && upright(car) < -0.9, name)
      if (id === 'hero')
        assert.ok(!car.flight.flying && over === 2 && Math.abs(Math.abs(rolled) - 2 * Math.PI) < 0.3 && car.flight.launches === 1, name)
      if (id === 'teeter') assert.ok(rocked > 2 && turns >= 3 && Math.abs(upright(car)) > 0.9, `${name}, ${rocked}, ${turns}`)
      assert.equal(car.flight.plan, undefined)
    }
})

test('a car above a bollard clears it, and a lower one clips it with what hangs down', () => {
  const over = (height, extra = {}) => {
    const car = aloft({ height, kmh: 150, climb: 0.8, places: [{ ahead: 8, right: 0.2 }], ...extra })
    run(car, 0.3)
    return car
  }
  // The box starts .18 m above the tyres, and the stone is .64 m high.
  assert.equal(over(0.75).contactCount, 0)
  const [floor] = over(0.75, { climb: -1 }).contacts
  assert.equal(floor.zone, 'floor')
  assert.equal(floor.band, 'under')
  const [roof] = over(2.45, { roll: Math.PI - 0.05, climb: -1.5 }).contacts
  assert.equal(roof.zone, 'roof')
  assert.ok(roof.up > 1.45 && roof.normalUp > 0.7)
  // On its left side the right flank looks at the sky, and the left one meets the stone.
  const [side] = over(1.85, { roll: Math.PI / 2, climb: -1, places: [{ ahead: 8, right: -0.6 }] }).contacts
  assert.equal(side.zone, 'left')
  assert.ok(side.aloft && side.normalRight < -0.7)
})

test('nothing jumps over a stone in the air, at any speed and attitude', () => {
  for (let i = 0; i < 60; i++) {
    const car = aloft({ height: 0.35, kmh: 220, roll: (i / 60) * 2 * Math.PI, rollRate: 6, yawRate: (i % 7) - 3, seed: i })
    // A tall post, so that every pose has to meet it.
    car.obstacles = plant([{ ahead: 12.3 + i * 0.031, right: 0 }], 3)
    car.bodyY += car.flight.y < 0.9 ? 0.9 - car.flight.y : 0
    car.flight.y = Math.max(car.flight.y, 0.9)
    run(car, 0.35)
    assert.ok(car.contactCount > 0, `${i}`)
  }
})

test('a slide on the roof scratches the roof, more the longer it goes, and leaves the flanks alone', () => {
  const { marks, half, meshes, clean, effects } = painted(aloft({ height: 1.7, kmh: 90, roll: Math.PI }), 8)
  assert.ok(marks.roof > 400 && half > 0 && marks.roof >= half, `${half}, ${marks.roof}`)
  assert.ok(marks.left + marks.right < 0.2 * marks.roof, JSON.stringify(marks))
  effects.reset()
  meshes.forEach(({ geometry }, m) => assert.deepEqual(geometry.attributes.color.array, clean[m]))
})

test('a slide on one side scratches that side', () => {
  for (const [name, roll] of [
    ['left', Math.PI / 2],
    ['right', -Math.PI / 2],
  ]) {
    const { marks } = painted(aloft({ height: 1.1, kmh: 70, roll }), 6)
    const other = name === 'left' ? 'right' : 'left'
    assert.ok(marks[name] > 300 && marks[name] > 3 * marks[other], `${name}: ${JSON.stringify(marks)}`)
  }
})

test('the hero drives on at speed', () => {
  const { zone, kmh } = stuntStages.hero,
    car = rolling(kmh, [stageImpact(zone, kmh, radius)], 5)
  car.flight.plan = 'hero'
  car.gear = 4
  run(car, 4, undefined, { throttle: true, brake: false, steer: 0 })
  assert.ok(!car.flight.flying && car.speed * 3.6 > 0.8 * kmh && car.wheels.every(({ load }) => load > 0))
})

test('a landing on the wheels thumps and shakes more the higher it falls, and nothing screeches', () => {
  let shake = 0,
    thud = 0
  for (const height of [0.4, 1.2, 3]) {
    const { calls, beats, puffs, sparks } = watched(aloft({ height, kmh: 80 }), 2)
    assert.ok(beats[0] > shake && calls.thud[0] > thud && puffs > 0, `${height}`)
    ;[shake] = beats
    ;[thud] = calls.thud
    assert.equal(calls.screech.length + sparks, 0)
  }
})

test('a slide on the roof screeches and throws sparks until it stops', () => {
  const { calls, sparks, effects } = watched(aloft({ height: 2.6, kmh: 90, roll: Math.PI }), 10)
  assert.ok(Math.max(...calls.screech) > 0.7 && calls.clang.length > 0 && sparks > 100)
  assert.equal(calls.screech.at(-1), 0)
  // Soft ground takes no sparks.
  const field = aloft({ height: 1.7, kmh: 90, roll: Math.PI })
  field.terrain = {
    liftAt(_a, _b, _c, _d, out) {
      out.height = 0
    },
    surfaceAt: () => surfaceNumber.grass,
  }
  const grass = watched(field, 10)
  assert.equal(grass.sparks, 0)
  assert.ok(Math.max(...grass.calls.screech) < 0.3)
  // A reset in the middle of a slide goes quiet.
  const cut = watched(aloft({ height: 1.7, kmh: 90, roll: Math.PI }), 1.2)
  assert.ok(cut.calls.screech.at(-1) > 0)
  cut.effects.reset()
  assert.equal(cut.calls.screech.at(-1), 0)
  effects.reset()
})

test('the chase camera backs off from a flying car, keeps it in the picture and never rolls with it', () => {
  const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 500),
    chase = chaseCamera(camera, () => 0)
  const position = new Vector3(),
    aloftNow = { flying: false, x: 0, y: 0, z: 0, altitude: 0 }
  chase.start(0)
  const follow = seconds => {
    for (let i = 0; i < seconds * 60; i++) chase.follow(position, 0, 30, 0, 1 / 60, false, 1 / 60, aloftNow)
  }
  follow(3)
  const back = -camera.position.x,
    height = camera.position.y
  const view = () => new Vector3(position.x + aloftNow.x, position.y + aloftNow.y + 0.55, position.z + aloftNow.z).project(camera)
  for (let i = 0; i < 90; i++) {
    // Four metres up and once round about its length.
    const roll = (i / 90) * 2 * Math.PI,
      y = 4 * Math.sin((Math.PI * i) / 90)
    Object.assign(aloftNow, { flying: true, x: 0, y: 0.55 * Math.cos(roll) - 0.55, z: 0.55 * Math.sin(roll), altitude: y })
    position.set(0, y - aloftNow.y, -aloftNow.z)
    follow(1 / 60)
    camera.updateMatrixWorld()
    const { x, y: up } = view()
    assert.ok(Math.abs(x) < 0.3 && Math.abs(up) < 0.85, `${i}: ${x}, ${up}`)
    assert.ok(Math.abs(new Vector3(1, 0, 0).applyQuaternion(camera.quaternion).y) < 1e-6, 'the horizon stays level')
    if (i === 45) assert.ok(-camera.position.x > back + 1.5 && camera.position.y > height + 2)
  }
  Object.assign(aloftNow, { flying: false, x: 0, y: 0, z: 0, altitude: 0 })
  position.set(0, 0, 0)
  follow(6)
  assert.ok(Math.abs(-camera.position.x - back) < 0.02 && Math.abs(camera.position.y - height) < 0.02)
})
