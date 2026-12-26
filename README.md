# VR Glide

An A-Frame flying world for desktop, mobile, and compatible VR headsets. Fly solo, or connect to a Socket.IO relay to explore together.

## Run locally

Use Node.js 18 or newer for the relay:

```sh
npm install
npm start
```

In a second terminal, serve the static client from the repository root:

```sh
python3 -m http.server 8000
```

Open `http://localhost:8000`. Open the settings button and enter `http://localhost:3000` to connect to the local relay. Other devices need the computer's reachable network address instead of `localhost`. Run the relay integration test with `npm test`.

## Controls

- Drag to look; engage thrust with the on-screen button or Space. Flight follows your view.
- Toggle the air brake with the on-screen button or B. The brake overrides thrust while it is on; releasing it resumes thrust if thrust is still enabled. Reset with the reset button or R.
- On a compatible mobile VR device, enter VR and grant motion permissions when prompted. Roll your head to your own left for analogue thrust: nothing happens inside a 15° dead zone, then thrust rises linearly until it reaches full cruise at 40°, and levelling the head stops that thrust. Roll right past 40° to toggle a constant thrust of half the existing cruise maximum on or off; the head must come back within 15° of level before the next flip, and the constant thrust stays on after the head levels. With that toggle on, left roll boosts thrust continuously from half at the dead-zone edge to full cruise at 40°, using the whole 15° to 40° range. A short headset notice reports each toggle. Desktop hold-to-thrust, keyboard, and controller flight stay the same.

Mobile motion and immersive VR support depend on the browser and device. Motion sensors and WebXR generally require HTTPS, except on localhost. A-Frame's mobile fallback varies by browser; test on the intended Cardboard device.

## The world

The Wilds is a deterministic, procedurally generated landscape of mossy stone spires, interwoven arches, and underground chambers connected to surface openings. A density field combines fractal surface detail and cave volumes; marching cubes extracts nearby chunks on a Web Worker. Scattered rocks, cave formations, and mineral accents share one instanced mesh, while a lower-detail horizon represents the same landmarks. A local cloud panorama and world-space stone detail have procedural fallbacks. Startup waits for the visible chunk neighborhood; afterward, chunks are prefetched in the direction of travel, retained briefly when leaving the area, and faded as they enter or leave view. Missing visible cave chunks can use a temporary simplified 3D mesh with matching detailed chunk boundaries. Pilots see the same base world without transferring terrain over the network.

There is no fixed flight boundary, and chunks use local coordinates to improve precision at a distance. The world is not mathematically infinite: JavaScript floating-point precision and the relay's numeric safety limit ultimately constrain very large coordinates, and procedural patterns can repeat.

Pilot and boid avatars are a sprite-stacked Millennium Falcon: `assets/falcon-slices.png` is a 32-slice, 96×96 horizontal strip, ground slice first, nose pointing down. The stacked ship faces A-Frame forward (`-Z`). `scripts/build-falcon-stack.py` rebuilds the strip and can write a turntable preview. The client stacks those slices as nearest-filtered horizontal planes so the ship stays crisp from every pitch and yaw.

A monumental cathedral-pyramid, scaled three times from the first prototype, stands south of the spawn canyon. It rises when the world loads. Press **P** to warp to its approach, then fly to the plaza and through the starry entrance curtain on the west front. The pyramid, terrace, and plinth are solid; only that opening leads inside. Inside, a slender azure ray follows the view: click, press **F**, or in a headset hold gaze or pull a controller trigger to tap switches. Open portals, including the entrance, show a luminous azure-violet star curtain and can be flown through; a short fade carries the flyer to the next chamber. Closed portals keep the same curtain, dimmer and slower. Desktop warps **1–7** jump to the exterior, nave, sieve, Hall of Ma'at, conjunction vault, crossing alcove, and Benben chimney, and `?warp=<room>` does the same from the start. Prime-numbered vestibule gates advance; composite gates send you down the looping aqueduct slide. Sieve primes dissolve composite beams, Ma'at outliers level the scale, the conjunction star unlocks on alignment, and sweeping the chimney nodes launches you from the capstone. The flyer remains a disembodied camera with no arms or hands.

Pyramid chambers are modelled in `scripts/pyramid/`, then path-traced in Blender. `scripts/pyramid/textures.py` writes the stone, gold, and inscription maps, and `scripts/pyramid/build.py bake` writes each chamber's lightmap, reflection probe, and compressed mesh into `assets/pyramid/`. The runtime multiplies those scans by the baked light and adds one reflection, with no lights in the scene. Interior flight ignores terrain collision so the cathedral stays smooth in VR.

