import test from 'node:test'
import assert from 'node:assert/strict'
import { planned, moving, trunkAt, shown, lying, run, picture, did, coast, burning, farOf, wallAt } from './game-driver-fixtures.mjs'
import { createCrashDirector } from '../src/game/crash-director.ts'
import { PerspectiveCamera, Vector3 } from 'three'
import { seatPilot } from '../src/game/pilot.ts'
import { wreckHere } from '../src/game/wreck.ts'
import { endingBit } from '../src/game/endings.ts'
import { driverEvents } from '../src/game/driver-events.ts'

test('the camera cuts to him, and he comes back when somebody puts him at the wheel', () => {
  const drive = planned(moving(150, [trunkAt(5)], 3), 'throwAhead'),
    director = createCrashDirector(() => 0),
    camera = new PerspectiveCamera(60, 16 / 9),
    spot = new Vector3()
  const jolt = { slide: 0, rise: 0, roll: 0, pan: 0, tilt: 0 },
    star = { centre: new Vector3(), nose: new Vector3(1, 0, 0) }
  let filmed = 0,
    seen = 0
  shown(drive, 5, {
    each({ show, car, i }) {
      star.centre.copy(car.group.position)
      director.pace(drive, 1 / 60, false)
      camera.position.set(car.group.position.x - 6, 3, 0)
      camera.lookAt(car.group.position)
      director.film(camera, drive, star, jolt, 1 / 60, false, show.cast)
      if (director.angle === 'driver') {
        filmed++
        camera.updateMatrixWorld()
        camera.updateProjectionMatrix()
        spot.copy(show.body.at).project(camera)
        if (Math.abs(spot.x) < 0.8 && Math.abs(spot.y) < 0.8) seen++
      }
      if (i === 290) seatPilot(drive)
      if (i === 295) assert.ok(show.group.parent === car.group)
    },
  })
  assert.ok(filmed > 200 && seen === filmed, `${seen} of ${filmed}`)
  assert.ok(drive.pilot.aboard)
})

test('he gets out of a wreck as it lies, opens what he needs, and never sinks into the ground', () => {
  for (const [rest, exit, opened] of [
    ['wheels', 'stepOut', ({ parts }) => parts.doorLeft.state !== 'fixed'],
    ['side', 'climbOut', ({ panes }) => panes[2].burst || panes[4].burst],
    ['roof', 'crawlOut', ({ panes }) => panes[2].burst],
    ['embedded', 'tailgateOut', ({ parts }) => parts.tailgate.state !== 'fixed'],
  ]) {
    const drive = lying(rest, 'wave'),
      plain = lying(rest, 'wave')
    let least = Infinity,
      last,
      inside = 0
    shown(drive, 14, {
      each({ show }) {
        const { pilot, point, heading } = drive
        if (pilot.aboard) return
        const { body } = show,
          dx = body.at.x - point[0],
          dz = body.at.z - point[1]
        last = {
          up: body.at.y,
          ahead: dx * Math.cos(heading) + dz * Math.sin(heading),
          right: dz * Math.cos(heading) - dx * Math.sin(heading),
        }
        if (body.planted === 1) {
          least = Math.min(
            least,
            body.rig.clearance(() => 0, 0),
          )
          if (Math.abs(last.ahead) < 2 && Math.abs(last.right) < 0.9) inside++
        }
      },
    })
    run(plain, 14)
    assert.equal(picture(drive), picture(plain), rest)
    assert.ok(did(drive, exit) && did(drive, 'wave'), `${rest}: ${drive.pilot.begun}`)
    assert.ok(opened(drive.harm), rest)
    assert.ok(least > -0.05, `${rest}: ${least}`)
    assert.equal(inside, 0, rest)
    assert.ok(last.up > 0.95 && Math.hypot(last.ahead, last.right) > 2, `${rest}: ${JSON.stringify(last)}`)
  }
})

test('a blocked door sends him out at the other side, and two of them through the tailgate', () => {
  const left = z => ({ kind: 'wall', at: [-6, z], to: [6, z], radius: 0.15, base: 0, bottom: 0, top: 3 })
  for (const [walls, door] of [
    [[], 'doorLeft'],
    [[left(-1.7)], 'doorRight'],
    [[left(-1.7), left(1.7)], 'tailgate'],
  ]) {
    const drive = moving(0, walls)
    wreckHere(drive, 'wheels', endingBit.ticking)
    run(drive, 7)
    assert.equal(drive.pilot.door, door)
  }
})

test('his reactions follow each other and come to an end, and his kick costs the car a part', () => {
  const last = new Set()
  for (let seed = 1; seed <= 40; seed++) {
    const drive = moving(0, [], seed)
    wreckHere(drive, 'wheels', endingBit.ticking)
    const before = Object.values(drive.harm.parts).filter(({ state }) => state === 'gone').length
    run(drive, 34)
    assert.equal(drive.pilot.lasts, Infinity)
    last.add(driverEvents[drive.pilot.event].id)
    if (did(drive, 'kick')) assert.ok(Object.values(drive.harm.parts).filter(({ state }) => state === 'gone').length > before)
  }
  assert.deepEqual([...last].sort(), ['sitOnKerb', 'wave'])
})

