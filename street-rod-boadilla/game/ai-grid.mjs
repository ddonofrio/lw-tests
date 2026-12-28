// One loaded circuit serves every room. Each driver owns its controls, timing and damage.
import { readFile } from 'node:fs/promises'
import { loadWorld } from '../tools/ai/node-world.mjs'
import { createRoute } from '../src/game/ai/route.ts'
import { packDriver } from '../src/game/ai/pack-driver.ts'
import { packModel } from '../src/game/ai/pack-model.ts'
import { createSession } from '../src/game/engine/session.ts'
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

export function startGrid(...args) {
  return new StartGridSession(...args).api()
}

class StartGridSession {
  humans = new Map()
  ticks = 0
  constructor(town, players, startAt) {
    const { course, track, route, plan, surfaces } = town
    this.course = course
    const model = town.candidate ?? packModel(town.trackId, players.filter(p => p.ai).length, players.length)

    this.bots = players.flatMap(({ id, ai, car }, index) => {
      if (!ai) return []
      const session = createSession(town, index + 1, car)
      const { drive } = session
      placeOnGrid(drive, this.course, index)
      drive.signalAt = signalSeconds
      const controls = packDriver(track, route, drive, model, index)
      return [
        {
          id,
          session,
          drive,
          controls,
          onGrid: true,
          race: raceControl(drive, plan.seconds),
          limits: createTrackLimits(route, track, surfaces, plan.roundabout),
        },
      ]
    })
    this.epoch = startAt + pulloutSeconds * 1000

    this.time = () => this.epoch + this.ticks * tickSeconds * 1000
    this.done = () => this.bots.every(bot => bot.race.result)
  }

  step = () => {
    const active = this.bots.filter(bot => !bot.race.result)
    const traffic = []
    for (const history of this.humans.values()) {
      // The room advances several ticks per correction. Never use a future
      // packet to put a human in the path of a bot on an earlier tick.
      while (history.length > 1 && history[1].poseAt <= this.time()) history.shift()
      const { pose, poseAt } = history[0]
      const age = this.time() - poseAt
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
      if (drive.finishedAt === undefined)
        collideRivals(
          drive,
          traffic.filter(p => p.id !== bot.id),
          tickSeconds,
        )
      race.observe(bot.metres)
      if (bot.onGrid) bot.onGrid = onStartStraight(drive, this.course)
      if (!bot.onGrid && !race.result) {
        if (bot.limits.step(drive, tickSeconds)) bot.controls.reset()
        else bot.controls.recover()
      }
    }
    this.ticks++
  }

  api() {
    const owner = this
    return {
      done: owner.done,
      bots: owner.bots,
      step: owner.step,
      human({ driver, pose, poseAt }) {
        if (!pose) return owner.humans.delete(driver)
        const history = owner.humans.get(driver) ?? []
        history.push({ pose, poseAt })
        if (history.length > 16) history.shift()
        owner.humans.set(driver, history)
      },
      advance(now, maxTicks = Infinity) {
        const target = Math.min(owner.ticks + maxTicks, Math.floor((now - owner.epoch) / (tickSeconds * 1000) + 1e-6))
        while (owner.ticks < target && !owner.done()) owner.step()
      },
      snapshot() {
        return owner.bots.map(({ id, drive, race: { result } }) => ({
          id,
          pose: {
            ...drivingPose(id, drive),
            gear: drive.gear,
            rpm: drive.rpm,
            checkpoint: drive.checkpoint,
            yawRate: drive.yawRate,
            forwardSpeed: drive.forwardSpeed,
            shiftTime: drive.shiftTime,
            activeTime: drive.activeTime,
          },
          poseAt: owner.time(),
          result: result && { outcome: result.outcome, elapsed: result.elapsed },
        }))
      },
    }
  }
}
