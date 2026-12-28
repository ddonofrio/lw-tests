import assert from 'node:assert/strict'
import * as THREE from 'three'
import { canDriveReport, drivingControls } from '../src/game/controls.ts'
import { stepMotion } from '../src/game/dynamics.ts'
import { nobody } from '../src/game/pilot.ts'
import { tickSeconds } from '../src/game/clock.ts'
import { chaseCamera } from '../src/game/chase.ts'

export const gas = { throttle: true, brake: false, steer: 0 }

export function simulateKeys(window) {
  const press = (code, modifiers = {}, target = null, consumed = false) => {
    const event = Object.assign(new Event('keydown', { cancelable: true }), {
      code,
      composedPath: () => [target, window],
      ...modifiers,
    })
    if (consumed) event.preventDefault()
    window.dispatchEvent(event)
    return event
  }
  return press
}

export class Element extends EventTarget {
  constructor(tag, isContentEditable = false) {
    super()
    this.tag = tag
    this.isContentEditable = isContentEditable
  }
  closest(selector) {
    return selector.includes(this.tag) ? this : null
  }
}

export function checkShortcuts(commands, drivingInputs, press) {
  assert.equal(press('Digit1').defaultPrevented, false)
  assert.equal(press('KeyQ').defaultPrevented, true)
  assert.equal(press('KeyQ', { repeat: true }).defaultPrevented, true)
  assert.deepEqual(commands, ['toggle'])
  for (const [key, command] of [
    ['Digit1', 'volumeUp'],
    ['Digit2', 'volumeDown'],
    ['Digit3', 'previous'],
    ['Digit4', 'next'],
  ]) {
    assert.equal(press(key).defaultPrevented, true)
    assert.equal(commands.at(-1), command)
    for (const modifiers of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { shiftKey: true }, { isComposing: true }]) {
      assert.equal(press(key, modifiers).defaultPrevented, false)
    }
  }
  for (const field of [
    new Element('input'),
    new Element('textarea'),
    new Element('select'),
    new Element('[role="textbox"]'),
    new Element('div', true),
  ]) {
    assert.equal(press('KeyQ', {}, field).defaultPrevented, false)
    assert.equal(press('Digit4', {}, field).defaultPrevented, false)
  }
  press('Digit3', {}, null, true)
  assert.equal(press('Digit3', { repeat: true }).defaultPrevented, true)
  assert.equal(press('Digit4', { repeat: true }).defaultPrevented, true)
  assert.deepEqual(commands, ['toggle', 'volumeUp', 'volumeDown', 'previous', 'next'])
  assert.equal(drivingInputs, 0)
  press('KeyW')
  assert.equal(press('Escape', { repeat: true }).defaultPrevented, true)
  assert.equal(press('Escape').defaultPrevented, true)
}

export function checkEscape(drive, race, result, ending, action, window, abort) {
  let escaped = false
  const acceptsKeys = () => canDriveReport(race.result.outcome, action === 'report')
  const controls = drivingControls(new EventTarget(), abort.signal, {
    acceptsKeys,
    escape: () => {
      escaped = true
    },
  })
  const key = (type, code) => window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code }))
  key('keydown', 'KeyA')
  assert.equal(controls.read().steer, 0)
  action = ending.step(drive, 0.01)
  assert.equal(action, 'report')
  key('keydown', 'KeyA')
  key('keydown', 'KeyW')
  for (let i = 0; i < 36; i++) stepMotion(drive, acceptsKeys() ? controls.read() : nobody, tickSeconds)
  assert.ok(drive.heading < -0.03 && drive.point[0] > 4)
  assert.ok(drive.engineFailed && drive.rpm === 0 && drive.throttle === 0 && drive.speed < 20)
  key('keyup', 'KeyA')
  key('keydown', 'KeyS')
  const rolling = drive.speed
  for (let i = 0; i < 60; i++) stepMotion(drive, acceptsKeys() ? controls.read() : nobody, tickSeconds)
  assert.ok(drive.speed < rolling - 4)
  assert.deepEqual(race.result, result)
  assert.equal(ending.step(drive, 9.99), 'report')
  assert.equal(ending.step(drive, 0.01), 'reset')
  key('keydown', 'Escape')
  assert.ok(escaped)
  return action
}

// Two chase cameras behind the same car. Only `moved` takes the beats.
export function film(ground = () => 0, reduced = false) {
  const plain = new THREE.PerspectiveCamera(60),
    moved = new THREE.PerspectiveCamera(60)
  const chases = [chaseCamera(plain, ground), chaseCamera(moved, ground)]
  const car = new THREE.Vector3()
  function play(seconds, check) {
    for (let i = 0; i < Math.round(seconds * 120); i++) {
      for (const chase of chases) chase.follow(car, 0, 0, 0, 1 / 120, reduced)
      check?.()
    }
  }
  for (const chase of chases) chase.start(0)
  play(1)
  return {
    plain,
    moved,
    play,
    chase: chases[1],
    settled() {
      assert.deepEqual(moved.position.toArray(), plain.position.toArray())
      assert.deepEqual(moved.quaternion.toArray(), plain.quaternion.toArray())
      assert.equal(moved.fov, plain.fov)
    },
  }
}

export const orbit = camera => Math.atan2(-camera.position.z, -camera.position.x)

export const tilt = camera => new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).y

export const aim = camera => camera.getWorldDirection(new THREE.Vector3()).y