test('he sits down on the nearest kerb, and gets his helmet back at the wheel', () => {
  const drive = lying('wheels', 'throwHelmet'),
    helmet = show => show.figure.bones.helmet.parent
  let seat,
    thrown = false
  shown(drive, 27, {
    kerbs: [
      [
        [-20, -6],
        [20, -6],
      ],
    ],
    each({ show, i }) {
      if (did(drive, 'throwHelmet') && i < 26 * 60) {
        thrown ||= helmet(show) !== show.figure.bones.head
        planned(drive, 'sitOnKerb')
      }
      seat = show.body.at.clone()
      if (i === 26 * 60) seatPilot(drive)
      if (i === 26 * 60 - 1) assert.ok(Math.abs(seat.z + 6) < 0.5 && seat.y < 0.5, JSON.stringify(seat))
      if (i > 26 * 60 + 1) assert.ok(helmet(show) === show.figure.bones.head)
    },
  })
  assert.ok(thrown)
})

test('in a car that struck nothing he stays as long as somebody tries the throttle', () => {
  const drive = moving(0)
  wreckHere(drive, 'roof', endingBit.ticking)
  drive.harm.dead = false
  run(drive, 14, { ...coast, throttle: true })
  assert.ok(drive.pilot.aboard)
  run(drive, 9)
  assert.ok(did(drive, 'crawlOut'))
})

test('from a car that burns he gets out in a hurry and is clear before it goes', () => {
  for (const rest of ['wheels', 'side', 'roof', 'embedded']) {
    const drive = burning(rest, 'runClear', 'wave')
    let far,
      calm = lying(rest, 'wave'),
      hurried
    shown(drive, 9, {
      each({ show }) {
        if (did(drive, 'runClear')) hurried ??= drive.wreck.rested
        if (drive.wreck.blasts && far === undefined) far = farOf(drive, show.body)
      },
    })
    assert.ok(far > 7, `${rest}: ${far}`)
    let slow = 0
    while (!did(calm, 'wave') && slow < 20) slow += run(calm, 0.1) && 0.1
    assert.ok(hurried < 4 && hurried < slow - 2, `${rest}: ${hurried} ${slow}`)
    assert.ok(!did(drive, 'caughtByBlast'))
  }
})

test('one who walks away never looks back at the explosion', () => {
  const drive = burning('wheels', 'walkAway')
  let after = 0,
    first
  shown(drive, 9, {
    each({ show }) {
      if (drive.pilot.event !== 15) return
      const { body } = show
      if (drive.pilot.age > 1) first ??= body.yaw
      if (first === undefined || !drive.wreck.blasts) return
      after++
      assert.ok(Math.abs(body.yaw - first) < 0.1)
      assert.ok(farOf(drive, body) > 4)
    },
  })
  assert.ok(after > 60)
})

test('one who looks at the fire too long is thrown by the blast, and stands up black and smoking', () => {
  const drive = burning('wheels', 'caughtByBlast'),
    plain = burning('wheels', 'caughtByBlast')
  let highest = 0,
    least = Infinity,
    up = 0,
    black = 1
  shown(drive, 14, {
    each({ show }) {
      const { body, figure } = show
      if (!did(drive, 'caughtByBlast')) return
      highest = Math.max(highest, body.at.y)
      least = Math.min(
        least,
        body.rig.clearance(() => 0, 0),
      )
      black = Math.min(black, figure.mesh.material.color.r)
      up = body.at.y
    },
  })
  run(plain, 14)
  assert.equal(picture(drive), picture(plain))
  assert.ok(highest > 1.5 && least > -0.06 && up > 0.95 && black < 0.3, `${highest} ${least} ${up} ${black}`)
})

test('he goes back for his helmet, and has it on again in the end', () => {
  const drive = burning('wheels', 'backForHelmet')
  let off = 0,
    last
  shown(drive, 9.4, {
    each({ show }) {
      const { head, helmet } = show.figure.bones
      if (helmet.parent !== head) off++
      last = helmet.parent === head
      if (off) assert.ok(show.body.at.y > 0.5)
    },
  })
  assert.ok(off > 100 && last)
})

test('nobody is ever left in a car that explodes, and what he does then follows the seed', () => {
  const seen = new Map()
  for (let seed = 1; seed <= 60; seed++)
    for (const plan of [endingBit.fuelFire, endingBit.blowUp]) {
      const make = () => {
        const drive = plan === endingBit.blowUp ? moving(150, [wallAt(5)], seed) : moving(0, [], seed)
        if (plan === endingBit.blowUp) drive.wreck.plan = plan
        else {
          wreckHere(drive, 'roof', plan)
          drive.crashRng = seed
          drive.wreck.seed = Math.imul(seed, 2654435761) >>> 0
        }
        return drive
      }
      const drive = run(make(), 9)
      assert.ok(drive.wreck.blasts > 0 && !drive.pilot.aboard)
      for (const { id, bit } of driverEvents) if (drive.pilot.begun & bit) seen.set(id, (seen.get(id) ?? 0) + 1)
      if (plan === endingBit.blowUp) assert.ok(did(drive, 'caughtByBlast'))
      if (seed < 6) assert.equal(picture(run(make(), 9)), picture(drive))
    }
  for (const id of ['runClear', 'walkAway', 'backForHelmet']) assert.ok(seen.get(id) > 0, `${id} ${JSON.stringify([...seen])}`)
  assert.ok(seen.get('runClear') > 2 * seen.get('walkAway'))
})
