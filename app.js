/* global AFRAME, THREE, io, lucide */
AFRAME.registerComponent('glide-world', {
  init() {
    const world = this.el.object3D;
    const rock = new THREE.MeshStandardMaterial({ color: 0x9a9c83, roughness: 1, flatShading: true });
    const rockLight = new THREE.MeshStandardMaterial({ color: 0xb9b8a0, roughness: 1, flatShading: true });
    const grass = new THREE.MeshStandardMaterial({ color: 0x738d75, roughness: 1, flatShading: true });
    const cloud = new THREE.MeshStandardMaterial({ color: 0xf3f3df, roughness: 1, flatShading: true });
    const boulder = new THREE.IcosahedronGeometry(1, 1);
    const addRock = (x, y, z, sx, sy, sz, material = rock) => {
      const mesh = new THREE.Mesh(boulder, material);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      world.add(mesh);
    };
    const island = (x, z, scale) => {
      addRock(x, -6 * scale, z, 27 * scale, 12 * scale, 21 * scale);
      addRock(x, 1 * scale, z, 26 * scale, 4 * scale, 20 * scale, grass);
      addRock(x - 9 * scale, 4 * scale, z - 2 * scale, 10 * scale, 5 * scale, 7 * scale, grass);
    };
    const arch = (x, y, z, radius, thickness, tilt = 0) => {
      const group = new THREE.Group();
      group.position.set(x, y, z);
      group.rotation.z = tilt;
      for (let index = 0; index < 18; index++) {
        const angle = index / 18 * Math.PI * 2;
        const mesh = new THREE.Mesh(boulder, index % 3 ? rock : rockLight);
        mesh.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, Math.sin(index * 3) * thickness * 0.18);
        mesh.scale.set(thickness * (1 + (index % 3) * 0.08), thickness * 1.1, thickness * 0.85);
        mesh.rotation.z = angle;
        group.add(mesh);
      }
      world.add(group);
    };
    const water = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), new THREE.MeshStandardMaterial({ color: 0x73aaa4, roughness: 0.88, metalness: 0.05 }));
    water.rotation.x = -Math.PI / 2;
    water.position.y = -10;
    world.add(water);
    island(0, -85, 1.6); island(-87, -150, 1.3); island(100, -190, 1.7); island(-165, -285, 2.1); island(80, -360, 2.3); island(200, -440, 2);
    arch(0, 39, -85, 26, 7, -0.12); arch(-83, 34, -150, 21, 6, 0.22); arch(100, 53, -190, 34, 8, 0.15); arch(80, 72, -360, 43, 10, -0.18);
    addRock(125, 29, -220, 22, 38, 21); addRock(-160, 23, -310, 35, 38, 30, rockLight);
    for (let index = 0; index < 16; index++) {
      const x = Math.sin(index * 27.1) * 280;
      const z = -60 - index * 36;
      addRock(x, 95 + (index % 4) * 13, z, 24 + index % 4 * 5, 3.5, 8, cloud);
      addRock(x + 13, 98 + (index % 4) * 13, z, 13, 5, 7, cloud);
    }
  }
});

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
let rollReady = true;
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
  if (name === 'thrust') { thrust = !thrust; notify(`THRUST ${thrust ? 'ON' : 'OFF'}`); }
  if (name === 'brake') { brake = !brake; notify(`BRAKE ${brake ? 'ON' : 'OFF'}`); }
  if (name === 'reset') { rig.object3D.position.set(0, 30, 55); speed = 0; thrust = false; brake = false; notify('FLIGHT RESET'); }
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
  const forward = new THREE.Vector3();
  camera.object3D.getWorldDirection(forward);
  const yaw = Math.atan2(-forward.x, -forward.z);
  panel.object3D.position.set(-Math.sin(yaw) * 1.8, camera.object3D.position.y - 0.5, -Math.cos(yaw) * 1.8);
  panel.object3D.rotation.y = yaw;
  panel.setAttribute('visible', true);
  document.querySelector('#gaze').setAttribute('visible', true);
});
scene.addEventListener('exit-vr', () => { document.querySelector('#vr-panel').setAttribute('visible', false); document.querySelector('#gaze').setAttribute('visible', false); });

function removePilots() {
  remotePilots.forEach((pilot) => pilot.remove());
  remotePilots.clear();
}

function updatePilot(id, state) {
  let pilot = remotePilots.get(id);
  if (!pilot) {
    pilot = document.createElement('a-entity');
    pilot.innerHTML = '<a-cone color="#e2f45d" radius-bottom="0.7" radius-top="0" height="2.4" rotation="-90 0 0"></a-cone><a-box color="#f0f3db" width="3.5" height="0.12" depth="0.55"></a-box>';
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
  init() { this.direction = new THREE.Vector3(); this.right = new THREE.Vector3(); this.up = new THREE.Vector3(); this.rotation = new THREE.Euler(); this.quaternion = new THREE.Quaternion(); },
  tick(time, delta) {
    if (!delta) return;
    const seconds = Math.min(delta / 1000, 0.05);
    camera.object3D.getWorldQuaternion(this.quaternion);
    this.direction.set(0, 0, -1).applyQuaternion(this.quaternion);
    const targetSpeed = brake ? 0 : thrust ? 28 : 0;
    speed += (targetSpeed - speed) * Math.min(1, seconds * (brake ? 2 : 0.45));
    rig.object3D.position.addScaledVector(this.direction, speed * seconds);
    rig.object3D.position.y = Math.max(2, Math.min(400, rig.object3D.position.y));
    rig.object3D.position.x = THREE.MathUtils.clamp(rig.object3D.position.x, -1500, 1500);
    rig.object3D.position.z = THREE.MathUtils.clamp(rig.object3D.position.z, -1500, 1500);
    const degrees = (Math.atan2(-this.direction.x, -this.direction.z) * 180 / Math.PI + 360) % 360;
    const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(degrees / 45) % 8];
    document.querySelector('#altitude').innerHTML = `${Math.round(rig.object3D.position.y)} <small>M</small>`;
    document.querySelector('#speed').innerHTML = `${String(Math.round(speed)).padStart(2, '0')} <small>M/S</small>`;
    document.querySelector('#heading').innerHTML = `${compass} <small>${String(Math.round(degrees) % 360).padStart(3, '0')}°</small>`;
    if (scene.is('vr-mode')) {
      this.right.set(1, 0, 0).applyQuaternion(this.quaternion);
      this.up.set(0, 1, 0).applyQuaternion(this.quaternion);
      const roll = Math.atan2(this.right.y, this.up.y) * 180 / Math.PI;
      if (Math.abs(roll) < 15) rollReady = true;
      else if (rollReady && Math.abs(roll) > 40 && Math.abs(this.direction.y) < 0.85) { action(roll > 0 ? 'thrust' : 'brake'); rollReady = false; }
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