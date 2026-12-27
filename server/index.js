const http = require('node:http');
const { Server } = require('socket.io');
const { cleanPose, cleanKnock } = require('../multiplayer');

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
      const cleanState = cleanPose(state);
      if (!cleanState) return;
      players.set(socket.id, cleanState);
      socket.broadcast.emit('player-moved', { id: socket.id, ...cleanState });
    });

    socket.on('knock', (state) => {
      const hit = cleanKnock(state);
      const target = state && state.to;
      if (!hit || typeof target !== 'string' || target === socket.id || !io.sockets.sockets.has(target)) return;
      io.to(target).emit('knock', { id: socket.id, ...hit });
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