import test from 'node:test'
import assert from 'node:assert/strict'
import { dialAngle, drivingInstruments } from '../src/game/instruments.ts'
import { createDrive, requestShift, stepDrive, sampleCar } from '../src/game/course.ts'
import { course, dt, send, mockDocument } from './game-driving-fixtures.mjs'
import { drivingControls } from '../src/game/controls.ts'
import { carPhysics } from '../src/game/car-physics.ts'

test('both instruments use a centered 264 degree sweep, clamping only the displayed angle', () => {
  for (const [maximum, samples] of [
    [
      240,
      [
        [0, -132],
        [120, 0],
        [220, 110],
        [240, 132],
      ],
    ],
    [
      10000,
      [
        [900, -108.24],
        [5000, 0],
        [7700, 71.28],
        [10000, 132],
        [11285, 132],
        [0, -132],
      ],
    ],
  ]) {
    for (const [value, expected] of samples) assert.ok(Math.abs(dialAngle(value, maximum) - expected) < 0.001)
  }
})

test('steering changes the heading and leaves the route freely', () => {
  const straight = createDrive(course)
  const left = createDrive(course)
  const right = createDrive(course)
  for (const drive of [straight, left, right]) requestShift(drive, 1)
  for (let i = 0; i < 360; i++) {
    stepDrive(course, straight, { throttle: true, brake: false, steer: 0 }, dt)
    stepDrive(course, left, { throttle: true, brake: false, steer: -1 }, dt)
    stepDrive(course, right, { throttle: true, brake: false, steer: 1 }, dt)
  }
  const center = sampleCar(straight)
  for (const [drive, side] of [
    [left, -1],
    [right, 1],
  ]) {
    const { point, forward } = sampleCar(drive)
    const lateral = (point[1] - center.point[1]) * center.forward[0] - (point[0] - center.point[0]) * center.forward[1]
    assert.ok(lateral * side > 6, 'The car can steer beyond the road edge')
    assert.notDeepEqual(forward, center.forward)
    const heading = drive.heading
    for (let i = 0; i < 240; i++) stepDrive(course, drive, { throttle: true, brake: false, steer: 0 }, dt)
    assert.ok(Math.abs(drive.heading - heading) < 0.3, 'Releasing steering does not snap back to the route')
  }
})

test('the driving view suppresses the context menu and keeps driving keys independent', () => {
  const lifecycle = new AbortController()
  const original = [globalThis.window, globalThis.document]
  Object.assign(globalThis, { window: new EventTarget(), document: new EventTarget() })
  const inputs = []
  const canvas = new EventTarget()
  try {
    const controls = drivingControls(canvas, lifecycle.signal, {
      acceptsKeys: () => true,
      escape: () => {},
      inputChanged: input => inputs.push(input),
    })
    assert.equal(send(canvas, 'contextmenu'), false)
    const key = type => window.dispatchEvent(Object.assign(new Event(type), { code: 'KeyW' }))
    key('keydown')
    key('keydown')
    key('keyup')
    key('keydown')
    controls.clear()
    assert.deepEqual(
      inputs.map(i => i.throttle),
      [true, false, true, false],
    )
  } finally {
    lifecycle.abort()
    Object.assign(globalThis, { window: original[0], document: original[1] })
  }
})

test('the cluster exposes independent speed and RPM meters, shift light and failure warning', t => {
  const { host } = mockDocument(t)
  const show = drivingInstruments(host)
  const [speed, tach, status] = host.children
  const lamp = tach.children.find(child => child.className === 'srb-game-shift-light')
  const needle = tach.children.find(child => child.className === 'srb-game-dial-needle')
  assert.ok(tach.children.indexOf(lamp) < tach.children.indexOf(needle))
  const state = { gear: -1, time: 0, damage: 0, limiter: false, failed: false }
  show(39, 7000, state)
  assert.equal(speed.attributes.role, 'meter')
  assert.equal(tach.attributes.role, 'meter')
  assert.equal(speed.attributes['aria-valuetext'], '39 km/h')
  assert.equal(tach.attributes['aria-valuetext'], '7000 RPM')
  assert.equal(tach.children.filter(child => child.className === 'srb-game-dial-number').length, 11)
  assert.equal(lamp.classList.has('is-lit'), false)
  show(60, 7000, { ...state, gear: 1, time: 1 })
  assert.equal(lamp.classList.has('is-lit'), true)
  show(40, 0, { ...state, time: 2, failed: true, damage: 1 })
  assert.equal(status.textContent, 'Engine failure')
  show(0, 900, state)
  assert.equal(status.textContent, '')
  assert.equal(tach.attributes['aria-valuenow'], '900')
})

test('the Torino gets a 320 km/h scale while the hatch keeps its original maximum', t => {
  const { host } = mockDocument(t)
  for (const [model, maximum] of [
    ['hatch', 240],
    ['torino', 320],
  ]) {
    host.children = []
    const show = drivingInstruments(host, model)
    const [speed] = host.children
    assert.equal(speed.attributes['aria-valuemax'], String(maximum))
    assert.equal(speed.children.filter(child => child.className === 'srb-game-dial-number').at(-1).textContent, String(maximum))
    show(maximum * 0.75, 900, { gear: 5, time: 0, damage: 0, limiter: false, failed: false })
    assert.equal(speed.attributes['aria-valuenow'], String(maximum * 0.75))
    const needle = speed.children.find(child => child.className === 'srb-game-dial-needle')
    assert.equal(needle.style.rotate, '66deg')
  }
})

test('the redline, shift light and over-rev warning use the selected engine’s limits', t => {
  const { host } = mockDocument(t)
  for (const model of ['hatch', 'torino']) {
    host.children = []
    const show = drivingInstruments(host, model)
    const [, tach, status] = host.children
    const lamp = tach.children.find(child => child.className === 'srb-game-shift-light')
    const { maxRpm, mechanicalRpm, shiftLampRpm } = carPhysics[model]
    assert.equal(tach.style['--redline'], `${dialAngle(maxRpm, 10000)}deg`)
    const state = { gear: 2, time: 0, damage: 0, limiter: false, failed: false }
    show(60, shiftLampRpm - 1, state)
    assert.equal(lamp.classList.has('is-lit'), false)
    show(60, shiftLampRpm, { ...state, time: 1 })
    assert.equal(lamp.classList.has('is-lit'), true)
    show(60, mechanicalRpm, { ...state, time: 2 })
    assert.equal(status.textContent, '')
    show(60, mechanicalRpm + 1, { ...state, time: 3 })
    assert.equal(status.textContent, 'Engine over-rev')
    show(60, maxRpm - 50, { ...state, time: 4, limiter: true })
    assert.equal(status.textContent, 'Engine over-rev')
  }
})
