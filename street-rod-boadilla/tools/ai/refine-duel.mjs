// Tune the start and first sector against several launches. Confirm any
// improvement over the installed driver with full races before promotion.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { prepareGrid } from '../../game/ai-grid.mjs'
import incumbent from '../../src/game/ai/models/track-2-duel.json' with { type: 'json' }
import { duel } from './duel.mjs'

const seed = Number(process.argv[2] ?? 67),
  trials = Number(process.argv[3] ?? 0)
if (![seed, trials].every(Number.isSafeInteger) || trials < 0) throw Error('Expected integer seed and nonnegative trial count')
const town = await prepareGrid('track-2')
const base = process.argv[4] ? JSON.parse(await readFile(process.argv[4], 'utf8'))[0].model : incumbent
const opponents = [
  {},
  { cap: 115 },
  { cap: 100, delay: 3 },
  { cap: 132, line: -0.4 },
  { cap: 105, line: 0.4 },
  { cap: 90 },
  { launch: 0.35 },
]
const scenarios = opponents.flatMap(options => [{ ...options, straight: 2.4 }, options])
let state = seed
function random(lo, hi) {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0
  return +(lo + ((hi - lo) * state) / 4294967296).toFixed(6)
}
function vary(model) {
  const d = model.duel,
    s = model.sectors[0]
  const ranges = { clearance: 0.18, response: 0.01, margin: 0.115, braking: 1.75, release: 0.85, launch: 0.25 }
  for (const [key, r] of Object.entries(ranges)) {
    if (random(0, 1) < 0.45) d[key] = +(d[key] + random(-r, r) * 0.35).toFixed(6)
  }
  for (const [k, r] of [
    [0, 0.03],
    [1, 0.25],
    [2, 0.005],
    [4, 0.8],
    [5, 0.32],
    [6, 0.55],
    [8, 0.3],
  ]) {
    if (random(0, 1) < 0.25) s[k] = +(s[k] + random(-r, r) * 0.35).toFixed(6)
  }
}

const pool = []
for (let trial = 0; trial < trials; trial++) {
  const parent = Math.min(pool.length - 1, trial < 3 || trial % 3 === 0 ? -1 : Math.floor(random(0, 1) ** 2 * pool.length))
  const model = structuredClone(pool[parent]?.model ?? base)
  if (trial) vary(model)
  let loss = 0
  for (const options of scenarios.slice(0, 6)) {
    const run = duel(town, model, { ...options, until: 14 })
    loss += (run.splits[0] ?? 18) - 12 + run.contacts * 2 + run.impacts * 5 + (run.passed ?? 45) * 0.15 + (run.lead < 0 ? 6 : 0)
    if (pool.length >= 8 && loss >= pool.at(-1).loss) break
  }
  pool.push({ model, trial, loss })
  pool.sort((a, b) => a.loss - b.loss)
  pool.length = Math.min(8, pool.length)
}

const finalists = [{ model: incumbent, trial: 'installed' }, ...pool.slice(0, 3)]
for (const row of finalists) {
  const runs = scenarios.map(options => duel(town, row.model, options))
  row.runs = runs
  row.wins = runs.filter(r => r.outcome === 'finish' && r.passed && r.opponent !== 'finish').length
  row.cost = runs.reduce((n, r) => n + r.contacts + 3 * r.impacts + 6 * r.recoveries + (r.outcome === 'finish' ? r.time : 100), 0)
  console.log(row.trial, row.wins, row.cost.toFixed(2))
  if (!trials)
    console.table(
      runs.map(({ outcome, time, passed, impacts, contacts, recoveries, opponent }) => ({
        outcome,
        time,
        passed,
        impacts,
        contacts,
        recoveries,
        opponent,
      })),
    )
}
if (trials) {
  finalists.sort((a, b) => b.wins - a.wins || a.cost - b.cost)
  await mkdir('.tmp', { recursive: true })
  await writeFile('.tmp/refined-duel-' + seed + '.json', JSON.stringify(finalists))
}
