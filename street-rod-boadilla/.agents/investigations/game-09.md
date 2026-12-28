# GAME-09. Returning the same hatch

Confirmed. Verification. Story only. Opened 2026-12-28.

## Reason

[Issue 9](https://github.com/ddonofrio/lw-tests/issues/9) requires the same damage and handling across retries.

## Explanation

Compare the saved lap to the live vehicle, then check the next grid and a reloaded campaign.

## Evidence

[Panel damage](../../src/game/damage.ts) keeps dents but drops shallow contacts. The [paintwork](../../src/car-paintwork.ts) reports changed vertices for each scratch and roof graze. A [flight](../../src/game/chassis.ts) can end upright. Starting a session clears the vehicle and its presentation.

On Windows with Node 26.7.0, the [return tests](../../tests/story-return.test.mjs) compared 64 combinations across two performances and reloaded each settlement. A local rig check exercised all nine funding and answer combinations through arrival, exit and defence. The Palace chapter tests drove actual laps with varying delays.

The Playwright harness served the production game from disk, exposed the session, staged finish data and advanced selected shots. The API used disposable SQLite storage. Chrome 159 with SwiftShader at 960 × 540 showed a missing mirror and paint damage. After the €20 exchange, Load Game resumed boarding. The next grid retained 31% engine damage, the missing mirror, a recorded scratch, both repair obligations and one retry payment. The split list was empty. Reloading a completed chapter held black. Arcade then started a timed Track 2 race with zero damage.

## History

2026-12-28. Located the independent paint, handling and flight paths after reviewing [GAME-08](game-08.md).

2026-12-28. The chase camera initially missed the waiting pair. The new arrival shot showed both people and the approaching hatch. The final fade covered the frame counter. The visual review used the local gallery in `.tmp/return9/`.

## Next step

Reopen if a resumed attempt loses an existing mark or repeats a handoff.
