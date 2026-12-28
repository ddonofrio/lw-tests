import test from 'node:test'
import assert from 'node:assert/strict'
import { mount, track, find, findAll, checkRadio, circuitEntries, linear, checkFirstSplit } from './game-race-hud-fixtures.mjs'
import { trackPreview } from '../src/game/race-hud.ts'
import { createTrack } from '../src/track.ts'
import { readFileSync } from 'node:fs'
import { prepareRace, raceControl } from '../src/game/race-control.ts'
import { createDrive, createCourse } from '../src/game/course.ts'

test('the preview fits the whole course and paints both sides of the roundabout with the same trace', t => {
  mount(t)
  const preview = trackPreview(track)
  assert.equal(preview.name, 'svg')
  assert.equal(preview.getAttribute('viewBox'), '0 0 480 340')
  const route = find(preview, 'route').getAttribute('d')
  assert.equal(route.match(/M/g).length, 4)
  const heights = [...route.matchAll(/,(\d+(?:\.\d+)?)/g)].map(([, y]) => Number(y))
  assert.ok(Math.max(...heights) > 185 && Math.min(...heights) < 155)
  for (const mark of ['start', 'finish', 'checkpoint']) assert.ok(find(preview, mark))
  assert.equal(preview.textContent, '')
  assert.equal(find(preview, 'track-backdrop'), undefined)
  const first = trackPreview({ ...track, name: 'track 1' })
  assert.equal(first.children[0], find(first, 'track-backdrop'))
  assert.ok(find(first, 'map-streets'))
  assert.ok(find(first, 'map-buildings'))
  assert.equal(first.children[1], find(first, 'map-course'))
})

test('the live map keeps the car up while translating and rotating the course', t => {
  const { view, update } = mount(t)
  assert.equal(view.dataset.state, 'hidden')
  update()
  assert.equal(view.dataset.state, 'driving')
  assert.equal(find(view, 'radar'), undefined)
  assert.equal(find(view, 'track-backdrop'), undefined)
  assert.equal(find(view, 'live-map').name, 'svg')
  assert.equal(find(view, 'timers').textContent, 'Time20sLAP0:00.000S10:00.000')
  const course = find(view, 'map-course'),
    marker = find(view, 'car')
  const initial = course.getAttribute('transform')
  assert.match(initial, /scale\(/)
  assert.match(initial, /rotate\(-90\)/)
  update({ point: [24, 16], heading: Math.PI / 2 })
  assert.notEqual(course.getAttribute('transform'), initial)
  assert.match(course.getAttribute('transform'), /rotate\(-180\)/)
  assert.equal(find(course, 'car'), undefined)
  assert.equal(find(view, 'car'), marker)
})

test('the radio menu stays below the live map and keeps showing the current selection and volume until closed', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { hud, view, update } = mount(t)
  const mapArea = find(view, 'map-area')
  const radio = find(mapArea, 'radio')
  const title = find(radio, 'radio-title')
  const volume = find(radio, 'radio-volume')
  assert.deepEqual(mapArea.children, [find(view, 'live-map'), radio])
  assert.equal(radio.dataset.visible, 'false')
  assert.equal(radio.getAttribute('aria-label'), 'Car radio')
  assert.equal(title.getAttribute('role'), 'status')
  assert.deepEqual(
    findAll(radio, 'radio-control').map(control => control.children.map(child => child.textContent)),
    [
      ['1', 'VOL+'],
      ['2', 'VOL−'],
      ['3', 'PREV'],
      ['4', 'NEXT'],
    ],
  )

  update()
  hud.showRadio('Magical Sound Shower', 0.6)
  checkRadio(t, hud, radio, title, volume)

  hud.clearRadio()
  assert.equal(radio.dataset.visible, 'false')
  assert.equal(title.textContent, '')
})

test('sector clocks use validated crossing times through the finish and reset on both tracks', t => {
  const { hud, view } = mount(t)
  const current = find(view, 'sector')
  const frozen = () => findAll(view, 'sector-split').map(field => field.textContent)
  for (const [source, entry] of [
    [createTrack(JSON.parse(readFileSync(new URL('../public/tracks/track-1-v1-draft.json', import.meta.url), 'utf8'))), circuitEntries[0]],
    [linear, circuitEntries[1]],
  ]) {
    const circuit = prepareRace(source, entry.race)
    hud.setTrack(circuit)
    const drive = createDrive(createCourse(circuit))
    drive.signalAt = 3
    const race = raceControl(drive, entry.race.seconds)
    const refresh = () => hud.update(race.frame())
    refresh()
    assert.equal(current.textContent, 'S10:00.000')
    assert.deepEqual(frozen(), [])

    checkFirstSplit(view, current, frozen, drive, race, refresh)

    drive.finishedAt = 17.875
    drive.activeTime = 17.9
    race.observe(0)
    hud.results(race.result)
    assert.equal(find(view, 'total-time').textContent, '0:14.875')
    assert.equal(current.hidden, true)
    assert.deepEqual(frozen(), ['S10:04.125', 'S20:02.125', 'S30:03.250', 'S40:01.500', 'S50:03.875'])
    hud.hide()
    const retryDrive = createDrive(createCourse(circuit))
    retryDrive.signalAt = 3
    const retry = raceControl(retryDrive, entry.race.seconds)
    hud.update(retry.frame())
    assert.equal(current.hidden, false)
    assert.equal(current.textContent, 'S10:00.000')
    assert.deepEqual(frozen(), [])
  }
})

test('a late crossing does not become a completed sector', t => {
  const { hud, view } = mount(t)
  const drive = createDrive(createCourse(track))
  drive.signalAt = 3
  const race = raceControl(drive, [5, 5])
  drive.checkpointTimes.push(8.1)
  drive.activeTime = 8.1
  race.observe(0)
  assert.equal(race.result.outcome, 'timeout')
  hud.update(race.frame())
  assert.equal(find(view, 'sector').textContent, 'S10:05.000')
  assert.deepEqual(findAll(view, 'sector-split'), [])
})

test('the radio menu closes with the driving HUD and stays attached when the map changes', t => {
  const { hud, view, update } = mount(t)
  const mapArea = find(view, 'map-area')
  const radio = find(mapArea, 'radio')
  const title = find(radio, 'radio-title')
  update()
  hud.showRadio('Bad Times', 0.6)
  hud.hide()
  assert.equal(radio.dataset.visible, 'false')
  update()
  assert.equal(title.textContent, '')

  hud.showRadio('Bad Times', 0.6)
  hud.setTrack(linear)
  assert.deepEqual(mapArea.children, [find(view, 'live-map'), radio])
  assert.equal(radio.dataset.visible, 'false')
  assert.equal(title.textContent, '')
  update()
  hud.showRadio('Bad Times', 0.6)
  hud.results({ outcome: 'finish', elapsed: 10, splits: [], topSpeed: 0, distance: 0 }, true)
  assert.equal(radio.dataset.visible, 'false')
  assert.equal(title.textContent, '')
})
