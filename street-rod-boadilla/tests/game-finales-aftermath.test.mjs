import test from 'node:test'
import assert from 'node:assert/strict'
import { run, lying, car, wallAt, checkDebris, coast, burning, post, staged, filmed, outcome, stunt } from './game-finales-fixtures.mjs'
import { endingsIn, endings, endingBit } from '../src/game/endings.ts'
import { Group, Vector3 } from 'three'
import { createWreckEffects } from '../src/game/wreck-effects.ts'
import { requestShift } from '../src/game/dynamics.ts'
import { wreckHere } from '../src/game/wreck.ts'
import { createCrashDirector } from '../src/game/crash-director.ts'
import { tickSeconds } from '../src/game/clock.ts'
import { createSetPieces } from '../src/game/set-pieces.ts'

test('every wreck at rest draws an ending that suits it, and the same seed draws the same ones', () => {
  const seen = new Set()
  for (const rest of ['roof', 'side', 'wheels', 'embedded'])
    for (let seed = 1; seed <= 40; seed++) {
      const [one, two] = [0, 0].map(() => run(lying(rest, { seed }), 14))
      // An explosion may lay it down another way.
      if (one.wreck.blasts) seen.add('blast')
      else assert.equal(one.wreck.rest, rest)
      assert.ok(one.wreck.endings, 'something happens')
      assert.deepEqual(one.wreck, two.wreck)
      for (const ending of endingsIn(one.wreck.endings)) {
        assert.ok(ending.rests.includes(rest), `${ending.id} on ${rest}`)
        seen.add(ending.id)
      }
    }
  assert.ok(seen.has('blast'))
  assert.ok(
    endings.filter(({ rare, begins }) => !rare && !begins).every(({ id }) => seen.has(id)),
    [...seen].join(),
  )
  // A car that drives on has none, and neither does one without a crash.
  for (const drive of [car([wallAt(6)], 32), car([], 60)]) assert.equal(run(drive, 4).wreck.endings, 0)
})

test('the bits of the catalogue are fixed and every ending can happen', () => {
  assert.equal(new Set(endings.map(({ bit }) => bit)).size, endings.length)
  endings.forEach(({ bit, index, rests, weight, only, after, begins, chance }, i) => {
    assert.deepEqual([index, bit], [i, 1 << i])
    assert.ok(rests.length && (begins ? chance > 0 : weight > 0) && (!only || after.length))
  })
})

test('a wheel in the air slows to a stop, and what falls or opens comes from the car', () => {
  const roof = lying('roof', { plan: endingBit.wheelSpin }),
    rates = []
  let before = 0
  run(roof, 14, i => {
    const { spin } = roof.wheels[roof.wreck.wheel]
    if (roof.wreck.rest && i % 60 === 0) rates.push(Math.abs(spin - before))
    if (i % 60 === 59) before = spin
  })
  assert.ok(rates[1] > 0.1 && rates.at(-1) === 0, rates.join(' '))
  const open = run(lying('wheels', { plan: endingBit.dropOpen }), 4),
    last = run(lying('wheels', { plan: endingBit.lastPart }), 5)
  assert.equal(open.harm.parts[open.wreck.opened].state, 'loose')
  assert.equal(Object.values(last.harm.parts).filter(({ state }) => state === 'gone').length > 0, true)
  assert.ok(last.wreck.fling < 0.5, 'it only drops')
})

test('each quiet ending can be seen or heard, ends by itself and leaves nothing behind after a reset', () => {
  for (const ending of endings.filter(({ group }) => group === 'quiet')) {
    const drive = lying(ending.rests[0], { plan: ending.bit, seed: 3 }),
      heard = {},
      stains = []
    const sound = new Proxy(
        {},
        {
          get:
            (_, name) =>
            (...levels) =>
              (heard[name] ??= []).push(levels),
        },
      ),
      looks = Array.from({ length: 22 }, () => ({ x: 0, y: 0 }))
    let puffs = 0
    const group = new Group(),
      scene = new Group()
    group.position.set(drive.point[0], 0, drive.point[1])
    group.updateMatrixWorld(true)
    const show = createWreckEffects({
      car: { group, skin: { looks }, anchor: (point, target) => group.localToWorld(target.fromArray(point)) },
      scene,
      view: new Vector3(-6, 3, 0),
      ground: () => 0,
      particles: { emit: () => puffs++ },
      fire: { observe() {}, render() {}, reset() {}, dispose() {} },
      pieces: { render() {}, reset() {}, dispose() {} },
      decals: {
        stamp: (...stamp) => stains.push(stamp),
        advance() {},
        clear() {
          stains.length = 0
        },
      },
      sound,
    })
    checkDebris(ending, drive, heard, stains, looks, () => puffs, scene, show)
  }
})

