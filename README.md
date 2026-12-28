# VR Glide

An A-Frame flying world for desktop, mobile, and compatible VR headsets. Fresh clients automatically join the same public sky through [Open Rooms](https://open-rooms.dev/), a free hosted WebSocket relay. No account, API key, tunnel or local multiplayer process is required.

## Develop and fly together

Serve the static client from the repository root:

```sh
python3 -m http.server 8000
```

1. Open `http://localhost:8000/` in two tabs. On another device, open the same client on GitHub Pages or use your computer's LAN address instead of `localhost` on a trusted network. Both copies should use the same world settings.
2. Look for **SKY CONNECTED**, then **2 PILOTS** as the clients exchange positions. Fly forward in one tab and look from the other. Pilots start together and are hidden within two metres of your camera. Flying into another pilot or a local boid gives a clear bump, with a bright neon-green burst and a muffled thud. A harpoon hit on another pilot or boid knocks them with about half that bump force, then the harpoon releases immediately.
3. Edit the client and reload. It rejoins automatically. The relay is independent of the machine serving the client.

Settings → **Public sky** uses the world seed to pick the room. The default is `0 0 0`. To override saved settings on any device, share the client URL with `?server=public&seed=0+0+0` (or use another matching seed). Settings → **Solo flight** disconnects and remembers that choice. Use `?server=` for a solo link. Saved solo and custom server choices from earlier versions are respected.

**Public means public.** The relay and other participants can see your in-game position and orientation. A seed is not a password. The relay does not synchronize terrain edits, puzzle progress or local boids. Rooms exist only while occupied; [service limits](https://open-rooms.dev/docs) include 100 connections per room and 50 messages per second per connection. This shared service is for development, with no uptime guarantee. If the relay drops, flight continues and the client retries.

## Controls

- On desktop, click the view to capture the mouse, then move the mouse to look. Press **Esc** to release the mouse for **MENU**, **MAP**, and settings. Touch devices still drag to look. Flight follows your view. Open **MENU** for locomotive modes, gravity, day and night, map, rename, and reset. The world starts at night, with a starfield and shooting stars. **Manual** holds thrust with **W** or **↑**. **Constant** toggles thrust with a press of **W** or **↑**. **WASD** and the arrow keys move. While gravity is on, **Shift** hops when you are grounded, and a **click** or **Space** fires the harpoon once the mouse is captured. Non-VR mobile shows **HOLD TO THRUST** and **JUMP** buttons, and a **tap** on the view fires the harpoon. When you are aiming at a pyramid switch or portal, a click or tap uses that target. A harpoon can tag another pilot or a local boid, knock them, and release immediately. With gravity off, **Space** thrusts and the harpoon cannot fire. Nearby pilots and boids bump apart on contact.
- Open **MAP** to cycle through other pilots and nearby local boids, then **CLONE VIEW** to watch passively from the selected flyer's point of view. Your own flyer stays frozen in place and flight controls are paused. Press Escape, **EXIT VIEW**, or **RELEASE** to return to your position and heading. The topo map banner shows your current world coordinates. A neon green outline marks you and the selected flyer, with a matching line between you; the map zooms out to keep both in view and shows distance and heading to the selection. Each client and boid gets a generated adjective-noun name; change yours from the map.
- Toggle the air brake with the on-screen button or B. The brake overrides thrust while it is on; releasing it resumes thrust if thrust is still enabled. Reset with the reset button or R.
- On a compatible mobile VR device, enter VR and grant motion permissions when prompted. By default, rolling your head **right** past 30° opens or closes the hands-free VR menu, and rolling **left** drives the active locomotive mode. The menu and map stay anchored in the direction you opened them in while travelling with you in flight; close and reopen to recenter. Aim the gaze cursor at any button to select it—a head-mounted progress bar at the top of your view fills during the dwell (default **1.5 s**, or **600 ms** when **Quick Gaze** is toggled on in the menu). Subtle synthesized sounds confirm menu interactions, mode switches, toggles, and harpoon shots.
  - **Locomotive modes** (select one active mode in the VR menu):
    - **Manual** *(default)*: scaled left-roll thrust starting gently at **2°** and rising linearly to full cruise at **30°**; levelling your head stops thrust. While gravity is on, rolling **past 30°** and holding for **0.6 s** fires the harpoon while you keep full thrust, so walking and harpoon share the same mode.
    - **Constant**: roll left past **15°** to toggle constant cruise on or off (resets below **8°**).
    - **Harpoon**: dedicated harpoon mode. While gravity is on, roll left past **15°** and hold for **0.6 s** to fire a harpoon up to **1000** units into collidable terrain, rocks, the pyramid, another pilot, or a local boid. On a terrain, rock, or pyramid hit, a visible tether pulls you smoothly to the anchor point. The tether starts left and behind the view so the line stays continuous. Tagging another pilot or boid knocks them and releases the harpoon immediately.
  - **Gravity toggle**: starts **on** (walk mode). Gravity pulls you down onto terrain and floors so movement hugs the ground like walking. Turning **Gravity** off returns free flight and disables the harpoon in every mode.
  - **Day / night**: starts in **night**. Night uses a jet-black sky with pin-prick stars, a few soft blue glows, and rare shooting stars. Day restores the painted cloud panorama. Lighting stays cheap for mobile VR: a dim moon or sun without shadow maps, a coloured fill, hemisphere bounce, and a few world-fixed coloured point lights.
  - **VR Map**: opening **MAP** places the live 2D topo map in the center with `< PREV`, `NEXT >`, `NEW NAME`, `MENU`, `CLONE VIEW`, `RELEASE` (when following), and `CLOSE` arranged around it. `FOLLOW` opens a passive clone view from the selected flyer; roll to open the menu and choose `RELEASE` to return to where you were. The map banner shows your current `X Y Z` coordinates, plus distance and heading to the selected flyer.
  - Desktop and non-VR mobile use the same modes from **MENU**. Manual is hold-to-thrust, constant is a thrust toggle, Shift hops while gravity is on and you are grounded, and a click, tap, or Space fires the harpoon only while gravity is on. Non-VR mobile also has **HOLD TO THRUST** and **JUMP** buttons.
  - Menu buttons use a muted row palette: locomotion is mustard, the next row azure, then ruby, then sage, and later rows continue that cycle.

Mobile motion and immersive VR support depend on the browser and device. Motion sensors and WebXR generally require HTTPS, except on localhost. A-Frame's mobile fallback varies by browser; test on the intended Cardboard device.

## The world

The Wilds is a deterministic, procedurally generated landscape of mossy stone spires, interwoven arches, and underground chambers connected to surface openings. A density field combines fractal surface detail and cave volumes; marching cubes extracts nearby chunks on a Web Worker. Scattered rocks, cave formations, and mineral accents share one instanced mesh, while a lower-detail horizon represents the same landmarks. Large forest trees, with solid trunks and cut-out branch and leaf cards, and vines hanging from arches stream in with the same nearby chunks. A local cloud panorama and world-space stone detail have procedural fallbacks. While the world is shaping, a black loading overlay shows a neon-green wireframe 3D Perlin landscape rushing toward the viewer inside a heartbeat-pulsed hexagon, with a few shooting stars. As more of the world loads, more of the wireframe surfaces fill in with green shading. Startup waits for the visible chunk neighborhood; afterward, chunks are prefetched in the direction of travel, retained briefly when leaving the area, and faded as they enter or leave view. Missing visible cave chunks can use a temporary simplified 3D mesh with matching detailed chunk boundaries. Pilots see the same base world without transferring terrain over the network.

There is no fixed flight boundary, and chunks use local coordinates to improve precision at a distance. The world is not mathematically infinite: JavaScript floating-point precision and the relay's numeric safety limit ultimately constrain very large coordinates, and procedural patterns can repeat.

Pilot and boid avatars are a sprite-stacked Millennium Falcon: `assets/falcon-slices.png` is a 32-slice, 96×96 horizontal strip, ground slice first, nose pointing down. The stacked ship faces A-Frame forward (`-Z`). `scripts/build-falcon-stack.py` rebuilds the strip and can write a turntable preview. The client stacks those slices as nearest-filtered horizontal planes so the ship stays crisp from every pitch and yaw.

About a thousand local boids fly in flocks of at most twelve, scattered through the streamed neighbourhood. Each ship is scaled between half and triple the Falcon size. Nearby boids keep the full slice stack through instanced meshes; farther ships draw as camera-facing impostors. Flocks steer and slide against the same density field as the flyer, using a cheap look-ahead sample in open air and a short gradient only near stone. Distant flocks tick less often. Flocks enter or leave the neighbourhood only while they are out of view or lost in fog, so ships do not pop in or vanish in front of the camera. Boids stay local and are not sent over the relay.

A monumental cathedral-pyramid, scaled three times from the first prototype, stands south of the spawn canyon. It appears only on seed **123**, and only after you fly through the tunnel gate that seed reveals. Press **P** after that to warp to its approach, then fly to the plaza and through the starry entrance curtain on the west front. The pyramid, terrace, and plinth are solid; only that opening leads inside. Inside, a slender azure ray follows the view: click, press **F**, or in a headset hold gaze or pull a controller trigger to tap switches. Open portals, including the entrance, show a luminous azure-violet star curtain and can be flown through; a short fade carries the flyer to the next chamber. Closed portals keep the same curtain, dimmer and slower. Desktop warps **1–7** jump to the exterior, nave, sieve, Hall of Ma'at, conjunction vault, crossing alcove, and Benben chimney, and `?warp=<room>` does the same on seed 123. Prime-numbered vestibule gates advance; composite gates send you down the looping aqueduct slide. Sieve primes dissolve composite beams, Ma'at outliers level the scale, the conjunction star unlocks on alignment, and sweeping the chimney nodes launches you from the capstone. The flyer remains a disembodied camera with no arms or hands.

Pyramid chambers are modelled in `scripts/pyramid/`, then path-traced in Blender. `scripts/pyramid/textures.py` writes the stone, gold, and inscription maps, and `scripts/pyramid/build.py bake` writes each chamber's lightmap, reflection probe, and compressed mesh into `assets/pyramid/`. The runtime multiplies those scans by the baked light and adds one reflection, with no lights in the scene. Interior flight ignores terrain collision so the cathedral stays smooth in VR.

The stone scans are [Medieval Wall 01](https://polyhaven.com/a/medieval_wall_01) from Poly Haven, and Marble006, Marble014, Marble015, and Marble016 from ambientCG, all CC0. The inscriptions are set in Cinzel, from the Google Fonts library under the SIL Open Font License.

The cave component exposes `applyEdit({ mode: 'carve' | 'fill', x, y, z, radius })` for future deformation features. Edits currently affect only the local client, are not saved, and are not synchronized between pilots. Flight collides and slides against the procedural terrain and the scattered rocks, cave formations, and crystals, using the same density-field clearance and slide. Local boids use a lighter version of that density field so they steer around stone and recover if a knock pushes them inside. Nearby pilots and local boids bump and separate on contact. A bump also sends a knock to the other pilot so both flyers move. Moss clumps stay decorative. Performance and VR comfort still need testing on physical mobile devices.

The field, formation geometry, mesher, worker, materials, atmosphere, lighting, topo map, and A-Frame component are separate modules. After changing the field, formations, or mesher, run `npm run build` to regenerate the checked-in worker bundle. The bundled marching-cubes implementation is from `isosurface`; its license is in `ISOSURFACE-LICENSE.txt`.

The legacy `sky-clouds.jpg` panorama is a resized conversion of [Kloppenheim 06 (Pure Sky)](https://polyhaven.com/a/kloppenheim_06_puresky) by Greg Zaal and Jarod Guest, provided by Poly Haven under CC0. The current `sky-painted.jpg` is generated from the procedural sky in `world-atmosphere.js`; run `npm run build:sky` after changing it. Night draws pin-prick stars as points on a jet-black sky sphere, with rare shooting-star trails.
The stone-detail texture is a resized version of [Dark Rock 02](https://polyhaven.com/a/dark_rock_02) by Amal Kumar, also provided under CC0.
The moss-detail texture is a resized version of [Mossy Rock](https://polyhaven.com/a/mossy_rock) by Rob Tuytel, provided under CC0.

### VR Menu & Locomotion Settings (`vr.config.txt`)

Edit `vr.config.txt` in the repository root and reload the client to customize VR head-roll sides, activation angles, locomotive modes, gravity, gaze timing, audio, and palette. If the file is missing or any key is omitted/invalid, the built-in defaults below are used as fallbacks:

- **`[roll]`**: `menuRollSide = right`, `locomotionRollSide = left` (`left` or `right`), `menuTriggerDeg = 30`, `menuResetDeg = 15`, `verticalLookLimit = 0.85`.
- **`[locomotion]`**: `defaultMode = manual` (`manual`, `constant`, or `harpoon`), `manualDeadzoneDeg = 2`, `manualFullDeg = 30`, `manualMaxThrust = 1`, `constantTriggerDeg = 15`, `constantResetDeg = 8`, `constantThrust = 0.5`, `harpoonTriggerDeg = 15`, `harpoonResetDeg = 8`, `harpoonHoldMs = 600`, `harpoonRange = 1000`, `harpoonSpeed = 68`, `harpoonArrivalRadius = 3.5`.
- **`[gravity]`**: `defaultGravity = on` (`on` or `off`), `gravityAccel = 18`, `maxFallSpeed = 36`, `gravityMoveSpeed = 16`, `jumpSpeed = 8.5`.
- **`[gaze]`**: `defaultQuickGaze = off` (`off` or `on`), `normalDwellMs = 1500`, `quickDwellMs = 600`.
- **`[audio]`**: `soundsEnabled = on` (`on` or `off`), `soundVolume = 0.25`.
- **`[palette]`**: `panelBg = #1b2428`, `panelBorder = #35494e`, `buttonBg = #27373c`, `buttonHover = #3a5c5c`, `buttonActive = #2f6b5f`, `buttonActiveHover = #3f8476`, `textColor = #f4faf8`, `accentColor = #c8ec58`, `dwellTrack = #334348`, `dwellFill = #c8ec58`, `harpoonLine = #8be6d6`, `noticeBg = #1b2428`.

### World Settings

Edit `landscape.config.txt` in the repository root and reload the client. The page reads that file before terrain generation starts and sends the values to the world worker. If the file is missing or a key is omitted or invalid, the matching `WORLD_CONFIG` fallback in `cave-field.js` is used. All multiplayer clients must use the same settings and seed to see the same world.

`[presence]` uses simple booleans (`true`/`false`, `on`/`off`, or `1`/`0`): `rocks`, `moss`, `trees`, `vines`, and `caveFormations`. Set a flag to `false` to leave that scatter out of the generated world.

- `terrainBroadAmplitude`, `terrainBroadScale`, `terrainMidAmplitude`, `terrainMidScale`, `terrainRidgeAmplitude`, and `terrainRidgeScale` control the broad rolling surface. `terrainDetailAmplitude`, `terrainDetailOctaves`, and `terrainDetailScale` control surface detail; `terrainBumpHeight` and `terrainBumpScale` control larger bumps. `caveDetailAmplitude`, `caveDetailScale`, and `caveAngularity` control cave-wall relief and angularity. Try 0–5 octaves and angularity from 0 to 1; more detail costs generation time.
- `rockSpacing`, `rockChance`, `largeRockChance`, `rockSize`, and `rockMaxSlope` control the scattered rocks. The chance values range from 0 to 1; `maxVisibleRocks` limits the shared instance budget.
- `mossSpacing`, `mossChance`, and `mossSize` control the small mossy ground clusters, which share that same instance budget.
- `cliffHeight`, `cliffInner`, `cliffOuter`, `canyonAmplitude`, `canyonFrequency`, `canyonHarmonic`, and `canyonHarmonicFrequency` control the canyon walls and centreline. `mountainHeight`, `mountainScale`, `mountainPower`, and `mountainThreshold` control the large mountain masses. `caveGridSpacing` and `caveRadiusScale` control cave dimensions. Smaller positive cave spacing produces more cave networks.
- `spireSpacing`, `spireHeight`, `spireChance`, and `spireKnotChance` control the tall stone landmarks. `caveChamberRadius`, `caveRibChance`, `caveFormationsPerChunk`, `caveFormationChance`, and `caveCrystalChance` control the underground formations.
- `archGridSpacing`, `archChance`, `archTwist`, `archThicknessScale`, and `archThicknessVariation` control arch frequency and shape. Smaller spacing produces more arches; keep it at least 160. `archTwist` of 0 produces simpler loops, and thickness variation from 0 to 1 changes the range of sizes.
- `caveEntranceChance` controls entrance frequency from 0 to 1; `landmarkSpacing` controls the spacing of major landmarks.
- `generatedChunkRadius` is the detailed terrain radius in chunks. The default `3` shows a 7×7 chunk square, 672 m across at `chunkSize` 96, and generates one extra prefetch ring. Raising it grows the visible, prefetch, retain, and horizon areas together. `cellsPerChunk` controls near-mesh resolution. `visibleVerticalRadius`, `prefetchAheadChunks`, and `chunkFadeMilliseconds` still tune vertical streaming and fades. Higher values increase memory and generation costs.
- `maxPixelRatio` caps non-immersive rendering density for high-DPI devices. Immersive VR rendering remains under the browser's control.
- `collisionRadius` controls the pilot's clearance radius in metres for terrain and rocks.

The prefetch and fade system reduces visible loading during ordinary flight, but startup may take longer and rapid teleports or devices that cannot generate terrain quickly enough may still expose loading transitions. The distant surface and temporary cave meshes are approximations; cave openings and small details resolve as detailed chunks arrive. Frame timing and memory use need verification on the target headset.

## Deployment

Publish the repository root as a GitHub Pages site. The client is static and loads A-Frame, Socket.IO's browser client, fonts, and icons from CDNs. The worker bundle is checked in, so deployment does not require a build step. In a project Pages site, relative asset paths work under the repository subpath.

The public client uses `wss://relay.open-rooms.dev/rooms/redhendev-vr-glide-v1-<unsigned-world-seed>`. The hosted service routes messages and tracks presence; each client validates poses, sends its latest pose to new arrivals, and broadcasts at most ten times per second when other pilots are present. Harpoon knocks and player bumps travel as a separate validated message to the other pilot. Each client also resolves local overlap so a missed packet still separates the ships.

### Optional Socket.IO relay and tests

For local relay development, use Node.js 18+ and run `npm ci` and `npm start`. In settings select **Custom Socket.IO server**, enter `http://localhost:3000` and apply. Other devices need a reachable network address; an HTTPS client requires an HTTPS relay. The Node server listens on `PORT` and keeps a single unauthenticated, in-memory sky for all connected clients, regardless of seed. It is separate from the public rooms. Share a custom server with `?server=https%3A%2F%2Fyour-relay.example.com`.

After `npm ci`, run `node --test test/multiplayer.test.js test/server.test.js` for offline multiplayer checks. On Node.js 22.4+, `GLIDE_LIVE_TEST=1 node --test test/multiplayer.test.js` also connects two clients to a random public test room and verifies late joins, movement and departures.
