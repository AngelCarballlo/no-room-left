# The tidal arenas

World units are metres in the X/Z plane. Team 0 starts west; team 1 starts east. Salinas de Lúa is a narrow salt basin crossed by three causeways, with one combat lane and a neutral warden in the north. El Estuario de Bronce has two combat lanes, a central tide lock, two supporting camps and an outer lighthouse pair. The two sides of each world share reflected navigable geometry; props may differ.

- Read routes, lanes, brushes, spawns, bases, towers and camps with `getArena(mode)`. A lane lists waypoints from west to east.
- `isWalkable(arena,x,z,radius)` and `canTraverse(arena,from,to,radius)` test terrain footprint. `routePath` returns move waypoints (without the start), or an empty array when the endpoint is unreachable. The projected central path, upper road and lower road are generated from the same data used by the renderer.
- The server owns combat, structures, camp agents and visibility filtering. The renderer never grants a move/hit. Concealment lookup `brushAt` returns a patch ID or null.
- In the Babylon client, `buildArena(scene,mode)` returns `setVision` and `dispose`. Map ink records previously explored ground and reveals living allied sight sources. Pass `null` for spectator visibility. World actors are instanced by kind and team; their positions and lifetime come from snapshots.
- Art is original procedural geometry with baked directional shading, seeded coastal foliage, masonry, timber and signal gear. No third-party art or textures are downloaded.

From the repo root: `node --test packages/maps/geometry.test.mjs`.
