const http = require('node:http');
const { Server } = require('socket.io');

function validVector(vector, limit) {
  return vector && ['x', 'y', 'z'].every((axis) =>
    typeof vector[axis] === 'number' && Number.isFinite(vector[axis]) && Math.abs(vector[axis]) <= limit
  );
}

function createServer() {
  const server = http.createServer((request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ service: 'vr-glide', status: 'ok' }));
  });
  const io = new Server(server, { cors: { origin: '*' } });
  const players = new Map();

  io.on('connection', (socket) => {
    socket.emit('players', Object.fromEntries(players));

    socket.on('move', (state) => {
      if (!state || !validVector(state.position, Number.MAX_SAFE_INTEGER / 1024) || !validVector(state.rotation, 3600)) return;
      const cleanState = {
        position: { x: state.position.x, y: state.position.y, z: state.position.z },
        rotation: { x: state.rotation.x, y: state.rotation.y, z: state.rotation.z }
      };
      players.set(socket.id, cleanState);
      socket.broadcast.emit('player-moved', { id: socket.id, ...cleanState });
    });

    socket.on('disconnect', () => {
      players.delete(socket.id);
      socket.broadcast.emit('player-left', socket.id);
    });
  });

  return { server, io };
}

if (require.main === module) {
  const { server } = createServer();
  const port = process.env.PORT || 3000;
  server.listen(port, () => console.log(`VR Glide relay listening on ${port}`));
}

module.exports = { createServer };