test('a burnt or exploded car cannot drive', () => {
  for (const id of ['bonnetFire', 'fuelFire', 'blowUp', 'lateBlast', 'burntShell'])
    for (const rest of ['wheels', 'embedded']) {
      const drive = run(lying(rest, { plan: endingBit[id], seed: 4 }), 20)
      assert.ok(drive.harm.dead, id)
      // Even if somebody set it on its wheels again, in the open and in first gear.
      Object.assign(drive, { pinned: 0, point: [-60, 0], speed: 0, forwardSpeed: 0, vx: 0, vz: 0 })
      requestShift(drive, 1)
      const [x, z] = drive.point
      run(drive, 5, undefined, { ...coast, throttle: true })
      assert.ok(Math.hypot(drive.point[0] - x, drive.point[1] - z) < 0.5 && drive.speed < 0.2 && drive.rpm === 0, `${id} ${rest}`)
    }
})

test('the tank goes after the fuel has run out and burnt back, and the car jumps, sheds its parts and lies still again', () => {
  for (const rest of ['wheels', 'roof', 'side', 'embedded']) {
    const drive = lying(rest, { plan: endingBit.fuelFire, seed: 6 }),
      { noted, step, show } = burning(drive)
    let blast,
      high = 0,
      fuse = 0,
      was = 0
    run(drive, 24, i => {
      step(i)
      if (drive.wreck.blasts && blast === undefined) [blast, fuse] = [drive.wreck.ages[9], was]
      if (blast) high = Math.max(high, drive.bodyY)
      was = drive.wreck.fuse
    })
    assert.ok(blast >= 4.6 && blast < 5.7 && fuse > 0 && fuse < 0.02, `${rest} ${blast} ${fuse}`)
    assert.ok(rest === 'embedded' || high > 0.8, `${rest} ${high}`)
    assert.ok(drive.wreck.rest, 'it comes to rest again')
    for (const part of ['bonnet', 'tailgate', 'doorLeft', 'doorRight']) assert.equal(drive.harm.parts[part].state, 'gone')
    assert.ok(
      drive.harm.panes.every(({ burst }) => burst) &&
        drive.harm.limbs.some(({ lost }) => lost) &&
        drive.harm.limbs.every(({ lost, rim }) => lost || rim),
    )
    // Every explosion is loud and shakes the picture by more than 30 cm.
    assert.deepEqual([noted.booms, noted.flash], [[2], 1])
    assert.ok(0.5 * noted.beats[0].shake ** 1.5 > 0.3 && noted.balls === 3)
    assert.ok(noted.thrown.includes('seat') && noted.thrown.includes('steeringWheel'))
    assert.ok(noted.stamps.filter(([kind]) => kind === 'pool').length > 4 && noted.stamps.some(([kind]) => kind === 'scorch'))
    assert.deepEqual(noted.char, [1, 1])
    // It still smokes, and the noise is over.
    const { puffs } = noted
    run(drive, 10, step)
    assert.ok(noted.puffs > puffs + 40 && noted.fire === 0)
    show.reset()
    assert.deepEqual(noted.char, [0, 0])
  }
})

test('a crash can blow the car up at once, a dead one can burn as it rolls, and what burns ends as a shell', () => {
  let blown = 0
  for (let seed = 1; seed <= 150; seed++) {
    const drive = run(car([wallAt(8)], 160, { seed }), 1)
    if (drive.wreck.endings & endingBit.blowUp) blown++
    assert.equal(drive.wreck.blasts, drive.wreck.endings & endingBit.blowUp ? 1 : 0)
  }
  assert.ok(blown > 2 && blown < 25, `rare, but not never: ${blown}`)
  const rolling = lying('wheels', { plan: endingBit.rollingFire })
  let burns = 0
  run(rolling, 14, () => {
    if (rolling.wreck.endings & endingBit.rollingFire && rolling.speed > 1) burns++
  })
  assert.ok(burns > 240 && rolling.wreck.rest === 'wheels', `${burns}`)
  let shells = 0,
    late = 0
  for (let seed = 1; seed <= 200; seed++) {
    const drive = run(lying('wheels', { seed }), 48)
    if (!(drive.wreck.endings & (endingBit.bonnetFire | endingBit.fuelFire))) continue
    assert.ok(drive.wreck.endings & endingBit.burntShell, 'it burns out')
    shells++
    if (drive.wreck.endings & endingBit.lateBlast) late++
  }
  assert.ok(shells > 15 && late > 1 && late < shells / 2, `${shells} ${late}`)
})

