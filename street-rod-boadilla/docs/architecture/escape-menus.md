# Escape menus, dialogue and campaign saves

## Input map

| Screen | Primary click | Escape |
| --- | --- | --- |
| License | Edit and submit the license | Keep the required form open |
| Main menu | Enter the selected mode | Stay on the main menu |
| Arcade menu | Choose an action | Open Resume, Main Menu and Quit Game |
| Track picker and garage | Choose a circuit or car | Open the menu with Back to the previous selection |
| Multiplayer lobby or room | Operate the chosen control | Open a local menu with Back or Leave Session |
| Story dialogue | Advance one spoken line | Stop at the next question or start driving after the final answer |
| Story return dialogue | Advance one spoken line | Advance one spoken line |
| Story question | Choose one answer | Keep the question open without changing the save |
| Story outside dialogue | Operate the visible control | Pause and offer Load Game, New Game and the applicable race actions |
| Solo departure, race, results and return | Operate the clicked control or grab the shifter during driving | Pause and offer resume, restart, main menu and quit |
| Shared departure, race and results | Drive or vote | Open the local menu while the session continues |
| Campaign list or replacement confirmation | Select a slot, confirm or cancel | Go back one level and restore focus |
| Open pause menu | Use the selected action | Close and restore the previous screen |

Once the Story finish is successful, the pause menu keeps Load Game, New Game and exit actions. Restart becomes available again on a paid retry. A finished chapter holds black with the Story menu available on Escape.

Arcade currently has no spoken dialogue. Its race canvas uses the primary button for the shifter. Quit Game requests window closure and returns to the main menu when the browser keeps the tab open.

The modal captures focus and pointer input. It shares the [main menu button artwork](../../src/game/mode-select.css). The [Escape layout](../../src/game/escape-menu.css) adjusts the spacing and gives campaign labels and multiplayer actions more room. Pointer movement focuses the button under the cursor. Opening a confirmation keeps Cancel focused even if the pointer was already over Replace.

The local multiplayer actions are resume, vote to restart and leave. Opening the menu clears held driving controls on that client. The server alone changes a shared grid.

## Restart vote

Any connected human in a started room may propose a restart. The server records one yes for the proposer and one for each AI driver as soon as the vote opens. Each other connected human may vote once, including a driver who has finished. Approval requires a strict majority of connected humans and AI drivers combined, with at least two drivers present. A human racing only AI opponents can therefore restart immediately.

A tie rejects the proposal. A no vote rejects immediately once a majority becomes impossible. Disconnects leave the electorate and trigger a fresh threshold calculation. The 20 second deadline takes precedence over changes in membership. Expiry leaves the race intact. A duplicate request keeps the first vote. Approval clears all results and poses, increments the room restart version and schedules one shared grid start three seconds later. The service discards late positions, finishes and AI updates from the previous start.

## Story save model

The server keeps three campaign slots per profile in SQLite. Every chapter cut and completed race queues an immutable snapshot. The browser waits for outstanding writes before reading. This gives each decision a durable checkpoint without a manual save command. Story entry resumes the last active valid campaign. A failed request reports an error. Missing or invalid data lets the game try the next valid slot, then begin a new campaign when none remains.

Load Game activates the latest server copy immediately, preserving its revision. New Game uses a free slot or asks which campaign to replace, with Cancel focused. A single conditional write replaces the confirmed revision. If another tab changes that slot first, the player can check the list again. Arcade and Multiplayer leave campaign data untouched.

## Reference patterns

- The [Gran Turismo 7 online manual](https://www.gran-turismo.com/hk/gt7/manual/race/05) puts Resume, restarting the event and Exit in its pause menu. Street Rod uses the same direct separation between resuming, restarting the current activity and leaving.
- [Forza Support's Horizon 5 save guidance](https://support.forza.net/hc/en-us/articles/360005306553-I-ve-lost-all-my-progress-what-do-I-do) treats campaign progress as save data and warns that deleting it is destructive. Street Rod autosaves to the game server and confirms New Game before deletion.
- The [Gas Guzzlers Extreme manual](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/243800/manuals/GasGuzzlers%20Extreme%20Manual.pdf) documents explicit yes/no voting. Street Rod uses the same clear choices with a strict majority and a bounded vote window.

## Verification

Automated coverage lives in [Story save tests](../../tests/game-story-saves.test.mjs), [client Story save tests](../../tests/story-save.test.mjs), [room tests](../../tests/game-rooms.test.mjs) and [chapter tests](../../tests/story.test.mjs). The [menu tests](../../tests/game-escape-menu.test.mjs) cover input routing and cancellation. [GAME-08](../../.agents/investigations/game-08.md) records the browser and two-client checks.
