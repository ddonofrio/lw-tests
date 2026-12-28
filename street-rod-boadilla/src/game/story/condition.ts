import type { Graze, Scratch } from '../../car-paintwork.ts'
import { parts } from '../damage.ts'
import type { Drive } from '../course.ts'
import type { ArcadeSession } from '../arcade-session.ts'

export type Mark = Scratch | Graze
export type History = { rolled: boolean; marks: Mark[] }

const engineFields = [
  'engineFailed',
  'failureCause',
  'cylinders',
  'failures',
  'failureSeed',
  'failureAge',
  'failureSeverity',
  'seized',
  'missPhase',
  'combos',
  'extras',
  'held',
  'heldFor',
] as const
type Engine = Pick<Drive, (typeof engineFields)[number]>
function engineState(source: Engine): Engine {
  return Object.fromEntries(engineFields.map(field => [field, source[field]])) as Engine
}

export function condition(drive: Drive, history: History) {
  const { damage, harm } = drive
  const engine = engineState(drive)
  return structuredClone({ damage, harm, engine, ...history })
}
export type Condition = ReturnType<typeof condition>

// A new course starts its contact and landing serials at zero. Keep the physical effects of every earlier impact.
export function restoreCondition(drive: Drive, saved: Condition) {
  drive.damage = saved.damage
  Object.assign(drive, engineState(saved.engine))
  drive.harm = structuredClone(saved.harm)
  drive.harm.contacts = drive.contactCount
  drive.harm.slams = drive.flight.slams
  drive.wheels.forEach((wheel, i) => (wheel.drop = drive.harm.limbs[i].drop))
}

export function observeRoll(history: History, { flight }: Drive) {
  // Vertical component of the roof normal. A complete roll can end upright with no roof contact.
  if (flight.flying && flight.qx ** 2 + flight.qz ** 2 >= 0.5) history.rolled = true
}

export function prepareHatch(game: ArcadeSession, saved?: Condition) {
  const { car, drive } = game
  const history: History = { rolled: saved?.rolled ?? false, marks: saved?.marks.slice() ?? [] }
  const scratch = game.garage.selected.vehicle.scratch
  if (saved) {
    restoreCondition(drive, saved)
    for (const mark of history.marks) scratch(mark)
    game.wounds.observe(drive, true)
    game.effects.observe(drive, true)
  }
  // The garage rebinds this facade to the selected vehicle on every departure and on leaving Story.
  car.scratch = mark => {
    const changed = scratch(mark)
    if (changed) history.marks.push({ ...mark })
    return changed
  }
  drive.harm.parts.plate.secured = true
  return history
}

function brokenPart(harm: Condition['harm']) {
  if (harm.lame) return 'wheels'
  if (harm.steaming > 0) return 'radiator'
  if (harm.panes.some(p => p.crack > 0 || p.burst)) return 'glass'
  if (harm.lamps.some(l => l !== 'whole')) return 'lights'
  if (harm.hanging > 0 || parts.some(id => harm.parts[id].state === 'loose')) return 'loose'
}

export function inspectBody({ harm, marks, rolled }: Condition) {
  const lost = parts.some(id => harm.parts[id].state === 'gone') || harm.limbs.some(l => l.lost)
  const roof = harm.roofLeft > 0 || harm.roofRight > 0 || marks.some(m => 'y' in m && m.y > 1.2 && m.normalY > 0.7)
  const faces = new Set(
    marks.map(m => {
      if ('normalY' in m && m.normalY > 0.7) return 'top'
      if (Math.abs(m.normalX) > Math.abs(m.normalZ)) return m.normalX > 0 ? 'right' : 'left'
      return m.normalZ > 0 ? 'tail' : 'nose'
    }),
  )
  const widespread = faces.size >= 3
  const wreck = rolled || Math.max(harm.noseCrush, harm.tailCrush) >= 0.3 || harm.dents.some(d => d.depth >= 0.42)
  const defect = brokenPart(harm)
  const dented = harm.dentCount > 0 || harm.noseCrush > 0 || harm.tailCrush > 0
  const repaint = faces.size >= 2 || marks.some(m => m.depth >= 0.7 || ('long' in m ? 2 * m.long : Math.abs(m.to - m.from)) >= 1)
  const level = wreck || lost || roof || widespread ? 3 : defect || dented || repaint ? 2 : marks.length ? 1 : 0
  const detail = rolled ? 'roll' : lost ? 'parts' : roof ? 'roof' : widespread ? 'scratches' : dented ? 'dent' : (defect ?? 'paint')
  return { level, detail, wreck } as const
}