test('a fire or an explosion on the way burns out like any other, once the car lies still', () => {
  const rolling = run(lying('wheels', { plan: 0 }), 0)
  assert.equal(rolling.wreck.owes, undefined)
  let burnt = 0,
    fires = 0
  for (let seed = 1; seed <= 60; seed++) {
    const drive = run(car([wallAt(8)], 160, { seed }), 48)
    if (!(drive.wreck.endings & (endingBit.blowUp | endingBit.rollingFire))) continue
    fires++
    if (drive.wreck.endings & endingBit.burntShell) burnt++
  }
  assert.ok(fires > 2, `${fires}`)
  assert.equal(burnt, fires)
})

test('the soot goes on what stands beside the fire', () => {
  for (const [thing, mark] of [
    [wallAt(3.4), 0],
    [post('tree', 3.2), 1],
    [post('bollard', 3.2), undefined],
    [wallAt(12), undefined],
  ]) {
    const drive = car([thing], 0)
    wreckHere(drive, 'wheels', endingBit.burntShell)
    const { soot, step, show } = burning(drive)
    run(drive, 6, step)
    assert.deepEqual(
      soot.group.children.map(({ visible }) => visible),
      [0, 1].map(i => i === mark),
      thing.kind,
    )
    show.reset()
    assert.ok(soot.group.children.every(({ visible }) => !visible))
  }
})

test('the director is there before an explosion, and slows down for it', () => {
  const drive = lying('wheels', { plan: endingBit.lateBlast, seed: 3 }),
    director = createCrashDirector()
  // Long after the crash, with the camera at home.
  let before = 0,
    least = 1
  const { wreck } = drive
  run(drive, 14, i => {
    if (i === 60) wreck.ages[endings.find(({ id }) => id === 'lateBlast').index] = -9
    const rate = director.pace(drive, tickSeconds, false)
    if (!wreck.blasts) before = wreck.fuse
    else least = Math.min(least, rate)
  })
  assert.ok(before < 0.02 && least < 0.35 && director.rate === 1, `${before} ${least}`)
})

test('a tree snaps and comes down across the car that is wrapped round it, and stands again after a reset', () => {
  const drive = staged(post('tree', 8), 'wrapAround'),
    model = new Group(),
    group = new Group(),
    noted = [],
    thrown = []
  model.position.set(8, 0, 0.12)
  const show = createSetPieces({
    car: { group, anchor: (point, target) => group.localToWorld(target.fromArray(point)) },
    scene: new Group(),
    models: new Map([[1, model]]),
    ground: () => 0,
    particles: { emit() {} },
    debris: { throw: ({ part }) => thrown.push(part) },
    sound: new Proxy({}, { get: (_, name) => () => noted.push(name) }),
    camera: { direct: beat => noted.push(beat.shake) },
  })
  const top = new Vector3()
  run(drive, 6, i => {
    group.position.set(drive.point[0], 0, drive.point[1])
    group.updateMatrixWorld(true)
    if (i % 2) show.render(drive, 1 / 60)
    if (i === 120) assert.equal(drive.wreck.felled, 0, 'it holds for a moment')
  })
  assert.equal(drive.wreck.rest, 'embedded')
  assert.ok(drive.point[0] > 5.4 && Math.cos(drive.roll) > 0.95, 'the car stays at the trunk')
  assert.ok(drive.harm.dead && drive.harm.roofLeft + drive.harm.roofRight > 0.05 && drive.harm.panes[0].burst && drive.gone.includes(1))
  top.set(0, 6, 0).applyQuaternion(model.quaternion).add(model.position)
  assert.ok(top.y < 3.4 && top.x < 6, `its top lies over the car: ${top.toArray()}`)
  assert.ok(noted.includes('thud') && noted.some(level => level > 0.8) && thrown.includes('splinter'))
  show.reset()
  assert.ok(model.position.equals(new Vector3(8, 0, 0.12)) && model.quaternion.w === 1)
  // A pole or a tree that comes out holds nobody, and no other cause has it.
  const wall = run(staged(wallAt(8), 'wrapAround'), 3)
  assert.ok(!wall.wreck.felled && !(wall.wreck.endings & endingBit.wrapAround))
})

