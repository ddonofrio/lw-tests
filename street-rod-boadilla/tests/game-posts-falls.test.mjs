import test from 'node:test'
import assert from 'node:assert/strict'
import { stagePost, topOf, bitOf, meet, drawnBy, course, coast, dt, throwAt } from './game-posts-fixtures.mjs'
import { stepDrive } from '../src/game/course.ts'

test('a sign shows what became of it, and stands again for the next drive', () => {
  let most = 0
  const tap = stagePost('sign', 4, {
    seconds: 3,
    pure: true,
    watch: (_, model) => {
      most = Math.max(most, 1 - topOf(model).y)
    },
  })
  assert.ok(most > 1e-5 && topOf(tap.model).y > 0.9999, 'it quivers and is still again')
  assert.ok(tap.calls.tube && !tap.calls.scratch)
  const lean = stagePost('sign', 18)
  assert.ok(topOf(lean.model).x > 0.3, 'it leans away from the car')
  const fold = stagePost('sign', 50, { plan: bitOf('sign', 'fold') })
  assert.ok(topOf(fold.model).x > 0.8 && topOf(fold.model).y < 0.1 && fold.calls.scratch.length > 1)
  const tear = stagePost('sign', 90, { plan: bitOf('sign', 'tear'), seconds: 9, pure: true })
  assert.ok(Math.abs(topOf(tear.model).y) < 0.05 && tear.model.children.every(({ castShadow }) => castShadow))
  const shear = stagePost('sign', 90, { plan: bitOf('sign', 'shear') })
  assert.equal(shear.scene.children.length, 2, 'the plate has a model of its own')
  assert.ok(stagePost('sign', 90, { plan: bitOf('sign', 'hook') }).calls.scrape.length > 60)
  for (const { model, effects, scene } of [lean, fold, tear, shear]) {
    effects.reset()
    assert.ok(topOf(model).y > 0.99999 && model.position.y === 0 && scene.children.length === 1)
    assert.ok(model.children.length === 5 && model.children.every(({ visible }) => visible))
  }
})

test('a lamppost shakes, leans and stops the car up to 80 km/h, and comes out above', () => {
  for (const kind of ['lamppost', 'tallLamp']) {
    for (const [kmh, id] of [
      [12, 'hold'],
      [30, 'lean'],
      [70, 'lean'],
    ]) {
      const hit = meet(kind, kmh)
      assert.equal(drawnBy(hit), id)
      assert.ok(hit.car.gone.length === 0 && hit.car.point[0] < 3, 'it holds')
    }
    assert.ok(meet(kind, 70).car.leaning[0].angle > meet(kind, 30).car.leaning[0].angle)
    const torn = meet(kind, 100, { plan: bitOf(kind, 'tear'), seconds: 0.4 })
    assert.deepEqual(torn.car.gone, [torn.id])
    assert.ok(torn.car.speed * 3.6 > 65 && torn.car.speed * 3.6 < 85, `${torn.car.speed * 3.6} km/h left of 100`)
  }
})

test('a corner on a lamppost turns the car aside and lets it go on', () => {
  const { car, contact } = meet('lamppost', 75, { right: 0.82, seconds: 1 })
  assert.equal(contact.zone, 'front-right')
  assert.ok(car.point[1] < -1 && car.speed * 3.6 > 30, `${car.point[1]} m aside at ${car.speed * 3.6} km/h`)
  assert.equal(car.gone.length, 0)
})

test('1 lamppost in 10 stands and drops its lantern on the car', () => {
  let drops = 0
  for (let seed = 1; seed <= 400; seed++) if (drawnBy(meet('lamppost', 100, { seed, seconds: 0.3 })) === 'drop') drops++
  assert.ok(drops > 24 && drops < 60, `${drops} of 400`)
  for (let seed = 1; seed <= 12; seed++) {
    const { car } = meet('lamppost', 100, { seed, plan: bitOf('lamppost', 'drop'), seconds: 6 })
    assert.ok(car.gone.length === 0 && car.point[0] < 3, 'the pole stops the car')
    const roof = car.contacts.find(({ kind }) => kind === 'lantern')
    assert.equal(roof?.zone, 'roof', `seed ${seed}: it lands on the car`)
    assert.ok(car.loose[0].resting)
  }
})

