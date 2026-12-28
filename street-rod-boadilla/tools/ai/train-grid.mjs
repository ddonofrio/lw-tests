// Run complete, colliding packs. Only a crossing reached by every car can
// supply a sector to the next generation. Keep a verified continuous race.
import { writeFile } from 'node:fs/promises'
import original from '../../src/game/ai/models/track-2-mini.json' with { type: 'json' }
import { tickSeconds } from '../../src/game/clock.ts'
import { prepareGrid, startGrid } from '../../game/ai-grid.mjs'

const town = await prepareGrid('track-2')
const trials = Number(process.argv[2] ?? 48)
const first = Number(process.argv[3] ?? 1),
  last = Number(process.argv[4] ?? 6)
const round = Number(process.argv[5] ?? 0)
if (!Number.isSafeInteger(round) || round < 0) throw Error('Expected a non-negative seed offset')
if (![first, last, trials].every(Number.isInteger) || first < 1 || last > 6 || first > last || trials < 1)
  throw Error('Expected trials, first pack and last pack')
for (let count = first; count <= last; count++) {
  let seed = count * 431 + round
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const vary = (v, amount) => +(v + (2 * random() - 1) * amount).toFixed(6)
  const players = Array.from({ length: count }, (_, i) => ({ id: String(i + 1), car: 'mini', ai: true }))
  if (count < 6) players.unshift({ id: '0', car: 'hatch', ai: false })
  const best = original.sectors.map(vector => ({ vector, time: Infinity }))
  let winner, baseline
  function evaluate(model, pressure) {
    // In a solo pressure trial use the spare pole slot. For a pack, give
    // the last Mini an extra launch impulse only inside this experiment.
    const lineup = pressure && count === 1 ? [{ id: '0', car: 'mini', ai: true }, players[1]] : players
    const grid = startGrid({ ...town, candidate: model }, lineup, 0)
    const hunter = grid.bots.at(-1).drive
    const defences = countDefences(pressure, grid, hunter)
    const runs = grid.bots.map(({ race: { result } }) => [...result.splits, ...(result.outcome === 'finish' ? [result.elapsed] : [])])
    const pace = []
    const marks = best.map((_, i) => {
      const times = runs.map(run => run[i] - (run[i - 1] ?? 0))
      if (!times.every(Number.isFinite)) return null
      const mean = times.reduce((a, b) => a + b, 0) / runs.length
      pace[i] = 0.7 * Math.min(...times) + 0.3 * mean
      return +mean.toFixed(5)
    })
    let gaps = 0
    for (let i = 0; i < marks.length; i++) {
      const [first, second] = runs
        .map(row => row[i])
        .filter(Number.isFinite)
        .sort((a, b) => a - b)
      if (second > first * 1.05) gaps++
    }
    const finished = runs.filter(row => row.length === 5).length
    const total = runs.reduce((sum, row) => sum + (5 - row.length) * 500 + (row.at(-1) ?? 0), 0) / runs.length
    const fastest = Math.min(...runs.map(row => row[4] ?? Infinity))
    return { marks, pace, gaps, finished, defences, total, fastest }
  }
  for (let trial = 0; trial < trials; trial++) {
    const spread = trial % 4 === 1 ? 1 : 0.35
    const sectors = best.map(({ vector }, index) => {
      if (!trial) return vector
      const parent = random() < 0.4 ? winner.sectors[index] : vector
      return parent.map((v, i) => (random() < 0.55 ? v : vary(v, spread * [0.04, 0.4, 0.012, 0.0005, 0.8, 0.45, 0.6, 100, 0.25][i])))
    })
    const model = {
      version: 1,
      track: 'track-2',
      car: 'mini',
      sectors,
      spacing: trial ? vary(4.65, 0.6) : 4.8,
      pass: trial ? vary(1.2, 1.1) : 1.25,
      cover: trial ? vary(0.85, 0.55) : 0.8,
    }
    const race = evaluate(model, false)
    const { marks, finished } = race
    if (!trial) baseline = race
    for (const [i, time] of race.pace.entries()) {
      if (time < best[i].time) Object.assign(best[i], { time, vector: sectors[i] })
    }
    // Eliminate slower candidates before the more expensive pressure trial.
    // Even five successful defences are worth less than a quarter second.
    const cost = finished === count ? race.pace.reduce((a, b) => a + b, 0) - race.gaps * 0.18 : race.total
    if (winner && cost > winner.loss + 0.1) continue
    const pressure = evaluate(model, true)
    const loss = +(cost - pressure.defences * 0.02).toFixed(3)
    if (!winner || loss < winner.loss || (loss === winner.loss && race.fastest < winner.fastest)) {
      winner = { ...model, count, trial, ...race, pressure, loss }
      console.log(count, trial, finished, marks.join('/'), pressure.defences)
    }
  }
  const suffix = round ? '-' + round : ''
  await writeFile(
    new URL('../../.tmp/pack-' + count + suffix + '.json', import.meta.url),
    JSON.stringify({ ...winner, trials, round, baseline }, null, 2),
  )
}

function countDefences(pressure, grid, hunter) {
  let defences = 0,
    target
  while (!grid.done()) {
    const before = hunter.forwardSpeed
    grid.step()
    if (!pressure || hunter.flight.flying || (grid.bots.at(-1).race.result && hunter.finishedAt === undefined)) continue
    if (
      hunter.finishedAt === undefined &&
      hunter.forwardSpeed > before &&
      hunter.throttle > 0.7 &&
      hunter.speed < 48 &&
      !hunter.shiftTime
    ) {
      const boost = 1.8 * tickSeconds
      hunter.vx += boost * Math.cos(hunter.heading)
      hunter.vz += boost * Math.sin(hunter.heading)
      hunter.forwardSpeed += boost
      hunter.speed = Math.hypot(hunter.vx, hunter.vz)
    }
    if (!target && hunter.finishedAt === undefined) {
      const dx = Math.cos(hunter.heading),
        dz = Math.sin(hunter.heading)
      const lead = grid.bots.find(b => {
        const x = b.drive.point[0] - hunter.point[0],
          z = b.drive.point[1] - hunter.point[1]
        return (
          !b.race.result &&
          x * dx + z * dz > 4 &&
          Math.hypot(x, z) < 14 &&
          Math.abs(z * dx - x * dz) < 3 &&
          hunter.speed > b.drive.speed + 0.8 &&
          hunter.checkpoint === b.drive.checkpoint
        )
      })
      if (lead) target = { drive: lead.drive, gate: hunter.checkpoint, controls: lead.controls, covers: lead.controls.covers }
    } else if (target && (hunter.checkpoint > target.gate || hunter.finishedAt !== undefined)) {
      const leader = target.drive.checkpointTimes[target.gate] ?? target.drive.finishedAt
      const pursuer = hunter.checkpointTimes[target.gate] ?? hunter.finishedAt
      if (leader < pursuer && target.controls.covers > target.covers) defences++
      target = undefined
    }
  }
  return defences
}
