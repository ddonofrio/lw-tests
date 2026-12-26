# Anchor the race clocks at the top right

The maintainer pointed out that reserving places for all five sectors pushed the opening clocks toward the center. The [timing display](../../src/game/race-hud.css) grew only as sectors arrived. The [HUD](../../src/game/race-hud.ts) measured the previous live sector position so the frozen time still slid right while the group expanded left.

The focused HUD test first failed because the split did not start at the measured live position. After the change, 50 focused HUD, race, frame rate and documentation tests passed, as did `npm run check`. An offline Chrome 159 fixture on Windows verified that the clocks kept the same right edge from start to finish, all five slides moved right, and the minimap began below the timer, at viewport widths of 1,034 and 320 CSS pixels. Screenshots showed the start on the larger viewport and all five finish times on the compact viewport. The developer server remained idle.
