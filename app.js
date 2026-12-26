/* global AFRAME, THREE, io, lucide, GlideFlightControls, GlideCollision, GlideCaveField */
const scene = document.querySelector('#scene');
const rig = document.querySelector('#rig');
const camera = document.querySelector('#camera');
const pilots = document.querySelector('#pilots');
const thrustButton = document.querySelector('#thrust-button');
const brakeButton = document.querySelector('#brake-button');
const status = document.querySelector('#connection-status');
const statusDot = document.querySelector('#status-dot');
const serverInput = document.querySelector('#server-url');
const dialog = document.querySelector('#settings-dialog');
const remotePilots = new Map();
let thrust = false;
let brake = false;
let speed = 0;
let socket;
const rollController = GlideFlightControls.createRollController();
let noticeTimer;
let lastBroadcast = 0;

function notify(message) {
  const notice = document.querySelector('#notice');
  notice.textContent = message;
  notice.classList.add('show');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => notice.classList.remove('show'), 2200);
}

function updateControls() {
  thrustButton.classList.toggle('active', thrust);
  thrustButton.setAttribute('aria-pressed', String(thrust));
  thrustButton.querySelector('span').textContent = thrust ? 'THRUST ENGAGED' : 'ENGAGE THRUST';
  brakeButton.classList.toggle('active', brake);
  brakeButton.setAttribute('aria-pressed', String(brake));
  document.querySelector('#vr-status').setAttribute('value', `THRUST ${thrust ? 'ON' : 'OFF'}  |  BRAKE ${brake ? 'ON' : 'OFF'}`);
}

function action(name) {
  if (name === 'thrust') { thrust = !thrust; if (thrust) document.body.classList.add('in-flight'); notify(`THRUST ${thrust ? 'ON' : 'OFF'}`); }
  if (name === 'brake') { brake = !brake; notify(`BRAKE ${brake ? 'ON' : 'OFF'}`); }
  if (name === 'reset') { rig.object3D.position.set(0, 75, 120); speed = 0; thrust = false; brake = false; document.body.classList.remove('in-flight'); notify('FLIGHT RESET'); }
  updateControls();
}

thrustButton.addEventListener('click', () => action('thrust'));
brakeButton.addEventListener('click', () => action('brake'));
document.querySelector('#reset-button').addEventListener('click', () => action('reset'));
document.querySelectorAll('.gaze-target').forEach((target) => target.addEventListener('click', () => action(target.dataset.action)));
document.addEventListener('keydown', (event) => {
  if (event.repeat || dialog.open || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
  if (event.code === 'Space') { event.preventDefault(); action('thrust'); }
  if (event.code === 'KeyB') action('brake');
  if (event.code === 'KeyR') action('reset');
});
document.querySelector('#settings-button').addEventListener('click', () => dialog.showModal());
document.querySelector('#vr-button').addEventListener('click', async () => {
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      await DeviceOrientationEvent.requestPermission();
    }
    await scene.enterVR();
  } catch (error) { notify('VR UNAVAILABLE ON THIS DEVICE'); }
});
scene.addEventListener('enter-vr', () => {
  const panel = document.querySelector('#vr-panel');
  scene.object3D.updateMatrixWorld(true);
  const head = new THREE.Vector3();
  const headRotation = new THREE.Quaternion();
  const rigRotation = new THREE.Quaternion();
  scene.camera.getWorldPosition(head);
  rig.object3D.worldToLocal(head);
  scene.camera.getWorldQuaternion(headRotation);
  rig.object3D.getWorldQuaternion(rigRotation).invert();
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(headRotation).applyQuaternion(rigRotation);
  const placement = GlideFlightControls.panelPlacement(head, forward);
  panel.object3D.position.set(placement.position.x, placement.position.y, placement.position.z);
  panel.object3D.rotation.y = placement.yaw;
  rollController.reset();
  panel.setAttribute('visible', true);
  document.querySelector('#gaze').setAttribute('visible', true);
});
scene.addEventListener('exit-vr', () => { rollController.reset(); document.querySelector('#vr-panel').setAttribute('visible', false); document.querySelector('#gaze').setAttribute('visible', false); });

function removePilots() {
  remotePilots.forEach((pilot) => pilot.remove());
  remotePilots.clear();
}

function updatePilot(id, state) {
  let pilot = remotePilots.get(id);
  if (!pilot) {
    pilot = document.createElement('a-entity');
    // Lightweight pixel-style Millennium Falcon (saucer + mandibles + engine glow)
    pilot.innerHTML = `
      <a-cylinder color="#c8c8c8" radius="1.8" height="0.22" rotation="0 0 0" position="0 0 0"></a-cylinder>
      <a-cylinder color="#a0a0a0" radius="1.55" height="0.12" position="0 0.14 0"></a-cylinder>
      <a-box color="#8a8a8a" width="0.9" height="0.18" depth="1.4" position="1.1 0.05 0"></a-box>
      <a-box color="#6e6e6e" width="0.35" height="0.22" depth="0.9" position="1.55 0.08 0.35"></a-box>
      <a-box color="#6e6e6e" width="0.35" height="0.22" depth="0.9" position="1.55 0.08 -0.35"></a-box>
      <a-box color="#d24a4a" width="0.12" height="0.08" depth="0.5" position="0.4 0.18 0.9"></a-box>
      <a-box color="#d24a4a" width="0.12" height="0.08" depth="0.5" position="0.4 0.18 -0.9"></a-box>
      <a-box color="#4fc3f7" width="0.25" height="0.12" depth="0.4" position="-1.6 0.02 0" material="emissive: #4fc3f7; emissiveIntensity: 0.8"></a-box>
    `;
    pilot.setAttribute('scale', '0.9 0.9 0.9');
    pilots.appendChild(pilot);
    remotePilots.set(id, pilot);
  }
  pilot.setAttribute('position', state.position);
  pilot.setAttribute('rotation', state.rotation);
}