test('a felled lamppost comes to lie, now and then on the car, and stays an obstacle', () => {
  let struck = 0
  for (let seed = 1; seed <= 20; seed++) {
    const { car } = meet('lamppost', 110, { seed, plan: bitOf('lamppost', 'tear'), seconds: 9 }),
      [body] = car.loose
    assert.equal(body.kind, 'fallenPole')
    assert.ok(body.resting && Math.abs(Math.cos(body.rod.tip)) < 0.06 && body.y < 0.3, `seed ${seed}: ${body.y} m, ${body.rod.tip}`)
    if (car.contacts.some(({ kind, zone }) => kind === 'fallenPole' && zone === 'roof')) struck++
    assert.ok(!car.flight.flying && Math.abs(car.roll) < 0.2)
    // Drive into it again.
    Object.assign(car, {
      point: [(body.ax + body.bx) / 2 - 6, (body.az + body.bz) / 2],
      heading: 0,
      vx: 14,
      vz: 0,
      speed: 14,
      forwardSpeed: 14,
      yawRate: 0,
    })
    const before = car.contactCount
    for (let i = 0; i < 120; i++) stepDrive(course, car, coast, dt)
    assert.ok(car.contactCount > before, 'it is still in the way')
  }
  assert.ok(struck > 4, `${struck} of 20 on the car`)
})

test('the lantern flickers, dies, breaks and is whole again for the next drive', () => {
  const colours = new Set(),
    glassOf = model => model.children.find(({ userData }) => userData.part === 'glass')
  const lean = stagePost('lamppost', 40, { pure: true, watch: (_, model) => colours.add(glassOf(model).material.color.getHex()) })
  assert.ok(colours.size > 1 && topOf(lean.model).x > 0.03)
  assert.ok(lean.calls.iron && lean.calls.emit.length > 40)
  const tear = stagePost('lamppost', 110, { plan: bitOf('lamppost', 'tear'), seconds: 9, pure: true })
  assert.ok(Math.abs(topOf(tear.model).y) < 0.06 && tear.calls.throw.some(([{ part }]) => part === 'glassShard'))
  const drop = stagePost('lamppost', 100, { plan: bitOf('lamppost', 'drop'), seconds: 6 })
  assert.equal(drop.scene.children.length, 2)
  assert.ok(!glassOf(drop.model).visible && drop.calls.glass.length > 1)
  const shared = glassOf(stagePost('lamppost', 4, { right: 5 }).model).material
  for (const { model, effects, scene } of [lean, tear, drop]) {
    effects.reset()
    assert.ok(topOf(model).y > 0.99999 && scene.children.length === 1 && model.children.every(({ visible }) => visible))
    assert.equal(glassOf(model).material.color.getHex(), shared.color.getHex())
  }
})

test('a blow strips the bark of a grown tree, and a crash brings a branch down', () => {
  assert.deepEqual(
    [10, 40, 90].map(kmh => drawnBy(meet('tree', kmh, { seconds: 0.5 }))),
    ['hold', 'strip', 'break'],
  )
  let limbs = 0
  for (let seed = 1; seed <= 200; seed++) if (drawnBy(meet('tree', 150, { seed, seconds: 0.3 })) === 'limb') limbs++
  assert.ok(limbs > 12 && limbs < 45, `${limbs} of 200`)
  for (let seed = 1; seed <= 12; seed++) {
    const beside = meet('tree', 90, { seed, seconds: 6 }),
      limb = meet('tree', 100, { seed, plan: bitOf('tree', 'limb'), seconds: 6 })
    assert.ok(!beside.car.contacts.some(({ kind, zone }) => kind === 'branch' && zone === 'roof'), 'a small one falls beside the car')
    assert.ok(
      limb.car.contacts.some(({ kind, zone }) => kind === 'branch' && zone === 'roof'),
      `seed ${seed}: a big one on it`,
    )
    for (const { car } of [beside, limb]) assert.ok(car.loose[0].resting && car.gone.length === 0)
  }
})

test('a young tree leans, and from 50 km/h snaps or comes out with its roots', () => {
  const lean = meet('youngTree', 30)
  assert.ok(drawnBy(lean) === 'lean' && lean.car.leaning[0].angle > 0.1 && lean.car.point[0] < 3)
  const drawn = new Set()
  for (let seed = 1; seed <= 60; seed++) {
    const hit = meet('youngTree', 130, { seed, seconds: 0.4 })
    drawn.add(drawnBy(hit))
    assert.ok(hit.car.speed * 3.6 > 90, `${hit.car.speed * 3.6} km/h left of 130`)
  }
  assert.deepEqual([...drawn].sort(), ['carry', 'snap', 'tear'])
  for (let seed = 1; seed <= 20; seed++) {
    const { car } = meet('youngTree', 80, { seed, seconds: 10 }),
      [body] = car.loose
    assert.ok(body.resting && Math.abs(Math.cos(body.rod.tip)) < 0.4, `seed ${seed}: it lies on its trunk and its crown`)
  }
})

