/* global AFRAME, THREE, io, lucide, GlideVrConfig, GlideVrAudio, GlideVoiceCommands, GlideFlightControls, GlideHarpoonSwing, GlideCollision, GlideWalkMotion, GlideRockCollision, GlidePlayerCollision, GlideBoids, GlideBoidsConfig, GlideCaveField, GlideBiomes, GlideLandscapeConfig, GlidePyramidSpace, GlidePyramidConfig, GlidePyramidAim, GlideMultiplayer, GlideCloneView, GlideCompanion */
const scene = document.querySelector('#scene');
const rig = document.querySelector('#rig');
const camera = document.querySelector('#camera');
const pilots = document.querySelector('#pilots');
const thrustButton = document.querySelector('#thrust-button');
const jumpButton = document.querySelector('#jump-button');
const status = document.querySelector('#connection-status');
const statusDot = document.querySelector('#status-dot');
const serverInput = document.querySelector('#server-url');
const serverMode = document.querySelector('#server-mode');
const dialog = document.querySelector('#settings-dialog');
const seedInput = document.querySelector('#world-seed');

const { server: configuredServer, seed: initialSeed, worldSeed } = GlideMultiplayer.settings(location.search, localStorage);
let localName = GlideMultiplayer.loadName(localStorage);
const PYRAMID_SEED = '123';
const pyramidSeed = initialSeed.trim() === PYRAMID_SEED;
let pyramidRaised = false;
const TUNNEL_GATE = { x: 0, y: 78, z: 52, radius: 9 };
if (window.GlideCaveField && window.GlideCaveField.setSeed) window.GlideCaveField.setSeed(worldSeed);
window.glideSeed = worldSeed;

// Load landscape config and apply to WORLD_CONFIG before the world starts
window.glideLandscapeApplied = false;
async function loadLandscapeConfig() {
  try {
    const text = await fetch('landscape.config.txt').then((r) => r.text());
    const config = window.GlideCaveField && window.GlideCaveField.config;
    if (config && window.GlideLandscapeConfig) window.GlideLandscapeConfig.apply(config, text);
    if (config && window.GlideCaveField && window.GlideCaveField.applyConfig) window.GlideCaveField.applyConfig(config);
  } catch (e) { /* keep defaults */ }
  window.glideLandscapeApplied = true;
}
loadLandscapeConfig();
seedInput.value = initialSeed;
seedInput.addEventListener('input', () => seedInput.setCustomValidity(''));

document.querySelector('#seed-form')?.addEventListener('submit', (event) => {
  event.preventDefault();
  const raw = seedInput.value.trim();
  if (raw && GlideMultiplayer.seedFromInput(raw) === null) {
    seedInput.setCustomValidity('Enter three numbers or three emojis.');
    seedInput.reportValidity();
    return;
  }
  localStorage.setItem('glide-seed', raw);
  const url = new URL(location.href);
  if (raw) url.searchParams.set('seed', raw); else url.searchParams.delete('seed');
  location.href = url.toString();
});
const remotePilots = new Map();
let glideBoids = [];
// Passive clone view. While set, the rig carries the camera to another flyer
// and the player's own pose stays frozen in cloneView.frozen.
let cloneView = null;

function playerPosition() {
  return cloneView ? cloneView.frozen.position : rig.object3D.position;
}
let thrust = false;
let strafe = 0;
let reverse = false;
let speed = 0;
let relay;
const vrConfig = GlideVrConfig ? GlideVrConfig.cloneDefaults() : {};
const rollController = GlideFlightControls.createRollController(vrConfig);
let gravityOn = Boolean(vrConfig.defaultGravity);
let quickGaze = Boolean(vrConfig.defaultQuickGaze);
let voiceOn = false;
let voiceThrustOn = false;
let voiceListener = null;
let nightOn = false;
window.glideNight = false;
let verticalVelocity = 0;
let grounded = false;
let walkGrounded = false;
let jumpQueuedUntil = 0;
let justJumped = false;
let wasHarpoonCharging = false;
const harpoonState = {
  active: false,
  target: new THREE.Vector3(),
  stalledTime: 0,
  lastDistance: Infinity,
  ropeLength: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  pilotId: null,
  boid: null
};
const playerVelocity = { x: 0, y: 0, z: 0 };
const releaseMomentum = { x: 0, y: 0, z: 0 };
const knockVelocity = { x: 0, y: 0, z: 0 };
const pendingKnocks = [];
const bumpBursts = [];
let knockSeq = 0;
let lastHarpoonKnockAt = 0;
let harpoonVisual = null;
let harpoonTether = null;
let harpoonAnchorMesh = null;
const HARPOON_UP = new THREE.Vector3(0, 1, 0);
const harpoonScratchA = new THREE.Vector3();
const harpoonScratchB = new THREE.Vector3();
const harpoonScratchC = new THREE.Vector3();
const harpoonScratchD = new THREE.Vector3();
const harpoonDirQuat = new THREE.Quaternion();

function ensureHarpoonVisual() {
  if (harpoonVisual) return harpoonVisual;
  harpoonVisual = new THREE.Group();
  harpoonVisual.visible = false;
  harpoonVisual.frustumCulled = false;
  const lineGeom = new THREE.CylinderGeometry(0.032, 0.032, 1, 8, 1);
  const lineMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(vrConfig.harpoonLine || '#8be6d6'),
    transparent: true,
    opacity: 0.92
  });
  harpoonTether = new THREE.Mesh(lineGeom, lineMat);
  harpoonTether.frustumCulled = false;
  const tipGeom = new THREE.OctahedronGeometry(0.55, 0);
  const tipMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(vrConfig.accentColor || '#c8ec58')
  });
  harpoonAnchorMesh = new THREE.Mesh(tipGeom, tipMat);
  harpoonAnchorMesh.frustumCulled = false;
  harpoonVisual.add(harpoonTether);
  harpoonVisual.add(harpoonAnchorMesh);
  scene.object3D.add(harpoonVisual);
  return harpoonVisual;
}

function raycastHarpoon(origin, dir, sampleTerrain, world, maxRange) {
  let bestT = maxRange;
  let hitKind = null;
  raycastClearPilotHit();

  // Procedural terrain and rocks share one density raymarch.
  let prevT = 2.2;
  let t = 2.2;
  while (t <= bestT) {
    const px = origin.x + dir.x * t;
    const py = origin.y + dir.y * t;
    const pz = origin.z + dir.z * t;
    const density = sampleTerrain(px, py, pz);
    if (density > 0) {
      let lo = prevT;
      let hi = t;
      for (let i = 0; i < 6; i += 1) {
        const mid = (lo + hi) * 0.5;
        if (sampleTerrain(origin.x + dir.x * mid, origin.y + dir.y * mid, origin.z + dir.z * mid) > 0) hi = mid;
        else lo = mid;
      }
      bestT = hi;
      hitKind = 'terrain';
      break;
    }
    prevT = t;
    const step = t < 60 ? 1.5 : (t < 260 ? 3.2 : 6.0);
    t += step;
  }

  // Cathedral-pyramid solid surfaces when present
  if (window.GlidePyramid && window.GlidePyramidSpace && window.GlidePyramidConfig) {
    const po = GlidePyramidConfig.PYRAMID.origin;
    const dx = po.x - origin.x, dy = po.y - origin.y, dz = po.z - origin.z;
    const proj = dx * dir.x + dy * dir.y + dz * dir.z;
    const perpSq = dx * dx + dy * dy + dz * dz - proj * proj;
    if (proj + 480 > 0 && perpSq < 480 * 480) {
      let prevPt = 2.2;
      for (let pt = 2.2; pt <= bestT; pt += 2.5) {
        const px = origin.x + dir.x * pt;
        const py = origin.y + dir.y * pt;
        const pz = origin.z + dir.z * pt;
        const local = GlidePyramidSpace.toLocal({ x: px, y: py, z: pz });
        if (GlidePyramidSpace.inPyramidSolid(local) || GlidePyramidSpace.inPlinthSolid(local)) {
          let lo = prevPt;
          let hi = pt;
          for (let i = 0; i < 6; i += 1) {
            const mid = (lo + hi) * 0.5;
            const ml = GlidePyramidSpace.toLocal({ x: origin.x + dir.x * mid, y: origin.y + dir.y * mid, z: origin.z + dir.z * mid });
            if (GlidePyramidSpace.inPyramidSolid(ml) || GlidePyramidSpace.inPlinthSolid(ml)) hi = mid;
            else lo = mid;
          }
          if (hi < bestT) {
            bestT = hi;
            hitKind = 'pyramid';
          }
          break;
        }
        prevPt = pt;
      }
    }
  }

  if (window.GlidePlayerCollision) {
    remotePilots.forEach((pilot, id) => {
      const hit = GlidePlayerCollision.raySphere(
        origin,
        dir,
        pilot.object3D.position,
        GlidePlayerCollision.DEFAULTS.harpoonRadius,
        bestT
      );
      if (!hit) return;
      bestT = hit.distance;
      hitKind = 'pilot';
      raycastHarpoon.pilotId = id;
      raycastHarpoon.boid = null;
      raycastHarpoon.pilotPoint = hit.point;
    });
    glideBoids.forEach((boid) => {
      const hit = GlidePlayerCollision.raySphere(
        origin,
        dir,
        boid.position,
        GlidePlayerCollision.DEFAULTS.harpoonRadius * (boid.scale || 1),
        bestT
      );
      if (!hit) return;
      bestT = hit.distance;
      hitKind = 'boid';
      raycastHarpoon.pilotId = null;
      raycastHarpoon.boid = boid;
      raycastHarpoon.pilotPoint = hit.point;
    });
  }

  if (!hitKind) return null;
  const point = (hitKind === 'pilot' || hitKind === 'boid') && raycastHarpoon.pilotPoint
    ? raycastHarpoon.pilotPoint
    : {
      x: origin.x + dir.x * bestT,
      y: origin.y + dir.y * bestT,
      z: origin.z + dir.z * bestT
    };
  return {
    point: new THREE.Vector3(point.x, point.y, point.z),
    distance: bestT,
    kind: hitKind,
    pilotId: hitKind === 'pilot' ? raycastHarpoon.pilotId : null,
    boid: hitKind === 'boid' ? raycastHarpoon.boid : null
  };
}

function raycastClearPilotHit() {
  raycastHarpoon.pilotId = null;
  raycastHarpoon.pilotPoint = null;
  raycastHarpoon.boid = null;
}

function updateHarpoonVisual(eyePos, cameraQuat) {
  if (!harpoonState.active) {
    if (harpoonVisual) harpoonVisual.visible = false;
    return;
  }
  const group = ensureHarpoonVisual();
  group.visible = true;
  // Start the tether left and behind the camera so the near end stays out of view
  // and the visible line runs continuously to the anchor.
  harpoonScratchA.set(-0.55, -0.22, 0.7).applyQuaternion(cameraQuat).add(eyePos);
  harpoonScratchB.subVectors(harpoonState.target, harpoonScratchA);
  const length = Math.max(0.05, harpoonScratchB.length());
  harpoonTether.position.copy(harpoonScratchA).addScaledVector(harpoonScratchB, 0.5);
  harpoonScratchC.copy(harpoonScratchB).divideScalar(length);
  harpoonTether.quaternion.setFromUnitVectors(HARPOON_UP, harpoonScratchC);
  harpoonTether.scale.set(1, length, 1);
  harpoonAnchorMesh.position.copy(harpoonState.target);
  const tipScale = Math.max(0.55, Math.min(3.5, length * 0.012));
  harpoonAnchorMesh.scale.setScalar(tipScale);
}
const gaze = document.querySelector('#gaze');
const vrThrustNotice = document.querySelector('#vr-thrust-notice');
let noticeTimer;
let vrThrustNoticeTimer;
let lastBroadcast = 0;

function activeDwellMs() {
  return quickGaze ? (vrConfig.quickDwellMs || 600) : (vrConfig.normalDwellMs || 1500);
}

function syncGazeDwell() {
  if (window.GlidePyramidAim && GlidePyramidAim.setDwellMs) {
    GlidePyramidAim.setDwellMs(activeDwellMs());
  }
}

function playVrSound(name) {
  if (window.GlideVrAudio) GlideVrAudio.play(name);
}

function showVrNotice(message) {
  notify(message);
  if (!vrThrustNotice) return;
  if (!scene.is('vr-mode')) {
    vrThrustNotice.setAttribute('visible', false);
    return;
  }
  const label = vrThrustNotice.querySelector('a-text');
  if (label) label.setAttribute('value', message);
  vrThrustNotice.setAttribute('visible', true);
  clearTimeout(vrThrustNoticeTimer);
  vrThrustNoticeTimer = setTimeout(() => vrThrustNotice.setAttribute('visible', false), 2200);
}

function voiceSupported() {
  return Boolean(window.GlideVoiceCommands && GlideVoiceCommands.supported());
}

function mapScreenOpen() {
  const screen = document.querySelector('#minimap-screen');
  return Boolean(screen && !screen.hidden);
}

function flightUiOpen() {
  return isVrMenuOpen() || desktopMenuOpen() || mapScreenOpen();
}

function ensureVoiceListener() {
  if (voiceListener || !window.GlideVoiceCommands) return voiceListener;
  voiceListener = GlideVoiceCommands.createListener({
    onCommand: (command) => handleVoiceCommand(command),
    onStatus: (state) => {
      if (state === 'denied') {
        voiceOn = false;
        voiceThrustOn = false;
        showVrNotice('VOICE PERMISSION NEEDED');
        paintVrMenuButtons();
        paintDesktopMenu();
      } else if (state === 'unsupported') {
        voiceOn = false;
      }
    }
  });
  return voiceListener;
}

function setVoiceEnabled(on, announce) {
  const want = Boolean(on);
  if (want && !voiceSupported()) {
    voiceOn = false;
    if (announce) showVrNotice('VOICE UNAVAILABLE');
    paintVrMenuButtons();
    paintDesktopMenu();
    return;
  }
  voiceOn = want;
  const listener = ensureVoiceListener();
  if (listener) {
    if (voiceOn) listener.start();
    else listener.stop();
  }
  if (!voiceOn) voiceThrustOn = false;
  if (announce) showVrNotice(voiceOn ? 'VOICE ON' : 'VOICE OFF');
  paintVrMenuButtons();
  paintDesktopMenu();
}

function openVoiceMenu() {
  if (mapScreenOpen()) window.glideMap?.close();
  if (scene.is('vr-mode')) {
    if (!isVrMenuOpen()) {
      scene.camera.getWorldQuaternion(camera.object3D.quaternion);
      toggleVrMenu(camera.object3D.quaternion);
    }
    return;
  }
  if (!desktopMenuOpen()) toggleDesktopMenu();
}

function openVoiceMap() {
  if (cloneView && window.GlideCloneView && !GlideCloneView.actionAllowed('map')) return;
  if (scene.is('vr-mode') && !isVrMenuOpen()) {
    scene.camera.getWorldQuaternion(camera.object3D.quaternion);
    toggleVrMenu(camera.object3D.quaternion);
  }
  closeDesktopMenu();
  window.glideMap?.open();
  playVrSound('select');
}

function closeVoiceScreens() {
  if (cloneView) {
    window.glideMap?.release();
    closeVrMenu();
    closeDesktopMenu();
    return;
  }
  if (!flightUiOpen()) return;
  closeVrMenu();
  closeDesktopMenu();
  playVrSound('menuClose');
}

function setGravityEnabled(on) {
  const next = Boolean(on);
  if (gravityOn === next) {
    showVrNotice(gravityOn ? 'GRAVITY ON' : 'GRAVITY OFF');
    return;
  }
  gravityOn = next;
  verticalVelocity = 0;
  grounded = false;
  walkGrounded = false;
  jumpQueuedUntil = 0;
  playVrSound(gravityOn ? 'gravityOn' : 'gravityOff');
  showVrNotice(gravityOn ? 'GRAVITY ON' : 'GRAVITY OFF');
  paintVrMenuButtons();
  paintDesktopMenu();
  updateControls();
}

function applyVoiceThrust() {
  if (cloneView) {
    showVrNotice('RELEASE CLONE VIEW FIRST');
    return;
  }
  if (flightUiOpen()) return;
  const mode = rollController.mode();
  if (scene.is('vr-mode')) {
    if (mode === 'harpoon') {
      showVrNotice('HARPOON MODE HAS NO THRUST');
      return;
    }
    if (mode === 'auto') {
      const next = !rollController.autoOn();
      rollController.setAuto(next);
      thrust = next;
      showVrToggleFeedback(next);
      playVrSound(next ? 'thrustOn' : 'thrustOff');
      if (next) document.body.classList.add('in-flight');
      return;
    }
    voiceThrustOn = !voiceThrustOn;
    playVrSound(voiceThrustOn ? 'thrustOn' : 'thrustOff');
    showVrNotice(voiceThrustOn ? 'THRUST ON' : 'THRUST OFF');
    if (voiceThrustOn) document.body.classList.add('in-flight');
    return;
  }
  if (desktopAutoMode()) {
    toggleAutoThrust();
    return;
  }
  const next = !thrust;
  setManualThrust(next);
  playVrSound(next ? 'thrustOn' : 'thrustOff');
  notify(next ? 'THRUST ON' : 'THRUST OFF');
}

function handleVoiceCommand(command) {
  if (!voiceOn) return;
  if (dialog.open) return;
  const active = document.activeElement;
  if (active && /INPUT|TEXTAREA/.test(active.tagName)) return;
  if (command === 'menu') {
    openVoiceMenu();
    return;
  }
  if (command === 'map') {
    openVoiceMap();
    return;
  }
  if (command === 'close') {
    closeVoiceScreens();
    return;
  }
  if (command === 'harpoon') {
    if (flightUiOpen()) return;
    fireHarpoon();
    return;
  }
  if (command === 'gravity-on' || command === 'gravity-off') {
    if (cloneView) {
      showVrNotice('RELEASE CLONE VIEW FIRST');
      return;
    }
    setGravityEnabled(command === 'gravity-on');
    return;
  }
  if (command === 'thrust') applyVoiceThrust();
}

