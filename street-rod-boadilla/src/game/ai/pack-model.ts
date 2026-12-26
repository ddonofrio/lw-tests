import first from './models/track-1-sectors.json' with { type: 'json' }
import packs from './models/track-2-packs.json' with { type: 'json' }
import type { PackModel } from './pack-driver.ts'

export function packModel(track: string, count: number): PackModel {
  const model = track === 'track-2' ? packs.find(row => row.count === count) : first
  if (!model || model.track !== track || model.version !== 1) throw Error('Missing AI grid model')
  return { ...model, version: 1 }
}
