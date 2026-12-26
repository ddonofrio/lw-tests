# Repaint the shared start garage

Replaced the [old parking paint](../../public/map-details/corridors/nacedero-surfaces.json) with six angled bays. The three beside the crossing lined up with the existing Mini, Rally Hatch and Torino; the other three extended the row away from the crossing. Divider centres were 3.41 m apart and full dividers were 5.80 m long. At the crossing end the kerb shortened the outside stripe. The visual follow-up removed the rear stripe from the whole row after the Torino's rear corner overlapped it.

The [geometry test](../../tests/editor-corridor.test.mjs) failed on the original paint and checked the new spacing, car alignment and clearance from the garden path. The surface data comparison confirmed that only the garage paint polygons changed. The 84 related tests, `npm run check` and the production game build passed. Matched 1280 × 720 garage captures with all three cars were checked in Chrome 159 with SwiftShader and saved in `.tmp/garage-paint/`.