async function loadVrConfig() {
  if (!window.GlideVrConfig) return;
  try {
    const response = await fetch('vr.config.txt');
    if (!response.ok) return;
    const text = await response.text();
    Object.assign(vrConfig, GlideVrConfig.parse(text));
    rollController.applyConfig(vrConfig);
    rollController.setMode(vrConfig.defaultMode);
    gravityOn = Boolean(vrConfig.defaultGravity);
    quickGaze = Boolean(vrConfig.defaultQuickGaze);
    setNightMode(vrConfig.defaultSky === 'night');
    if (!scene.is('vr-mode')) setVoiceEnabled(Boolean(vrConfig.defaultVoice), false);
    syncGazeDwell();
    if (window.GlideVrAudio) GlideVrAudio.configure(vrConfig);
    if (typeof applyVrPalette === 'function') applyVrPalette();
    if (typeof updateControls === 'function') updateControls();
  } catch (e) { /* keep defaults */ }
}
syncGazeDwell();
if (window.GlideVrAudio) GlideVrAudio.configure(vrConfig);
loadVrConfig();

function notify(message) {
  const notice = document.querySelector('#notice');
  notice.textContent = message;
  notice.classList.add('show');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => notice.classList.remove('show'), 2200);
}

function showVrToggleFeedback(on) {
  showVrNotice(on ? 'AUTO THRUST ON' : 'AUTO THRUST OFF');
}

function clearReleaseMomentum() {
  releaseMomentum.x = 0;
  releaseMomentum.y = 0;
  releaseMomentum.z = 0;
}

function releaseMomentumActive() {
  return window.GlideHarpoonSwing
    ? GlideHarpoonSwing.momentumActive(releaseMomentum)
    : Math.hypot(releaseMomentum.x, releaseMomentum.z) > 0.05;
}

function detachHarpoon() {
  harpoonState.active = false;
  harpoonState.stalledTime = 0;
  harpoonState.lastDistance = Infinity;
  harpoonState.ropeLength = 0;
  harpoonState.vx = 0;
  harpoonState.vy = 0;
  harpoonState.vz = 0;
  harpoonState.pilotId = null;
  harpoonState.boid = null;
  if (harpoonVisual) harpoonVisual.visible = false;
  if (typeof refreshJumpButton === 'function') refreshJumpButton();
}

function knockActive() {
  return Math.hypot(knockVelocity.x, knockVelocity.y, knockVelocity.z) > 0.08;
}

function addKnock(impulse) {
  knockVelocity.x += impulse.x;
  knockVelocity.y += impulse.y;
  knockVelocity.z += impulse.z;
  const mag = Math.hypot(knockVelocity.x, knockVelocity.y, knockVelocity.z);
  const cap = (GlidePlayerCollision && GlidePlayerCollision.DEFAULTS.maxBump) || 15;
  if (mag > cap * 1.35) {
    const scale = (cap * 1.35) / mag;
    knockVelocity.x *= scale;
    knockVelocity.y *= scale;
    knockVelocity.z *= scale;
  }
}

function spawnBumpBurst(point, tint) {
  if (!scene.object3D || typeof THREE === 'undefined' || bumpBursts.length >= 3) return;
  const count = 14;
  const positions = new Float32Array(count * 3);
  const velocities = [];
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = point.x;
    positions[i * 3 + 1] = point.y;
    positions[i * 3 + 2] = point.z;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const speed = 2.4 + Math.random() * 4.2;
    velocities.push({
      x: Math.sin(phi) * Math.cos(theta) * speed,
      y: Math.cos(phi) * speed * 0.7,
      z: Math.sin(phi) * Math.sin(theta) * speed
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: tint || '#39ff14',
    size: 0.42,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    sizeAttenuation: true
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  scene.object3D.add(points);
  bumpBursts.push({ points, velocities, age: 0, life: 0.38 });
}

function updateBumpBursts(seconds) {
  for (let i = bumpBursts.length - 1; i >= 0; i -= 1) {
    const burst = bumpBursts[i];
    burst.age += seconds;
    const positions = burst.points.geometry.getAttribute('position');
    for (let p = 0; p < burst.velocities.length; p += 1) {
      const vel = burst.velocities[p];
      vel.x *= 0.92;
      vel.y = vel.y * 0.92 - 1.8 * seconds;
      vel.z *= 0.92;
      positions.array[p * 3] += vel.x * seconds;
      positions.array[p * 3 + 1] += vel.y * seconds;
      positions.array[p * 3 + 2] += vel.z * seconds;
    }
    positions.needsUpdate = true;
    burst.points.material.opacity = Math.max(0, 0.78 * (1 - burst.age / burst.life));
    burst.points.material.size = 0.42 + burst.age * 0.9;
    if (burst.age >= burst.life) {
      scene.object3D.remove(burst.points);
      burst.points.geometry.dispose();
      burst.points.material.dispose();
      bumpBursts.splice(i, 1);
    }
  }
}

function playBumpFx(point, kind) {
  playVrSound(kind === 'harpoon' ? 'harpoonBump' : 'playerBump');
  spawnBumpBurst(point, '#39ff14');
}

function receiveKnock(id, state) {
  if (cloneView) return;
  const hit = GlideMultiplayer.cleanKnock(state);
  if (hit) pendingKnocks.push({ id, ...hit });
}

function applyShove(normal, distance) {
  const shoved = GlidePlayerCollision.shovePoint(rig.object3D.position, normal, distance);
  rig.object3D.position.set(shoved.x, shoved.y, shoved.z);
}

function knockBoid(boid, dir, force) {
  if (!boid) return;
  if (!boid.knockVel) boid.knockVel = { x: 0, y: 0, z: 0 };
  boid.knockVel.x += dir.x * force;
  boid.knockVel.y += dir.y * force;
  boid.knockVel.z += dir.z * force;
  const shoved = GlidePlayerCollision.shovePoint(boid.position, dir);
  boid.position.x = shoved.x;
  boid.position.y = shoved.y;
  boid.position.z = shoved.z;
}

function applyPendingKnocks() {
  if (!pendingKnocks.length || !window.GlidePlayerCollision) return;
  const now = performance.now();
  while (pendingKnocks.length) {
    const hit = pendingKnocks.shift();
    const peer = remotePilots.get(hit.id);
    if (hit.cause === 'bump' && peer && peer.glideBumpAt && now - peer.glideBumpAt < GlidePlayerCollision.DEFAULTS.cooldownMs) continue;
    if (hit.cause !== 'bump' && now - lastHarpoonKnockAt < GlidePlayerCollision.DEFAULTS.cooldownMs) continue;
    if (hit.cause === 'bump') {
      if (peer) peer.glideBumpAt = now;
    } else {
      lastHarpoonKnockAt = now;
    }
    addKnock(GlidePlayerCollision.knockVector(hit.dir, hit.force));
    applyShove(hit.dir, GlidePlayerCollision.DEFAULTS.shove * (hit.cause === 'bump' ? 1 : 0.5));
    scene.camera.getWorldPosition(harpoonScratchA);
    playBumpFx(harpoonScratchA, hit.cause === 'bump' ? 'player' : 'harpoon');
  }
}

function resolveFlyerHit(self, selfVel, other, otherVel, state, now, radius) {
  const dist = GlidePlayerCollision.distance(self, other);
  if (dist > radius * 2) state.glideSeenApart = true;
  const hit = dist < radius * 2;
  let separated = null;
  if (hit) {
    separated = GlidePlayerCollision.separate(self, other, radius);
    if (separated.separated) {
      rig.object3D.position.x += separated.position.x - self.x;
      rig.object3D.position.y += separated.position.y - self.y;
      rig.object3D.position.z += separated.position.z - self.z;
      self.x = separated.position.x;
      self.y = separated.position.y;
      self.z = separated.position.z;
    }
  }
  const bumped = hit && GlidePlayerCollision.shouldBump({
    overlapping: true,
    wasOverlapping: Boolean(state.glideOverlapping),
    seenApart: Boolean(state.glideSeenApart),
    now,
    lastBumpAt: state.glideBumpAt || 0
  });
  state.glideOverlapping = hit;
  if (!bumped) return null;
  const closing = GlidePlayerCollision.closingSpeed(selfVel, otherVel, separated.normal);
  const force = GlidePlayerCollision.bumpForce(closing);
  addKnock(GlidePlayerCollision.knockVector(separated.normal, force));
  applyShove(separated.normal, GlidePlayerCollision.DEFAULTS.shove);
  state.glideBumpAt = now;
  playBumpFx({
    x: (self.x + other.x) * 0.5,
    y: (self.y + other.y) * 0.5,
    z: (self.z + other.z) * 0.5
  }, 'player');
  return { normal: separated.normal, force };
}

function resolvePlayerBumps(loop, time, seconds) {
  if (!window.GlidePlayerCollision) return false;
  if (!remotePilots.size && !glideBoids.length) return false;
  scene.camera.getWorldPosition(loop.headPosition);
  const self = { x: loop.headPosition.x, y: loop.headPosition.y, z: loop.headPosition.z };
  const dt = Math.max(0.016, seconds || 0.016);
  const selfVel = {
    x: (rig.object3D.position.x - loop.previousPosition.x) / dt,
    y: (rig.object3D.position.y - loop.previousPosition.y) / dt,
    z: (rig.object3D.position.z - loop.previousPosition.z) / dt
  };
  const radius = GlidePlayerCollision.DEFAULTS.radius;
  const now = performance.now();
  let flyerHit = false;
  remotePilots.forEach((pilot, id) => {
    const bump = resolveFlyerHit(self, selfVel, pilot.object3D.position, pilot.glideVelocity, pilot, now, radius);
    if (pilot.glideOverlapping) flyerHit = true;
    if (!bump || !relay || !relay.knock) return;
    relay.knock(id, {
      kind: 'knock',
      cause: 'bump',
      dir: { x: -bump.normal.x, y: -bump.normal.y, z: -bump.normal.z },
      force: bump.force,
      seq: ++knockSeq
    });
  });
  glideBoids.forEach((boid) => {
    const boidRadius = boid.radius || radius;
    const bump = resolveFlyerHit(self, selfVel, boid.position, boid.velocity, boid, now, (radius + boidRadius) * 0.5);
    if (boid.glideOverlapping) flyerHit = true;
    if (!bump) return;
    knockBoid(boid, { x: -bump.normal.x, y: -bump.normal.y, z: -bump.normal.z }, bump.force);
  });
  return flyerHit;
}

function fireHarpoon(world, sampleTerrain) {
  if (cloneView) return;
  const loop = scene.components['flight-loop'];
  const chunks = world || document.querySelector('#world').components['cave-world'];
  if (loop && loop.refreshRockColliders) loop.refreshRockColliders(chunks);
  const field = sampleTerrain || loop?.sampleWorld || loop?.sampleTerrain;
  if (!field) return;
  playVrSound('harpoonFire');
  const eye = new THREE.Vector3();
  const dir = new THREE.Vector3();
  scene.camera.getWorldPosition(eye);
  scene.camera.getWorldQuaternion(harpoonDirQuat);
  dir.set(0, 0, -1).applyQuaternion(harpoonDirQuat);
  const hit = raycastHarpoon(eye, dir, field, chunks, vrConfig.harpoonRange || 512);
  if (hit) {
    playVrSound('harpoonHit');
    if ((hit.kind === 'pilot' || hit.kind === 'boid') && window.GlidePlayerCollision) {
      const force = GlidePlayerCollision.harpoonForce();
      if (hit.kind === 'pilot' && hit.pilotId && relay && relay.knock) {
        relay.knock(hit.pilotId, {
          kind: 'knock',
          cause: 'harpoon',
          dir: { x: dir.x, y: dir.y, z: dir.z },
          force,
          seq: ++knockSeq
        });
      }
      if (hit.kind === 'boid' && hit.boid) {
        knockBoid(hit.boid, { x: dir.x, y: dir.y, z: dir.z }, force);
      }
      playBumpFx(hit.point, 'harpoon');
      detachHarpoon();
      showVrNotice(`HARPOON TAGGED (${Math.round(hit.distance)}M)`);
    } else {
      harpoonState.active = true;
      harpoonState.target.copy(hit.point);
      harpoonState.stalledTime = 0;
      harpoonState.lastDistance = hit.distance;
      harpoonState.pilotId = null;
      harpoonState.boid = null;
      const tether = window.GlideHarpoonSwing
        ? GlideHarpoonSwing.attach({
          px: eye.x, py: eye.y, pz: eye.z,
          ax: hit.point.x, ay: hit.point.y, az: hit.point.z,
          vx: playerVelocity.x, vy: playerVelocity.y, vz: playerVelocity.z
        })
        : { ropeLength: hit.distance, vx: playerVelocity.x, vy: playerVelocity.y, vz: playerVelocity.z };
      harpoonState.ropeLength = tether.ropeLength;
      harpoonState.vx = tether.vx;
      harpoonState.vy = tether.vy;
      harpoonState.vz = tether.vz;
      verticalVelocity = tether.vy;
      clearReleaseMomentum();
      document.body.classList.add('in-flight');
      showVrNotice(`HARPOON LOCKED (${Math.round(hit.distance)}M)`);
      refreshJumpButton();
    }
  } else {
    playVrSound('harpoonMiss');
    showVrNotice('HARPOON OUT OF RANGE');
  }
}

function desktopAutoMode() {
  return !scene.is('vr-mode') && rollController.mode() === 'auto';
}

function setNightMode(on) {
  nightOn = Boolean(on);
  window.glideNight = nightOn;
  const world = document.querySelector('#world');
  const component = world && world.components && world.components['cave-world'];
  if (component && component.setNight) component.setNight(nightOn);
}

function touchFlightUi() {
  return window.matchMedia('(hover: none), (pointer: coarse)').matches;
}

function showTouchActionButtons() {
  return !scene.is('vr-mode') && !cloneView && touchFlightUi();
}

function updateControls() {
  const auto = desktopAutoMode();
  const showActions = showTouchActionButtons();
  thrustButton.hidden = !showActions;
  thrustButton.classList.toggle('active', thrust);
  thrustButton.setAttribute('aria-pressed', String(thrust));
  thrustButton.querySelector('span').textContent = auto
    ? (thrust ? 'THRUST ON' : 'THRUST OFF')
    : (thrust ? 'THRUST' : 'HOLD TO THRUST');
  const hint = thrustButton.querySelector('kbd');
  if (hint) hint.textContent = auto ? 'W' : 'W / ↑';
  refreshJumpButton();
  paintDesktopMenu();
}

function canReleaseHarpoon() {
  return !cloneView && !scene.is('vr-mode') && harpoonState.active;
}

function jumpReady() {
  if (canReleaseHarpoon()) return true;
  return GlideFlightControls.canJump({
    vr: scene.is('vr-mode'),
    gravityOn,
    grounded,
    harpoonActive: harpoonState.active
  });
}

function refreshJumpButton() {
  if (!jumpButton) return;
  const inVr = scene.is('vr-mode');
  const ready = jumpReady();
  const releasing = canReleaseHarpoon();
  jumpButton.hidden = !showTouchActionButtons();
  jumpButton.disabled = inVr || (!releasing && !gravityOn);
  jumpButton.title = releasing ? 'Release harpoon' : (ready ? 'Jump' : (gravityOn ? 'Jump when grounded' : 'Jump needs gravity'));
  jumpButton.textContent = releasing ? 'RELEASE' : 'JUMP';
}

function releaseHarpoonWithMomentum() {
  if (!canReleaseHarpoon()) return false;
  const released = window.GlideHarpoonSwing
    ? GlideHarpoonSwing.releaseMomentum({ vx: harpoonState.vx, vy: harpoonState.vy, vz: harpoonState.vz })
    : { x: harpoonState.vx, y: harpoonState.vy, z: harpoonState.vz };
  detachHarpoon();
  applyHarpoonReleaseMomentum(released);
  grounded = false;
  document.body.classList.add('in-flight');
  showVrNotice('HARPOON RELEASED');
  refreshJumpButton();
  return true;
}

function applyHarpoonReleaseMomentum(released) {
  releaseMomentum.x = released.x;
  releaseMomentum.z = released.z;
  if (gravityOn) {
    releaseMomentum.y = 0;
    verticalVelocity = released.y;
  } else {
    releaseMomentum.y = released.y;
    verticalVelocity = 0;
  }
  speed = gravityOn ? 0 : Math.hypot(released.x, released.y, released.z);
}

function releaseHarpoonOnCollision(loop, seconds) {
  if (!harpoonState.active) return false;
  const dt = Math.max(0.016, seconds || 0.016);
  const previous = loop && loop.previousPosition ? loop.previousPosition : rig.object3D.position;
  const released = window.GlideHarpoonSwing
    ? GlideHarpoonSwing.releaseMomentum({
      vx: (rig.object3D.position.x - previous.x) / dt,
      vy: (rig.object3D.position.y - previous.y) / dt,
      vz: (rig.object3D.position.z - previous.z) / dt
    })
    : { x: harpoonState.vx, y: harpoonState.vy, z: harpoonState.vz };
  detachHarpoon();
  applyHarpoonReleaseMomentum(released);
  grounded = false;
  document.body.classList.add('in-flight');
  showVrNotice('HARPOON RELEASED');
  playVrSound('harpoonArrive');
  refreshJumpButton();
  return true;
}

function applyQueuedJump(now) {
  if (!GlideFlightControls.jumpBuffered(jumpQueuedUntil, now)) return false;
  const result = GlideFlightControls.applyJump({
    vr: scene.is('vr-mode'),
    gravityOn,
    grounded: grounded || walkGrounded,
    harpoonActive: harpoonState.active,
    verticalVelocity,
    jumpSpeed: vrConfig.jumpSpeed
  });
  if (!result.jumped) return false;
  jumpQueuedUntil = 0;
  justJumped = true;
  verticalVelocity = result.verticalVelocity;
  grounded = result.grounded;
  walkGrounded = false;
  document.body.classList.add('in-flight');
  refreshJumpButton();
  return true;
}

function tryJump() {
  if (cloneView) return false;
  if (canReleaseHarpoon()) return releaseHarpoonWithMomentum();
  if (scene.is('vr-mode') || !gravityOn || harpoonState.active) return false;
  jumpQueuedUntil = GlideFlightControls.queueJump(performance.now());
  return applyQueuedJump(performance.now());
}

function refreshGrounded(loop, pyramid) {
  const wasGrounded = grounded;
  if (!gravityOn || harpoonState.active || scene.is('vr-mode') || verticalVelocity > 0.2) {
    grounded = false;
  } else if (walkGrounded) {
    grounded = true;
  } else {
    scene.camera.getWorldPosition(loop.headPosition);
    const start = { x: loop.headPosition.x, y: loop.headPosition.y, z: loop.headPosition.z };
    const probeDrop = GlideFlightControls.GROUND_PROBE;
    let endY = start.y - probeDrop;
    const ignoreTerrain = pyramid && GlidePyramidSpace.ignoresTerrain(start);
    if (!ignoreTerrain) {
      const motion = GlideCollision.move(start, { x: 0, y: -probeDrop, z: 0 }, loop.sampleWorld, loop.collisionOptions);
      endY = motion.position.y;
    }
    if (pyramid) {
      const constrained = GlidePyramidSpace.constrain(
        { x: start.x, y: endY, z: start.z },
        { from: rig.object3D.position }
      );
      endY = constrained.position.y;
    }
    grounded = GlideFlightControls.groundedAfterProbe(start.y, endY, probeDrop, GlideFlightControls.GROUND_SLACK);
  }
  if (grounded !== wasGrounded) refreshJumpButton();
}

function setManualThrust(on) {
  if (desktopAutoMode() || (cloneView && on)) return;
  thrust = Boolean(on);
  if (thrust) document.body.classList.add('in-flight');
  updateControls();
}

function toggleAutoThrust() {
  if (cloneView) return;
  thrust = !thrust;
  rollController.setAuto(thrust);
  if (thrust) document.body.classList.add('in-flight');
  playVrSound(thrust ? 'thrustOn' : 'thrustOff');
  notify(thrust ? 'AUTO THRUST ON' : 'AUTO THRUST OFF');
  updateControls();
}

function action(name) {
  if (cloneView) return;
  if (name === 'reset') {
    rig.object3D.position.set(0, 75, 120);
    speed = 0;
    verticalVelocity = 0;
    grounded = false;
    walkGrounded = false;
    jumpQueuedUntil = 0;
    justJumped = false;
    thrust = false;
    reverse = false;
    strafe = 0;
    detachHarpoon();
    clearReleaseMomentum();
    rollController.reset();
    closeDesktopMenu();
    document.body.classList.remove('in-flight');
    notify('FLIGHT RESET');
  }
  if (name === 'pyramid') {
    if (!pyramidSeed) { notify('SET SEED 123 TO FIND THE PYRAMID'); return; }
    if (!pyramidRaised) { notify('FLY THROUGH THE TUNNEL GATE'); return; }
    warpTo('exterior');
  }
  updateControls();
}

thrustButton.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (desktopAutoMode()) toggleAutoThrust();
  else setManualThrust(true);
});
thrustButton.addEventListener('pointerup', () => { if (!desktopAutoMode()) setManualThrust(false); });
thrustButton.addEventListener('pointerleave', () => { if (!desktopAutoMode()) setManualThrust(false); });
document.querySelector('#reset-button').addEventListener('click', () => action('reset'));
jumpButton?.addEventListener('pointerdown', (event) => {
  event.preventDefault();
  tryJump();
});
document.querySelector('#desktop-menu-open')?.addEventListener('click', () => toggleDesktopMenu());
document.querySelector('#desktop-menu')?.addEventListener('click', (event) => {
  if (event.target === event.currentTarget) closeDesktopMenu();
  const button = event.target.closest('button[data-action]');
  if (button) vrMenuAction(button.dataset.action);
});
document.addEventListener('keydown', (event) => {
  if (event.repeat || dialog.open || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
  if (event.code === 'Escape' && desktopMenuOpen()) { closeDesktopMenu(); return; }
  if (cloneView) {
    if (event.code === 'Escape') window.glideMap?.release();
    return;
  }
  if (event.code === 'Space') {
    event.preventDefault();
    fireHarpoon();
    return;
  }
  if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
    event.preventDefault();
    tryJump();
    return;
  }
  if (event.code === 'KeyW' || event.code === 'ArrowUp') {
    event.preventDefault();
    if (desktopAutoMode()) toggleAutoThrust();
    else setManualThrust(true);
  }
  if (event.code === 'KeyS' || event.code === 'ArrowDown') { reverse = true; }
  if (event.code === 'KeyA' || event.code === 'ArrowLeft') { strafe = -1; }
  if (event.code === 'KeyD' || event.code === 'ArrowRight') { strafe = 1; }
  if (event.code === 'KeyR') action('reset');
  if (event.code === 'KeyP') action('pyramid');
  if (event.code === 'KeyF') firePyramidRay();
  const warps = { Digit1: 'exterior', Digit2: 'nave', Digit3: 'sieve', Digit4: 'maat', Digit5: 'conjunction', Digit6: 'crossing', Digit7: 'chimney' };
  const biomeKeys = { Digit0: 0, Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4, Digit5: 5, Digit6: 6, Digit7: 7, Digit8: 8, Digit9: 9, Numpad0: 0, Numpad1: 1, Numpad2: 2, Numpad3: 3, Numpad4: 4, Numpad5: 5, Numpad6: 6, Numpad7: 7, Numpad8: 8, Numpad9: 9 };
  if (pyramidSeed && warps[event.code]) warpTo(warps[event.code]);
  else if (biomeKeys[event.code] !== undefined) previewBiome(biomeKeys[event.code]);
});
document.addEventListener('keyup', (event) => {
  if ((event.code === 'KeyW' || event.code === 'ArrowUp') && !desktopAutoMode()) setManualThrust(false);
  if (event.code === 'KeyS' || event.code === 'ArrowDown') reverse = false;
  if ((event.code === 'KeyA' || event.code === 'ArrowLeft') && strafe < 0) strafe = 0;
  if ((event.code === 'KeyD' || event.code === 'ArrowRight') && strafe > 0) strafe = 0;
});
function releaseMouseLook() {
  if (document.pointerLockElement) document.exitPointerLock();
}

