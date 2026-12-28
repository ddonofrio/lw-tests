import type { ArcadeSession } from './arcade-session.ts'
import { captureLap } from './dev/capture-lap.ts'
export function showReport(game: ArcadeSession) {
  if (game.reported) return
  game.reported = true
  const result = game.race.result!
  // Warm Up keeps the splits on screen without submitting a lap or consuming a Lab capture.
  if (game.race.warmup) return game.raceHud.results(result, game.reducedMotion.matches)
  game.score.engine(game.drive)
  game.score.bodywork(game.drive.harm)
  if (game.drive.finishDrift) game.score.driftFinish()
  const ranked = game.eligible && (!game.race.unlimited || game.plan.unlimited === true)
  const summary =
    result.outcome === 'finish'
      ? game.player.finish(game.entry.id, game.score, result.elapsed, game.plan.seconds, result.splits, game.drive.finishSpeed, { ranked })
      : undefined
  if (import.meta.env?.DEV && !game.online) void captureLap(game.eligible, game.entry.id, result)
  game.raceHud.results(result, game.reducedMotion.matches, summary)
}
