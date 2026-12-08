// Thin entry point: serves the site and wires up every game module.
// To add a game (ludo, racing, hockey...): create games/<name>.js with
// exists / register / join / leave (and optional init), then add it to GAMES.
const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const GAMES = [require('./games/chess'), require('./games/uno')];

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static(path.join(__dirname, 'public')));

// Room codes must be unique across ALL games, so one Join box works for everything.
function newCode() {
  let c;
  do { c = Math.random().toString(36).slice(2, 6).toUpperCase(); } while (GAMES.some(g => g.exists(c)));
  return c;
}

GAMES.forEach(g => g.init && g.init(io));

io.on('connection', socket => {
  GAMES.forEach(g => g.register(io, socket, newCode));

  socket.on('join', (code, cb) => {
    const reply = typeof cb === 'function' ? cb : () => {};
    const clean = String(code || '').toUpperCase().trim();
    const game = GAMES.find(g => g.exists(clean));
    if (!game) return reply({ ok: false, error: 'Room not found' });
    game.join(io, socket, clean, reply);
  });

  const leaveAll = () => GAMES.forEach(g => g.leave(io, socket));
  socket.on('leave', leaveAll);
  socket.on('disconnect', leaveAll);
});

server.listen(process.env.PORT || 3000, () => console.log('Running on http://localhost:3000'));