The stone scans are [Medieval Wall 01](https://polyhaven.com/a/medieval_wall_01) from Poly Haven, and Marble006, Marble014, Marble015, and Marble016 from ambientCG, all CC0. The inscriptions are set in Cinzel, from the Google Fonts library under the SIL Open Font License.

The cave component exposes `applyEdit({ mode: 'carve' | 'fill', x, y, z, radius })` for future deformation features. Edits currently affect only the local client, are not saved, and are not synchronized between pilots. Flight collides and slides against the procedural terrain; decorative rocks and crystals are not collision objects. Performance and VR comfort still need testing on physical mobile devices.

The field, formation geometry, mesher, worker, materials, atmosphere, lighting, and A-Frame component are separate modules. After changing the field, formations, or mesher, run `npm run build` to regenerate the checked-in worker bundle. The bundled marching-cubes implementation is from `isosurface`; its license is in `ISOSURFACE-LICENSE.txt`.

The legacy `sky-clouds.jpg` panorama is a resized conversion of [Kloppenheim 06 (Pure Sky)](https://polyhaven.com/a/kloppenheim_06_puresky) by Greg Zaal and Jarod Guest, provided by Poly Haven under CC0. The current `sky-painted.jpg` is generated from the procedural sky in `world-atmosphere.js`; run `npm run build:sky` after changing it.
The stone-detail texture is a resized version of [Dark Rock 02](https://polyhaven.com/a/dark_rock_02) by Amal Kumar, also provided under CC0.
The moss-detail texture is a resized version of [Mossy Rock](https://polyhaven.com/a/mossy_rock) by Rob Tuytel, provided under CC0.

### World Settings

Edit `WORLD_CONFIG` near the top of `cave-field.js`, run `npm run build`, and reload the client. All multiplayer clients must use the same settings and seed to see the same world.

- `terrainDetailAmplitude`, `terrainDetailOctaves`, and `terrainDetailScale` control surface detail; `terrainBumpHeight` and `terrainBumpScale` control larger bumps. `caveDetailAmplitude`, `caveDetailScale`, and `caveAngularity` control cave-wall relief and angularity. Try 0–5 octaves and angularity from 0 to 1; more detail costs generation time.
- `rockSpacing`, `rockChance`, `largeRockChance`, `rockSize`, and `rockMaxSlope` control the scattered rocks. The chance values range from 0 to 1; `maxVisibleRocks` limits the shared instance budget.
- `mossSpacing`, `mossChance`, and `mossSize` control the small mossy ground clusters, which share that same instance budget.
- `cliffHeight`, `mountainHeight`, `caveGridSpacing`, and `caveRadiusScale` control the landscape and cave dimensions. Smaller positive cave spacing produces more cave networks.
- `spireSpacing`, `spireHeight`, `spireChance`, and `spireKnotChance` control the tall stone landmarks. `caveChamberRadius`, `caveRibChance`, `caveFormationsPerChunk`, `caveFormationChance`, and `caveCrystalChance` control the underground formations.
- `archGridSpacing`, `archChance`, `archTwist`, `archThicknessScale`, and `archThicknessVariation` control arch frequency and shape. Smaller spacing produces more arches; keep it at least 160. `archTwist` of 0 produces simpler loops, and thickness variation from 0 to 1 changes the range of sizes.
- `caveEntranceChance` controls entrance frequency from 0 to 1; `landmarkSpacing` controls the spacing of major landmarks.
- `cellsPerChunk` controls near-mesh resolution. `visibleChunkRadius`, `prefetchChunkRadius`, `retainChunkRadius`, their vertical counterparts, `prefetchAheadChunks`, `chunkFadeMilliseconds`, and `horizonChunkRadius` control streaming. Keep visible < prefetch < retain, and keep the horizon larger than the prefetch radius. Higher values increase memory and generation costs.
- `maxPixelRatio` caps non-immersive rendering density for high-DPI devices. Immersive VR rendering remains under the browser's control.
- `collisionRadius` controls the pilot's terrain-clearance radius in metres.

The prefetch and fade system reduces visible loading during ordinary flight, but startup may take longer and rapid teleports or devices that cannot generate terrain quickly enough may still expose loading transitions. The distant surface and temporary cave meshes are approximations; cave openings and small details resolve as detailed chunks arrive. Frame timing and memory use need verification on the target headset.

## Deployment

Publish the repository root as a GitHub Pages site. The client is static and loads A-Frame, Socket.IO's browser client, fonts, and icons from CDNs. The worker bundle is checked in, so deployment does not require a build step. In a project Pages site, relative asset paths work under the repository subpath.

Deploy the Node relay separately to a host that supports a persistent Node process and WebSocket connections. Set its start command to `npm start`; it listens on the host's `PORT` environment variable. Free hosting availability and sleep policies vary by provider. Configure its public **HTTPS** URL in the client settings, or share a link with `?server=https%3A%2F%2Fyour-relay.example.com`. The setting is stored in the browser. A public HTTPS client cannot connect to an insecure HTTP relay.

The relay is an unauthenticated, ephemeral prototype: it relays bounded player poses and does not provide rooms, identity, persistence, moderation, or production abuse protection. Do not use it to transmit sensitive data.
