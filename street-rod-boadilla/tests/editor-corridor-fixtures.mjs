import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

export const survey = JSON.parse(readFileSync('public/map-details/corridors/nacedero.json', 'utf8'))

export const traced = JSON.parse(readFileSync('public/map-details/corridors/nacedero-surfaces.json', 'utf8'))

export const { bridge } = survey

export function checkClearance() {
  const clearing = {
    asphalt: [],
    paving: [],
    islands: [],
    paint: [],
    furnitureClear: [
      [
        [13, 2],
        [15, 2],
        [15, 4],
        [13, 4],
      ],
    ],
  }
  return clearing
}

export function checkBounds(bays, project, paint) {
  const bounds = (polygon, axis) => {
    const values = polygon.map(point => point[axis])
    return [Math.min(...values), Math.max(...values)]
  }
  const dividers = paint
    .filter(polygon => {
      const [left, right] = bounds(polygon, 0)
      const [back, front] = bounds(polygon, 1)
      return right - left < 0.16 && front - back > 1.5
    })
    .sort((a, b) => bounds(a, 0)[0] - bounds(b, 0)[0])
  assert.equal(dividers.length, 7, 'six bays need seven parallel dividers')
  assert.equal(paint.length, dividers.length, 'leave the kerb side unpainted for bumper and gate clearance')
  const positions = dividers.map(polygon => {
    const [left, right] = bounds(polygon, 0)
    const [back, front] = bounds(polygon, 1)
    assert.ok(Math.abs(right - left - 0.15) < 0.002, 'retain the parking paint width')
    return { across: (left + right) / 2, back, front }
  })
  const pitch = (project(bays[1].point)[0] - project(bays[2].point)[0]) / 2
  for (const [i, divider] of positions.entries()) {
    assert.ok(i === 0 || Math.abs(divider.front - divider.back - 5.8) < 0.002)
    assert.ok(i === 0 || Math.abs(divider.across - positions[i - 1].across - pitch) < 0.002)
  }
  const parked = bays.map(({ point }) => project(point)).sort(([a], [b]) => a - b)
  for (const [i, [across, depth]] of parked.entries()) {
    const [left, right] = positions.slice(i, i + 2)
    assert.ok(Math.abs(across - (left.across + right.across) / 2) < 0.05)
    assert.ok(Math.abs(depth - (left.front + right.front) / 2 + 2.9) < 0.02)
  }
  assert.ok(positions.at(-1).across < 15.4, 'leave the far end of the apron free')
}

export function checkRoofs(group) {
  const roofs = group.children.filter(child => !child.isInstancedMesh)
  assert.deepEqual(
    roofs.map(roof => roof.material.color.getHex()),
    [0xb15b3e, 0x424a50],
  )
  for (const child of group.children) {
    child.geometry.dispose()
    child.material.dispose()
  }
}
