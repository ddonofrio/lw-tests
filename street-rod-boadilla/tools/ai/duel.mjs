// A real Mini at pole takes the player's place. Sample it at the room cadence
// and give both cars the usual collision response, gates and recovery rules.
import { startGrid } from '../../game/ai-grid.mjs'
import { createSession, idleFrame } from '../../src/game/engine/session.ts'
import { createSectorPolicy } from '../../src/game/ai/sector-policy.ts'
import { racingShift } from '../../src/game/ai/pack-driver.ts'
import { tickSeconds } from '../../src/game/clock.ts'
import { drivingPose, pulloutSeconds } from '../../src/game/multiplayer.ts'
import { collideRivals, placeOnGrid, onStartStraight } from '../../src/game/multiplayer-physics.ts'
import { signalSeconds } from '../../src/game/starter.ts'
import { raceControl } from '../../src/game/race-control.ts'
import { createTrackLimits } from '../../src/game/track-limits.ts'
import opponent from '../../src/game/ai/models/track-2-mini.json' with { type: 'json' }

const players = [
  { id: 'human', car: 'mini' },
  { id: 'ai', ai: true, car: 'mini' },
]
export function duel(town, candidate, { cap = 180, line = 0, launch = 0, interval = 8, delay = 0, until = 70, straight = 0 } = {}) {
  const grid = startGrid({ ...town, candidate }, players, 0)
  const bot = grid.bots[0],
    player = createSession(town, 1, 'mini'),
    { drive } = player
  placeOnGrid(drive, town.course, 0)
  drive.signalAt = signalSeconds
  const race = raceControl(drive, town.plan.seconds)
  const limits = createTrackLimits(town.route, town.track, town.surfaces, town.plan.roundabout)
  const steer = createSectorPolicy(town.track, town.terrain, opponent)
  let onGrid = true,
    passed,
    impacts = 0,
    last = 0,
    recoveries = 0,
    grace = false
  let delayed
  const damage = []
  for (let tick = 0; !grid.done() && tick < (until + signalSeconds) / tickSeconds; tick++) {
    if (!race.result) {
      if (!(tick % interval)) delayed = drivingPose('human', drive)
      if (tick % interval === delay) grid.human({ driver: 'human', pose: delayed, poseAt: 1000 * (pulloutSeconds + tick * tickSeconds) })
      const input = drive.activeTime < signalSeconds + launch - 1e-6 ? idleFrame : steer(drive, line)
      stepOpponent(cap, straight, grid, bot, player, drive, race, input)
      if (onGrid) onGrid = onStartStraight(drive, town.course)
      if (!onGrid && !race.result) limits.step(drive, tickSeconds)
      if (race.result) grid.human({ driver: 'human' })
      const x = bot.drive.point[0] - drive.point[0],
        z = bot.drive.point[1] - drive.point[1]
      if (!passed && x * Math.cos(drive.heading) + z * Math.sin(drive.heading) > 4.5 && x * x + z * z < 324) {
        passed = +(drive.activeTime - signalSeconds).toFixed(3)
      }
    } else grid.step()
    if (bot.drive.collisionGrace > 0 && !grace) recoveries++
    grace = bot.drive.collisionGrace > 0
    if (last !== bot.drive.contactCount) {
      for (const contact of bot.drive.contacts) if (contact.serial > last && contact.tier !== 'tap') impacts++
      last = bot.drive.contactCount
    }
    if (bot.drive.checkpoint > damage.length) damage.push(last)
  }
  return duelResult(town, until, bot, drive, race, passed, impacts, last, recoveries, damage)
}

function stepOpponent(cap, straight, grid, bot, player, drive, race, input) {
  if (straight && input !== idleFrame) {
    if (drive.activeTime < signalSeconds + straight) input.steer = 0
    racingShift(drive, input)
  }
  if (input.throttle && drive.speed * 3.6 > cap) input.throttle = false
  const metres = player.step(input)
  grid.step()
  if (!grid.done()) collideRivals(drive, [drivingPose('ai', bot.drive)], tickSeconds)
  race.observe(metres)
}

function duelResult(town, until, bot, drive, race, passed, impacts, last, recoveries, damage) {
  const result = bot.race.result
  return {
    outcome: result?.outcome ?? 'running',
    time: +(result?.elapsed ?? until).toFixed(4),
    splits: bot.drive.checkpointTimes.map(t => +(t - signalSeconds).toFixed(4)),
    passed,
    impacts,
    contacts: last,
    damage,
    recoveries,
    opponent: race.result?.outcome ?? 'running',
    lead: +(town.route.locate(bot.drive.point).distance - town.route.locate(drive.point).distance).toFixed(3),
  }
}
