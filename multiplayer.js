(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideMultiplayer = factory();
})(globalThis, function () {
  const DEFAULT_SEED = '0 0 0';
  const ADJECTIVES = [
    'Amber', 'Brave', 'Brisk', 'Calm', 'Clear', 'Cool', 'Crisp', 'Dusk',
    'Early', 'Fair', 'Fleet', 'Fresh', 'Glad', 'Gold', 'Grand', 'Happy',
    'Keen', 'Kind', 'Light', 'Lucky', 'Merry', 'Mild', 'Neat', 'Noble',
    'Proud', 'Quick', 'Quiet', 'Rapid', 'Sharp', 'Shy', 'Sleek', 'Smart',
    'Soft', 'Solar', 'Still', 'Sunny', 'Swift', 'Tidy', 'True', 'Vivid',
    'Warm', 'Wild', 'Wise', 'Witty', 'Young', 'Zesty', 'Bold', 'Pale'
  ];
  const NOUNS = [
    'Acorn', 'Apple', 'Aspen', 'Basil', 'Birch', 'Brook', 'Cedar', 'Cloud',
    'Comet', 'Coral', 'Crane', 'Creek', 'Dawn', 'Delta', 'Drift', 'Eagle',
    'Ember', 'Fern', 'Finch', 'Flame', 'Flint', 'Frost', 'Glade', 'Grove',
    'Hawk', 'Heron', 'Ivory', 'Kite', 'Lark', 'Leaf', 'Lotus', 'Maple',
    'Marsh', 'Mist', 'Moon', 'Moss', 'North', 'Olive', 'Pearl', 'Pine',
    'Quill', 'Rain', 'Raven', 'Reed', 'Ridge', 'River', 'Robin', 'Sage',
    'Shore', 'Spark', 'Stone', 'Storm', 'Tide', 'Trail', 'Vale', 'Wave',
    'Wren', 'Wolf'
  ];

  function seedFromInput(raw) {
    const text = raw.trim();
    const parts = text.split(/\s+/);
    if (parts.length === 3 && parts.every((p) => /^-?\d+$/.test(p))) {
      return (Number(parts[0]) * 73856093 ^ Number(parts[1]) * 19349663 ^ Number(parts[2]) * 83492791) | 0;
    }
    const chars = [...text];
    if (chars.length !== 3) return null;
    let value = 0;
    for (const ch of chars) value = Math.imul(value ^ ch.codePointAt(0), 0x5bd1e995);
    return value | 0;
  }

  function settings(search, storage) {
    const params = new URLSearchParams(search);
    // An explicitly empty server means solo, including previously saved choices.
    const server = params.get('server') ?? storage.getItem('glide-server') ?? 'public';
    const seed = params.get('seed') ?? storage.getItem('glide-seed') ?? DEFAULT_SEED;
    const worldSeed = seedFromInput(seed);
    return { server, seed: worldSeed === null ? DEFAULT_SEED : seed, worldSeed: worldSeed ?? 0 };
  }

  function pick(list, random) {
    return list[Math.floor(random() * list.length)];
  }

  function generateName(random = Math.random) {
    return `${pick(ADJECTIVES, random)} ${pick(NOUNS, random)}`;
  }

  function cleanName(raw) {
    if (typeof raw !== 'string') return null;
    const name = raw.trim().replace(/\s+/g, ' ');
    if (!name || name.length > 24) return null;
    if (!/^[A-Za-z0-9][A-Za-z0-9 '\-]{0,23}$/.test(name)) return null;
    return name;
  }

  function loadName(storage) {
    const saved = cleanName(storage.getItem('glide-name'));
    if (saved) return saved;
    const name = generateName();
    storage.setItem('glide-name', name);
    return name;
  }

  function uniqueNames(count, random = Math.random) {
    const names = [];
    const used = new Set();
    while (names.length < count) {
      const name = generateName(random);
      if (used.has(name)) continue;
      used.add(name);
      names.push(name);
    }
    return names;
  }

  // The hosted relay routes arbitrary messages. Keep the same bounds and strip
  // extra properties here as on the optional Socket.IO server.
  function cleanPose(state) {
    function valid(vector, limit) {
      return vector && ['x', 'y', 'z'].every((axis) =>
        Number.isFinite(vector[axis]) && Math.abs(vector[axis]) <= limit
      );
    }
    if (!valid(state?.position, Number.MAX_SAFE_INTEGER / 1024) || !valid(state.rotation, 3600)) return null;
    const { position, rotation } = state;
    const pose = {
      position: { x: position.x, y: position.y, z: position.z },
      rotation: { x: rotation.x, y: rotation.y, z: rotation.z }
    };
    const name = cleanName(state.name);
    if (name) pose.name = name;
    return pose;
  }

  function cleanKnock(state) {
    if (!state || state.kind !== 'knock') return null;
    const dir = state.dir;
    if (!dir || !['x', 'y', 'z'].every((axis) => Number.isFinite(dir[axis]) && Math.abs(dir[axis]) <= 4)) return null;
    const length = Math.hypot(dir.x, dir.y, dir.z);
    if (length < 0.2 || length > 4) return null;
    const force = Number(state.force);
    if (!Number.isFinite(force) || force <= 0 || force > 60) return null;
    const seq = Number(state.seq);
    if (!Number.isInteger(seq) || seq < 0 || seq > 1e9) return null;
    return {
      kind: 'knock',
      dir: { x: dir.x / length, y: dir.y / length, z: dir.z / length },
      force,
      seq,
      cause: state.cause === 'bump' ? 'bump' : 'harpoon'
    };
  }

  // Open Rooms v1: https://open-rooms.dev/docs#websocket-protocol
  function joinPublicSky(seed, { online, offline, move, leave, knock }) {
    const url = `wss://relay.open-rooms.dev/rooms/redhendev-vr-glide-v1-${seed >>> 0}`;
    const peers = new Set();
    let ws, retry, heartbeat, lastPose;
    let delay = 1000;
    let sequence = 0;
    let connected = false;

    function sendPayload(payload, to = '*') {
      if (!connected || !peers.size || !payload || ws.readyState !== WebSocket.OPEN || ws.bufferedAmount > 4096) return;
      ws.send(JSON.stringify({
        v: 1, kind: 'message', id: String(++sequence), to, encrypted: false, payload
      }));
    }

    function send(to = '*') {
      if (!lastPose) return;
      sendPayload(lastPose, to);
    }

    function open() {
      ws = new WebSocket(url);
      let responsive = false;
      heartbeat = setInterval(() => {
        if (!responsive) { ws.close(); return; }
        responsive = false;
        if (ws.readyState === WebSocket.OPEN) ws.send('ping');
      }, 25000);
      ws.onopen = () => ws.send(JSON.stringify({ type: 'hello' }));
      ws.onmessage = ({ data }) => {
        if (data === 'pong') { responsive = true; return; }
        if (typeof data !== 'string' || data.length > 65536) return;
        let frame;
        try { frame = JSON.parse(data); } catch { return; }
        if (frame?.type === 'welcome') {
          responsive = connected = true;
          delay = 1000;
          for (const peer of frame.peers) if (peer.slug !== frame.self.slug) peers.add(peer.slug);
          online();
          send();
        } else if (frame?.type === 'peer:join') {
          peers.add(frame.peer.slug);
          // Late arrivals need a snapshot even if this tab is backgrounded.
          send([frame.peer.slug]);
        } else if (frame?.type === 'peer:leave') {
          peers.delete(frame.peer.slug);
          leave(frame.peer.slug);
        } else if (frame?.kind === 'message' && peers.has(frame.from)) {
          const pose = cleanPose(frame.payload);
          if (pose) {
            move(frame.from, pose);
            return;
          }
          const hit = cleanKnock(frame.payload);
          if (hit && knock) knock(frame.from, hit);
        }
      };
      ws.onclose = () => {
        clearInterval(heartbeat);
        connected = false;
        peers.clear();
        offline();
        retry = setTimeout(open, delay);
        delay = Math.min(delay * 2, 30000);
      };
    }

    open();
    return {
      move(pose) { lastPose = pose; send(); },
      knock(to, payload) {
        const hit = cleanKnock(payload);
        if (!hit || typeof to !== 'string' || !to) return;
        sendPayload(hit, [to]);
      },
      disconnect() {
        clearTimeout(retry);
        clearInterval(heartbeat);
        ws.onopen = ws.onclose = ws.onmessage = null;
        ws.close();
      }
    };
  }

  return { settings, seedFromInput, cleanPose, cleanKnock, joinPublicSky, generateName, cleanName, loadName, uniqueNames, ADJECTIVES, NOUNS };
});