let viewPointer = null;
const viewTouches = new Set();

function trackViewPointer(event) {
  if (!viewPointer || event.pointerId !== viewPointer.id) return;
  viewPointer.moved = Math.max(viewPointer.moved, Math.hypot(event.clientX - viewPointer.x, event.clientY - viewPointer.y));
}

function releaseViewPointer(event) {
  viewTouches.delete(event.pointerId);
  if (!viewPointer || event.pointerId !== viewPointer.id) return null;
  trackViewPointer(event);
  const pointer = viewPointer;
  viewPointer = null;
  return pointer;
}

function tapView() {
  if (cloneView || dialog.open || desktopMenuOpen()) return;
  const map = document.querySelector('#minimap-screen');
  if (map && !map.hidden) return;
  const world = document.querySelector('#world').components['cave-world'];
  if (world && !world.ready) return;
  const pyramid = window.GlidePyramid;
  if (pyramid && (pyramid.transitioning() || pyramid.hoverPrompt())) {
    firePyramidRay();
    return;
  }
  fireHarpoon();
}

scene.addEventListener('pointerdown', (event) => {
  const mouse = event.pointerType === 'mouse';
  if (!mouse) {
    if (event.isPrimary) viewTouches.clear();
    viewTouches.add(event.pointerId);
    if (viewTouches.size > 1) {
      viewPointer = null;
      return;
    }
  }
  viewPointer = {
    id: event.pointerId,
    mouse,
    x: event.clientX,
    y: event.clientY,
    moved: 0,
    at: event.timeStamp,
    primary: !mouse || event.button === 0,
    onCanvas: !scene.canvas || event.target === scene.canvas,
    captureLook: mouse && !document.pointerLockElement
  };
});
scene.addEventListener('pointermove', trackViewPointer);
scene.addEventListener('pointercancel', releaseViewPointer);
scene.addEventListener('pointerup', (event) => {
  const pointer = releaseViewPointer(event);
  if (!pointer || pointer.captureLook) return;
  if (scene.is('vr-mode')) {
    if (!window.GlidePyramidAim || GlidePyramidAim.clickAllowed(event.clientX - pointer.x, event.clientY - pointer.y)) firePyramidRay();
    return;
  }
  if (!pointer.primary || !pointer.onCanvas) return;
  if (pointer.mouse) {
    if (document.pointerLockElement) tapView();
    return;
  }
  if (GlideFlightControls.isTap(pointer.moved, event.timeStamp - pointer.at)) tapView();
});
['#left-hand', '#right-hand'].forEach((selector) => {
  const hand = document.querySelector(selector);
  if (hand) hand.addEventListener('triggerdown', () => firePyramidRay());
});

const WARP_PACK = {
  exterior: 'exterior',
  nave: 'nave',
  sieve: 'sieve',
  maat: 'maat',
  conjunction: 'conjunction',
  crossing: 'crossing',
  chimney: 'chimney',
  aqueduct: 'aqueduct'
};
let pendingWarp = null;
let warpFlushing = false;
let pyramidBoot = null;

// Start the pyramid after the landscape is ready, without holding up flight.
function ensurePyramid() {
  if (pyramidBoot) return pyramidBoot;
  const component = document.querySelector('#pyramid').components['pyramid-world'];
  if (!component) return null;
  const pyramid = component.spawn();
  pyramidBoot = pyramid.ready.then(() => pyramid).catch(() => {
    notify('PYRAMID UNAVAILABLE');
    return null;
  });
  return pyramidBoot;
}

function worldIsReady() {
  const world = document.querySelector('#world').components['cave-world'];
  return Boolean(world && world.ready);
}

function applyWarp(name) {
  if (cloneView) endCloneViewNow();
  const warp = (GlidePyramidConfig.WARPS[name] || GlidePyramidConfig.WARPS.exterior);
  arriveAt(warp);
  document.body.classList.add('in-flight');
  notify(`WARP ${name.toUpperCase()}`);
}

function flushPendingWarp() {
  if (!pendingWarp || warpFlushing || !worldIsReady()) return;
  const name = pendingWarp;
  const boot = ensurePyramid();
  if (!boot) return;
  warpFlushing = true;
  boot.then((pyramid) => {
    if (!pyramid) {
      warpFlushing = false;
      pendingWarp = null;
      return null;
    }
    return pyramid.load(WARP_PACK[name] || 'exterior').then(() => pyramid);
  }).then((pyramid) => {
    warpFlushing = false;
    if (!pyramid) return;
    if (pendingWarp !== name) {
      flushPendingWarp();
      return;
    }
    pendingWarp = null;
    applyWarp(name);
  }).catch(() => {
    warpFlushing = false;
    notify('PYRAMID UNAVAILABLE');
  });
}

function lookAlong(position, look) {
  const cameraEl = document.querySelector('#camera');
  const dx = look.x - position.x;
  const dy = look.y - position.y;
  const dz = look.z - position.z;
  const pitch = Math.atan2(dy, Math.hypot(dx, dz));
  const yaw = Math.atan2(-dx, -dz);
  cameraEl.object3D.rotation.set(pitch, yaw, 0);
  const controls = cameraEl.components['look-controls'];
  if (controls && controls.yawObject && controls.pitchObject) {
    controls.yawObject.rotation.y = yaw;
    controls.pitchObject.rotation.x = pitch;
  }
}

function arriveAt(arrive) {
  rig.object3D.position.set(arrive.position.x, arrive.position.y, arrive.position.z);
  lookAlong(arrive.position, arrive.look);
  speed = 0;
  thrust = false;
  rollController.reset();
}

function setPortalFade(amount) {
  const fade = document.querySelector('#portal-fade');
  if (fade) fade.style.opacity = String(amount || 0);
}

function previewBiome(index) {
  const field = window.GlideCaveField;
  const biomes = window.GlideBiomes;
  if (!field || !biomes) return;
  const next = field.config.biomePreview === index ? -1 : index;
  field.applyConfig({ biomePreview: next });
  const world = document.querySelector('#world')?.components['cave-world'];
  if (world && world.refreshTerrain) world.refreshTerrain();
  const biome = biomes.byIndex(index);
  notify(next < 0 ? 'BIOMES RESTORED' : `${index}  ${biome.name.toUpperCase()}`);
}

function warpTo(name) {
  if (!pyramidSeed) { notify('SET SEED 123 TO FIND THE PYRAMID'); return; }
  if (!pyramidRaised && !new URLSearchParams(location.search).get('warp')) { notify('FLY THROUGH THE TUNNEL GATE'); return; }
  if (!pyramidRaised) raisePyramid();
  pendingWarp = name;
  flushPendingWarp();
}

function placeTunnelGate() {
  if (!pyramidSeed || document.querySelector('#tunnel-gate')) return;
  const gate = document.createElement('a-entity');
  gate.id = 'tunnel-gate';
  gate.setAttribute('position', `${TUNNEL_GATE.x} ${TUNNEL_GATE.y} ${TUNNEL_GATE.z}`);
  gate.innerHTML = '<a-torus radius="8" radius-tubular="0.45" color="#d7f45b" material="shader: flat"></a-torus><a-ring radius-inner="6.4" radius-outer="7.6" color="#9ad7ff" material="shader: flat; transparent: true; opacity: 0.55; side: double"></a-ring>';
  scene.appendChild(gate);
}

function raisePyramid() {
  if (!pyramidSeed || pyramidRaised) return;
  pyramidRaised = true;
  const gate = document.querySelector('#tunnel-gate');
  if (gate) gate.setAttribute('visible', false);
  ensurePyramid();
  notify('THE PYRAMID RISES');
}

function crossTunnelGate(previous, current) {
  if (!pyramidSeed || pyramidRaised) return;
  const crossed = (previous.z - TUNNEL_GATE.z) * (current.z - TUNNEL_GATE.z) <= 0;
  if (!crossed) return;
  const dx = current.x - TUNNEL_GATE.x;
  const dy = current.y - TUNNEL_GATE.y;
  if (dx * dx + dy * dy <= TUNNEL_GATE.radius * TUNNEL_GATE.radius) raisePyramid();
}

window.glideWarp = warpTo;

const PYRAMID_NOTICES = {
  'prime-advance': 'THE GATE OPENS',
  'composite-slide': 'THE GATE FALLS AWAY',
  'sieve-tap': 'THE LIGHT SHIFTS',
  'sieve-open': 'THE COLONNADE OPENS',
  'maat-tag': 'THE SCALE STIRS',
  'maat-balanced': 'THE SCALE IS STILL',
  'conjunction-miss': 'THE STAR IS DARK',
  'conjunction-lock': 'THE STAR LOCKS',
  'chimney-sweep': 'THE NODE FALLS SILENT',
  'chimney-launch': 'THE CHIMNEY OPENS',
  'portal-enter': 'THE PORTAL TAKES YOU',
  'portal-closed': 'THE WAY IS CLOSED',
  'nave-focus': 'THE NAVE ANSWERS'
};

function firePyramidRay() {
  if (cloneView) return;
  const pyramid = window.GlidePyramid;
  if (!pyramid || pyramid.transitioning()) return;
  const eventName = pyramid.activateHover();
  if (eventName) notify(PYRAMID_NOTICES[eventName] || eventName.replace(/-/g, ' ').toUpperCase());
}

function paintAimHud(pyramid) {
  const hint = document.querySelector('#aim-hint');
  const crosshair = document.querySelector('.crosshair');
  if (!pyramid) {
    if (hint) hint.textContent = '';
    return;
  }
  const prompt = pyramid.hoverPrompt();
  if (hint && hint.textContent !== prompt) hint.textContent = prompt;
  if (crosshair) crosshair.classList.toggle('aimed', Boolean(prompt));
  if (gaze && scene.is('vr-mode')) {
    const ring = gaze.getAttribute('geometry') || {};
    const outer = 0.009 + (pyramid._dwell || 0) * 0.006;
    if (ring.radiusOuter !== outer) gaze.setAttribute('geometry', 'radiusOuter', outer);
  }
}
document.querySelector('#settings-button').addEventListener('click', () => {
  releaseMouseLook();
  dialog.showModal();
});
document.querySelector('#vr-button').addEventListener('click', async () => {
  if (window.GlideVrAudio) GlideVrAudio.unlock();
  // Ask for the microphone on this tap. A prompt after VR starts can drop the headset session.
  if (vrConfig.defaultVoiceVr !== false) setVoiceEnabled(true, false);
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      await DeviceOrientationEvent.requestPermission();
    }
    if (cloneView) endCloneViewNow();
    await scene.enterVR();
  } catch (error) {
    if (!scene.is('vr-mode')) setVoiceEnabled(Boolean(vrConfig.defaultVoice), false);
    notify('VR UNAVAILABLE ON THIS DEVICE');
  }
});
scene.addEventListener('enter-vr', () => {
  if (cloneView) endCloneViewNow();
  document.body.classList.add('in-vr');
  if (window.GlideVrAudio) GlideVrAudio.unlock();
  rollController.reset();
  detachHarpoon();
  clearReleaseMomentum();
  voiceThrustOn = false;
  if (gaze) gaze.setAttribute('visible', true);
  if (vrThrustNotice) vrThrustNotice.setAttribute('visible', false);
  closeVrMenu();
  closeDesktopMenu();
  releaseMouseLook();
  setVoiceEnabled(vrConfig.defaultVoiceVr !== false, true);
  updateControls();
});
scene.addEventListener('exit-vr', () => {
  if (cloneView) endCloneViewNow();
  document.body.classList.remove('in-vr');
  rollController.reset();
  detachHarpoon();
  clearReleaseMomentum();
  voiceThrustOn = false;
  if (gaze) gaze.setAttribute('visible', false);
  if (vrThrustNotice) vrThrustNotice.setAttribute('visible', false);
  closeVrMenu();
  if (vrDwellHud) vrDwellHud.setAttribute('visible', false);
  setVoiceEnabled(Boolean(vrConfig.defaultVoice), false);
  updateControls();
});

function removePilots() {
  pendingPilots.clear();
  remotePilots.forEach((pilot) => pilot.remove());
  remotePilots.clear();
}

const FALCON_STACK = {
  src: 'assets/falcon-slices.png',
  size: 96,
  slices: 32,
  worldSize: 3.6
};
let falconTextures = null;
const falconStackReady = loadFalconStack();

