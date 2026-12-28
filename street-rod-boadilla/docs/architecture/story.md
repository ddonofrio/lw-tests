# The First Chance

[Chapter 1](https://github.com/ddonofrio/lw-tests/issues/7) starts from the [main menu](../../src/game/mode-select.ts). The [director](../../src/game/story/director.ts) borrows the mounted renderer, camera, garage and [driving engine](arcade.md). It remembers the previous Arcade driver, bay, circuit and simulation. Leaving Story disposes the cast, props and sets, restores the door and window even during an exchange, and reapplies the license plate to every car.

## Scenes and choices

The [chapter](../../src/game/story/chapter.ts) owns the sequence. Each cut resets the local time. An unanswered question holds its shot indefinitely. [Dialogue](../../src/game/story/dialogue.ts) uses the profile nickname and assigns each button to the current choice. The two cash offers have the same options. The first refusal opens the second offer. Paying records a €20 debit once. Refusing twice records a €20 debt to Dani. His handoff to Rulo is visual only.

The server stores three campaign slots per profile in the `story_saves` table in the shared game SQLite database. Each snapshot records the current story beat with the funding decision, answer, lap and completion flag. Story entry resumes the most recently played slot. A restart resumes from the latest saved beat; saves happen at chapter transitions and race completion. The chapter records the change in cash because the license supplies no opening balance. The client queues immutable snapshots and reports a failed write on screen. The browser and service share [checkpoint validation](../../src/game/story/checkpoint.ts). [Campaign selection](escape-menus.md) updates the last played time when the player loads a slot. The same-origin API validates the profile and campaign fields before committing the snapshot.

The [sets](../../src/game/story/sets.ts) place the corridor in a separate scene and the entrance on the existing frontage behind the garden gate. The [cast](../../src/game/story/cast.ts) uses the driver skeleton with different clothes, faces and hair. The same protagonist rig walks, boards, steers and steps out. The [shots](../../src/game/story/scenes.ts) use timed camera positions, world-space foot placement and [hand targets](../../src/game/story/props.ts) shared by both actors during each exchange. Pamela follows a custom path with her existing footfalls, jacket and start signal. Claudia's parking lot appearance ends before the finish cue takes over.

## University doorway and sound

The [doorway](../../src/game/story/doorway.ts) uses one render target. During the exit shot it shows the street from the hallway camera. The exterior shot reverses the projection to show the corridor behind the cousins. Each view clips at the threshold. The last corridor view stays on the facade once the camera cuts to the car.

The chapter gives spoken passages 15% more time, including their accompanying gestures. Line breaks separate thoughts. The [dialogue panel](../../src/game/story/dialogue.css) and responses fit in 60% of the viewport width.

[Footsteps](../../src/game/story/sound.ts) follow the walking cycle at 40% of their previous level. Indoor steps have a short reflection; outdoor steps use a rougher, noisier attack. The [crowd recording](../../game/assets/audio/freetimhortons-18701.mp3) contains the first 48 seconds of the maintainer's `freesound_community-freetimhortons-18701.mp3`. It loops through the fuel choices and fades over the eight seconds from the doorway to Rulo's greeting. Master and effects volume apply to both sounds.

## Start and return

The [car sequence](../../src/game/story/car.ts) backs the hatch up inside its bay and joins the shared pullout. The driver's door moves with the mirror, frame and glass. The pane retracts for the window conversation. The grid holds the car with zero simulation ticks. After Dani's reaction and retreat, the director arms a single three-second countdown. The driver can accelerate and cross the line immediately. The simulation records an early crossing and Story allows the run to continue without a penalty. The lap clock still starts on Pamela's signal. Rulo's plate is secured to the car throughout the run.

All four lines stay active. The HUD retains lap and sector times and hides the entire budget. The unlimited race controller accepts every crossing. The chapter stores cumulative crossings, the original sector credits and lateness against the cumulative deadlines of 24, 37, 53 and 66 seconds. The fifth credit belongs to the finish. The lap record includes the finish time, damage, bodywork, wheels and engine condition. Story bypasses score presentation, rankings and calibration.

Escape in the opening conversation stops at the fuel question. After a refusal it stops at the second offer. Skipping the loan explanation or Rulo's speech sets up the car and shows Dani's question at the window. Skipping Dani's warning there keeps the staged car. Repeated presses leave each question and save untouched. Only an explicit answer unlocks the drive.

A checkpoint after the finish resumes automatic parking from the finish line. The parked and completed checkpoints restore the exit shot. The car retains the recorded body damage without replaying impacts.

The normal return drive starts after any finish drift or flight settles. Once parked, the exit shot takes over and holds after the door closes. A lost door stays lost. An immobilised car has no narrative outcome yet. Escape remains available.

Run `node --test tests/story.test.mjs tests/arcade-flow.test.mjs` for the [chapter](../../tests/story.test.mjs) and [Arcade](../../tests/arcade-flow.test.mjs) checks.
