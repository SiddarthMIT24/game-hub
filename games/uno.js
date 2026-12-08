// games/uno.js — Server-authoritative Blazing 8s (UNO) for 2-10 players.
const COLORS = ['red', 'blue', 'green', 'yellow'];
const NUMBERS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const ACTIONS = ['skip', 'reverse', 'draw2'];

const rooms = {};
const socketRoom = {};

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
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
      deck.push({ id: nextId++, kind: 'wild8', color: null, value: '8' });
      deck.push({ id: nextId++, kind: 'wild4', color: null, value: '+4' });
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
  if (g.pendingDraw > 0) {
    if (g.pendingType === 'draw2') {
      return card.value === 'draw2' || card.kind === 'wild4';
    }
    if (g.pendingType === 'wild4') {
      return card.kind === 'wild4' || (card.value === 'draw2' && card.color === g.suit);
    }
    return false;
  }
  if (card.kind === 'wild8' || card.kind === 'wild4') return true;
  const top = topCard(g);
  return card.color === g.suit || (top && card.value === top.value);
}

function startRound(room) {
  const order = room.players.map(p => p.id);
  const deck = makeDeck(order.length);
  const hands = {};
  const unoCalled = {};
  const unoVulnerable = {};

  for (const pid of order) {
    hands[pid] = deck.splice(0, 7);
    unoCalled[pid] = false;
    unoVulnerable[pid] = false;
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
    pendingDraw: 0,
    pendingType: null,
    drawn: false,
    unoCalled,
    unoVulnerable,
    winner: null,
    log: []
  };
  pushLog(room.game, `Match started (${order.length} players). Top: ${starter.value} (${starter.color || 'wild'})`);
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
    turn: !g.winner && pid === curId,
    unoVulnerable: Boolean(g.unoVulnerable[pid]),
    unoCalled: Boolean(g.unoCalled[pid])
  }));

  const catchable = g.order
    .filter(pid => pid !== myId && g.unoVulnerable[pid] && (g.hands[pid] || []).length === 1)
    .map(pid => ({ id: pid, name: playerName(room, pid) }));

  return {
    ...base,
    hand,
    players,
    top: topCard(g),
    suit: g.suit,
    dir: g.dir,
    deck: g.deck.length,
    pendingDraw: g.pendingDraw,
    pendingType: g.pendingType,
    myTurn,
    drawn: g.drawn,
    playable,
    canCallUno: Boolean(myId && (g.hands[myId] || []).length <= 2 && !g.unoCalled[myId]),
    catchable,
    winner: g.winner ? playerName(room, g.winner) : null,
    youWon: Boolean(g.winner && g.winner === myId),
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
  if (card.kind === 'wild8' || card.kind === 'wild4') {
    if (!payload || !COLORS.includes(payload.color)) {
      return 'Pick a color: red, blue, green, or yellow';
    }
    chosenSuit = payload.color;
  }

  hand.splice(i, 1);
  g.discard.push(card);
  g.suit = chosenSuit;
  g.drawn = false;

  if (hand.length > 1) {
    g.unoCalled[pid] = false;
    g.unoVulnerable[pid] = false;
  } else if (hand.length === 1) {
    g.unoVulnerable[pid] = !g.unoCalled[pid];
  }

  pushLog(g, `${playerName(room, pid)} played ${card.value} (${chosenSuit})`);

  if (hand.length === 0) {
    g.winner = pid;
    g.pendingDraw = 0;
    g.pendingType = null;
    pushLog(g, `${playerName(room, pid)} wins!`);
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
  } else if (card.value === 'draw2') {
    g.pendingDraw += 2;
    g.pendingType = 'draw2';
    pushLog(g, `Draw penalty stacked to +${g.pendingDraw}`);
  } else if (card.kind === 'wild4') {
    g.pendingDraw += 4;
    g.pendingType = 'wild4';
    pushLog(g, `Blazing +4! Color ${chosenSuit}, stack +${g.pendingDraw}`);
  }

  g.turn = nextIdx(g, steps);
  return null;
}

function drawAction(room, pid) {
  const g = room.game;
  if (!g || g.winner) return 'Game is not active';
  if (g.order[g.turn] !== pid) return 'Not your turn';

  if (g.pendingDraw > 0) {
    const total = g.pendingDraw;
    drawCards(g, pid, total);
    g.pendingDraw = 0;
    g.pendingType = null;
    g.drawn = false;
    g.unoCalled[pid] = false;
    g.unoVulnerable[pid] = false;
    pushLog(g, `${playerName(room, pid)} drew +${total} cards`);
    g.turn = nextIdx(g, 1);
    return null;
  }

  if (g.drawn) return 'Play the drawn card or pass';

  const [c] = drawCards(g, pid, 1);
  g.unoCalled[pid] = false;
  g.unoVulnerable[pid] = false;
  pushLog(g, `${playerName(room, pid)} drew 1 card`);

  if (c && canPlay(g, c)) {
    g.drawn = true;
  } else {
    g.drawn = false;
    g.turn = nextIdx(g, 1);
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
  g.turn = nextIdx(g, 1);
  return null;
}

function callUno(room, pid) {
  const g = room.game;
  if (!g || g.winner) return 'Game is not active';
  if ((g.hands[pid] || []).length > 2) return 'Call UNO only with 2 or fewer cards';
  g.unoCalled[pid] = true;
  g.unoVulnerable[pid] = false;
  pushLog(g, `${playerName(room, pid)} called UNO!`);
  return null;
}

function catchUno(room, catcherId, payload) {
  const g = room.game;
  if (!g || g.winner) return 'Game is not active';
  const targetId =
    payload && payload.targetId
      ? payload.targetId
      : g.order.find(id => id !== catcherId && g.unoVulnerable[id] && (g.hands[id] || []).length === 1);

  if (!targetId || targetId === catcherId) return 'No vulnerable 1-card player to catch';
  if (!g.unoVulnerable[targetId] || (g.hands[targetId] || []).length !== 1) {
    return 'Player is not vulnerable';
  }

  drawCards(g, targetId, 2);
  g.unoVulnerable[targetId] = false;
  g.unoCalled[targetId] = false;
  pushLog(g, `${playerName(room, catcherId)} caught ${playerName(room, targetId)} (+2 cards)`);
  return null;
}

function removePlayer(g, pid) {
  const i = g.order.indexOf(pid);
  if (i < 0) return;
  g.deck.unshift(...(g.hands[pid] || []));
  delete g.hands[pid];
  delete g.unoCalled[pid];
  delete g.unoVulnerable[pid];
  g.order.splice(i, 1);
  if (!g.order.length) return;
  if (i < g.turn) g.turn = Math.max(0, g.turn - 1);
  if (g.turn >= g.order.length) g.turn = 0;
  g.drawn = false;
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
  socket.on('uno:call', act(callUno));
  socket.on('uno:catch', act(catchUno));
  socket.on('uno:rematch', () => {
    const room = curRoom();
    if (!room || !room.game || !room.game.winner) return;
    startRound(room);
    broadcast(io, room);
  });
}

module.exports = {
  exists: code => Boolean(rooms[code]),
  register,
  join,
  leave
};