function loadFalconStack() {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      if (image.width !== FALCON_STACK.size * FALCON_STACK.slices || image.height !== FALCON_STACK.size) {
        reject(new Error('Falcon slice strip has unexpected dimensions'));
        return;
      }
      falconTextures = [];
      for (let i = 0; i < FALCON_STACK.slices; i += 1) {
        const canvas = document.createElement('canvas');
        canvas.width = FALCON_STACK.size;
        canvas.height = FALCON_STACK.size;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        // Strip art points the nose down; flip V so the nose maps to A-Frame -Z
        // after each slice is laid flat, with the cockpit remaining starboard.
        ctx.translate(0, FALCON_STACK.size);
        ctx.scale(1, -1);
        ctx.drawImage(image, i * FALCON_STACK.size, 0, FALCON_STACK.size, FALCON_STACK.size, 0, 0, FALCON_STACK.size, FALCON_STACK.size);
        const texture = new THREE.CanvasTexture(canvas);
        texture.magFilter = THREE.NearestFilter;
        texture.minFilter = THREE.NearestFilter;
        texture.generateMipmaps = false;
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.needsUpdate = true;
        falconTextures.push(texture);
      }
      resolve(falconTextures);
    };
    image.onerror = () => reject(new Error('Unable to load Falcon slice strip'));
    image.src = FALCON_STACK.src;
  });
}

function applyFalconSliceMaterial(plane, texture) {
  const apply = () => {
    const mesh = plane.getObject3D('mesh');
    if (!mesh) return;
    mesh.material.map = texture;
    mesh.material.transparent = true;
    mesh.material.alphaTest = 0.12;
    mesh.material.side = THREE.DoubleSide;
    mesh.material.fog = false;
    mesh.material.depthWrite = true;
    mesh.material.needsUpdate = true;
  };
  if (plane.hasLoaded) apply();
  else plane.addEventListener('loaded', apply, { once: true });
}

function createFalconAvatar() {
  const falcon = document.createElement('a-entity');
  const spacing = (FALCON_STACK.worldSize / FALCON_STACK.size) * 0.68;
  const mid = (FALCON_STACK.slices - 1) / 2;
  (falconTextures || []).forEach((texture, i) => {
    const plane = document.createElement('a-plane');
    plane.setAttribute('width', FALCON_STACK.worldSize);
    plane.setAttribute('height', FALCON_STACK.worldSize);
    plane.setAttribute('rotation', '-90 0 0');
    plane.setAttribute('position', `0 ${(i - mid) * spacing} 0`);
    plane.setAttribute('material', 'transparent: true; alphaTest: 0.12; side: double');
    applyFalconSliceMaterial(plane, texture);
    falcon.appendChild(plane);

    // A second copy halfway to the next slice closes edge-on gaps without
    // flattening the stacked hull.
    if (i < FALCON_STACK.slices - 1) {
      const filler = document.createElement('a-plane');
      filler.setAttribute('width', FALCON_STACK.worldSize);
      filler.setAttribute('height', FALCON_STACK.worldSize);
      filler.setAttribute('rotation', '-90 0 0');
      filler.setAttribute('position', `0 ${(i - mid) * spacing + spacing * 0.5} 0`);
      filler.setAttribute('material', 'transparent: true; alphaTest: 0.12; side: double');
      applyFalconSliceMaterial(filler, texture);
      falcon.appendChild(filler);
    }
  });

  falcon.setAttribute('scale', '0.9 0.9 0.9');
  return falcon;
}

const pendingPilots = new Map();

function showPilotCount() {
  status.textContent = remotePilots.size ? `${remotePilots.size + 1} PILOTS` : 'SKY CONNECTED';
}

function updatePilot(id, state) {
  if (!falconTextures) {
    const waiting = pendingPilots.has(id);
    pendingPilots.set(id, state);
    if (waiting) return;
    falconStackReady.then(() => {
      if (!pendingPilots.has(id)) return;
      const latest = pendingPilots.get(id);
      pendingPilots.delete(id);
      updatePilot(id, latest);
    }).catch(() => notify('FALCON SPRITES UNAVAILABLE'));
    return;
  }
  let pilot = remotePilots.get(id);
  if (!pilot) {
    pilot = createFalconAvatar();
    pilots.appendChild(pilot);
    remotePilots.set(id, pilot);
    showPilotCount();
  }
  const now = performance.now();
  if (pilot.glidePoseAt) {
    const dt = Math.max(0.05, (now - pilot.glidePoseAt) / 1000);
    pilot.glideVelocity = {
      x: (state.position.x - pilot.object3D.position.x) / dt,
      y: (state.position.y - pilot.object3D.position.y) / dt,
      z: (state.position.z - pilot.object3D.position.z) / dt
    };
  } else {
    pilot.glideVelocity = { x: 0, y: 0, z: 0 };
    const self = playerPosition();
    const spawnDist = Math.hypot(
      state.position.x - self.x,
      state.position.y - self.y,
      state.position.z - self.z
    );
    const radius = (window.GlidePlayerCollision && GlidePlayerCollision.DEFAULTS.radius) || 2.35;
    pilot.glideSeenApart = spawnDist > radius * 2;
    pilot.glideOverlapping = spawnDist < radius * 2;
  }
  pilot.glidePoseAt = now;
  pilot.setAttribute('position', state.position);
  pilot.setAttribute('rotation', state.rotation);
  pilot.glideName = state.name || pilot.glideName || 'Pilot';
}

function removePilot(id) {
  pendingPilots.delete(id);
  remotePilots.get(id)?.remove();
  remotePilots.delete(id);
  showPilotCount();
}

function online() {
  statusDot.classList.add('online');
  showPilotCount();
}

function offline() {
  status.textContent = 'OFFLINE';
  statusDot.classList.remove('online');
  removePilots();
}

function validServer(url) {
  try {
    const { protocol } = new URL(url);
    return protocol === 'https:' || (protocol === 'http:' && location.protocol !== 'https:');
  } catch { return false; }
}

function broadcastPose(rotation) {
  const { x, y, z } = playerPosition();
  if (cloneView) rotation = cloneView.frozen.pose;
  const { radToDeg } = THREE.MathUtils;
  relay.move({
    position: { x, y, z },
    rotation: { x: radToDeg(rotation.x), y: radToDeg(rotation.y), z: radToDeg(rotation.z) },
    name: localName
  });
}

function setLocalName(raw) {
  const name = GlideMultiplayer.cleanName(raw);
  if (!name) return false;
  localName = name;
  localStorage.setItem('glide-name', name);
  if (relay) broadcastPose(camera.object3D.rotation);
  return true;
}

function connect(server) {
  relay?.disconnect();
  relay = null;
  removePilots();
  statusDot.classList.remove('online');
  if (!server) { status.textContent = 'SOLO FLIGHT'; return; }
  status.textContent = 'CONNECTING';
  if (server === 'public') {
    if (!window.WebSocket) { offline(); return; }
    relay = GlideMultiplayer.joinPublicSky(worldSeed, { online, offline, move: updatePilot, leave: removePilot, knock: receiveKnock });
    if (scene.hasLoaded) broadcastPose(camera.object3D.rotation);
    return;
  }
  if (!validServer(server) || !window.io) { offline(); return; }
  const socket = io(server, { reconnection: true });
  socket.on('connect', online);
  socket.on('disconnect', offline);
  socket.on('connect_error', offline);
  socket.on('players', (players) => Object.entries(players).forEach(([id, state]) => updatePilot(id, state)));
  socket.on('player-moved', ({ id, ...state }) => updatePilot(id, state));
  socket.on('player-left', removePilot);
  socket.on('knock', ({ id, ...state }) => receiveKnock(id, state));
  relay = {
    move(pose) { if (socket.connected) socket.emit('move', pose); },
    knock(id, payload) { if (socket.connected) socket.emit('knock', { to: id, ...payload }); },
    disconnect() { socket.removeAllListeners(); socket.disconnect(); }
  };
}

function showServerInput() {
  const custom = serverMode.value === 'custom';
  document.querySelector('#custom-server').hidden = !custom;
  serverInput.disabled = !custom;
}

serverMode.value = configuredServer && configuredServer !== 'public' ? 'custom' : configuredServer;
if (serverMode.value === 'custom') serverInput.value = configuredServer;
serverMode.addEventListener('change', showServerInput);
showServerInput();
connect(configuredServer);
// Publish the spawn before terrain streaming finishes, even when a newly opened
// tab is backgrounded and its animation frames are suspended.
if (!scene.hasLoaded) scene.addEventListener('loaded', () => {
  if (relay) broadcastPose(camera.object3D.rotation);
}, { once: true });
document.querySelector('#server-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const server = serverMode.value === 'custom' ? serverInput.value.trim() : serverMode.value;
  if (serverMode.value === 'custom' && !validServer(server)) {
    serverInput.setCustomValidity('Enter an HTTPS server URL, or use HTTP when the client is served over HTTP.');
    serverInput.reportValidity();
    return;
  }
  localStorage.setItem('glide-server', server);
  const url = new URL(location.href);
  url.searchParams.delete('server');
  history.replaceState(null, '', url);
  connect(server);
  dialog.close();
});
serverInput.addEventListener('input', () => serverInput.setCustomValidity(''));

const cloneForward = new THREE.Vector3();
let cloneFx = null;

