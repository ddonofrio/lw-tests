import first from './models/track-1-sectors.json' with { type: 'json' }
import packs from './models/track-2-packs.json' with { type: 'json' }
import duel from './models/track-2-duel.json' with { type: 'json' }
import type { PackModel } from './pack-driver.ts'

export function packModel(track: string, count: number, seats = count + 1): PackModel {
  const second = count === 1 && seats === 2 ? duel : packs.find(row => row.count === count)
  const model = track === 'track-2' ? second : first
  if (!model || model.track !== track || model.version !== 1) throw Error('Missing AI grid model')
  return { ...model, version: 1 }
}
