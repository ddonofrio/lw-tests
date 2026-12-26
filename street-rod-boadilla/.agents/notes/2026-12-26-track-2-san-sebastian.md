# Rebuild the San Sebastián street fronts and retain the original driving inputs

Commits `9b3c207` and `0d2fa0e`. Design credit: Diego D'Onofrio. Implementation: GPT-6.2 Sol.

Five [replacement façades](../../public/map-details/corridors/san-sebastian-frontage.json) gave entrances along Pedro González, Camino San Sebastián and Radio Peninsular a clearer junction with the terrain. The [surface treatment](../../public/map-details/corridors/san-sebastian-surfaces.json) defined footways, flush stone service entries and garden edges.

The first version shifted the fourth split and finish times. The follow-up moved the new surface finishes and flowers to the render treatment and restored the original kerb, surface and collision data for this corridor. The comparison with only San Sebastián reverted found identical collision records for both courses. The focused and related run passed 117 tests, including Lab and ghost with unchanged timing references, and `npm run check` passed. The [investigation](../investigations/map-06.md#outcomes-and-checks) records the production captures and keeps the full obstacle snapshot open.
