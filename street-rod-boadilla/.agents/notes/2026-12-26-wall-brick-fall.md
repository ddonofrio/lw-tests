# Stop the stream of bricks after a wall impact

The impact still ejects masonry. The loose rim drops once along the wall 0.42 s later. The buried finale now releases masonry only with the two blows that crush the bonnet. The collision response, damage and camera timing stayed the same.

Both regression tests failed before the fix. At 170 km/h the breach added another 12 pieces after the first 0.8 s of the run. With a fixed random sample and a stationary wreck clock, the buried effect emitted on every render. Replaying a breach, an embedded car and a cornice at 30, 60 and 144 frames per second confirmed one drop of 12 loose pieces in each case.

Codex implemented and tested the change.
