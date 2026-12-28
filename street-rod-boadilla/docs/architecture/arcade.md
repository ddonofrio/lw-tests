# Arcade and the driving engine

[The client](../../src/game/client.ts) mounts the browser shell, map and Arcade components in dependency order. [ArcadeSession](../../src/game/arcade-session.ts) holds their state for one mounted game. Each run has its own engine session. [Story](story.md) uses the same engine, stages its own start and takes over at the bay.

## Run a drive independently

1. Supply a course, a ground sampler and any terrain and obstacles. The [world loader](../../src/game/engine/world.ts) builds these from a file provider and track ID for headless runs. The browser reuses the loaded scene, collects obstacles from both courses and passes the selected course through `simulationWorld`.
2. Call [createSession](../../src/game/engine/session.ts) with that world, the seed and the vehicle model. The car starts four metres before the line. A grid race can first use [placeOnGrid](../../src/game/multiplayer-physics.ts) to move the car to its slot.
3. Sample [departure](../../src/game/engine/staging.ts) from zero to one to animate the approach from the parked transform or the grid. The caller advances this animation independently of physics. Call `startCountdown(drive, seconds)` when desired. It sets an absolute signal time relative to the drive clock. Omitting it starts timing at the line.
4. Advance the session once per 1/120 s tick. The [course](../../src/game/course.ts) interpolates gate crossings inside each tick and records the finish. After each step, feed the returned metres to [driveTiming](../../src/game/engine/timing.ts) before applying road recovery. Its snapshot contains elapsed seconds, splits relative to the start, distance in metres and peak speed in metres per second. It works independently of the display and competition rules.
5. After a finish, allow any drift or flight to settle. Pass the selected track, its ID, the drive, the parked transform and the frozen timing to [automaticParking](../../src/game/engine/parking.ts). Its step advances the car along the [return route](../../src/game/home-drive.ts). The first frame at the bay sets `arrival` with the timing, model, damage and a copy of the body and wheel damage. Later frames retain that arrival.

## Arcade decisions

| Responsibility | Owner |
| --- | --- |
| Menu, track, garage, return and Escape | [Menu](../../src/game/arcade-menu.ts), [world and picker](../../src/game/arcade-world.ts) |
| Keyboard, shifter, party updates and start synchronization | [Controls](../../src/game/arcade-controls.ts) and [race](../../src/game/arcade-race.ts) |
| Gate placement, sector credit, timeouts, failure priority and post-race delays | [Race control](../../src/game/race-control.ts) |
| Animation, camera, starter, displays and sound | [Frame loop](../../src/game/arcade-frame.ts), [effects](../../src/game/arcade-effects.ts) and [HUD](../../src/game/race-hud.ts) |
| Eligibility, score presentation and leaderboards | [Results](../../src/game/arcade-results.ts), [standings](../../src/game/arcade-standings.ts) and [player](../../src/game/player.ts) |

Warm Up keeps the splits and has unlimited time. It skips scoring, submission and lap capture. Quick Race and multiplayer credit a checkpoint only when it meets the running deadline. A finish freezes the measurements while the presentation continues. Arcade waits for the results animation and holds the parked car for 1.25 seconds before returning to the menu.

## Verify the boundary

Run `node --test tests/engine.test.mjs tests/arcade-flow.test.mjs` for the [engine](../../tests/engine.test.mjs) and [Arcade](../../tests/arcade-flow.test.mjs) scenarios. Run the [full checks](../../DEVELOPMENT.md#checks) for changes to shared physics, browser code or the build.
