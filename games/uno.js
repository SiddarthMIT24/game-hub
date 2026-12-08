// games/uno.js — Server-authoritative Blazing 8s (UNO) for 2-10 players.
const COLORS = ['red', 'blue', 'green', 'yellow'];
const NUMBERS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const ACTIONS = ['skip', 'reverse', 'swap'];
const DRAW_VALUES = ['draw2', 'draw4'];

const rooms = {};
const socketRoom = {};
const TURN_MS = 30000; // 30s per turn; if time runs out: +1 card and the turn is skipped

function advance(g, steps = 1) {
  g.turn = nextIdx(g, steps);
  g.deadline = Date.now() + TURN_MS;
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function drawCountOf(value) {
  if (value === 'draw2') return 2;
  if (value === 'draw4') return 4;
  const parsed = Number(String(value || '').replace('+', ''));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 2;
}

function makeDeck(playerCount) {
  const decks = playerCount <= 3 ? 1 : playerCount <= 6 ? 2 : 3;
  const deck = [];
  let nextId = 1;

  for (let d = 0; d < decks; d++) {
    for (const color of COLORS) {
      for (const n of NUMBERS) {
        deck.push({ id: nextId++, kind: 'num', color, value: n });
        if (n !== '0') {
          deck.push({ id: nextId++, kind: 'num', color, value: n });
        }
      }
      for (const act of ACTIONS) {
        deck.push({ id: nextId++, kind: 'action', color, value: act });
        deck.push({ id: nextId++, kind: 'action', color, value: act });
      }
      for (const dv of DRAW_VALUES) {
        deck.push({ id: nextId++, kind: 'draw', color, value: dv, drawCount: drawCountOf(dv) });
        deck.push({ id: nextId++, kind: 'draw', color, value: dv, drawCount: drawCountOf(dv) });
      }
    }
    for (let w = 0; w < 4; w++) {
      deck.push({ id: nextId++, kind: 'wild', color: null, value: 'color' });
    }
  }
  return shuffle(deck);
}

function pushLog(g, text) {
  g.log.push(text);
  if (g.log.length > 35) g.log.shift();
}

function topCard(g) {
  return g.discard[g.discard.length - 1] || null;
}

function reshuffleIfNeeded(g) {
  if (g.deck.length > 0 || g.discard.length <= 1) return;
  const top = g.discard.pop();
  g.deck = shuffle(g.discard);
  g.discard = [top];
}

function drawCards(g, pid, count) {
  const drawn = [];
  for (let i = 0; i < count; i++) {
    if (g.deck.length === 0) reshuffleIfNeeded(g);
    if (g.deck.length === 0) break;
    const card = g.deck.pop();
    g.hands[pid].push(card);
    drawn.push(card);
  }
  return drawn;
}

function nextIdx(g, steps = 1) {
  const n = g.order.length;
  return (((g.turn + g.dir * steps) % n) + n) % n;
}

function canPlay(g, card) {
  if (!card) return false;
  if (card.kind === 'wild') return true;
  const top = topCard(g);
  return card.color === g.suit || (top && card.value === top.value);
}

function startRound(room) {
  const order = room.players.map(p => p.id);
  const deck = makeDeck(order.length);
  const hands = {};

  for (const pid of order) {
    hands[pid] = deck.splice(0, 7);
  }

  let starter = null;
  while (deck.length > 0) {
    const c = deck.pop();
    if (c.kind === 'num') {
      starter = c;
      break;
    }
    deck.unshift(c);
  }
  if (!starter) starter = deck.pop();

  room.game = {
    order,
    hands,
    deck,
    discard: [starter],
    suit: starter.color || COLORS[0],
    turn: 0,
    dir: 1,
    drawn: false,
    winner: null,
    log: [],
    deadline: Date.now() + TURN_MS
  };
  pushLog(room.game, `Match started (${order.length} players). Top: ${starter.value} (${starter.color})`);
}

function playerName(room, pid) {
  const p = room.players.find(x => x.id === pid);
  return p ? p.name : 'Player';
}

function publicState(room, playerIdx) {
  const me = room.players[playerIdx];
  const myId = me ? me.id : null;
  const g = room.game;

  const base = {
    gameType: 'uno',
    code: room.code,
    max: room.max,
    started: Boolean(g),
    host: room.players.length > 0 && room.players[0].id === myId,
    lobby: room.players.map((p, idx) => ({
      idx,
      name: p.name,
      you: p.id === myId,
      host: idx === 0
    }))
  };

  if (!g) return base;

  const hand = myId && g.hands[myId] ? g.hands[myId] : [];
  const curId = g.order[g.turn];
  const myTurn = Boolean(myId && !g.winner && curId === myId);
  const playable = myTurn ? hand.filter(c => canPlay(g, c)).map(c => c.id) : [];

  const players = g.order.map((pid, idx) => ({
    idx,
    name: playerName(room, pid),
    count: (g.hands[pid] || []).length,
    you: pid === myId,
    turn: !g.winner && pid === curId
  }));

  return {
    ...base,
    hand,
    players,
    top: topCard(g),
    suit: g.suit,
    dir: g.dir,
    deck: g.deck.length,
    myTurn,
    drawn: g.drawn,
    playable,
    winner: g.winner ? playerName(room, g.winner) : null,
    youWon: Boolean(g.winner && g.winner === myId),
    turnMsLeft: g.winner ? null : Math.max(0, g.deadline - Date.now()),
    log: g.log.slice(-6)
  };
}

function broadcast(io, room) {
  room.players.forEach((p, idx) => {
    io.to(p.id).emit('state', publicState(room, idx));
  });
}

function playCard(room, pid, payload) {
  const g = room.game;
  if (!g || g.winner) return 'Game is not active';
  if (g.order[g.turn] !== pid) return 'Not your turn';

  const cardId = payload && payload.id;
  const hand = g.hands[pid] || [];
  const i = hand.findIndex(c => c.id === cardId);
  if (i < 0) return 'Card not in your hand';

  const card = hand[i];
  if (!canPlay(g, card)) return 'That card cannot be played now';

  let chosenSuit = card.color;
  if (card.kind === 'wild') {
    if (!payload || !COLORS.includes(payload.color)) {
      return 'Pick a color: red, blue, green, or yellow';
    }
    chosenSuit = payload.color;
  }

  hand.splice(i, 1);
  g.discard.push(card);
  g.suit = chosenSuit;
  g.drawn = false;

  pushLog(g, `${playerName(room, pid)} played ${card.value} (${chosenSuit})`);

  if (hand.length === 0) {
    g.winner = pid;
    pushLog(g, `${playerName(room, pid)} has no cards left and wins!`);
    return null;
  }

  let steps = 1;
  if (card.value === 'skip') {
    steps = 2;
    pushLog(g, 'Next player skipped');
  } else if (card.value === 'reverse') {
    if (g.order.length === 2) {
      steps = 2;
    } else {
      g.dir *= -1;
      pushLog(g, 'Direction reversed');
    }
  } else if (card.value === 'swap') {
    const nextPlayerId = g.order[nextIdx(g, 1)];
    if (nextPlayerId && nextPlayerId !== pid) {
      [g.hands[pid], g.hands[nextPlayerId]] = [g.hands[nextPlayerId], g.hands[pid]];
      pushLog(g, `${playerName(room, pid)} swapped entire hand with ${playerName(room, nextPlayerId)}`);
    }
  } else if (card.kind === 'draw') {
    const amount = card.drawCount || drawCountOf(card.value);
    for (const oppId of g.order) {
      if (oppId === pid) continue;
      drawCards(g, oppId, amount);
    }
    pushLog(g, `${playerName(room, pid)} played +${amount} — every opponent immediately got ${amount} cards`);
  }

  advance(g, steps);
  return null;
}

function drawAction(room, pid) {
  const g = room.game;
  if (!g || g.winner) return 'Game is not active';
  if (g.order[g.turn] !== pid) return 'Not your turn';
  if (g.drawn) return 'Play the drawn card or pass';

  const [c] = drawCards(g, pid, 1);
  pushLog(g, `${playerName(room, pid)} drew 1 card`);

  if (c && canPlay(g, c)) {
    g.drawn = true;
  } else {
    g.drawn = false;
    advance(g, 1);
  }
  return null;
}

function passAction(room, pid) {
  const g = room.game;
  if (!g || g.winner) return 'Game is not active';
  if (g.order[g.turn] !== pid) return 'Not your turn';
  if (!g.drawn) return 'Draw a card first';
  g.drawn = false;
  pushLog(g, `${playerName(room, pid)} passed`);
  advance(g, 1);
  return null;
}

function removePlayer(g, pid) {
  const i = g.order.indexOf(pid);
  if (i < 0) return;
  g.deck.unshift(...(g.hands[pid] || []));
  delete g.hands[pid];
  g.order.splice(i, 1);
  if (!g.order.length) return;
  if (i < g.turn) g.turn = Math.max(0, g.turn - 1);
  if (g.turn >= g.order.length) g.turn = 0;
  g.drawn = false;
  g.deadline = Date.now() + TURN_MS;
  if (g.order.length === 1 && !g.winner) g.winner = g.order[0];
}

function join(io, socket, code, reply) {
  const room = rooms[code];
  if (!room) return reply({ ok: false, error: 'Room not found' });
  if (room.game) return reply({ ok: false, error: 'Game already started' });
  if (room.players.length >= room.max) return reply({ ok: false, error: 'Room is full' });

  leave(io, socket);
  room.players.push({ id: socket.id, name: 'P' + (++room.seq) });
  socket.join(code);
  socketRoom[socket.id] = code;

  if (room.players.length === room.max) {
    startRound(room);
  }
  reply({ ok: true, code, gameType: 'uno' });
  broadcast(io, room);
}

function leave(io, socket) {
  const code = socketRoom[socket.id];
  delete socketRoom[socket.id];
  if (!code) return;
  socket.leave(code);

  const room = rooms[code];
  if (!room) return;
  const leaving = room.players.find(p => p.id === socket.id);
  room.players = room.players.filter(p => p.id !== socket.id);

  if (!room.players.length) {
    delete rooms[code];
    return;
  }
  if (room.game) {
    if (leaving) pushLog(room.game, `${leaving.name} left`);
    removePlayer(room.game, socket.id);
  }
  io.to(code).emit('left');
  broadcast(io, room);
}

function register(io, socket, newCode) {
  const curRoom = () => rooms[socketRoom[socket.id]];
  const act = fn => payload => {
    const room = curRoom();
    if (!room || !room.game) return;
    const err = fn(room, socket.id, payload && typeof payload === 'object' ? payload : {});
    if (err) socket.emit('unoError', err);
    broadcast(io, room);
  };

  socket.on('uno:create', (opts, cb) => {
    const reply = typeof cb === 'function' ? cb : () => {};
    const n = Number(opts && opts.players);
    const max = Number.isInteger(n) && n >= 2 && n <= 10 ? n : 4;

    leave(io, socket);
    const code = newCode();
    const room = {
      code,
      max,
      players: [{ id: socket.id, name: 'P1' }],
      game: null,
      seq: 1
    };
    rooms[code] = room;
    socket.join(code);
    socketRoom[socket.id] = code;

    reply({ ok: true, code, gameType: 'uno' });
    broadcast(io, room);
  });

  socket.on('uno:start', () => {
    const room = curRoom();
    if (!room || room.game) return;
    if (!room.players[0] || room.players[0].id !== socket.id) {
      socket.emit('unoError', 'Only the host can start');
      return;
    }
    if (room.players.length < 2) {
      socket.emit('unoError', 'Need at least 2 players');
      return;
    }
    startRound(room);
    broadcast(io, room);
  });

  socket.on('uno:play', act(playCard));
  socket.on('uno:draw', act(drawAction));
  socket.on('uno:pass', act(passAction));
  socket.on('uno:rematch', () => {
    const room = curRoom();
    if (!room || !room.game || !room.game.winner) return;
    if (room.players.length < 2) return;
    startRound(room);
    broadcast(io, room);
  });
}

// Runs once from server.js: enforces the turn timer so an AFK player can't block the game.
function init(io) {
  setInterval(() => {
    for (const room of Object.values(rooms)) {
      const g = room.game;
      if (!g || g.winner || Date.now() < g.deadline) continue;
      const pid = g.order[g.turn];
      drawCards(g, pid, 1);
      pushLog(g, `${playerName(room, pid)} ran out of time (+1 card)`);
      g.drawn = false;
      advance(g, 1);
      broadcast(io, room);
    }
  }, 500);
}

module.exports = {
  exists: code => Boolean(rooms[code]),
  register,
  join,
  leave,
  init
};