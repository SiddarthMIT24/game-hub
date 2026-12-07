const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { Chess } = require('chess.js');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static('public'));

const rooms = {}; // code -> { players: [socketId], game: Chess }

function newCode() {
  let c;
  do { c = Math.random().toString(36).slice(2, 6).toUpperCase(); } while (rooms[c]);
  return c;
}

// Everything the clients need to draw the board. Server is the referee.
function state(room) {
  const g = room.game;
  const mate = g.isCheckmate();
  return {
    fen: g.fen(),
    turn: g.turn(),
    check: g.inCheck(),
    moves: g.moves({ verbose: true }).map(m => ({ from: m.from, to: m.to })),
    over: g.isGameOver(),
    result: mate ? (g.turn() === 'w' ? 'Black' : 'White') + ' wins by checkmate'
                 : g.isGameOver() ? 'Draw' : null,
    players: room.players.length
  };
}

io.on('connection', socket => {
  socket.on('create', cb => {
    const code = newCode();
    rooms[code] = { players: [socket.id], game: new Chess() };
    socket.join(code);
    socket.data.room = code;
    cb({ ok: true, code, color: 'w' });
    io.to(code).emit('state', state(rooms[code]));
  });

  socket.on('join', (code, cb) => {
    code = String(code || '').toUpperCase();
    const room = rooms[code];
    if (!room) return cb({ ok: false, error: 'Room not found' });
    if (room.players.length >= 2) return cb({ ok: false, error: 'Room is full' });
    room.players.push(socket.id);
    socket.join(code);
    socket.data.room = code;
    cb({ ok: true, code, color: 'b' });
    io.to(code).emit('state', state(room));
  });

  socket.on('move', m => {
    const code = socket.data.room;
    const room = rooms[code];
    if (!room || room.players.length < 2) return;
    const myColor = room.players.indexOf(socket.id) === 0 ? 'w' : 'b';
    if (room.game.turn() !== myColor) return; // not your turn
    try {
      room.game.move({ from: m.from, to: m.to, promotion: m.promotion || 'q' });
    } catch { return; } // illegal move ignored
    io.to(code).emit('state', state(room));
  });

  socket.on('disconnect', () => {
    const code = socket.data.room;
    if (!code || !rooms[code]) return;
    io.to(code).emit('left');
    delete rooms[code];
  });
});

server.listen(process.env.PORT || 3000, () => console.log('Running on http://localhost:3000'));
