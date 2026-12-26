// One loaded circuit serves every room. Each driver owns its controls, timing and damage.
import { readFile } from 'node:fs/promises'
import { loadWorld } from '../tools/ai/node-world.mjs'
import { createRoute } from '../src/game/ai/route.ts'
import { packDriver } from '../src/game/ai/pack-driver.ts'
import { packModel } from '../src/game/ai/pack-model.ts'
import { createSession } from '../src/game/ai/session.ts'
import { tickSeconds } from '../src/game/clock.ts'
import { createCourse } from '../src/game/course.ts'
import { drivingPose, projectRival, pulloutSeconds } from '../src/game/multiplayer.ts'
import { collideRivals, onStartStraight, placeOnGrid } from '../src/game/multiplayer-physics.ts'
import { prepareRace, raceControl } from '../src/game/race-control.ts'
import { signalSeconds } from '../src/game/starter.ts'
import { createTrackLimits } from '../src/game/track-limits.ts'

const json = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'))

export async function prepareGrid(id) {
  const { tracks } = await json('../public/tracks/index.json')
  const plan = tracks.find(track => track.id === id).race
  const world = await loadWorld(id)
  const track = prepareRace(world.track, plan)
  return { ...world, track, plan, course: createCourse(track), route: createRoute(track, world.terrain) }
}

export function startGrid(town, players, startAt) {
  const { course, track, route, plan, surfaces } = town
  const model = town.candidate ?? packModel(town.trackId, players.filter(p => p.ai).length, players.length)
  const humans = new Map()
  const bots = players.flatMap(({ id, ai, car }, index) => {
    if (!ai) return []
    const session = createSession(town, index + 1, car)
    const { drive } = session
    placeOnGrid(drive, course, index)
    drive.signalAt = signalSeconds
    const controls = packDriver(track, route, drive, model, index)
    return [{ id, session, drive, controls, onGrid: true,
      race: raceControl(drive, plan.seconds), limits: createTrackLimits(route, track, surfaces, plan.roundabout) }]
  })
  const epoch = startAt + pulloutSeconds * 1000
  let ticks = 0
  const time = () => epoch + ticks * tickSeconds * 1000
  function step() {
    const active = bots.filter(bot => !bot.race.result)
    const traffic = []
    for (const history of humans.values()) {
      // The room advances several ticks per correction. Never use a future
      // packet to put a human in the path of a bot on an earlier tick.
      while (history.length > 1 && history[1].poseAt <= time()) history.shift()
      const { pose, poseAt } = history[0]
      const age = time() - poseAt
      if (age >= 0 && age <= 500) traffic.push(projectRival(pose, age / 1000))
    }
    const before = [...traffic, ...active.map(bot => drivingPose(bot.id, bot.drive))]
    for (const bot of active) {
      const { drive, session } = bot
      const frame = bot.controls.frame(before, bot.id)
      bot.metres = session.step(frame)
      if (drive.finishedAt === undefined) traffic.push(drivingPose(bot.id, drive))
    }
    // Read every rival at the same tick before resolving either side of an impact.
    for (const bot of active) {
      const { drive, race } = bot
      if (drive.finishedAt === undefined) collideRivals(drive, traffic.filter(p => p.id !== bot.id), tickSeconds)
      race.observe(bot.metres)
      if (bot.onGrid) bot.onGrid = onStartStraight(drive, course)
      if (!bot.onGrid && !race.result) {
        if (bot.limits.step(drive, tickSeconds)) bot.controls.reset()
        else bot.controls.recover()
      }
    }
    ticks++
  }
  const done = () => bots.every(bot => bot.race.result)
  return {
    done, bots, step,
    human({ driver, pose, poseAt }) {
      if (!pose) return humans.delete(driver)
      const history = humans.get(driver) ?? []
      history.push({ pose, poseAt })
      if (history.length > 16) history.shift()
      humans.set(driver, history)
    },
    advance(now, maxTicks = Infinity) {
      const target = Math.min(ticks + maxTicks, Math.floor((now - epoch) / (tickSeconds * 1000) + 1e-6))
      while (ticks < target && !done()) step()
    },
    snapshot() {
      return bots.map(({ id, drive, race: { result } }) => ({
        id, pose: { ...drivingPose(id, drive), gear: drive.gear, rpm: drive.rpm, checkpoint: drive.checkpoint,
          yawRate: drive.yawRate, forwardSpeed: drive.forwardSpeed, shiftTime: drive.shiftTime, activeTime: drive.activeTime }, poseAt: time(),
        result: result && { outcome: result.outcome, elapsed: result.elapsed },
      }))
    },
  }
}