function connect(serverUrl) {
  if (socket) socket.disconnect();
  removePilots();
  statusDot.classList.remove('online');
  if (!serverUrl) { status.textContent = 'SOLO FLIGHT'; return; }
  status.textContent = 'CONNECTING';
  socket = io(serverUrl, { reconnection: true });
  socket.on('connect', () => { status.textContent = 'SKY CONNECTED'; statusDot.classList.add('online'); });
  socket.on('disconnect', () => { status.textContent = 'OFFLINE'; statusDot.classList.remove('online'); removePilots(); });
  socket.on('connect_error', () => { status.textContent = 'OFFLINE'; statusDot.classList.remove('online'); });
  socket.on('players', (players) => Object.entries(players).forEach(([id, state]) => updatePilot(id, state)));
  socket.on('player-moved', ({ id, ...state }) => updatePilot(id, state));
  socket.on('player-left', (id) => { if (remotePilots.has(id)) remotePilots.get(id).remove(); remotePilots.delete(id); });
}

const configuredServer = new URLSearchParams(location.search).get('server') || localStorage.getItem('glide-server') || '';
serverInput.value = configuredServer;
connect(configuredServer);
document.querySelector('#server-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const url = serverInput.value.trim();
  if (url && !/^https?:\/\//i.test(url)) { serverInput.setCustomValidity('Enter an HTTP or HTTPS URL.'); serverInput.reportValidity(); return; }
  serverInput.setCustomValidity('');
  localStorage.setItem('glide-server', url);
  connect(url);
  dialog.close();
});
serverInput.addEventListener('input', () => serverInput.setCustomValidity(''));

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
    this.editRevision = -1;
    this.collisionOptions = { radius: GlideCaveField.config.collisionRadius };
  },
  tick(time, delta) {
    if (!delta) return;
    const world = document.querySelector('#world').components['cave-world'];
    if (world && !world.ready) { speed = 0; return; }
    const seconds = Math.min(delta / 1000, 0.05);
    scene.camera.getWorldQuaternion(this.quaternion);
    this.direction.set(0, 0, -1).applyQuaternion(this.quaternion);
    const targetSpeed = brake ? 0 : thrust ? 28 : 0;
    speed += (targetSpeed - speed) * Math.min(1, seconds * (brake ? 2 : 0.45));
    if (targetSpeed === 0 && speed < 0.01) speed = 0;
    let terrainChanged = false;
    if (world && world.editRevision !== this.editRevision) {
      this.field = GlideCaveField.createField();
      world.edits.forEach((edit) => this.field.addEdit(edit));
      this.sampleTerrain = this.field.sample.bind(this.field);
      this.editRevision = world.editRevision;
      terrainChanged = true;
    }
    this.displacement.copy(this.direction).multiplyScalar(speed * seconds);
    this.previousPosition.copy(rig.object3D.position);
    if (speed > 0 || scene.is('vr-mode') || terrainChanged) {
      scene.camera.getWorldPosition(this.headPosition);
      const motion = GlideCollision.move(this.headPosition, this.displacement, this.sampleTerrain, this.collisionOptions);
      rig.object3D.position.x += motion.position.x - this.headPosition.x;
      rig.object3D.position.y += motion.position.y - this.headPosition.y;
      rig.object3D.position.z += motion.position.z - this.headPosition.z;
      this.collided = motion.collided;
    } else {
      this.collided = false;
    }
    const actualSpeed = rig.object3D.position.distanceTo(this.previousPosition) / seconds;
    const degrees = (Math.atan2(-this.direction.x, -this.direction.z) * 180 / Math.PI + 360) % 360;
    const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(degrees / 45) % 8];
    document.querySelector('#altitude').innerHTML = `${Math.round(rig.object3D.position.y)} <small>M</small>`;
    document.querySelector('#speed').innerHTML = `${String(Math.round(actualSpeed)).padStart(2, '0')} <small>M/S</small>`;
    document.querySelector('#heading').innerHTML = `${compass} <small>${String(Math.round(degrees) % 360).padStart(3, '0')}°</small>`;
    if (scene.is('vr-mode')) {
      const gesture = rollController.update(this.quaternion, time);
      if (gesture) action(gesture);
    }
    if (socket && socket.connected && time - lastBroadcast > 100) {
      this.rotation.setFromQuaternion(this.quaternion, 'YXZ');
      socket.emit('move', { position: { x: rig.object3D.position.x, y: rig.object3D.position.y, z: rig.object3D.position.z }, rotation: { x: THREE.MathUtils.radToDeg(this.rotation.x), y: THREE.MathUtils.radToDeg(this.rotation.y), z: THREE.MathUtils.radToDeg(this.rotation.z) } });
      lastBroadcast = time;
    }
  }
});
scene.setAttribute('flight-loop', '');
if (window.lucide) lucide.createIcons();