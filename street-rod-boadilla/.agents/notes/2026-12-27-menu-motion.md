# Lower and animate the main menu buttons

The maintainer requested a lower position, a game-like treatment and entrance and exit animations for desktop. The [menu styles](../../src/game/mode-select.css) placed the controls beside the car, with the fitted artwork as their reference. The active button picked up the title colors and the two disabled buttons acquired locks. The Arcade standings kept their own styles.

The [menu](../../src/game/mode-select.ts) let the buttons slide in one after another. Selecting Arcade restarted scene rendering for the diagonal wipe and waited for the animation to finish. Reduced motion skipped the animation. [Tests](../../tests/game-mode-select.test.mjs) caught repeated activations and teardown during the transition before the fix.

The production bundle was checked in headless Chrome 159 on Windows with local map packs and simulated API responses. The checks covered a new driver, a saved license, click and Enter, Warm Up, Escape, reduced motion and desktop window sizes including 1280 × 720, 1024 × 768 and 1600 × 640.
