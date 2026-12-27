# Use Golden Hour on the main menu and group game assets

The maintainer supplied [Boadilla Drive at Golden Hour](../../game/assets/images/boadilla-drive-at-golden-hour.png). The [main menu](../../src/game/mode-select.css) fits the whole image inside the viewport with its original proportions. The [game entry](../../game/index.html) loads the original artwork during map preparation and preloads the menu image at low priority.

[Game assets](../../game/assets/) groups the images and radio tracks that Vite fingerprints for the game. Map pack inputs stay in [public](../../public/README.md). The [menu tests](../../tests/game-mode-select.test.mjs) check that the two screens use separate images and the menu keeps the full frame.
