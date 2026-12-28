// Search one-on-one races only. Race a second Mini from pole through the
// normal room telemetry, then check the finalists against different lines.
import { mkdir, writeFile } from 'node:fs/promises'
import { prepareGrid } from '../../game/ai-grid.mjs'
import { duel } from './duel.mjs'
import packs from '../../src/game/ai/models/track-2-packs.json' with { type: 'json' }

const town = await prepareGrid('track-2')
const seed = Number(process.argv[2] ?? 17),
  trials = Number(process.argv[3] ?? 120)
if (![seed, trials].every(Number.isSafeInteger) || trials < 1) throw Error('Expected integer seed and positive trial count')
let state = seed
const random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296
const between = (lo, hi) => +(lo + random() * (hi - lo)).toFixed(6)
const baseline = {
  version: 1,
  track: 'track-2',
  sectors: packs[0].sectors,
  duel: { clearance: 2.7, reach: 14, margin: 1.04, response: 0.07, release: 4.85, launch: 1.85, braking: 3 },
}
const best = baseline.sectors.map(() => ({ loss: Infinity }))
const pool = []
for (let trial = 0; trial < trials; trial++) {
  const parent = pool[Math.floor(random() ** 2 * pool.length)]?.model ?? baseline
  const spread = trial % 4 === 1 ? 1 : 0.45
  const sectors = baseline.sectors.map((vector, i) => {
    if (!trial) return vector
    const base = random() < 0.5 ? (best[i].vector ?? vector) : parent.sectors[i]
    const range = [0.075, 0.55, 0.013, 0.0007, 1.3, 0.95, 1.5, 0, 0.42]
    return base.map((v, j) => (random() < 0.45 ? v : +(v + spread * between(-range[j], range[j])).toFixed(6)))
  })
  const attack =
    !trial || random() < 0.52
      ? parent.duel
      : {
          clearance: between(2.12, 3.3),
          reach: between(10, 22),
          margin: between(0.88, 1.25),
          response: between(0.035, 0.15),
          release: between(4.5, 5.8),
          launch: between(1.3, 2.65),
          braking: between(0, 7),
        }
  const model = { ...baseline, sectors, duel: attack }
  const run = duel(town, model, { straight: 2.4 })
  const times = [...run.splits]
  if (run.outcome === 'finish') times.push(run.time)
  for (const [i, t] of times.entries()) {
    const contacts = (run.damage[i] ?? run.contacts) - (run.damage[i - 1] ?? 0)
    const loss = t - (times[i - 1] ?? 0) + contacts * 5 + (!i && !run.passed ? 6 : 0)
    if (loss < best[i].loss) best[i] = { loss, vector: sectors[i] }
  }
  if (run.outcome !== 'finish') continue
  const loss = run.time + 5 * run.contacts + 6 * run.recoveries + (run.opponent === 'finish' ? 12 : 0) + (run.passed ?? 60) * 0.04
  if (loss < (pool[0]?.loss ?? Infinity)) console.log(seed, trial, run.time, run.passed, run.contacts, run.recoveries)
  pool.push({ model, trial, loss, run })
  pool.sort((a, b) => a.loss - b.loss)
  pool.length = Math.min(pool.length, 12)
}
await mkdir('.tmp', { recursive: true })
await writeFile('.tmp/duel-' + seed + '.json', JSON.stringify(pool))