test('a young tree can stay on the bonnet for some metres', () => {
  let from, to
  const { car } = meet('youngTree', 110, {
    plan: bitOf('youngTree', 'carry'),
    seconds: 10,
    each: ({ loose: [body], point }) => {
      if (!body?.rod.ride) return
      from ??= point[0]
      to = point[0]
      assert.ok(Math.hypot(body.x - point[0], body.z - point[1]) < 2)
    },
  })
  assert.ok(to - from > 25, `${to - from} m`)
  assert.ok(car.loose[0].resting && car.loose[0].x < car.point[0])
})

test('a tree loses leaves and bark, and its pieces are cleared away for the next drive', () => {
  const strip = stagePost('tree', 40, { pure: true }),
    limb = stagePost('tree', 100, { plan: bitOf('tree', 'limb'), seconds: 6, pure: true })
  assert.ok(strip.model.children.length === 6, 'a patch of bare wood')
  assert.ok(strip.calls.throw.some(([{ part }]) => part === 'barkSlab') && strip.calls.wood && strip.calls.brush)
  assert.equal(limb.scene.children.length, 2)
  const lies = limb.scene.children[1]
  assert.ok(Math.abs(topOf(lies).y) < 0.1 && lies.position.y < 0.4, 'the branch lies on the ground')
  const snap = stagePost('youngTree', 80, { plan: bitOf('youngTree', 'snap'), seconds: 9 }),
    out = stagePost('youngTree', 80, { plan: bitOf('youngTree', 'tear'), seconds: 9 })
  assert.equal(snap.scene.children.length, 2, 'a stump stays')
  assert.ok(Math.abs(topOf(snap.model).y) < 0.4 && Math.abs(topOf(out.model).y) < 0.4)
  for (const { model, effects, scene } of [strip, limb, snap, out]) {
    effects.reset()
    assert.ok(topOf(model).y > 0.99999 && scene.children.length === 1 && model.children.length === 5)
  }
})

test('a car in the air meets a post at its real height', () => {
  const clip = throwAt('lamppost', 100, { high: 3.2 })
  assert.ok(clip.contact.aloft && drawnBy(clip) === 'drop' && clip.after > 90, `clips the lantern and flies on at ${clip.after} km/h`)
  assert.equal(clip.car.gone.length, 0)
  assert.ok(clip.car.loose[0].kind === 'lantern' && clip.car.loose[0].resting && clip.car.loose[0].x > 20)
  assert.equal(throwAt('lamppost', 100, { high: 4.6, seconds: 0.4 }).car.contactCount, 0, 'and passes over it higher up')
  assert.equal(throwAt('sign', 100, { high: 3, seconds: 0.4 }).car.contactCount, 0)
  const low = throwAt('lamppost', 100, { high: 0.8, plan: bitOf('lamppost', 'tear'), seconds: 0.5 })
  assert.deepEqual(low.car.gone, [low.id])
})

test('a car on its roof folds a sign, and no pole or tree rides on a car that flies', () => {
  const fold = throwAt('sign', 90, { high: 2.9, roll: Math.PI })
  assert.equal(drawnBy(fold), 'fold')
  assert.ok(fold.car.leaning[0].angle > 1.4)
  for (const [kind, id] of [
    ['sign', 'hook'],
    ['youngTree', 'carry'],
  ])
    assert.equal(drawnBy(throwAt(kind, 120, { high: 0.8, plan: bitOf(kind, id), seconds: 0.3 })), 'tear')
})

test('a car that rolls into a trunk wraps round it and falls down beside it', () => {
  for (const [roll, wx] of [
    [1.2, 5],
    [Math.PI / 2, 0],
    [2.6, -6],
  ])
    for (const right of [-0.5, -0.3]) {
      const { car, contact } = throwAt('tree', 110, { high: 1, roll, wx, right, seconds: 8 })
      assert.ok(contact.aloft && contact.kind === 'tree')
      assert.ok(Math.abs(car.point[0]) < 25 && car.bodyY < 2.2, `${car.point} at ${car.bodyY} m`)
      assert.ok(Math.hypot(car.vx, car.vz) < 1, 'at rest')
    }
})
