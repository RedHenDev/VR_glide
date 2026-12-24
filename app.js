/* global AFRAME, THREE, io, lucide */
AFRAME.registerComponent('glide-world', {
  init() {
    const world = this.el.object3D;
    const terrainMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true, side: THREE.DoubleSide });
    const foldMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, side: THREE.DoubleSide });
    const cloudMaterial = new THREE.MeshStandardMaterial({ color: 0xe7f4ed, roughness: 1, flatShading: true });
    const markerMaterial = new THREE.MeshStandardMaterial({ color: 0xf3cf88, roughness: 1, flatShading: true });
    const islands = [
      { x: 0, y: 0, z: -175, radius: 92, seed: 1, color: 0x83a795 },
      { x: -220, y: 32, z: -310, radius: 82, seed: 2, color: 0xb1b29a },
      { x: 235, y: 60, z: -365, radius: 110, seed: 3, color: 0x8db5a8 },
      { x: -70, y: 78, z: -560, radius: 118, seed: 4, color: 0x9db3a3 },
      { x: 290, y: 130, z: -690, radius: 100, seed: 5, color: 0xc3b9a2 },
      { x: -340, y: 140, z: -760, radius: 135, seed: 6, color: 0x88aa9a }
    ];
    const addVertex = (positions, colors, x, y, z, color) => {
      positions.push(x, y, z);
      colors.push(color.r, color.g, color.b);
    };
    const addQuad = (indices, first, second, third, fourth) => {
      indices.push(first, second, third, first, third, fourth);
    };
    const makeGeometry = (positions, colors, indices) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      return geometry;
    };
    const makeIsland = (island) => {
      const positions = [];
      const colors = [];
      const indices = [];
      const sides = 36;
      const rings = 7;
      const color = new THREE.Color(island.color);
      for (let ring = 0; ring <= rings; ring++) {
        const distance = ring / rings;
        for (let side = 0; side < sides; side++) {
          const angle = side / sides * Math.PI * 2;
          const edge = 1 + 0.09 * Math.sin(angle * 3 + island.seed) + 0.05 * Math.cos(angle * 5 - island.seed);
          const radius = island.radius * distance * edge;
          const hills = (1 - distance) * (8 + 5 * distance * Math.sin(angle * 3 + distance * 5 + island.seed));
          const shade = color.clone().multiplyScalar(0.92 + 0.09 * Math.sin(angle * 2 + ring + island.seed));
          addVertex(positions, colors, Math.cos(angle) * radius, hills, Math.sin(angle) * radius * 0.76, shade);
        }
      }
      for (let ring = 0; ring < rings; ring++) {
        for (let side = 0; side < sides; side++) {
          const next = (side + 1) % sides;
          addQuad(indices, ring * sides + side, (ring + 1) * sides + side, (ring + 1) * sides + next, ring * sides + next);
        }
      }
      const lower = positions.length / 3;
      for (let side = 0; side < sides; side++) {
        const angle = side / sides * Math.PI * 2;
        const edge = 1 + 0.09 * Math.sin(angle * 3 + island.seed) + 0.05 * Math.cos(angle * 5 - island.seed);
        addVertex(positions, colors, Math.cos(angle) * island.radius * edge * 0.68, -island.radius * 0.25, Math.sin(angle) * island.radius * edge * 0.52, color.clone().multiplyScalar(0.68));
      }
      const bottom = positions.length / 3;
      addVertex(positions, colors, 0, -island.radius * 0.43, 0, color.clone().multiplyScalar(0.56));
      for (let side = 0; side < sides; side++) {
        const next = (side + 1) % sides;
        addQuad(indices, rings * sides + side, lower + side, lower + next, rings * sides + next);
        indices.push(lower + side, bottom, lower + next);
      }
      const mesh = new THREE.Mesh(makeGeometry(positions, colors, indices), terrainMaterial);
      mesh.position.set(island.x, island.y, island.z);
      world.add(mesh);
    };
    const makeFold = (island, radiusX, radiusY, width, rotation) => {
      const positions = [];
      const colors = [];
      const indices = [];
      const segments = 96;
      const light = new THREE.Color(0xe4ddca);
      const side = new THREE.Color(0xb9a999);
      for (let segment = 0; segment <= segments; segment++) {
        const angle = segment / segments * Math.PI * 2;
        const twist = 0.45 * Math.sin(angle * 2 + island.seed);
        const bulge = 1 + 0.08 * Math.sin(angle * 3 + island.seed);
        const centerX = Math.cos(angle) * radiusX * bulge;
        const centerY = Math.sin(angle) * radiusY * bulge;
        const centerZ = Math.sin(angle * 2 + island.seed) * 12;
        for (const [across, thickness] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const radial = across * width * Math.cos(twist) - thickness * 3 * Math.sin(twist);
          const depth = across * width * Math.sin(twist) + thickness * 3 * Math.cos(twist);
          addVertex(positions, colors, centerX + Math.cos(angle) * radial, centerY + Math.sin(angle) * radial, centerZ + depth, thickness > 0 ? light : side);
        }
      }
      for (let segment = 0; segment < segments; segment++) {
        for (let edge = 0; edge < 4; edge++) {
          const next = (edge + 1) % 4;
          addQuad(indices, segment * 4 + edge, (segment + 1) * 4 + edge, (segment + 1) * 4 + next, segment * 4 + next);
        }
      }
      const fold = new THREE.Mesh(makeGeometry(positions, colors, indices), foldMaterial);
      fold.position.set(island.x, island.y + radiusY * 0.9, island.z + 15);
      fold.rotation.y = rotation;
      world.add(fold);
    };
    islands.forEach(makeIsland);
    makeFold(islands[0], 63, 68, 13, -0.08);
    makeFold(islands[1], 48, 62, 11, 0.4);
    makeFold(islands[2], 83, 96, 17, -0.35);
    makeFold(islands[3], 90, 110, 17, 0.25);
    makeFold(islands[4], 68, 84, 13, -0.4);
    makeFold(islands[5], 105, 125, 19, 0.3);

    const markers = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.7, 1.1, 1, 6), markerMaterial, islands.length * 7);
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    islands.forEach((island, islandIndex) => {
      for (let marker = 0; marker < 7; marker++) {
        const angle = marker / 7 * Math.PI * 2 + island.seed;
        const distance = island.radius * (0.45 + 0.1 * Math.sin(marker * 5 + island.seed));
        const height = 4 + (marker % 3) * 2;
        position.set(island.x + Math.cos(angle) * distance, island.y + height * 0.5 + 6, island.z + Math.sin(angle) * distance * 0.76);
        scale.set(1.2, height, 1.2);
        matrix.compose(position, quaternion, scale);
        markers.setMatrixAt(islandIndex * 7 + marker, matrix);
      }
    });
    world.add(markers);
    const clouds = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), cloudMaterial, 28);
    for (let index = 0; index < 28; index++) {
      position.set(Math.sin(index * 27.1) * 520, -58 + (index % 4) * 4, 60 - index * 34);
      scale.set(50 + index % 4 * 12, 4 + index % 3, 25 + index % 3 * 8);
      matrix.compose(position, quaternion, scale);
      clouds.setMatrixAt(index, matrix);
    }
    world.add(clouds);
    const cloudSea = new THREE.Mesh(new THREE.PlaneGeometry(3200, 3200), new THREE.MeshStandardMaterial({ color: 0x9bc7bf, roughness: 1 }));
    cloudSea.rotation.x = -Math.PI / 2;
    cloudSea.position.y = -75;
    world.add(cloudSea);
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
  if (name === 'thrust') { thrust = !thrust; if (thrust) document.body.classList.add('in-flight'); notify(`THRUST ${thrust ? 'ON' : 'OFF'}`); }
  if (name === 'brake') { brake = !brake; notify(`BRAKE ${brake ? 'ON' : 'OFF'}`); }
  if (name === 'reset') { rig.object3D.position.set(0, 30, 55); speed = 0; thrust = false; brake = false; document.body.classList.remove('in-flight'); notify('FLIGHT RESET'); }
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