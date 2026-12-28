# AGENTS.md — VR Glide

Working conventions and architecture notes for agents contributing to **VR Glide**.

## Workflow & Testing

- **Keep testing to a minimum.** The repository owner tests VR, mobile, and desktop changes directly on their own headset and devices.
- Run fast syntax checks (`node --check <file>`) and targeted Node unit tests (`node --test test/<relevant>.test.js`) when changing pure logic modules (`flight-controls.js`, `vr-config.js`, `multiplayer.js`, `pyramid-aim.js`, etc.).
- Skip slow browser or end-to-end test passes unless explicitly requested.
- Do not merge pull requests unless explicitly asked.

## Architecture & Deployment

- **Static GitHub Pages client.** Serve locally from the repo root with `python3 -m http.server 8000`. Deployment requires no build step; A-Frame, Socket.IO client, Lucide icons, and fonts load from CDNs.
- **Keep modules self-contained.** Prefer small, standalone UMD/global JS files (`vr-config.js`, `vr-audio.js`, `flight-controls.js`, `multiplayer.js`, etc.) over adding bundlers or runtime dependencies.
- **Terrain worker bundle.** If you modify `cave-field.js`, `cave-formations.js`, or `cave-mesh.js`, run `npm run build` to regenerate the checked-in `cave-worker.bundle.js`.
- **Hosted multiplayer.** Clients automatically join the public [Open Rooms](https://open-rooms.dev/) WebSocket relay keyed by world seed (`wss://relay.open-rooms.dev/rooms/redhendev-vr-glide-v1-<unsigned-world-seed>`). Keep client changes compatible with static hosting and no local server.

## VR & Cardboard Principles

- **Hands-free first.** VR controls target Google Cardboard-style headsets using head rolls and gaze dwell (no hand controllers required).
- **Camera vs. rig parenting:**
  - Interactive VR UI (`#vr-menu`, `#vr-map-ui`) must stay anchored under `#vr-menu-anchor` (child of `#rig`), capturing eye position and level heading when opened so the user's gaze can move freely across buttons while flying.
  - Always-in-view HUD elements (such as `#vr-dwell-hud` and `#vr-thrust-notice`) belong under `#camera`.
- **Pyramid gating.** The cathedral-pyramid is intentionally hidden on normal seeds and appears only on seed **`123`** after flying through the tunnel gate, keeping everyday flight and multiplayer testing lightweight.

## Configuration & Docs

- **Human-readable config files.** Keep `vr.config.txt`, `landscape.config.txt`, and `boids.config.txt` clearly commented with sensible defaults.
- **Fallbacks & README sync.** Every config key must have a built-in JS fallback matching the config file's default. Whenever VR, landscape, or boid defaults or keys change, update the matching section in `README.md`.
- **Roadmap context.** See `build_doc.txt` for aesthetic direction and upcoming ideas.
