# VR Glide

An A-Frame flying world for desktop, mobile, and compatible VR headsets. Fly solo, or connect to a Socket.IO relay to share the sky.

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
- Toggle the air brake with the on-screen button or B. Reset with the reset button or R.
- On a compatible mobile VR device, enter VR and grant motion permissions when prompted. Roll left to toggle thrust or right to toggle the brake; return upright before toggling again. The headset panel also offers gaze-activated controls.

Mobile motion and immersive VR support depend on the browser and device. Motion sensors and WebXR generally require HTTPS, except on localhost. A-Frame's mobile fallback varies by browser; test on the intended Cardboard device.

## The world

The current landscape combines six floating islands with procedurally shaped hills and folded, fly-through formations. Their layout and shapes are deterministic, so connected pilots see the same world. Geometry is shared or instanced where practical to keep the scene lightweight.

This is an initial environment: caves, collision detection, and streamed terrain are not yet implemented. Performance and VR comfort still need testing on physical mobile devices.

## Deployment

Publish the repository root as a GitHub Pages site. The client is static and loads A-Frame, Socket.IO's browser client, fonts, and icons from CDNs; no build step is required. In a project Pages site, relative asset paths work under the repository subpath.

Deploy the Node relay separately to a host that supports a persistent Node process and WebSocket connections. Set its start command to `npm start`; it listens on the host's `PORT` environment variable. Free hosting availability and sleep policies vary by provider. Configure its public **HTTPS** URL in the client settings, or share a link with `?server=https%3A%2F%2Fyour-relay.example.com`. The setting is stored in the browser. A public HTTPS client cannot connect to an insecure HTTP relay.

The relay is an unauthenticated, ephemeral prototype: it relays bounded player poses and does not provide rooms, identity, persistence, moderation, or production abuse protection. Do not use it to transmit sensitive data.
