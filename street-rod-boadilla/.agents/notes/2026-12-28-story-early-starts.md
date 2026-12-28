# Allowed early starts in Story

The [driving loop](../../src/game/arcade-race.ts) had forced braking and suppressed throttle during the countdown. Story accepted the controls immediately and opted into early crossings in [race control](../../src/game/race-control.ts). The clock kept Pamela's signal as its origin. Consequences on the return trip stayed outside this change.

The [Story test](../../tests/story.test.mjs) checked the first throttle input and the same early crossing under both sets of rules. In Chrome 159 on Windows the driver shifted into first, crossed at 1.40 seconds and continued past the three-second signal. Accelerating with the up arrow also worked after a restart.