function ensureCloneFx() {
  if (cloneFx) return cloneFx;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAmount: { value: 0 },
      uProgress: { value: 0 }
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform float uAmount;
      uniform float uProgress;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float r = acos(clamp(-d.z, -1.0, 1.0));
        float a = atan(d.y, d.x);
        float wobble = 0.09 * sin(a * 6.0 + uTime * 11.0) + 0.05 * sin(a * 11.0 - uTime * 8.0);
        float rr = r + wobble * uAmount;
        float ring = 0.5 + 0.5 * sin(rr * 16.0 - uTime * 22.0);
        float rays = 0.5 + 0.5 * sin(a * 14.0 + uTime * 5.0 + sin(rr * 6.0));
        float wave = smoothstep(0.0, 1.0, uProgress * 1.8 - r * 0.45);
        vec3 green = vec3(0.22, 1.0, 0.08);
        vec3 cyan = vec3(0.1, 0.85, 1.0);
        vec3 magenta = vec3(1.0, 0.2, 0.85);
        vec3 gold = vec3(1.0, 0.82, 0.25);
        float hue = fract(rr * 0.8 + a * 0.16 + uTime * 0.9);
        vec3 col = mix(green, cyan, smoothstep(0.0, 0.33, hue));
        col = mix(col, magenta, smoothstep(0.33, 0.66, hue));
        col = mix(col, gold, smoothstep(0.66, 1.0, hue));
        col *= 0.55 + 0.45 * ring + 0.3 * rays;
        float core = exp(-r * 2.2) * uAmount;
        float alpha = uAmount * (0.45 + 0.4 * ring * wave + 0.25 * core);
        gl_FragColor = vec4(col + core * 0.6, clamp(alpha, 0.0, 0.92));
      }`,
    side: THREE.BackSide,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fog: false
  });
  cloneFx = new THREE.Mesh(new THREE.SphereGeometry(0.4, 24, 16), material);
  cloneFx.renderOrder = 999;
  cloneFx.frustumCulled = false;
  cloneFx.visible = false;
  camera.object3D.add(cloneFx);
  return cloneFx;
}

function paintCloneFx(fx, time) {
  const mesh = ensureCloneFx();
  const amount = fx ? fx.amount : 0;
  mesh.visible = amount > 0.001;
  if (mesh.visible) {
    mesh.material.uniforms.uTime.value = time / 1000;
    mesh.material.uniforms.uAmount.value = amount;
    mesh.material.uniforms.uProgress.value = fx.t;
  }
  const canvasEl = scene.canvas;
  if (!canvasEl) return;
  if (mesh.visible && !scene.is('vr-mode')) {
    const w = fx.wobble;
    canvasEl.style.transform = `scale(${1 + 0.08 * amount}) skew(${w * 2.4}deg, ${-w * 1.4}deg) rotate(${w * 1.2}deg)`;
    canvasEl.style.filter = `hue-rotate(${Math.round(fx.t * 220 * amount)}deg) saturate(${1 + amount * 1.6})`;
  } else if (canvasEl.style.transform || canvasEl.style.filter) {
    canvasEl.style.transform = '';
    canvasEl.style.filter = '';
  }
}

function targetViewAngles(target) {
  if (target.kind === 'boid') {
    const speedSq = target.velocity.x * target.velocity.x + target.velocity.y * target.velocity.y + target.velocity.z * target.velocity.z;
    if (speedSq > 0.01) return GlideCloneView.viewAngles(target.velocity.x, target.velocity.y, target.velocity.z);
  }
  cloneForward.set(0, 0, -1).applyQuaternion(target.entity.object3D.quaternion);
  return GlideCloneView.viewAngles(cloneForward.x, cloneForward.y, cloneForward.z);
}

function headYaw() {
  cloneForward.set(0, 0, -1).applyQuaternion(camera.object3D.quaternion);
  return GlideCloneView.viewAngles(cloneForward.x, cloneForward.y, cloneForward.z).yaw;
}

function setCloneTargetVisible(target, visible) {
  if (!target) return;
  if (target.kind === 'boid') {
    target.hidden = !visible;
    return;
  }
  if (target.entity) target.entity.object3D.visible = visible;
}

function enterTargetView() {
  const view = cloneView;
  if (view.shown) setCloneTargetVisible(view.shown, true);
  view.shown = view.target;
  const angles = targetViewAngles(view.shown);
  view.position.copy(view.shown.position);
  view.yaw = angles.yaw;
  view.pitch = angles.pitch;
  view.headOffset = headYaw();
  rig.object3D.position.copy(view.position);
  setCloneTargetVisible(view.shown, false);
}

function restoreFrozenView() {
  const view = cloneView;
  const frozen = view.frozen;
  if (view.shown) setCloneTargetVisible(view.shown, true);
  view.shown = null;
  rig.object3D.position.copy(frozen.position);
  rig.object3D.quaternion.copy(frozen.rigQuaternion);
  if (!view.vr) {
    camera.object3D.quaternion.copy(frozen.cameraQuaternion);
    const look = camera.components['look-controls'];
    if (look && look.yawObject && look.pitchObject) {
      look.yawObject.rotation.y = frozen.yaw;
      look.pitchObject.rotation.x = frozen.pitch;
    }
  }
  rig.object3D.updateMatrixWorld(true);
}

function paintCloneHud() {
  const hud = document.querySelector('#clone-view-hud');
  if (!hud) return;
  const active = Boolean(cloneView && cloneView.phase !== 'exit');
  hud.hidden = !active;
  if (active) {
    const label = document.querySelector('#clone-view-name');
    if (label) label.textContent = `CLONE VIEW · ${cloneView.target.name.toUpperCase()}`;
  }
}

function startCloneView(target) {
  if (!target) return;
  if (cloneView) {
    if (cloneView.phase === 'exit') return;
    cloneView.target = target;
    cloneView.phase = 'enter';
    cloneView.elapsed = 0;
    cloneView.swapped = false;
  } else {
    const look = camera.components['look-controls'];
    const vr = scene.is('vr-mode');
    const worldQuat = scene.camera.getWorldQuaternion(new THREE.Quaternion());
    cloneView = {
      target,
      shown: null,
      vr,
      phase: 'enter',
      elapsed: 0,
      swapped: false,
      position: new THREE.Vector3(),
      yaw: 0,
      pitch: 0,
      headOffset: 0,
      frozen: {
        position: rig.object3D.position.clone(),
        rigQuaternion: rig.object3D.quaternion.clone(),
        cameraQuaternion: camera.object3D.quaternion.clone(),
        pose: new THREE.Euler().setFromQuaternion(worldQuat, 'YXZ'),
        yaw: look && look.yawObject ? look.yawObject.rotation.y : 0,
        pitch: look && look.pitchObject ? look.pitchObject.rotation.x : 0
      }
    };
    if (!vr) {
      releaseMouseLook();
      camera.setAttribute('look-controls', { enabled: false, touchEnabled: false });
    }
    if (!desktopAutoMode()) thrust = false;
    voiceThrustOn = false;
    reverse = false;
    strafe = 0;
    pendingKnocks.length = 0;
    wasHarpoonCharging = false;
    if (harpoonVisual) harpoonVisual.visible = false;
    document.body.classList.add('clone-view');
    const hint = document.querySelector('#aim-hint');
    if (hint) hint.textContent = '';
    document.querySelector('.crosshair')?.classList.remove('aimed', 'confirm');
  }
  playVrSound('cloneEnter');
  paintCloneHud();
  updateControls();
  paintVrMenuButtons();
  showVrNotice(scene.is('vr-mode')
    ? `CLONE VIEW: ${target.name.toUpperCase()} — RELEASE FROM THE MENU`
    : `CLONE VIEW: ${target.name.toUpperCase()} — ESC TO RETURN`);
}

function stopCloneView() {
  if (!cloneView || cloneView.phase === 'exit') return;
  cloneView.phase = 'exit';
  cloneView.elapsed = 0;
  cloneView.swapped = false;
  playVrSound('cloneExit');
  paintCloneHud();
  paintVrMenuButtons();
  paintDesktopMenu();
  showVrNotice('RETURNED TO YOUR POSITION');
}

function endCloneViewNow() {
  if (!cloneView) return;
  restoreFrozenView();
  const vr = cloneView.vr;
  cloneView = null;
  if (!vr) camera.setAttribute('look-controls', { enabled: true, touchEnabled: true });
  paintCloneFx(null, 0);
  paintCloneHud();
  document.body.classList.remove('clone-view');
  pendingKnocks.length = 0;
  speed = 0;
  verticalVelocity = 0;
  knockVelocity.x = 0;
  knockVelocity.y = 0;
  knockVelocity.z = 0;
  const loop = scene.components['flight-loop'];
  if (loop) loop.previousPosition.copy(rig.object3D.position);
  updateControls();
  paintVrMenuButtons();
}

function applyClonePose(seconds) {
  const view = cloneView;
  const target = view.shown;
  if (!target) return;
  const angles = targetViewAngles(target);
  const remote = target.kind === 'pilot';
  if (remote && view.position.distanceTo(target.position) < 40) {
    view.position.x = GlideCloneView.damp(view.position.x, target.position.x, 12, seconds);
    view.position.y = GlideCloneView.damp(view.position.y, target.position.y, 12, seconds);
    view.position.z = GlideCloneView.damp(view.position.z, target.position.z, 12, seconds);
  } else {
    view.position.copy(target.position);
  }
  const turn = remote ? 10 : 4;
  view.yaw = GlideCloneView.dampAngle(view.yaw, angles.yaw, turn, seconds);
  view.pitch = GlideCloneView.damp(view.pitch, angles.pitch, turn, seconds);
  rig.object3D.position.copy(view.position);
  if (view.vr) {
    // Head tracking stays live in VR; the rig turns with the flyer's heading
    // and holds still while the menu is open so gaze selection works.
    if (!isVrMenuOpen()) rig.object3D.rotation.set(0, view.yaw - view.headOffset, 0);
    else view.headOffset = view.yaw - rig.object3D.rotation.y;
  } else {
    camera.object3D.rotation.set(view.pitch, view.yaw, 0, 'YXZ');
  }
  setCloneTargetVisible(target, false);
  rig.object3D.updateMatrixWorld(true);
}

function tickCloneView(loop, time, delta, seconds) {
  const view = cloneView;
  if (view.phase !== 'exit' && view.target.kind === 'pilot' && !remotePilots.has(view.target.id)) stopCloneView();
  if (view.phase !== 'exit' && view.target.kind === 'boid' && !glideBoids.includes(view.target)) stopCloneView();
  if (view.phase !== 'view') {
    view.elapsed += Math.min(delta, 100);
    const fx = GlideCloneView.transition(view.elapsed);
    if (fx.swapped && !view.swapped) {
      view.swapped = true;
      if (view.phase === 'enter') enterTargetView();
      else restoreFrozenView();
    }
    paintCloneFx(fx, time);
    if (fx.done) {
      if (view.phase === 'exit') {
        endCloneViewNow();
        return;
      }
      view.phase = 'view';
      paintCloneFx(null, time);
    }
  }
  loop.previousPosition.copy(rig.object3D.position);
  applyClonePose(seconds);
  if (scene.is('vr-mode')) {
    rollController.update(camera.object3D.quaternion, Math.min(delta, 50), { skipLocomotion: true, harpoonEnabled: false });
    if (rollController.takeMenuToggle()) {
      scene.camera.getWorldQuaternion(loop.quaternion);
      toggleVrMenu(loop.quaternion);
    }
  }
  updateBumpBursts(seconds);
  updateVrMenu(delta);
  if (!cloneView) return;
  updateVrDwellHud(null);
  updateVrMap();
  scene.camera.getWorldQuaternion(loop.quaternion);
  loop.direction.set(0, 0, -1).applyQuaternion(loop.quaternion);
  const actualSpeed = rig.object3D.position.distanceTo(loop.previousPosition) / seconds;
  paintTelemetry(actualSpeed, loop.direction);
  remotePilots.forEach((pilot) => {
    pilot.object3D.visible = pilot.object3D.position.distanceToSquared(rig.object3D.position) > 4;
  });
  if (cloneView.shown) setCloneTargetVisible(cloneView.shown, false);
  if (relay && time - lastBroadcast > 100) {
    broadcastPose(cloneView.frozen.pose);
    lastBroadcast = time;
  }
}

function paintTelemetry(actualSpeed, direction) {
  const degrees = (Math.atan2(-direction.x, -direction.z) * 180 / Math.PI + 360) % 360;
  const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(degrees / 45) % 8];
  document.querySelector('#altitude').innerHTML = `${Math.round(rig.object3D.position.y)} <small>M</small>`;
  document.querySelector('#speed').innerHTML = `${String(Math.round(actualSpeed)).padStart(2, '0')} <small>M/S</small>`;
  document.querySelector('#heading').innerHTML = `${compass} <small>${String(Math.round(degrees) % 360).padStart(3, '0')}°</small>`;
}

document.querySelector('#clone-view-exit')?.addEventListener('click', () => stopCloneView());

AFRAME.registerComponent('flight-loop', {
  init() {
    this.direction = new THREE.Vector3();
    this.displacement = new THREE.Vector3();
    this.headPosition = new THREE.Vector3();
    this.previousPosition = new THREE.Vector3();
    this.rotation = new THREE.Euler();
    this.quaternion = new THREE.Quaternion();
    this.field = GlideCaveField.createField();
    this.sampleTerrain = this.field.sample.bind(this.field);
    this.rockColliders = [];
    this.sampleWorld = (x, y, z) => {
      const terrain = this.sampleTerrain(x, y, z);
      const rocks = GlideRockCollision.sample(this.rockColliders, x, y, z);
      return rocks > terrain ? rocks : terrain;
    };
    this.editRevision = -1;
    this.collisionOptions = { radius: GlideCaveField.config.collisionRadius };
    this.knockVelocity = knockVelocity;
  },
  refreshRockColliders(world) {
    this.rockColliders = GlideRockCollision.collect(world);
  },
  tick(time, delta) {
    if (!delta) return;
    const world = document.querySelector('#world').components['cave-world'];
    if (world && !world.ready) { speed = 0; return; }
    if (world && world.ready) {
      this.refreshRockColliders(world);
      placeTunnelGate();
      if (pyramidRaised) {
        ensurePyramid();
        flushPendingWarp();
      }
    }
    const seconds = Math.min(delta / 1000, 0.05);
    if (cloneView) {
      tickCloneView(this, time, delta, seconds);
      tickCompanionPresence(seconds, Boolean(world && world.ready), this.direction);
      return;
    }
    scene.camera.getWorldQuaternion(this.quaternion);
    this.direction.set(0, 0, -1).applyQuaternion(this.quaternion);
    const pyramid = window.GlidePyramid;
    const pyramidRoom = pyramid ? GlidePyramidSpace.roomAt(rig.object3D.position) : 'exterior';
    const insidePyramid = pyramidRoom !== 'plaza' && pyramidRoom !== 'exterior';
    const cruise = insidePyramid ? GlidePyramidConfig.PYRAMID.interiorSpeed : 28;
    let thrustLevel = 0;
    if (!scene.is('vr-mode')) {
      if (rollController.mode() === 'auto') thrustLevel = thrust ? (vrConfig.autoThrust || vrConfig.constantThrust || 0.5) : 0;
      else thrustLevel = thrust ? 1 : 0;
    }
    if (scene.is('vr-mode')) {
      rollController.update(this.quaternion, Math.min(delta, 50), { skipLocomotion: isVrMenuOpen() });
      if (rollController.takeMenuToggle()) toggleVrMenu(this.quaternion);
      const autoDelta = rollController.takeAutoChange();
      if (autoDelta === 1) { showVrToggleFeedback(true); playVrSound('thrustOn'); }
      else if (autoDelta === -1) { showVrToggleFeedback(false); playVrSound('thrustOff'); }
      wasHarpoonCharging = false;
      if (rollController.takeHarpoonFire()) fireHarpoon(world, this.sampleWorld);
      thrustLevel = rollController.thrustLevel();
      if (voiceThrustOn && rollController.mode() === 'manual' && !isVrMenuOpen()) {
        thrustLevel = Math.max(thrustLevel, vrConfig.manualMaxThrust || 1);
      }
      if (thrustLevel > 0) document.body.classList.add('in-flight');
    }

    let terrainChanged = false;
    if (world && world.editRevision !== this.editRevision) {
      this.field = GlideCaveField.createField();
      world.edits.forEach((edit) => this.field.addEdit(edit));
      this.sampleTerrain = this.field.sample.bind(this.field);
      this.editRevision = world.editRevision;
      terrainChanged = true;
    }

    applyPendingKnocks();

    if (harpoonState.active) {
      if (harpoonState.pilotId) {
        const locked = remotePilots.get(harpoonState.pilotId);
        if (!locked) detachHarpoon();
        else harpoonState.target.copy(locked.object3D.position);
      } else if (harpoonState.boid) {
        harpoonState.target.copy(harpoonState.boid.position);
      }
    }

    if (harpoonState.active) {
      scene.camera.getWorldPosition(this.headPosition);
      harpoonScratchD.subVectors(harpoonState.target, this.headPosition);
      const dist = harpoonScratchD.length();
      const arrivalRadius = vrConfig.harpoonArrivalRadius || 3.5;
      if (dist <= arrivalRadius) {
        detachHarpoon();
        speed = 0;
        clearReleaseMomentum();
        playVrSound('harpoonArrive');
        showVrNotice('HARPOON ARRIVED');
        this.displacement.set(0, 0, 0);
      } else if (window.GlideHarpoonSwing) {
        const swung = GlideHarpoonSwing.step({
          px: this.headPosition.x,
          py: this.headPosition.y,
          pz: this.headPosition.z,
          ax: harpoonState.target.x,
          ay: harpoonState.target.y,
          az: harpoonState.target.z,
          vx: harpoonState.vx,
          vy: harpoonState.vy,
          vz: harpoonState.vz,
          ropeLength: harpoonState.ropeLength,
          dt: seconds,
          // Keep a pendulum arc even when free-flight gravity is off.
          gravity: vrConfig.gravityAccel || 18,
          maxFall: vrConfig.maxFallSpeed || 36,
          reelSpeed: vrConfig.harpoonSpeed || 68,
          arrivalRadius,
          drag: vrConfig.harpoonSwingDrag ?? 0.28,
          maxSpeed: vrConfig.harpoonMaxSwingSpeed || 120
        });
        harpoonState.vx = swung.vx;
        harpoonState.vy = swung.vy;
        harpoonState.vz = swung.vz;
        harpoonState.ropeLength = swung.ropeLength;
        verticalVelocity = swung.vy;
        speed = Math.hypot(swung.vx, swung.vy, swung.vz);
        this.displacement.set(swung.dx, swung.dy, swung.dz);
      } else {
        const pullMax = vrConfig.harpoonSpeed || 68;
        const ease = dist < 14 ? Math.max(0.28, dist / 14) : 1;
        const pullSpeed = pullMax * ease;
        speed = pullSpeed;
        harpoonScratchD.divideScalar(dist);
        this.displacement.copy(harpoonScratchD).multiplyScalar(Math.min(dist - arrivalRadius * 0.5, pullSpeed * seconds));
      }
    } else if (gravityOn) {
      const walkSpeed = insidePyramid ? Math.min(vrConfig.gravityMoveSpeed || 16, cruise) : (vrConfig.gravityMoveSpeed || 16);
      const targetSpeed = reverse ? -walkSpeed * 0.5 : thrustLevel * walkSpeed;
      speed += (targetSpeed - speed) * Math.min(1, seconds * 4.5);
      if (Math.abs(targetSpeed) < 0.01 && Math.abs(speed) < 0.01) speed = 0;
      // Project gaze direction onto the horizontal plane so gravity mode feels like walking.
      const hx = this.direction.x;
      const hz = this.direction.z;
      const hLen = Math.hypot(hx, hz) || 1;
      this.displacement.set((hx / hLen) * speed * seconds, 0, (hz / hLen) * speed * seconds);
      if (strafe !== 0) {
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.quaternion);
        const rx = right.x, rz = right.z;
        const rLen = Math.hypot(rx, rz) || 1;
        this.displacement.x += (rx / rLen) * strafe * 10 * seconds;
        this.displacement.z += (rz / rLen) * strafe * 10 * seconds;
      }
      const accel = vrConfig.gravityAccel || 18;
      const maxFall = vrConfig.maxFallSpeed || 36;
      applyQueuedJump(performance.now());
      if (justJumped) {
        justJumped = false;
      } else if (!(walkGrounded && verticalVelocity <= 0.2)) {
        verticalVelocity = Math.max(-maxFall, verticalVelocity - accel * seconds);
      } else {
        verticalVelocity = 0;
      }
      this.displacement.y = verticalVelocity * seconds;
      if (releaseMomentumActive()) {
        this.displacement.x += releaseMomentum.x * seconds;
        this.displacement.z += releaseMomentum.z * seconds;
        const faded = window.GlideHarpoonSwing
          ? GlideHarpoonSwing.decayRelease(releaseMomentum, seconds, vrConfig.harpoonReleaseDamp || 4.5)
          : releaseMomentum;
        releaseMomentum.x = faded.x;
        releaseMomentum.z = faded.z;
      }
    } else {
      verticalVelocity = 0;
      const targetSpeed = reverse ? -cruise * 0.5 : thrustLevel * cruise;
      speed += (targetSpeed - speed) * Math.min(1, seconds * 0.45);
      if (Math.abs(targetSpeed) < 0.01 && Math.abs(speed) < 0.01) speed = 0;
      this.displacement.copy(this.direction).multiplyScalar(speed * seconds);
      if (strafe !== 0) {
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.quaternion);
        this.displacement.add(right.multiplyScalar(strafe * 12 * seconds));
      }
      if (releaseMomentumActive()) {
        this.displacement.x += releaseMomentum.x * seconds;
        this.displacement.y += releaseMomentum.y * seconds;
        this.displacement.z += releaseMomentum.z * seconds;
        const faded = window.GlideHarpoonSwing
          ? GlideHarpoonSwing.decayRelease(releaseMomentum, seconds, vrConfig.harpoonReleaseDamp || 4.5, { keepVertical: true })
          : releaseMomentum;
        releaseMomentum.x = faded.x;
        releaseMomentum.y = faded.y;
        releaseMomentum.z = faded.z;
      }
    }
    if (knockActive() && window.GlidePlayerCollision) {
      this.displacement.x += knockVelocity.x * seconds;
      this.displacement.y += knockVelocity.y * seconds;
      this.displacement.z += knockVelocity.z * seconds;
      const decayed = GlidePlayerCollision.decay(knockVelocity, seconds);
      knockVelocity.x = decayed.x;
      knockVelocity.y = decayed.y;
      knockVelocity.z = decayed.z;
    }
    this.previousPosition.copy(rig.object3D.position);
    this.gateFrom = this.gateFrom || { x: 0, y: 0, z: 0 };
    this.gateFrom.x = rig.object3D.position.x;
    this.gateFrom.y = rig.object3D.position.y;
    this.gateFrom.z = rig.object3D.position.z;
    const portalStep = pyramid && pyramid.portalStep(delta);
    if (portalStep && portalStep.event) notify(PYRAMID_NOTICES[portalStep.event] || portalStep.event.replace(/-/g, ' ').toUpperCase());
    if (portalStep && portalStep.closed) {
      const inward = portalStep.closed.inward;
      const push = 2.8 * (GlidePyramidConfig.PYRAMID.scale || 1);
      rig.object3D.position.x -= inward.x * push;
      rig.object3D.position.y -= inward.y * push;
      rig.object3D.position.z -= inward.z * push;
      notify('THE WAY IS CLOSED');
    }
    if (portalStep && (portalStep.active || portalStep.arrive || portalStep.finished)) {
      setPortalFade(portalStep.fade);
      if (portalStep.arrive) arriveAt(portalStep.arrive);
      this.collided = false;
    } else if (pyramid && pyramid.applySlide(rig, delta)) {
      this.collided = false;
    } else if (Math.abs(speed) > 0.01 || scene.is('vr-mode') || terrainChanged || gravityOn || harpoonState.active || knockActive() || releaseMomentumActive()) {
      scene.camera.getWorldPosition(this.headPosition);
      const expectedY = this.headPosition.y + this.displacement.y;
      const ignoreTerrain = pyramid && GlidePyramidSpace.ignoresTerrain(this.headPosition);
      const useWalk = gravityOn && !harpoonState.active && !ignoreTerrain && window.GlideWalkMotion;
      const motion = ignoreTerrain
        ? { position: { x: this.headPosition.x + this.displacement.x, y: expectedY, z: this.headPosition.z + this.displacement.z }, collided: false }
        : useWalk
          ? GlideWalkMotion.move({
            start: { x: this.headPosition.x, y: this.headPosition.y, z: this.headPosition.z },
            wish: { x: this.displacement.x, z: this.displacement.z },
            verticalVelocity,
            seconds,
            grounded: walkGrounded && verticalVelocity <= 0.2,
            stick: !knockActive() && !releaseMomentumActive(),
            sample: this.sampleWorld,
            radius: this.collisionOptions.radius,
            standSlopeDeg: vrConfig.standSlopeDeg || 42,
            accel: vrConfig.gravityAccel || 18,
            maxFall: vrConfig.maxFallSpeed || 36
          })
          : GlideCollision.move(this.headPosition, this.displacement, this.sampleWorld, this.collisionOptions);
      rig.object3D.position.x += motion.position.x - this.headPosition.x;
      rig.object3D.position.y += motion.position.y - this.headPosition.y;
      rig.object3D.position.z += motion.position.z - this.headPosition.z;
      if (useWalk) {
        verticalVelocity = motion.verticalVelocity;
        walkGrounded = Boolean(motion.grounded);
      } else {
        walkGrounded = false;
        if (gravityOn && !harpoonState.active && verticalVelocity < 0 && motion.position.y > expectedY + 0.005) {
          verticalVelocity = 0;
        }
      }
      this.collided = motion.collided;
    } else {
      this.collided = false;
      if (!gravityOn || harpoonState.active) walkGrounded = false;
    }
    if (pyramid) {
      const beforeY = rig.object3D.position.y;
      const allowedInterior = Boolean(portalStep && (portalStep.arrive || portalStep.finished));
      const constrained = GlidePyramidSpace.constrain(rig.object3D.position, {
        from: this.previousPosition,
        allowInterior: allowedInterior
      });
      rig.object3D.position.set(constrained.position.x, constrained.position.y, constrained.position.z);
      if (constrained.collided) {
        this.collided = true;
        if (gravityOn && constrained.position.y > beforeY + 0.005 && verticalVelocity < 0) verticalVelocity = 0;
      }
    }
    refreshGrounded(this, pyramid);
    const flyerHit = resolvePlayerBumps(this, time, seconds);
    updateBumpBursts(seconds);
    if (harpoonState.active) {
      if (harpoonState.pilotId) {
        const locked = remotePilots.get(harpoonState.pilotId);
        if (!locked) detachHarpoon();
        else harpoonState.target.copy(locked.object3D.position);
      } else if (harpoonState.boid) {
        harpoonState.target.copy(harpoonState.boid.position);
      }
    }
    if (harpoonState.active) {
      rig.object3D.updateMatrixWorld();
      scene.camera.getWorldPosition(this.headPosition);
      const nextDist = this.headPosition.distanceTo(harpoonState.target);
      if (nextDist <= (vrConfig.harpoonArrivalRadius || 3.5)) {
        detachHarpoon();
        speed = 0;
        clearReleaseMomentum();
        playVrSound('harpoonArrive');
        showVrNotice('HARPOON ARRIVED');
      } else if (window.GlideHarpoonSwing
        ? GlideHarpoonSwing.shouldDetachOnCollision({ active: true, collided: this.collided, flyerHit })
        : (this.collided || flyerHit)) {
        releaseHarpoonOnCollision(this, seconds);
      } else {
        harpoonState.lastDistance = nextDist;
        if (seconds > 0) {
          harpoonState.vx = (rig.object3D.position.x - this.previousPosition.x) / seconds;
          harpoonState.vy = (rig.object3D.position.y - this.previousPosition.y) / seconds;
          harpoonState.vz = (rig.object3D.position.z - this.previousPosition.z) / seconds;
          verticalVelocity = harpoonState.vy;
        }
      }
      updateHarpoonVisual(this.headPosition, this.quaternion);
    } else if (harpoonVisual && harpoonVisual.visible) {
      harpoonVisual.visible = false;
    }
    crossTunnelGate(this.gateFrom, rig.object3D.position);
    updateVrMenu(delta);
    updateVrDwellHud(pyramid);
    updateVrMap();
    const actualSpeed = rig.object3D.position.distanceTo(this.previousPosition) / seconds;
    playerVelocity.x = (rig.object3D.position.x - this.previousPosition.x) / seconds;
    playerVelocity.y = (rig.object3D.position.y - this.previousPosition.y) / seconds;
    playerVelocity.z = (rig.object3D.position.z - this.previousPosition.z) / seconds;
    paintTelemetry(actualSpeed, this.direction);
    if (pyramid) {
      const aimState = pyramid.updateLaser(time, delta);
      pyramid._dwell = aimState && aimState.dwell;
      if (aimState && aimState.activated) notify(PYRAMID_NOTICES[aimState.activated] || aimState.activated.replace(/-/g, ' ').toUpperCase());
      paintAimHud(pyramid);
      if (aimState && aimState.confirm) document.querySelector('.crosshair')?.classList.add('confirm');
      else document.querySelector('.crosshair')?.classList.remove('confirm');
    }
    // New tabs spawn together. Don't put the camera inside another pilot.
    remotePilots.forEach((pilot) => {
      pilot.object3D.visible = pilot.object3D.position.distanceToSquared(rig.object3D.position) > 4;
    });
    if (relay && time - lastBroadcast > 100) {
      this.rotation.setFromQuaternion(this.quaternion, 'YXZ');
      broadcastPose(this.rotation);
      lastBroadcast = time;
    }
    tickCompanionPresence(seconds, Boolean(world && world.ready), this.direction);
  }
});
scene.setAttribute('flight-loop', '');
if (window.lucide) lucide.createIcons();

const bootParams = new URLSearchParams(location.search);
if (bootParams.get('capture')) document.body.classList.add('capture');
if (bootParams.get('warp')) warpTo(bootParams.get('warp'));

const companionState = window.GlideCompanion ? GlideCompanion.createCompanion() : null;
let companionView = null;
const companionLook = new THREE.Vector3();
const companionCam = new THREE.Vector3();

function prepareCompanionFace(image) {
  // Keep the PNG cutout as-is. Dark-pixel keying punched out pupils and the beanie.
  const height = 512;
  const width = Math.max(1, Math.round(height * (image.width / image.height)));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function ensureCompanionView() {
  if (companionView || !companionState) return companionView;
  const group = new THREE.Group();
  group.visible = false;
  group.frustumCulled = false;
  const inner = new THREE.Mesh(
    new THREE.SphereGeometry(GlideCompanion.DEFAULTS.innerRadius, 28, 20),
    new THREE.MeshLambertMaterial({
      color: 0xf0d2b8,
      emissive: 0x7ec8e8,
      emissiveIntensity: 0.18,
      fog: false,
      transparent: true
    })
  );
  const faceHeight = GlideCompanion.DEFAULTS.innerRadius * 2.05;
  const faceWidth = faceHeight * (1758 / 2495);
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(faceWidth, faceHeight),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      alphaTest: 0.08,
      fog: false,
      depthWrite: false,
      side: THREE.FrontSide
    })
  );
  face.position.z = GlideCompanion.DEFAULTS.innerRadius + 0.03;
  const glass = new THREE.Mesh(
    new THREE.SphereGeometry(GlideCompanion.DEFAULTS.glassRadius, 28, 20),
    new THREE.MeshPhongMaterial({
      color: 0xd8f4ff,
      emissive: 0x8fd4f0,
      emissiveIntensity: 0.22,
      transparent: true,
      opacity: 0.2,
      shininess: 90,
      specular: 0xffffff,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false
    })
  );
  const artifacts = new THREE.Group();
  artifacts.frustumCulled = false;
  const shards = [];
  for (let i = 0; i < 18; i += 1) {
    const shard = new THREE.Mesh(
      new THREE.BoxGeometry(0.08 + (i % 3) * 0.04, 0.05, 0.08),
      new THREE.MeshBasicMaterial({
        color: i % 2 ? 0x8fd4f0 : 0x7ec8e8,
        transparent: true,
        opacity: 0.7,
        fog: false,
        depthWrite: false
      })
    );
    shard.frustumCulled = false;
    artifacts.add(shard);
    shards.push(shard);
  }
  const harpoonGeom = new THREE.CylinderGeometry(0.025, 0.025, 1, 6);
  harpoonGeom.translate(0, 0.5, 0);
  const harpoon = new THREE.Mesh(
    harpoonGeom,
    new THREE.MeshBasicMaterial({ color: 0x8be6d6, fog: false, transparent: true, opacity: 0.9 })
  );
  harpoon.visible = false;
  harpoon.frustumCulled = false;
  group.add(inner);
  group.add(face);
  group.add(glass);
  scene.object3D.add(group);
  scene.object3D.add(artifacts);
  scene.object3D.add(harpoon);
  companionView = { group, inner, face, glass, artifacts, shards, harpoon, faceReady: false, lastSpeech: '' };
  const image = new Image();
  image.onload = () => {
    face.material.map = prepareCompanionFace(image);
    face.material.needsUpdate = true;
    companionView.faceReady = true;
  };
  image.src = 'assets/bn_1.png';
  return companionView;
}

function paintCompanionBubble(speech) {
  const html = document.querySelector('#companion-bubble');
  const source = document.querySelector('#companion-bubble-source');
  const text = document.querySelector('#companion-bubble-text');
  const vrBubble = document.querySelector('#vr-companion-bubble');
  const vrQuote = document.querySelector('#vr-companion-quote');
  const vrOutline = document.querySelector('#vr-companion-quote-outline');
  const vrSource = document.querySelector('#vr-companion-source');
  if (!speech) {
    if (html) html.hidden = true;
    if (vrBubble) vrBubble.setAttribute('visible', false);
    if (vrOutline) vrOutline.setAttribute('visible', false);
    return;
  }
  const own = speech.kind === 'own';
  const quoteWidth = own ? 1.98 : 1.85;
  if (html && source && text) {
    html.hidden = Boolean(scene.is('vr-mode'));
    html.classList.toggle('own', own);
    source.textContent = speech.source || '';
    text.textContent = speech.text;
  }
  if (vrBubble) vrBubble.setAttribute('visible', Boolean(scene.is('vr-mode')));
  if (vrQuote) {
    vrQuote.setAttribute('value', speech.text);
    vrQuote.setAttribute('color', own ? '#e0b000' : '#173b38');
    vrQuote.setAttribute('width', quoteWidth);
  }
  if (vrOutline) {
    vrOutline.setAttribute('visible', own);
    vrOutline.querySelectorAll('a-text').forEach((stroke) => {
      stroke.setAttribute('value', own ? speech.text : '');
      stroke.setAttribute('width', quoteWidth);
    });
  }
  if (vrSource) vrSource.setAttribute('value', (speech.source || '').toUpperCase());
}

function paintCompanionDissolve(view, presence, time) {
  const scatter = 1 - presence;
  const night = Boolean(window.glideNight);
  view.inner.material.opacity = presence;
  view.face.material.opacity = presence;
  view.glass.material.opacity = 0.2 * presence;
  view.inner.material.emissiveIntensity = (night ? 0.42 : 0.16) * presence;
  view.glass.material.emissiveIntensity = (night ? 0.55 : 0.2) * presence;
  view.group.visible = presence > 0.04;
  view.artifacts.visible = scatter > 0.04;
  view.shards.forEach((shard, index) => {
    const wobble = time * (1.4 + (index % 5) * 0.17) + index;
    shard.position.set(
      Math.sin(wobble) * (0.35 + scatter * 1.55),
      Math.cos(wobble * 1.3) * (0.28 + scatter * 1.2),
      Math.sin(wobble * 0.7 + 1.2) * (0.35 + scatter * 1.55)
    );
    shard.rotation.set(wobble, wobble * 0.6, 0);
    shard.material.opacity = scatter > 0.04 ? 0.28 + scatter * 0.55 : 0;
  });
}

function companionPlayers() {
  const players = [];
  remotePilots.forEach((pilot) => {
    players.push(pilot.object3D.position);
  });
  return players;
}

function tickCompanionPresence(seconds, worldReady, heading) {
  if (!companionState || !window.GlideCompanion) return;
  const view = ensureCompanionView();
  const player = playerPosition();
  GlideCompanion.tick(companionState, seconds, {
    worldReady,
    player,
    heading: heading ? { x: heading.x, y: heading.y, z: heading.z } : { x: 0, y: 0, z: -1 },
    sample: boidWorldSample,
    surfaceHeight: boidSurfaceHeight,
    boids: glideBoids,
    players: companionPlayers(),
    cloneView: Boolean(cloneView),
    uiOpen: flightUiOpen(),
    camera: (() => {
      const cam = activeCamera();
      if (!cam || !cam.getWorldPosition) return player;
      cam.getWorldPosition(companionCam);
      return companionCam;
    })()
  });
  if (!view) return;
  if (!companionState.arrived) {
    view.group.visible = false;
    view.artifacts.visible = false;
    view.harpoon.visible = false;
    paintCompanionBubble(null);
    return;
  }
  view.group.position.set(companionState.position.x, companionState.position.y, companionState.position.z);
  view.artifacts.position.copy(view.group.position);
  companionLook.set(
    companionState.position.x + companionState.look.x,
    companionState.position.y + companionState.look.y,
    companionState.position.z + companionState.look.z
  );
  if (scene.camera) {
    scene.camera.getWorldPosition(companionCam);
    view.group.lookAt(companionCam);
  } else {
    view.group.lookAt(companionLook);
  }
  const laugh = 1 + companionState.laughPulse * 0.06;
  view.inner.scale.setScalar(laugh);
  view.face.scale.setScalar(laugh);
  view.glass.rotation.y += seconds * 0.35;
  paintCompanionDissolve(view, companionState.presence, companionState.time);
  if (companionState.pendingLaugh && companionState.presence > 0.6) playVrSound('companionLaugh');
  if (companionState.pendingHarpoon && companionState.pendingHarpoon.boid && companionState.presence > 0.6) {
    const boid = companionState.pendingHarpoon.boid;
    const dir = {
      x: boid.position.x - companionState.position.x,
      y: boid.position.y - companionState.position.y,
      z: boid.position.z - companionState.position.z
    };
    const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
    knockBoid(boid, { x: dir.x / len, y: dir.y / len, z: dir.z / len }, 7.5);
    playVrSound('companionHarpoon');
  }
  if (companionState.harpoon && companionState.presence > 0.5) {
    view.harpoon.visible = true;
    const from = companionState.position;
    const to = companionState.harpoon;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const length = Math.max(0.05, Math.hypot(dx, dy, dz));
    view.harpoon.position.set(from.x, from.y, from.z);
    view.harpoon.scale.set(1, length, 1);
    view.harpoon.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / length, dy / length, dz / length));
  } else {
    view.harpoon.visible = false;
  }
  const speech = companionState.presence > 0.55 ? companionState.speech : null;
  paintCompanionBubble(speech);
  const speechKey = speech ? speech.text : '';
  if (speechKey && speechKey !== view.lastSpeech) playVrSound('companionMessage');
  view.lastSpeech = speechKey;
}

whenSceneCameraReady(() => ensureCompanionView());

function boidWorldSample(x, y, z) {
  const loop = scene.components['flight-loop'];
  if (loop && loop.sampleWorld) return loop.sampleWorld(x, y, z);
  if (window.GlideCaveField && window.GlideCaveField.baseDensity) return window.GlideCaveField.baseDensity(x, y, z);
  return -20;
}

function boidSurfaceHeight(x, z) {
  return window.GlideCaveField && window.GlideCaveField.surfaceHeight
    ? window.GlideCaveField.surfaceHeight(x, z)
    : 0;
}

function makeBoidTintMaterial(texture) {
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    // Cutout sprites stay in the opaque pass so one instanced batch is not
    // sorted as a single transparent blob against terrain and horizon.
    transparent: false,
    alphaTest: 0.12,
    side: THREE.DoubleSide,
    fog: false,
    depthWrite: true
  });
  material.fog = false;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 instanceTint;\nvarying vec3 vTint;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint = instanceTint;')
      .replace('#include <fog_vertex>', '');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTint;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vTint;')
      .replace('#include <fog_fragment>', '');
  };
  return material;
}

function createBoidRenderer(count) {
  const group = new THREE.Group();
  group.frustumCulled = false;
  scene.object3D.add(group);
  const maxNear = 64;
  const maxFar = Math.max(1, Number.isFinite(count) ? count : GlideBoids.DEFAULTS.count);
  const spacing = (FALCON_STACK.worldSize / FALCON_STACK.size) * 0.68;
  const mid = (FALCON_STACK.slices - 1) / 2;
  const sliceMeshes = (falconTextures || []).map((texture, i) => {
    const geometry = new THREE.PlaneGeometry(FALCON_STACK.worldSize, FALCON_STACK.worldSize);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, (i - mid) * spacing, 0);
    geometry.setAttribute('instanceTint', new THREE.InstancedBufferAttribute(new Float32Array(maxNear * 3), 3));
    const mesh = new THREE.InstancedMesh(geometry, makeBoidTintMaterial(texture), maxNear);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    group.add(mesh);
    return mesh;
  });
  const impostorGeometry = new THREE.PlaneGeometry(FALCON_STACK.worldSize, FALCON_STACK.worldSize);
  impostorGeometry.setAttribute('instanceTint', new THREE.InstancedBufferAttribute(new Float32Array(maxFar * 3), 3));
  const impostors = new THREE.InstancedMesh(
    impostorGeometry,
    makeBoidTintMaterial((falconTextures || [])[Math.floor((falconTextures || []).length / 2)] || null),
    maxFar
  );
  impostors.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  impostors.frustumCulled = false;
  impostors.count = 0;
  group.add(impostors);

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const back = new THREE.Vector3();

  function writeTint(mesh, index, color) {
    tint.set(color || '#ffffff');
    mesh.geometry.getAttribute('instanceTint').setXYZ(index, tint.r, tint.g, tint.b);
  }

  function aimAlongVelocity(target, boid) {
    target.up.set(0, 1, 0);
    const speedSq = boid.velocity.x * boid.velocity.x + boid.velocity.y * boid.velocity.y + boid.velocity.z * boid.velocity.z;
    if (speedSq <= 0.1) return;
    if (boid.velocity.x * boid.velocity.x + boid.velocity.z * boid.velocity.z < 0.0001) target.up.set(0, 0, 1);
    back.set(boid.position.x - boid.velocity.x, boid.position.y - boid.velocity.y, boid.position.z - boid.velocity.z);
    target.lookAt(back);
  }

  function keepStackVisible(target, view) {
    target.updateMatrix();
    stackNormal.set(target.matrix.elements[4], target.matrix.elements[5], target.matrix.elements[6]);
    toCamera.set(view.x - target.position.x, view.y - target.position.y, view.z - target.position.z);
    const turn = GlideBoids.presentationTurn(stackNormal, toCamera);
    if (!turn) return;
    tiltAxis.set(turn.x, turn.y, turn.z);
    target.rotateOnWorldAxis(tiltAxis, turn.angle);
  }

  function faceCamera(target) {
    const dx = cameraPos.x - target.position.x;
    const dy = cameraPos.y - target.position.y;
    const dz = cameraPos.z - target.position.z;
    if (dx * dx + dz * dz < 0.0001) target.up.set(0, 0, 1);
    else target.up.set(0, 1, 0);
    const lift = dx * dx + dy * dy + dz * dz < 4 ? 1 : 0;
    target.lookAt(cameraPos.x, cameraPos.y + lift, cameraPos.z);
  }

  const stackNormal = new THREE.Vector3();
  const toCamera = new THREE.Vector3();
  const tiltAxis = new THREE.Vector3();
  let cameraPos = { x: 0, y: 0, z: 0 };

  return {
    sync(boids, view) {
      cameraPos = view || cameraPos;
      const ranked = [];
      for (const boid of boids) {
        if (boid.hidden) continue;
        const dx = boid.position.x - cameraPos.x;
        const dy = boid.position.y - cameraPos.y;
        const dz = boid.position.z - cameraPos.z;
        ranked.push({ boid, distSq: dx * dx + dy * dy + dz * dz });
      }
      ranked.sort((a, b) => a.distSq - b.distSq);
      const nearDistance = 150;
      const nearLimit = nearDistance * nearDistance;
      let nearCount = 0;
      while (nearCount < maxNear && nearCount < ranked.length && ranked[nearCount].distSq <= nearLimit) {
        nearCount += 1;
      }
      for (let i = 0; i < nearCount; i += 1) {
        const boid = ranked[i].boid;
        dummy.position.set(boid.position.x, boid.position.y, boid.position.z);
        dummy.scale.setScalar(0.9 * (boid.scale || 1));
        dummy.rotation.set(0, 0, 0);
        aimAlongVelocity(dummy, boid);
        keepStackVisible(dummy, cameraPos);
        dummy.updateMatrix();
        sliceMeshes.forEach((mesh) => {
          mesh.setMatrixAt(i, dummy.matrix);
          writeTint(mesh, i, boid.color);
        });
      }
      sliceMeshes.forEach((mesh) => {
        mesh.count = nearCount;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.geometry.getAttribute('instanceTint').needsUpdate = true;
        mesh.computeBoundingSphere();
      });

      let cardCount = 0;
      for (let i = nearCount; i < ranked.length && cardCount < maxFar; i += 1) {
        const fade = GlideBoids.visibilityFade(Math.sqrt(ranked[i].distSq));
        if (fade < 0.04) continue;
        const boid = ranked[i].boid;
        dummy.position.set(boid.position.x, boid.position.y, boid.position.z);
        dummy.scale.setScalar(0.9 * (boid.scale || 1) * fade);
        dummy.rotation.set(0, 0, 0);
        faceCamera(dummy);
        dummy.updateMatrix();
        impostors.setMatrixAt(cardCount, dummy.matrix);
        writeTint(impostors, cardCount, boid.color);
        cardCount += 1;
      }
      impostors.count = cardCount;
      impostors.instanceMatrix.needsUpdate = true;
      impostors.geometry.getAttribute('instanceTint').needsUpdate = true;
      impostors.computeBoundingSphere();
    }
  };
}

function activeCamera() {
  return scene.camera || (camera && camera.object3D) || null;
}

function cameraViewState() {
  const cam = activeCamera();
  const position = new THREE.Vector3();
  const forward = new THREE.Vector3(0, 0, -1);
  if (cam && cam.getWorldPosition) {
    cam.getWorldPosition(position);
    if (cam.getWorldDirection) cam.getWorldDirection(forward);
  } else {
    const fallback = playerPosition();
    position.set(fallback.x, fallback.y, fallback.z);
  }
  return { x: position.x, y: position.y, z: position.z, fx: forward.x, fy: forward.y, fz: forward.z };
}

function whenSceneCameraReady(callback) {
  if (scene.camera) {
    callback();
    return;
  }
  const wait = () => {
    if (scene.camera) callback();
    else requestAnimationFrame(wait);
  };
  if (scene.hasLoaded) wait();
  else scene.addEventListener('loaded', wait, { once: true });
}

const boidSettings = GlideBoidsConfig ? GlideBoidsConfig.cloneDefaults() : { numberOfBoids: GlideBoids.DEFAULTS.count };
const boidConfigReady = loadBoidConfig();

async function loadBoidConfig() {
  if (!window.GlideBoidsConfig) return boidSettings;
  try {
    const response = await fetch('boids.config.txt');
    if (!response.ok) return boidSettings;
    Object.assign(boidSettings, GlideBoidsConfig.parse(await response.text()));
  } catch (e) { /* keep defaults */ }
  return boidSettings;
}

// Local boid flocks of Falcons, streamed around the flyer
function createBoidSchool() {
  const count = boidSettings.numberOfBoids;
  const world = GlideBoids.createWorld({
    seed: worldSeed,
    count,
    sample: boidWorldSample,
    surfaceHeight: boidSurfaceHeight
  });
  const boids = world.boids;
  glideBoids = boids;
  const renderer = createBoidRenderer(count);
  let selected = 0;

  function nameNewBoids() {
    for (const boid of boids) {
      if (boid.named) continue;
      boid.name = GlideMultiplayer.generateName();
      boid.named = true;
    }
  }

  const screen = document.querySelector('#minimap-screen');
  const canvas = document.querySelector('#minimap-canvas');
  const ctx = canvas ? canvas.getContext('2d') : null;
  const countEl = document.querySelector('#minimap-count');
  const selectedEl = document.querySelector('#minimap-selected');
  const openBtn = document.querySelector('#minimap-open');
  const nameInput = document.querySelector('#minimap-name');
  if (nameInput) nameInput.value = localName;

  function mapTargets() {
    const targets = [];
    remotePilots.forEach((entity, id) => {
      targets.push({
        kind: 'pilot',
        id,
        name: entity.glideName || 'Pilot',
        color: '#f4f0c8',
        position: entity.object3D.position,
        entity
      });
    });
    const user = playerPosition();
    GlideBoids.nearby(world, user, 280).forEach((boid) => targets.push(boid));
    return targets;
  }

  function selectedTarget() {
    const targets = mapTargets();
    if (!targets.length) return null;
    selected = ((selected % targets.length) + targets.length) % targets.length;
    return targets[selected];
  }

  function drawTopo() {
    if (!ctx || !screen || screen.hidden) return;
    const w = canvas.width, h = canvas.height;
    const user = playerPosition();
    const current = selectedTarget();
    const targets = mapTargets();
    const sample = (window.GlideCaveField && window.GlideCaveField.surfaceHeight) || (() => 0);
    const topo = window.GlideTopoMap;
    const range = topo ? topo.mapRange(220, user, current && current.position) : 220;
    const locationText = topo ? topo.formatLocation(user.x, user.y, user.z) : `X ${Math.round(user.x)}   Y ${Math.round(user.y)}   Z ${Math.round(user.z)}`;
    const linkText = current
      ? (topo
        ? topo.formatLink(topo.separation(user, current.position), topo.headingTo(user, current.position))
        : `${Math.round(Math.hypot(current.position.x - user.x, current.position.y - user.y, current.position.z - user.z))} M`)
      : '';
    const neon = '#39ff14';
    // Height field
    const res = 80;
    const heights = [];
    const biomeIds = [];
    let minH = Infinity, maxH = -Infinity;
    for (let j = 0; j < res; j++) {
      for (let i = 0; i < res; i++) {
        const x = user.x + (i / (res - 1) - 0.5) * range * 2;
        const z = user.z + (j / (res - 1) - 0.5) * range * 2;
        const ht = sample(x, z);
        heights.push(ht);
        biomeIds.push(window.GlideBiomes ? window.GlideBiomes.dominantAt(x, z) : 0);
        if (ht < minH) minH = ht;
        if (ht > maxH) maxH = ht;
      }
    }
    const span = Math.max(1, maxH - minH);
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      const v = h === 1 ? 0 : y / (h - 1) * (res - 1);
      for (let x = 0; x < w; x++) {
        const u = w === 1 ? 0 : x / (w - 1) * (res - 1);
        const ht = topo ? topo.sampleGrid(heights, res, res, u, v) : heights[Math.round(v) * res + Math.round(u)];
        const t = (ht - minH) / span;
        const biomeIndex = biomeIds[Math.round(v) * res + Math.round(u)] || 0;
        const biome = window.GlideBiomes ? window.GlideBiomes.byIndex(biomeIndex) : null;
        const shade = 0.52 + 0.7 * t;
        const r = biome ? Math.round(Math.max(0, Math.min(255, biome.map[0] * shade))) : Math.round(30 + t * 90);
        const g = biome ? Math.round(Math.max(0, Math.min(255, biome.map[1] * shade))) : Math.round(70 + t * 110);
        const b = biome ? Math.round(Math.max(0, Math.min(255, biome.map[2] * shade))) : Math.round(80 + t * 70);
        const idx = (x + y * w) * 4;
        img.data[idx] = r; img.data[idx+1] = g; img.data[idx+2] = b; img.data[idx+3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // Contour lines via marching squares
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const levels = topo ? topo.contourLevels(minH, maxH) : [];
    levels.forEach((level, index) => {
      const indexContour = index % 2 === 1;
      ctx.strokeStyle = indexContour ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.26)';
      ctx.lineWidth = indexContour ? 1.6 : 1.1;
      ctx.beginPath();
      topo.contourSegments(heights, res, res, w, h, level).forEach((seg) => {
        ctx.moveTo(seg[0][0], seg[0][1]);
        ctx.lineTo(seg[1][0], seg[1][1]);
      });
      ctx.stroke();
    });
    // Markers
    const toMap = (x, z) => ({
      x: (x - user.x) / (range * 2) * w + w / 2,
      y: (z - user.z) / (range * 2) * h + h / 2
    });
    // User
    const me = toMap(user.x, user.z);
    const selectedPoint = current ? toMap(current.position.x, current.position.z) : null;
    if (selectedPoint) {
      ctx.strokeStyle = neon;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(me.x, me.y);
      ctx.lineTo(selectedPoint.x, selectedPoint.y);
      ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(me.x, me.y, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = neon; ctx.lineWidth = 2.4; ctx.stroke();
    targets.forEach((target, i) => {
      const p = toMap(target.position.x, target.position.z);
      ctx.fillStyle = target.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, i === selected ? 7 : 4, 0, Math.PI * 2); ctx.fill();
      if (i === selected) {
        ctx.strokeStyle = neon; ctx.lineWidth = 2.4; ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = '11px DM Sans, sans-serif';
        ctx.fillText(target.name, p.x + 10, p.y + 4);
      }
    });
    if (countEl) countEl.textContent = String(targets.length);
    if (selectedEl) selectedEl.textContent = current ? current.name : '—';
    // Subtle header banner inside the 2D canvas so pilot, target names, location, and link are legible in VR
    ctx.fillStyle = 'rgba(20, 30, 34, 0.82)';
    ctx.fillRect(0, 0, w, linkText ? 66 : 50);
    ctx.fillStyle = '#c8ec58';
    ctx.font = '600 14px DM Sans, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`YOU: ${localName.toUpperCase()}`, 14, 20);
    ctx.fillStyle = '#f4faf8';
    ctx.textAlign = 'right';
    ctx.fillText(`TARGET: ${current ? current.name.toUpperCase() : '—'} (${targets.length})`, w - 14, 20);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#c8ec58';
    ctx.font = '600 12px DM Sans, sans-serif';
    ctx.fillText(locationText, 14, 40);
    if (linkText) {
      ctx.fillStyle = neon;
      ctx.fillText(linkText, 14, 58);
    }
  }

  function openMap() {
    if (!screen) return;
    releaseMouseLook();
    if (nameInput) nameInput.value = localName;
    screen.hidden = false;
    const plane = document.querySelector('#vr-map-plane');
    const mapUi = document.querySelector('#vr-map-ui');
    const menuEl = document.querySelector('#vr-menu');
    if (scene.is('vr-mode')) {
      if (plane) plane.setAttribute('visible', true);
      if (mapUi) mapUi.setAttribute('visible', true);
      if (menuEl) menuEl.setAttribute('visible', false);
    }
    drawTopo();
  }
  function closeMap() {
    if (screen) screen.hidden = true;
    const plane = document.querySelector('#vr-map-plane');
    const mapUi = document.querySelector('#vr-map-ui');
    const menuEl = document.querySelector('#vr-menu');
    if (plane) plane.setAttribute('visible', false);
    if (mapUi) mapUi.setAttribute('visible', false);
    if (menuEl && vrMenuAnchor && vrMenuAnchor.object3D.visible) menuEl.setAttribute('visible', true);
  }
  window.glideMap = {
    open: openMap,
    close: closeMap,
    following() { return Boolean(cloneView && cloneView.phase !== 'exit'); },
    release() {
      stopCloneView();
    },
    prev() {
      const count = mapTargets().length;
      if (!count) return;
      selected = (selected - 1 + count) % count;
      if (screen && !screen.hidden) drawTopo();
    },
    next() {
      const count = mapTargets().length;
      if (!count) return;
      selected = (selected + 1) % count;
      if (screen && !screen.hidden) drawTopo();
    },
    follow() {
      const target = selectedTarget();
      if (!target) return;
      closeMap();
      startCloneView(target);
    },
    rename() {
      setLocalName(GlideMultiplayer.generateName());
      if (nameInput) nameInput.value = localName;
      notify(`YOU ARE ${localName.toUpperCase()}`);
    }
  };
  openBtn?.addEventListener('click', openMap);
  document.querySelector('#minimap-close')?.addEventListener('click', closeMap);
  document.querySelector('#minimap-prev')?.addEventListener('click', () => {
    const count = mapTargets().length;
    if (!count) return;
    selected = (selected - 1 + count) % count;
    drawTopo();
  });
  document.querySelector('#minimap-next')?.addEventListener('click', () => {
    const count = mapTargets().length;
    if (!count) return;
    selected = (selected + 1) % count;
    drawTopo();
  });
  document.querySelector('#minimap-name-form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!setLocalName(nameInput.value)) {
      nameInput.setCustomValidity('Use letters, numbers, spaces, apostrophes or hyphens.');
      nameInput.reportValidity();
      return;
    }
    nameInput.setCustomValidity('');
    nameInput.value = localName;
    notify(`YOU ARE ${localName.toUpperCase()}`);
  });
  nameInput?.addEventListener('input', () => nameInput.setCustomValidity(''));
  document.querySelector('#minimap-rename')?.addEventListener('click', () => {
    setLocalName(GlideMultiplayer.generateName());
    if (nameInput) nameInput.value = localName;
    notify(`YOU ARE ${localName.toUpperCase()}`);
  });
  document.querySelector('#minimap-clone')?.addEventListener('click', () => window.glideMap.follow());
  setInterval(drawTopo, 50);

  let lastTick = performance.now();
  function tickBoids(now) {
    const dt = Math.min(0.05, Math.max(0.008, (now - lastTick) / 1000));
    lastTick = now;
    const userPos = playerPosition();
    const camera = cameraViewState();
    const interest = Math.sin(now * 0.0004) * 0.5 + 0.5;
    GlideBoids.tick(world, dt, {
      user: userPos,
      camera,
      sample: boidWorldSample,
      surfaceHeight: boidSurfaceHeight,
      interest
    });
    nameNewBoids();
    renderer.sync(boids, camera);
    requestAnimationFrame(tickBoids);
  }
  requestAnimationFrame(tickBoids);
}
Promise.all([falconStackReady, boidConfigReady])
  .then(() => whenSceneCameraReady(createBoidSchool))
  .catch(() => notify('FALCON SPRITES UNAVAILABLE'));

const vrMenuAnchor = document.querySelector('#vr-menu-anchor');
const vrMenu = document.querySelector('#vr-menu');
const vrMapUi = document.querySelector('#vr-map-ui');
const vrMenuSubtitle = document.querySelector('#vr-menu-subtitle');
const vrMainItems = [...vrMenu.querySelectorAll('.vr-menu-item')];
const vrMapItems = [...vrMapUi.querySelectorAll('.vr-menu-item')];
const vrAllItems = [...vrMainItems, ...vrMapItems];
const vrMenuRay = new THREE.Raycaster();
const vrDwellHud = document.querySelector('#vr-dwell-hud');
const vrDwellTrack = document.querySelector('#vr-dwell-track');
const vrDwellBar = document.querySelector('#vr-dwell-bar');
const vrMenuDwell = GlidePyramidAim.createDwell();
const VR_DWELL_HALF_WIDTH = 0.28;
let vrLastHover = null;
let vrMenuProgress = 0;
let vrLastFollowing = null;

function isVrMenuOpen() {
  return Boolean(vrMenuAnchor && vrMenuAnchor.object3D.visible);
}

function setEntityColor(el, color) {
  if (!el || !color) return;
  if (el.getAttribute('color') !== color) el.setAttribute('color', color);
}

function applyVrPalette() {
  setEntityColor(document.querySelector('#vr-dwell-bg'), vrConfig.panelBg);
  setEntityColor(vrDwellTrack, vrConfig.dwellTrack);
  setEntityColor(vrDwellBar, vrConfig.dwellFill);
  setEntityColor(document.querySelector('#vr-notice-bg'), vrConfig.noticeBg);
  setEntityColor(document.querySelector('#vr-menu-panel'), vrConfig.panelBg);
  setEntityColor(document.querySelector('#vr-menu-border'), vrConfig.panelBorder);
  setEntityColor(document.querySelector('#vr-map-border'), vrConfig.panelBorder);
  setEntityColor(gaze, vrConfig.accentColor);
  const title = document.querySelector('#vr-menu-title');
  if (title) title.setAttribute('color', vrConfig.textColor);
  if (vrMenuSubtitle) vrMenuSubtitle.setAttribute('color', vrConfig.harpoonLine);
  document.querySelectorAll('#vr-menu-anchor .vr-menu-label').forEach((label) => {
    label.setAttribute('color', vrConfig.textColor);
  });
  const noticeText = vrThrustNotice && vrThrustNotice.querySelector('a-text');
  if (noticeText) noticeText.setAttribute('color', vrConfig.textColor);
  if (harpoonTether && harpoonTether.material) harpoonTether.material.color.set(vrConfig.harpoonLine);
  if (harpoonAnchorMesh && harpoonAnchorMesh.material) harpoonAnchorMesh.material.color.set(vrConfig.accentColor);
  applyDesktopMenuRowColors();
  paintVrMenuButtons();
}

const MENU_ROW_PALETTE = [
  { bg: '#7a6a38', hover: '#948248', active: '#a8904e', activeHover: '#b8a05c' },
  { bg: '#345e6e', hover: '#427486', active: '#4e8698', activeHover: '#5c96a8' },
  { bg: '#6e3c46', hover: '#864a56', active: '#9a5864', activeHover: '#a86874' },
  { bg: '#3f5c48', hover: '#4e7058', active: '#5c8268', activeHover: '#6a9276' },
  { bg: '#5c4d6e', hover: '#6e5e82', active: '#7e6e94', activeHover: '#8e7ea4' },
  { bg: '#7a5a42', hover: '#8e6c50', active: '#a07c5e', activeHover: '#b08c6c' }
];

function menuRowPalette(row) {
  const index = Number(row);
  if (!Number.isFinite(index) || index < 0) return null;
  return MENU_ROW_PALETTE[index % MENU_ROW_PALETTE.length];
}

function menuButtonColor(item, hovered, active) {
  const row = item && item.dataset ? menuRowPalette(item.dataset.row) : null;
  if (row) {
    if (active) return hovered ? row.activeHover : row.active;
    return hovered ? row.hover : row.bg;
  }
  if (active) return hovered ? vrConfig.buttonActiveHover : vrConfig.buttonActive;
  return hovered ? vrConfig.buttonHover : vrConfig.buttonBg;
}

function applyDesktopMenuRowColors() {
  document.querySelectorAll('.desktop-menu-row').forEach((row) => {
    const palette = menuRowPalette(row.dataset.row);
    if (!palette) return;
    row.style.setProperty('--row-bg', palette.bg);
    row.style.setProperty('--row-hover', palette.hover);
    row.style.setProperty('--row-active', palette.active);
    row.style.setProperty('--row-active-hover', palette.activeHover);
  });
}

function isActionActive(choice) {
  const mode = rollController.mode();
  if (choice === 'mode-manual') return mode === 'manual';
  if (choice === 'mode-auto' || choice === 'mode-constant') return mode === 'auto';
  if (choice === 'mode-harpoon') return mode === 'harpoon';
  if (choice === 'gravity') return gravityOn;
  if (choice === 'quick-gaze') return quickGaze;
  if (choice === 'day') return !nightOn;
  if (choice === 'night') return nightOn;
  if (choice === 'voice') return voiceOn;
  if (choice === 'follow' || choice === 'release') return true;
  return false;
}

function paintVrMenuButtons() {
  const mode = rollController.mode();
  const gravLabel = document.querySelector('.vr-menu-label[data-for="gravity"]');
  const gazeLabel = document.querySelector('.vr-menu-label[data-for="quick-gaze"]');
  const voiceLabel = document.querySelector('.vr-menu-label[data-for="voice"]');
  const gravText = gravityOn ? 'GRAVITY: ON' : 'GRAVITY: OFF';
  const gazeSec = (activeDwellMs() / 1000).toFixed(1).replace(/\.0$/, '');
  const gazeText = quickGaze ? `GAZE: ${gazeSec}S (QUICK)` : `GAZE: ${gazeSec}S`;
  const voiceText = voiceSupported() ? (voiceOn ? 'VOICE: ON' : 'VOICE: OFF') : 'VOICE: N/A';
  if (gravLabel && gravLabel.getAttribute('value') !== gravText) gravLabel.setAttribute('value', gravText);
  if (gazeLabel && gazeLabel.getAttribute('value') !== gazeText) gazeLabel.setAttribute('value', gazeText);
  if (voiceLabel && voiceLabel.getAttribute('value') !== voiceText) voiceLabel.setAttribute('value', voiceText);
  if (vrMenuSubtitle) {
    const sub = `MODE: ${mode.toUpperCase()}  ·  GRAVITY: ${gravityOn ? 'ON' : 'OFF'}`;
    if (vrMenuSubtitle.getAttribute('value') !== sub) vrMenuSubtitle.setAttribute('value', sub);
  }

  const following = Boolean(window.glideMap && window.glideMap.following());
  if (following !== vrLastFollowing) {
    vrLastFollowing = following;
    const mainRel = vrMenu.querySelector('.vr-menu-item[data-action="release"]');
    const mainRelLbl = vrMenu.querySelector('.vr-menu-label[data-for="release"]');
    const mainRes = vrMenu.querySelector('.vr-menu-item[data-action="reset"]');
    const mainResLbl = vrMenu.querySelector('.vr-menu-label[data-for="reset"]');
    const mainCls = vrMenu.querySelector('.vr-menu-item[data-action="close"]');
    const mainClsLbl = vrMenu.querySelector('.vr-menu-label[data-for="close"]');
    if (mainRel && mainRelLbl && mainRes && mainResLbl && mainCls && mainClsLbl) {
      mainRel.setAttribute('visible', following);
      mainRelLbl.setAttribute('visible', following);
      if (following) {
        mainRes.setAttribute('width', '0.33');
        mainRes.setAttribute('position', '0 -0.45 0.01');
        mainResLbl.setAttribute('position', '0 -0.45 0.02');
        mainCls.setAttribute('width', '0.33');
        mainCls.setAttribute('position', '0.36 -0.45 0.01');
        mainClsLbl.setAttribute('position', '0.36 -0.45 0.02');
      } else {
        mainRes.setAttribute('width', '0.51');
        mainRes.setAttribute('position', '-0.27 -0.45 0.01');
        mainResLbl.setAttribute('position', '-0.27 -0.45 0.02');
        mainCls.setAttribute('width', '0.51');
        mainCls.setAttribute('position', '0.27 -0.45 0.01');
        mainClsLbl.setAttribute('position', '0.27 -0.45 0.02');
      }
    }
    const mapFollow = vrMapUi.querySelector('.vr-menu-item[data-action="follow"]');
    const mapFollowLbl = vrMapUi.querySelector('.vr-menu-label[data-for="map-follow"]');
    const mapRel = vrMapUi.querySelector('.vr-menu-item[data-action="release"]');
    const mapRelLbl = vrMapUi.querySelector('.vr-menu-label[data-for="map-release"]');
    const mapCls = vrMapUi.querySelector('.vr-menu-item[data-action="close"]');
    const mapClsLbl = vrMapUi.querySelector('.vr-menu-label[data-for="map-close"]');
    if (mapFollow && mapFollowLbl && mapRel && mapRelLbl && mapCls && mapClsLbl) {
      mapRel.setAttribute('visible', following);
      mapRelLbl.setAttribute('visible', following);
      if (following) {
        mapFollow.setAttribute('width', '0.28');
        mapFollow.setAttribute('position', '-0.31 -0.44 -1.03');
        mapFollowLbl.setAttribute('position', '-0.31 -0.44 -1.02');
        mapCls.setAttribute('width', '0.28');
        mapCls.setAttribute('position', '0.31 -0.44 -1.03');
        mapClsLbl.setAttribute('position', '0.31 -0.44 -1.02');
      } else {
        mapFollow.setAttribute('width', '0.41');
        mapFollow.setAttribute('position', '-0.23 -0.44 -1.03');
        mapFollowLbl.setAttribute('position', '-0.23 -0.44 -1.02');
        mapCls.setAttribute('width', '0.41');
        mapCls.setAttribute('position', '0.23 -0.44 -1.03');
        mapClsLbl.setAttribute('position', '0.23 -0.44 -1.02');
      }
    }
  }

  vrAllItems.forEach((item) => {
    const choice = item.dataset.action;
    const hovered = vrLastHover === item;
    const active = isActionActive(choice);
    setEntityColor(item, menuButtonColor(item, hovered, active));
  });
}

function desktopMenuOpen() {
  const menu = document.querySelector('#desktop-menu');
  return Boolean(menu && !menu.hidden);
}

function paintDesktopMenu() {
  const menu = document.querySelector('#desktop-menu');
  if (!menu) return;
  const mode = rollController.mode();
  const subtitle = document.querySelector('#desktop-menu-subtitle');
  if (subtitle) subtitle.textContent = `MODE: ${mode.toUpperCase()}  ·  GRAVITY: ${gravityOn ? 'ON' : 'OFF'}`;
  const following = Boolean(window.glideMap && window.glideMap.following());
  menu.querySelectorAll('button[data-action]').forEach((button) => {
    const choice = button.dataset.action;
    if (choice === 'release') button.hidden = !following;
    button.disabled = Boolean(cloneView) && !GlideCloneView.actionAllowed(choice);
    if (choice === 'gravity') button.textContent = gravityOn ? 'GRAVITY: ON' : 'GRAVITY: OFF';
    if (choice === 'quick-gaze') {
      const gazeSec = (activeDwellMs() / 1000).toFixed(1).replace(/\.0$/, '');
      button.textContent = quickGaze ? `GAZE: ${gazeSec}S (QUICK)` : `GAZE: ${gazeSec}S`;
    }
    if (choice === 'voice') button.textContent = voiceSupported() ? (voiceOn ? 'VOICE: ON' : 'VOICE: OFF') : 'VOICE: N/A';
    button.classList.toggle('active', isActionActive(choice));
  });
  applyDesktopMenuRowColors();
}

function closeDesktopMenu() {
  const menu = document.querySelector('#desktop-menu');
  if (menu) menu.hidden = true;
}

function toggleDesktopMenu() {
  if (scene.is('vr-mode')) return;
  const menu = document.querySelector('#desktop-menu');
  if (!menu) return;
  if (!menu.hidden) {
    closeDesktopMenu();
    playVrSound('menuClose');
    return;
  }
  releaseMouseLook();
  menu.hidden = false;
  paintDesktopMenu();
  playVrSound('menuOpen');
}

function closeVrMenu() {
  window.glideMap?.close();
  vrMenuAnchor.setAttribute('visible', false);
  vrMenu.setAttribute('visible', true);
  vrMapUi.setAttribute('visible', false);
  GlidePyramidAim.stepDwell(vrMenuDwell, null, 0, false);
  vrLastHover = null;
  vrMenuProgress = 0;
  gaze.object3D.position.z = -1;
}

function toggleVrMenu(view) {
  if (vrMenuAnchor.object3D.visible) {
    closeVrMenu();
    playVrSound('menuClose');
    showVrNotice('MENU CLOSED');
    return;
  }
  // Capture eye position and heading in rig space once. Flight carries the
  // panel along, but the opening roll and subsequent head turns don't.
  const anchor = vrMenuAnchor.object3D;
  scene.camera.getWorldPosition(anchor.position);
  rig.object3D.worldToLocal(anchor.position);
  rig.object3D.getWorldQuaternion(anchor.quaternion).invert().multiply(view);
  anchor.rotation.reorder('YXZ');
  anchor.rotation.z = 0;
  vrMenuAnchor.setAttribute('visible', true);
  vrMenu.setAttribute('visible', true);
  vrMapUi.setAttribute('visible', false);
  vrLastHover = null;
  vrMenuProgress = 0;
  paintVrMenuButtons();
  gaze.object3D.position.z = -0.78; // Keep the cursor cleanly in front of the buttons.
  playVrSound('menuOpen');
  showVrNotice('MENU OPEN — HOLD GAZE TO CHOOSE');
}

function vrMenuAction(choice) {
  const map = window.glideMap;
  if (cloneView && !GlideCloneView.actionAllowed(choice)) {
    showVrNotice('RELEASE CLONE VIEW FIRST');
    return;
  }
  if (choice === 'mode-manual') {
    rollController.setMode('manual');
    voiceThrustOn = false;
    detachHarpoon();
    clearReleaseMomentum();
    playVrSound('modeManual');
    showVrNotice(scene.is('vr-mode') ? 'LOCOMOTION: MANUAL (NEAR RIGHT ROLL FIRES HARPOON)' : 'LOCOMOTION: MANUAL');
  } else if (choice === 'mode-auto' || choice === 'mode-constant') {
    rollController.setMode('auto');
    voiceThrustOn = false;
    detachHarpoon();
    clearReleaseMomentum();
    playVrSound('modeAuto');
    showVrNotice(scene.is('vr-mode') ? 'LOCOMOTION: AUTO (ROLL LEFT TO TOGGLE)' : 'LOCOMOTION: AUTO (PRESS TO TOGGLE THRUST)');
  } else if (choice === 'mode-harpoon') {
    rollController.setMode('harpoon');
    voiceThrustOn = false;
    playVrSound('modeHarpoon');
    showVrNotice(scene.is('vr-mode') ? 'LOCOMOTION: HARPOON (NEAR RIGHT ROLL)' : (touchFlightUi() ? 'LOCOMOTION: HARPOON (TAP THE VIEW)' : 'LOCOMOTION: HARPOON (CLICK OR SPACE)'));
  } else if (choice === 'gravity') {
    gravityOn = !gravityOn;
    verticalVelocity = 0;
    grounded = false;
    walkGrounded = false;
    jumpQueuedUntil = 0;
    playVrSound(gravityOn ? 'gravityOn' : 'gravityOff');
    showVrNotice(gravityOn ? 'GRAVITY ON' : 'GRAVITY OFF');
  } else if (choice === 'quick-gaze') {
    quickGaze = !quickGaze;
    syncGazeDwell();
    playVrSound(quickGaze ? 'quickGazeOn' : 'quickGazeOff');
    showVrNotice(quickGaze ? `QUICK GAZE ON (${activeDwellMs()}MS)` : `QUICK GAZE OFF (${activeDwellMs()}MS)`);
  } else if (choice === 'day' || choice === 'night') {
    setNightMode(choice === 'night');
    playVrSound('select');
    showVrNotice(nightOn ? 'NIGHT SKY' : 'DAY SKY');
  } else if (choice === 'map') {
    closeDesktopMenu();
    map?.open();
    playVrSound('select');
  } else if (choice === 'menu-back') {
    map?.close();
    playVrSound('select');
  } else if (choice === 'prev') {
    map?.open();
    map?.prev();
    playVrSound('mapPrev');
  } else if (choice === 'next') {
    map?.open();
    map?.next();
    playVrSound('mapNext');
  } else if (choice === 'follow') {
    map?.follow();
    closeVrMenu();
    closeDesktopMenu();
  } else if (choice === 'release') {
    map?.release();
    closeVrMenu();
    closeDesktopMenu();
  } else if (choice === 'reset') {
    action('reset');
    playVrSound('select');
    showVrNotice('FLIGHT RESET');
  } else if (choice === 'rename') {
    map?.rename();
    playVrSound('select');
    showVrNotice(`YOU ARE ${localName.toUpperCase()}`);
  } else if (choice === 'voice') {
    setVoiceEnabled(!voiceOn, true);
    playVrSound('select');
  } else if (choice === 'close') {
    closeVrMenu();
    closeDesktopMenu();
    playVrSound('menuClose');
  }
  if (choice === 'mode-manual' || choice === 'mode-auto' || choice === 'mode-constant' || choice === 'mode-harpoon') {
    thrust = false;
    rollController.setAuto(false);
  }
  paintVrMenuButtons();
  paintDesktopMenu();
  updateControls();
}

function updateVrMap() {
  const plane = document.querySelector('#vr-map-plane');
  if (!plane || plane.getAttribute('visible') === false) return;
  const mesh = plane.getObject3D('mesh');
  if (mesh && mesh.material && mesh.material.map) mesh.material.map.needsUpdate = true;
}

function updateVrDwellHud(pyramid) {
  if (!vrDwellHud || !vrDwellBar) return;
  if (!scene.is('vr-mode')) {
    vrDwellHud.setAttribute('visible', false);
    return;
  }
  const menuOpen = isVrMenuOpen();
  const harpoonCharge = rollController.harpoonProgress();
  const pyramidDwell = pyramid && pyramid._dwell ? pyramid._dwell : 0;

  let progress = 0;
  let fillColor = vrConfig.dwellFill;
  let visible = false;

  if (menuOpen) {
    visible = true;
    progress = vrMenuProgress;
    fillColor = vrConfig.dwellFill;
  } else if (harpoonCharge > 0) {
    visible = true;
    progress = harpoonCharge;
    fillColor = vrConfig.harpoonLine;
  } else if (pyramidDwell > 0) {
    visible = true;
    progress = pyramidDwell;
    fillColor = vrConfig.dwellFill;
  }

  vrDwellHud.setAttribute('visible', visible);
  if (!visible) return;
  setEntityColor(vrDwellBar, fillColor);
  const clamped = Math.max(0, Math.min(1, progress));
  vrDwellBar.object3D.visible = clamped > 0.002;
  vrDwellBar.object3D.scale.x = Math.max(0.001, clamped);
  vrDwellBar.object3D.position.x = -VR_DWELL_HALF_WIDTH + VR_DWELL_HALF_WIDTH * clamped;
}

function updateVrMenu(delta) {
  if (!isVrMenuOpen() || !scene.is('vr-mode')) {
    vrMenuProgress = 0;
    return;
  }
  const mapOpen = window.glideMap && !document.querySelector('#minimap-screen').hidden;
  const activeGroup = mapOpen ? vrMapItems : vrMainItems;
  if (mapOpen) {
    if (vrMenu.object3D.visible) vrMenu.setAttribute('visible', false);
    if (!vrMapUi.object3D.visible) vrMapUi.setAttribute('visible', true);
  } else {
    if (!vrMenu.object3D.visible) vrMenu.setAttribute('visible', true);
    if (vrMapUi.object3D.visible) vrMapUi.setAttribute('visible', false);
  }

  // Intersect the actual visible buttons in the active panel.
  scene.camera.getWorldPosition(vrMenuRay.ray.origin);
  scene.camera.getWorldDirection(vrMenuRay.ray.direction);
  vrMenuAnchor.object3D.updateWorldMatrix(true, true);
  const hit = activeGroup.find((item) => {
    if (!item.object3D.visible) return false;
    const mesh = item.getObject3D('mesh');
    return mesh && vrMenuRay.intersectObject(mesh, false).length;
  }) || null;

  if (hit !== vrLastHover) {
    vrLastHover = hit;
    if (hit) playVrSound('hover');
  }
  paintVrMenuButtons();

  const hoverId = hit ? `${mapOpen ? 'map' : 'main'}:${hit.dataset.action}` : null;
  const { progress, fired } = GlidePyramidAim.stepDwell(
    vrMenuDwell,
    hoverId,
    Math.min(delta, 100),
    true,
    activeDwellMs()
  );
  vrMenuProgress = progress;
  if (fired && hit) vrMenuAction(hit.dataset.action);
}

applyVrPalette();
updateControls();
const touchFlightQuery = window.matchMedia('(hover: none), (pointer: coarse)');
if (touchFlightQuery.addEventListener) touchFlightQuery.addEventListener('change', () => updateControls());
else if (touchFlightQuery.addListener) touchFlightQuery.addListener(() => updateControls());

window.glideVr = {
  config: vrConfig,
  mode: () => rollController.mode(),
  setMode: (m) => { rollController.setMode(m); voiceThrustOn = false; paintVrMenuButtons(); },
  voice: () => voiceOn,
  setVoice: (on) => setVoiceEnabled(on, false),
  gravity: () => gravityOn,
  setGravity: (on) => { gravityOn = Boolean(on); verticalVelocity = 0; grounded = false; walkGrounded = false; jumpQueuedUntil = 0; paintVrMenuButtons(); updateControls(); },
  quickGaze: () => quickGaze,
  setQuickGaze: (on) => { quickGaze = Boolean(on); syncGazeDwell(); paintVrMenuButtons(); },
  night: () => nightOn,
  setNight: (on) => { setNightMode(Boolean(on)); paintVrMenuButtons(); paintDesktopMenu(); }
};