// Blazing-8s-style card game (Crazy Eights + action cards), 2-5 players.
// The server is the referee: it shuffles, deals, validates every play,
// and sends each player ONLY their own hand.
//
// RULES: match the top card's suit or rank to play.
//   8 = wild (pick a suit)   J = skip next player   Q = reverse (skip in 2-player)
//   2 = next player draws 2 and is skipped          7 = swap hands with a player you choose
// Draw 1 card per click; if it is playable you may play it or pass. First to empty their hand wins.

const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const rooms = {};

const shuffle = a => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

function makeDeck(players) {
  const d = [];
  let id = 0;
  for (let k = 0; k < (players > 3 ? 2 : 1); k++)
    for (const s of SUITS) for (const r of RANKS) d.push({ id: id++, r, s });
  return shuffle(d);
}

const topCard = g => g.discard[g.discard.length - 1];
const canPlay = (g, c) => c.r === '8' || c.s === g.suit || c.r === topCard(g).r;
const nextIdx = (g, steps = 1) => {
  const n = g.order.length;
  return (((g.turn + g.dir * steps) % n) + n) % n;
};
const say = (g, text) => { g.log.push(text); if (g.log.length > 30) g.log.shift(); };

function drawCards(g, pid, n) {
  const got = [];
  for (let i = 0; i < n; i++) {
    if (!g.deck.length) { // reshuffle the discard pile, keep the top card
      const t = g.discard.pop();
      g.deck = shuffle(g.discard);
      g.discard = [t];
    }
    if (!g.deck.length) break;
    const c = g.deck.pop();
    g.hands[pid].push(c);
    got.push(c);
  }
  return got;
}

function newGame(room) {
  const ids = room.players.map(p => p.id);
  const g = { order: ids, hands: {}, deck: makeDeck(ids.length), discard: [], suit: null, turn: 0, dir: 1, drawn: false, winner: null, log: [] };
  ids.forEach(id => { g.hands[id] = g.deck.splice(0, 7); });
  let c = null;
  while (!c) { // first card must not be an action card
    c = g.deck.pop();
    if (['8', '7', '2', 'J', 'Q'].includes(c.r)) { g.deck.unshift(c); c = null; }
  }
  g.discard.push(c);
  g.suit = c.s;
  say(g, 'Game started');
  return g;
}

const nameOf = (room, id) => room.names[id] || '?';

function play(room, pid, cardId, opts) {
  const g = room.game;
  if (!g || g.winner) return 'Game is not active';
  if (g.order[g.turn] !== pid) return 'Not your turn';
  const hand = g.hands[pid];
  const i = hand.findIndex(c => c.id === cardId);
  if (i < 0) return 'Card not in your hand';
  const c = hand[i];
  if (!canPlay(g, c)) return 'That card cannot be played';
  if (c.r === '8' && !SUITS.includes(opts.suit)) return 'Choose a suit';
  let target = null;
  if (c.r === '7' && hand.length > 1) {
    target = g.order[opts.target];
    if (!target || target === pid) return 'Choose a player to swap with';
  }

  hand.splice(i, 1);
  g.discard.push(c);
  g.suit = c.s;
  g.drawn = false;
  say(g, `${nameOf(room, pid)} played ${c.r}${c.s}`);
  if (!hand.length) { g.winner = pid; return null; }

  let steps = 1;
  if (c.r === '8') { g.suit = opts.suit; say(g, `Suit is now ${opts.suit}`); }
  else if (c.r === 'J') steps = 2;
  else if (c.r === 'Q') { if (g.order.length === 2) steps = 2; else { g.dir *= -1; say(g, 'Direction reversed'); } }
  else if (c.r === '2') { drawCards(g, g.order[nextIdx(g)], 2); say(g, `${nameOf(room, g.order[nextIdx(g)])} draws 2`); steps = 2; }
  else if (c.r === '7' && target) {
    [g.hands[pid], g.hands[target]] = [g.hands[target], g.hands[pid]];
    say(g, `${nameOf(room, pid)} swapped hands with ${nameOf(room, target)}`);
  }
  g.turn = nextIdx(g, steps);
  return null;
}

function draw(room, pid) {
  const g = room.game;
  if (!g || g.winner) return 'Game is not active';
  if (g.order[g.turn] !== pid) return 'Not your turn';
  if (g.drawn) return 'Play the drawn card or pass';
  const [c] = drawCards(g, pid, 1);
  say(g, `${nameOf(room, pid)} drew a card`);
  if (c && canPlay(g, c)) g.drawn = true;
  else g.turn = nextIdx(g);
  return null;
}

