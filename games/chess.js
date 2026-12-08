// Chess: rooms, rules (via chess.js), clocks, draw offers, resign, rematch.
// Same interface as the other games: exists / register / join / leave / init.
const { Chess } = require('chess.js');

const ALLOWED_MINUTES = [2, 5, 10, 15, 20, 30];
const rooms = {};

const asCallback = cb => (typeof cb === 'function' ? cb : () => {});

function syncClock(room) {
  if (!room.clockMs || !room.started || room.outcome || !room.lastTick) return;
  const now = Date.now();
  const elapsed = now - room.lastTick;
  const active = room.game.turn(); // 'w' or 'b'
  room.clockMs[active] = Math.max(0, room.clockMs[active] - elapsed);
  if (room.clockMs[active] === 0) {
    room.outcome = (active === 'w' ? 'Black' : 'White') + ' wins on time';
  }
  room.lastTick = now;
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
  syncClock(room);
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
    players: Object.keys(room.seats).filter(k => room.seats[k]).length,
    started: room.started,
    timeMinutes: room.timeMinutes,
    clockMs: room.clockMs ? { ...room.clockMs } : null,
    lastTick: room.lastTick,
    serverNow: Date.now()
  };
}

function resetMatch(room) {
  room.game = new Chess();
  room.outcome = null;
  room.drawOfferedBy = null;
  room.started = Boolean(room.seats.w && room.seats.b);
  room.clockMs = room.timeMinutes
    ? { w: room.timeMinutes * 60 * 1000, b: room.timeMinutes * 60 * 1000 }
    : null;
  room.lastTick = null; // Stays paused until White's first move
}

function join(io, socket, code, reply) {
  const room = rooms[code];
  if (!room) return reply({ ok: false, error: 'Room not found' });

  const openColor = !room.seats.w ? 'w' : (!room.seats.b ? 'b' : null);
  if (!openColor) return reply({ ok: false, error: 'Room is full' });

  room.seats[openColor] = socket.id;
  room.started = true;
  room.lastTick = null; // Clocks start only after White makes the first move

  socket.join(code);
  socket.data.room = code;
  socket.data.color = openColor;

  reply({ ok: true, code, color: openColor, gameType: 'chess' });
  io.to(code).emit('state', buildState(room));
}

function leave(io, socket) {
  const code = socket.data.room;
  const room = rooms[code];
  if (!room) return;
  socket.leave(code);
  socket.data.room = null;
  socket.data.color = null;
  io.to(code).emit('left'); // tell the opponent
  delete rooms[code];
}

function register(io, socket, newCode) {
  socket.on('create', (opts, cb) => {
    const reply = asCallback(cb);
    const { minutes, colorChoice } = opts && typeof opts === 'object' ? opts : {};
    const mins = ALLOWED_MINUTES.includes(Number(minutes)) ? Number(minutes) : 10;
    const hostColor = colorChoice === 'w' || colorChoice === 'b'
      ? colorChoice
      : (Math.random() < 0.5 ? 'w' : 'b');

    const code = newCode();
    const room = {
      code,
      timeMinutes: mins,
      seats: { w: null, b: null },
      game: new Chess(),
      outcome: null,
      drawOfferedBy: null,
      started: false,
      clockMs: { w: mins * 60 * 1000, b: mins * 60 * 1000 },
      lastTick: null
    };
    room.seats[hostColor] = socket.id;
    rooms[code] = room;

    socket.join(code);
    socket.data.room = code;
    socket.data.color = hostColor;

    reply({ ok: true, code, color: hostColor, gameType: 'chess' });
    io.to(code).emit('state', buildState(room));
  });

  socket.on('move', m => {
    const room = rooms[socket.data.room];
    if (!room || !room.started || room.outcome || !m || typeof m !== 'object') return;
    syncClock(room);
    if (room.outcome) {
      io.to(room.code).emit('state', buildState(room));
      return;
    }

    const myColor = socket.data.color;
    if (!myColor || room.seats[myColor] !== socket.id) return;
    if (room.game.turn() !== myColor) return;

    const promo = ['q', 'r', 'b', 'n'].includes(m.promotion) ? m.promotion : 'q';
    try {
      room.game.move({ from: m.from, to: m.to, promotion: promo });
      room.drawOfferedBy = null;
      room.lastTick = Date.now();
    } catch {
      return;
    }
    io.to(room.code).emit('state', buildState(room));
  });

  socket.on('resign', () => {
    const room = rooms[socket.data.room];
    if (!room || !room.started || room.outcome) return;
    syncClock(room);
    const myColor = socket.data.color;
    if (room.seats[myColor] !== socket.id) return;
    room.outcome = (myColor === 'w' ? 'Black' : 'White') + ' wins by resignation';
    io.to(room.code).emit('state', buildState(room));
  });

  socket.on('offerDraw', () => {
    const room = rooms[socket.data.room];
    if (!room || !room.started || room.outcome) return;
    const myColor = socket.data.color;
    if (room.seats[myColor] === socket.id) {
      room.drawOfferedBy = myColor;
      io.to(room.code).emit('state', buildState(room));
    }
  });

  socket.on('respondDraw', accept => {
    const room = rooms[socket.data.room];
    if (!room || !room.drawOfferedBy || room.outcome) return;
    const myColor = socket.data.color;
    if (room.seats[myColor] !== socket.id || myColor === room.drawOfferedBy) return;

    if (accept) room.outcome = 'Draw by agreement';
    room.drawOfferedBy = null;
    io.to(room.code).emit('state', buildState(room));
  });

  socket.on('rematch', () => {
    const room = rooms[socket.data.room];
    if (!room || !(room.seats.w && room.seats.b)) return;
    if (!getResult(room)) return; // rematch only after a game has ended
    resetMatch(room);
    io.to(room.code).emit('state', buildState(room));
  });
}

// Runs once: ends games on time even if nobody clicks anything.
function init(io) {
  setInterval(() => {
    for (const code of Object.keys(rooms)) {
      const room = rooms[code];
      if (!room.started || room.outcome || !room.clockMs || !room.lastTick) continue;
      syncClock(room);
      if (room.outcome) io.to(code).emit('state', buildState(room));
    }
  }, 500);
}

module.exports = { exists: code => Boolean(rooms[code]), register, join, leave, init };
