# Project tools

Run the commands from the project directory after following the [development setup](../DEVELOPMENT.md).

[lint.mjs](lint.mjs) runs the project [quality checks](../DEVELOPMENT.md#checks) and applies Prettier with the same file list. The linter reads syntax through the TypeScript 6 compiler API. Both packages provide a binary named `tsc`, so `npm run check` invokes the project’s TypeScript 7 compiler directly.

## Race tracks

- [Train a Mini duel](../docs/architecture/ai-driver.md#train-a-mini-duel) with [train-duel.mjs](ai/train-duel.mjs) and compare full races with [refine-duel.mjs](ai/refine-duel.mjs).
- [Train packs of one to six Minis](../docs/architecture/ai-driver.md#train-packs) with [train-grid.mjs](ai/train-grid.mjs). Each candidate competes on Track 2 with collisions and timed gates.

- [Train Sector best](../docs/architecture/ai-driver.md#train-sector-best) with [train-sectors.mjs](ai/train-sectors.mjs). The trainer searches one sector at a time and checks the full lap with the competition gates and road limits before writing a candidate for the Lab driver and ghost.
- Run `node tools/build-track-backdrop.mjs` to rebuild the [track selector artwork](../src/game/track-backdrop-data.json) and [Track 2 artwork](../src/game/track-2-backdrop-data.json) from local roads and buildings. The [generator](build-track-backdrop.mjs) uses the [map assets and attribution](../public/README.md).

## Offline neural network experiments

The [experiment guide](../docs/architecture/ai-driver.md#train-a-neural-network-offline) covers [training and resuming](ai/train.mjs), [watching progress](ai/watch.mjs) and [testing robustness](ai/robust.mjs) with an explicit `--model` path to a run's `best.json`. These commands use the network format and store runs under `.tmp/ai/runs/`. The Lab loads the separate [sector model](../src/game/ai/models/track-1-sectors.json).