function pass(room, pid) {
  const g = room.game;
  if (!g || g.winner) return 'Game is not active';
  if (g.order[g.turn] !== pid) return 'Not your turn';
  if (!g.drawn) return 'Draw a card first';
  g.drawn = false;
  g.turn = nextIdx(g);
  say(g, `${nameOf(room, pid)} passed`);
  return null;
}

function removeFromGame(g, pid) {
  const i = g.order.indexOf(pid);
  if (i < 0) return;
  g.deck.unshift(...g.hands[pid]);
  delete g.hands[pid];
  g.order.splice(i, 1);
  if (i < g.turn) g.turn--;
  if (g.turn >= g.order.length) g.turn = 0;
  g.drawn = false;
  if (g.order.length < 2 && !g.winner) g.winner = g.order[0] || null;
}

function view(room, pid) {
  const base = {
    type: 'uno', code: room.code, max: room.max, started: Boolean(room.game),
    host: room.players[0].id === pid,
    lobby: room.players.map(p => ({ name: nameOf(room, p.id), you: p.id === pid }))
  };
  const g = room.game;
  if (!g) return base;
  const mine = g.hands[pid] || [];
  const cur = g.order[g.turn];
  const myTurn = cur === pid && !g.winner;
  return {
    ...base,
    hand: mine,
    players: g.order.map(id => ({ name: nameOf(room, id), count: g.hands[id].length, you: id === pid, turn: id === cur && !g.winner })),
    top: topCard(g), suit: g.suit, dir: g.dir, deck: g.deck.length,
    myTurn, drawn: g.drawn,
    playable: myTurn ? mine.filter(c => canPlay(g, c)).map(c => c.id) : [],
    winner: g.winner ? nameOf(room, g.winner) : null,
    youWon: g.winner === pid,
    log: g.log.slice(-4)
  };
}

function broadcast(io, room) {
  for (const p of room.players) io.to(p.id).emit('state', view(room, p.id));
}

function addPlayer(room, socket) {
  room.players.push({ id: socket.id });
  room.names[socket.id] = 'P' + (++room.seq);
  socket.data.unoRoom = room.code;
}

function start(room) { room.game = newGame(room); }

function join(io, socket, code, reply) {
  const room = rooms[code];
  if (!room) return reply({ ok: false, error: 'Room not found' });
  if (room.game) return reply({ ok: false, error: 'Game already started' });
  if (room.players.length >= room.max) return reply({ ok: false, error: 'Room is full' });
  leave(io, socket);
  addPlayer(room, socket);
  if (room.players.length === room.max) start(room); // auto-start when full
  reply({ ok: true, code, gameType: 'uno' });
  broadcast(io, room);
}

function leave(io, socket) {
  const code = socket.data.unoRoom;
  const room = rooms[code];
  socket.data.unoRoom = null;
  if (!room) return;
  room.players = room.players.filter(p => p.id !== socket.id);
  if (!room.players.length) { delete rooms[code]; return; }
  if (room.game) {
    say(room.game, `${nameOf(room, socket.id)} left`);
    removeFromGame(room.game, socket.id);
  }
  broadcast(io, room);
}

function register(io, socket, newCode) {
  const mine = () => rooms[socket.data.unoRoom];
  const act = fn => (m) => {
    const room = mine();
    if (!room || !room.game) return;
    const err = fn(room, m && typeof m === 'object' ? m : {});
    if (err) socket.emit('unoError', err);
    broadcast(io, room);
  };

  socket.on('uno:create', (opts, cb) => {
    const reply = typeof cb === 'function' ? cb : () => {};
    const max = [2, 3, 4, 5].includes(Number(opts && opts.players)) ? Number(opts.players) : 4;
    leave(io, socket);
    const code = newCode();
    const room = { code, max, players: [], names: {}, game: null, seq: 0 };
    rooms[code] = room;
    addPlayer(room, socket);
    reply({ ok: true, code, gameType: 'uno' });
    broadcast(io, room);
  });

  socket.on('uno:start', () => {
    const room = mine();
    if (!room || room.game || room.players[0].id !== socket.id || room.players.length < 2) return;
    start(room);
    broadcast(io, room);
  });

  socket.on('uno:play', act((room, m) => play(room, socket.id, m.id, m)));
  socket.on('uno:draw', act(room => draw(room, socket.id)));
  socket.on('uno:pass', act(room => pass(room, socket.id)));
  socket.on('uno:rematch', act(room => {
    if (!room.game.winner) return 'Game still running';
    start(room);
    return null;
  }));
}

module.exports = { exists: code => Boolean(rooms[code]), register, join, leave };