test('the crown of a falling tree never comes down on the camera or in front of it', () => {
  for (let seed = 1; seed <= 16; seed++) {
    const drive = staged({ ...post('tree', 8), top: 9, crown: 4 }, 'wrapAround', { seed })
    let covered = 0,
      longest = 0,
      seen = 0
    filmed(drive, 9, {
      look({ camera, director, centre }) {
        const { felled, fellWay, obstacle } = drive.wreck
        if ((!director.angle && !director.returning) || felled < 0.9) return
        seen++
        const { ax, az } = drive.obstacles.get(obstacle),
          eye = camera.position,
          leaf = new Vector3(),
          near = new Vector3()
        // The middle of the leaves, two thirds up the trunk, as it lies in this frame.
        leaf.set(ax + 6 * Math.sin(felled) * Math.cos(fellWay), 6 * Math.cos(felled), az + 6 * Math.sin(felled) * Math.sin(fellWay))
        const way = centre.clone().sub(eye),
          share = Math.min(1, Math.max(0, near.copy(leaf).sub(eye).dot(way) / way.lengthSq()))
        const hides = leaf.distanceTo(eye) < 3.4 || (share < 0.9 && near.copy(eye).addScaledVector(way, share).distanceTo(leaf) < 3)
        longest = Math.max(longest, (covered = hides ? covered + 1 : 0))
      },
    })
    assert.ok(seen > 20, `${seed}: the film shows how it falls`)
    assert.ok(longest <= 10, `${seed}: the leaves hide the car for ${longest} frames`)
  }
})

test('the wall buries the nose, the car goes over from its nose, turns on its roof and folds its wheels', () => {
  const embed = outcome('wall', 'embed')
  const buried = run(staged(wallAt(8), 'buried', { crashPlan: embed }), 3)
  assert.ok(
    buried.wreck.rest === 'embedded' && buried.harm.dead && buried.harm.panes[0].burst && buried.harm.roofLeft + buried.harm.roofRight > 0,
  )
  let over = 0
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const drive = staged(wallAt(8), 'teeterOver', { seed })
    let steep = 0
    run(drive, 9, () => {
      if (drive.pitch < -1.05) steep++
    })
    assert.ok(steep > 150, `it stands on its nose: ${steep} ticks`)
    over += ['side', 'roof'].includes(drive.wreck.rest)
  }
  assert.ok(over === 6, `${over} of 6 go over`)
  const top = lying('roof', { plan: endingBit.roofSpin })
  let turned = 0,
    before,
    last = -1
  run(top, 9, () => {
    if (before !== undefined) turned += Math.abs(Math.atan2(Math.sin(top.heading - before), Math.cos(top.heading - before)))
    if (top.wreck.ages[16] > 0.3) last = Math.max(last, Math.cos(top.roll) * Math.cos(top.pitch))
    before = top.heading
  })
  assert.ok(turned > 4 * Math.PI, `${turned / 2 / Math.PI} turns`)
  assert.ok(last < -0.7 && top.wreck.rest === 'roof' && top.yawRate === 0 && Math.hypot(...top.point) < 1.5)
  const low = lying('wheels', { plan: endingBit.splay }),
    height = low.bodyY
  run(low, 6)
  assert.ok(low.harm.limbs.every(({ bent }, i) => bent * (i % 2 ? -1 : 1) > 1) && low.bodyY < height - 0.15, 'it lies on its belly')
  assert.ok(low.harm.parts.frontBumper.state === 'gone' && low.harm.parts.rearBumper.state === 'gone')
})

test('the set pieces are rare, and a slide on the roof can only turn into a spin with the speed that it has', () => {
  const seen = {}
  for (let seed = 1; seed <= 120; seed++)
    for (const make of [() => car([wallAt(8)], 160, { seed }), () => car([post('tree', 8)], 150, { seed }), () => stunt('roof', seed)]) {
      const drive = make()
      let speed = 0,
        whirl = 0
      run(drive, 3.4, () => {
        if (!whirl && drive.wreck.whirl) whirl = drive.wreck.whirl
        else if (!whirl) ({ speed } = drive)
      })
      if (whirl) assert.ok(0.86 * whirl ** 2 < speed ** 2 / 2, `${whirl} rad/s from ${speed} m/s`)
      for (const { id, group } of endingsIn(drive.wreck.endings)) if (group === 'set') seen[id] = (seen[id] ?? 0) + 1
    }
  for (const id of ['wrapAround', 'roofSpin', 'teeterOver']) assert.ok(seen[id] > 1 && seen[id] < 30, JSON.stringify(seen))
})
