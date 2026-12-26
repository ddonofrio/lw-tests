# Rebuild the Calvo Sotelo building envelopes

The maintainer approved replacing both sides of the Track 2 frontage between 230 and 440 m. The new envelopes cover 23 parcels, from the entry bend through the checkpoint and the turn by the park. The design uses cream render, warm brick, terracotta and painted timber, with recessed openings and graded thresholds inside the street-facing walls.

The same visual pipeline serves the game and editor. The new removal ranges address only exported building triangles that were not already removed by Casco or Ronda. The legacy corridor plans still supply the original contact footprints. The park beyond 402 m stays open on the left. Road surfaces, street vegetation, gameplay and the HUD are outside this change.

The 25 focused geometry, decoration, corridor and documentation tests verify the layered range removal, recessed threshold, open courtyard and unchanged corridor footprints. The 35 isolated Lab, ghost and wall tests passed. Comparing the isolated headless Track 2 world with `a605a9f` found exact matches for 7,940 obstacle records and 54,665 samples of ground height, grip and kerb lift. The worktree's `.tmp/calvo-implementation/` holds the original diagnosis, paired browser captures and nine-point handoff review.

Design: OpenCode Sol with maintainer approval. Implementation: OpenCode Sol. Local visual review: pending maintainer review.

The [Calvo Sotelo scenery handoff](2026-12-26-track-2-calvo-sotelo.md) connects this work with the separate paving and terrain passes.
