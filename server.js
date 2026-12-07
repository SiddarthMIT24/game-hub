const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { Chess } = require('chess.js');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static('public'));

const rooms = {};

function newCode() {
  let c;
  do { c = Math.random().toString(36).slice(2, 6).toUpperCase(); } while (rooms[c]);
  return c;
}

function getResult(room) {
  if (room.outcome) return room.outcome;
  const g = room.game;
  if (!g.isGameOver()) return null;
  if (g.isCheckmate()) return (g.turn() === 'w' ? 'Black' : 'White') + ' wins by checkmate';
  if (g.isStalemate()) return 'Draw by stalemate';
  if (g.isThreefoldRepetition()) return 'Draw by threefold repetition';
  if (g.isInsufficientMaterial()) return 'Draw by insufficient material';
  return 'Draw (50-move rule)';
}

function buildState(room) {
  const g = room.game;
  const history = g.history({ verbose: true });
  const last = history[history.length - 1] || null;
  const result = getResult(room);

  return {
    fen: g.fen(),
    turn: g.turn(),
    check: g.inCheck(),
    moves: g.moves({ verbose: true }).map(m => ({
      from: m.from,
      to: m.to,
      promotion: m.promotion || null,
      captured: Boolean(m.captured)
    })),
    lastMove: last ? { from: last.from, to: last.to, captured: Boolean(last.captured) } : null,
    sanHistory: g.history(),
    over: Boolean(result),
    result,
    drawOfferedBy: room.drawOfferedBy,
    players: room.players.length
  };
}

io.on('connection', socket => {
  socket.on('create', cb => {
    const code = newCode();
    rooms[code] = {
      players: [socket.id],
      game: new Chess(),
      outcome: null,
      drawOfferedBy: null
    };
    socket.join(code);
    socket.data.room = code;
    cb({ ok: true, code, color: 'w' });
    io.to(code).emit('state', buildState(rooms[code]));
  });

  socket.on('join', (code, cb) => {
    code = String(code || '').toUpperCase().trim();
    const room = rooms[code];
    if (!room) return cb({ ok: false, error: 'Room not found' });
    if (room.players.length >= 2) return cb({ ok: false, error: 'Room is full' });
    room.players.push(socket.id);
    socket.join(code);
    socket.data.room = code;
    cb({ ok: true, code, color: 'b' });
    io.to(code).emit('state', buildState(room));
  });

  socket.on('move', m => {
    const code = socket.data.room;
    const room = rooms[code];
    if (!room || room.players.length < 2 || room.outcome) return;

    const idx = room.players.indexOf(socket.id);
    const myColor = idx === 0 ? 'w' : idx === 1 ? 'b' : null;
    if (!myColor || room.game.turn() !== myColor) return;

    const promo = ['q', 'r', 'b', 'n'].includes(m.promotion) ? m.promotion : 'q';
    try {
      room.game.move({ from: m.from, to: m.to, promotion: promo });
      room.drawOfferedBy = null;
    } catch {
      return;
    }
    io.to(code).emit('state', buildState(room));
  });

  socket.on('resign', () => {
    const code = socket.data.room;
    const room = rooms[code];
    if (!room || room.players.length < 2 || room.outcome) return;
    const idx = room.players.indexOf(socket.id);
    if (idx === -1) return;
    room.outcome = (idx === 0 ? 'Black' : 'White') + ' wins by resignation';
    io.to(code).emit('state', buildState(room));
  });

  socket.on('offerDraw', () => {
    const code = socket.data.room;
    const room = rooms[code];
    if (!room || room.players.length < 2 || room.outcome) return;
    const idx = room.players.indexOf(socket.id);
    if (idx !== -1) {
      room.drawOfferedBy = idx === 0 ? 'w' : 'b';
      io.to(code).emit('state', buildState(room));
    }
  });

  socket.on('respondDraw', accept => {
    const code = socket.data.room;
    const room = rooms[code];
    if (!room || !room.drawOfferedBy || room.outcome) return;
    const idx = room.players.indexOf(socket.id);
    const responderColor = idx === 0 ? 'w' : idx === 1 ? 'b' : null;
    if (!responderColor || responderColor === room.drawOfferedBy) return;

    if (accept) room.outcome = 'Draw by agreement';
    room.drawOfferedBy = null;
    io.to(code).emit('state', buildState(room));
  });

  socket.on('rematch', () => {
    const code = socket.data.room;
    const room = rooms[code];
    if (!room || room.players.length < 2) return;
    room.game = new Chess();
    room.outcome = null;
    room.drawOfferedBy = null;
    io.to(code).emit('state', buildState(room));
  });

  socket.on('disconnect', () => {
    const code = socket.data.room;
    if (!code || !rooms[code]) return;
    io.to(code).emit('left');
    delete rooms[code];
  });
});

server.listen(process.env.PORT || 3000, () => console.log('Running on http://localhost:3000'));