# Escape menus, dialogue and campaign saves

## Input map

| Mode and screen        | Primary click                                                   | Escape                                                                                        |
| ---------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Main menu              | Open the selected mode                                          | Close an open contextual layer                                                                |
| Arcade mode menu       | Choose an action                                                | Return to the main menu                                                                       |
| Track selection        | Choose a circuit                                                | Return to Arcade actions                                                                      |
| Garage                 | Choose a car                                                    | Return to track selection                                                                     |
| Story dialogue         | Advance one spoken line; choice controls handle their own click | Skip the remaining conversation, apply its required defaults and start the next playable race |
| Story outside dialogue | Interact with the visible control                               | Open the Story menu                                                                           |
| Arcade race            | Operate the clicked control                                     | Open the race menu and pause the local simulation                                             |
| Multiplayer room       | Operate the clicked control                                     | Open the local menu; the shared race keeps running                                            |
| Any open modal         | Use its actions                                                 | Close the modal or return one level                                                           |

The modal captures focus and pointer input. Its local multiplayer actions are resume, vote to restart and leave. Opening it clears held driving controls on that client. The server alone changes a shared grid.

## Restart vote

Any connected human in a started room may propose a restart; the proposer casts an initial yes. Every connected human in the room may vote once, including a driver who has finished. AI drivers do not vote. Approval requires a strict majority of the currently connected humans. A no vote rejects immediately once that majority becomes impossible. Disconnects leave the electorate and trigger a fresh threshold calculation. A 20 second timeout expires the proposal without changing the race. A duplicate request keeps the first vote. Approval clears all results and poses, increments the room restart version and schedules one shared grid start three seconds later.

## Story save model

The server keeps three automatic campaign slots per profile in SQLite. Chapter transitions and race completion write a full state snapshot; the browser serializes writes so later chapters cannot overtake earlier saves. Story entry resumes the most recently played slot. Load Game lists saved slots. New Game uses an empty slot, or asks which existing campaign to replace after warning about deletion. Loading an older slot makes it the active campaign as soon as its next checkpoint is saved. Arcade and Multiplayer never call the Story save endpoint. No manual Save Game command is needed because every durable narrative transition and completed race writes immediately.

## Reference patterns

- The [Gran Turismo 7 online manual](https://www.gran-turismo.com/hk/gt7/manual/race/05) puts Resume, restarting the event and Exit in its pause menu. Street Rod uses the same direct separation between resuming, restarting the current activity and leaving.
- [Forza Support's Horizon 5 save guidance](https://support.forza.net/hc/en-us/articles/360005306553-I-ve-lost-all-my-progress-what-do-I-do) treats campaign progress as save data and warns that deleting it is destructive. Street Rod autosaves to the game server and confirms New Game before deletion.
- The [Gas Guzzlers Extreme manual](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/243800/manuals/GasGuzzlers%20Extreme%20Manual.pdf) documents explicit yes/no voting. Street Rod uses the same clear choices with a strict majority and a bounded vote window.

## Verification

Automated coverage lives in [Story save tests](../../tests/game-story-saves.test.mjs), [client Story save tests](../../tests/story-save.test.mjs), [room tests](../../tests/game-rooms.test.mjs) and [chapter tests](../../tests/story.test.mjs). A desktop browser and multiple clients are still required to verify focus restoration, visual feedback and a live shared restart.
