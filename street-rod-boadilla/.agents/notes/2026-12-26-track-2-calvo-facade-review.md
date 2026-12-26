# Refine Calvo Sotelo after the frontage review

Clean the building returns at 266, 324 and 396 m. Full openings now require wall depth and clearance from adjacent volumes. Thin plates in the street-side visual parcels no longer produce a second elevation across the door or behind the return.

Give the square an arched timber portal distinct from the green checkpoint door. Wrap the market's fascia around its corner and put the access within the same recessed shopfront as the display. Group the low building's windows around its central entry. Check roof and chase views at 312 and 324 m; removing the thin plates also removes their roof caps at 324 m.

The failing shallow-casing fixture uses synthetic building geometry and no pavement data. It passes after the correction. Additional rays check the original 324 m door sightline and the shared market reveal against the terrain. The `.tmp/calvo-second-review/` comparisons matched 37 poses against `5bd326d` with the same pavement and park work in both builds. All 7,940 obstacle records and 54,665 ground, surface and kerb samples matched. The integration suite passed 891 tests during implementation; the 31 focused tests, documentation and type checks passed with the final geometry.

Design and implementation: GPT-6.2 Sol with the maintainer's review brief. Independent visual sign-off is pending.
