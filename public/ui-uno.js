(() => {
  window.GameUIs = window.GameUIs || {};

  const SUITS = ['♠', '♥', '♦', '♣'];
  const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const TAGS = { '8': 'WILD', J: 'SKIP', Q: 'REVERSE', '2': '+2', '7': 'SWAP' };
  const isRed = s => s === '♥' || s === '♦';

  const CSS = `
  .uno { display:flex; flex-direction:column; gap:16px; position:relative; }
  .opps { display:flex; gap:10px; justify-content:center; flex-wrap:wrap; }
  .opp { padding:8px 16px; border:1px solid rgba(255,255,255,.14); border-radius:4px; background:rgba(0,0,0,.3); font-size:13px; color:var(--dim); transition:.2s; }
  .opp b { display:block; color:#fff; letter-spacing:2px; }
  .opp.turn { border-color:var(--acc); color:var(--acc); box-shadow:0 0 14px rgba(0,229,255,.3); }
  .piles { display:flex; justify-content:center; align-items:center; gap:24px; padding:10px 0; }
  .meta { font-size:12px; color:var(--dim); letter-spacing:2px; line-height:1.9; }
  .meta .suit { font-size:26px; color:#fff; }
  .meta .suit.red { color:var(--red); }
  .uc { width:clamp(50px,12vw,66px); aspect-ratio:5/7; border-radius:6px; background:#eef4f8; color:#0b131c; display:flex; flex-direction:column;
        align-items:center; justify-content:center; position:relative; font-family:'Orbitron',sans-serif; box-shadow:0 3px 10px rgba(0,0,0,.55); user-select:none; transition:.15s; }
  .uc b { font-size:clamp(15px,4vw,21px); } .uc i { font-style:normal; font-size:clamp(16px,4.5vw,23px); }
  .uc small { position:absolute; bottom:3px; font-size:8px; letter-spacing:.5px; color:#4b5d6c; }
  .uc.red { color:#d8283c; }
  .uc.back { background:repeating-linear-gradient(45deg,#0f1a25 0 6px,#14202c 6px 12px); border:2px solid var(--acc); color:var(--acc); font-size:11px; text-align:center; }
  .uc.ok { cursor:pointer; box-shadow:0 0 18px var(--acc); transform:translateY(-4px); }
  .hand { display:flex; flex-wrap:wrap; justify-content:center; gap:6px; min-height:90px; padding-top:10px; }
  .hand .uc { cursor:pointer; }
  .hand .uc.ok { transform:translateY(-10px); }
  .hand .uc.no { opacity:.4; cursor:not-allowed; }
  .ulog { font-size:12px; color:var(--dim); min-height:54px; line-height:1.6; }
  .overlay { position:absolute; inset:-8px; z-index:6; background:rgba(5,8,13,.9); backdrop-filter:blur(6px); display:flex; flex-direction:column; align-items:center; justify-content:center; gap:14px; border-radius:4px; }
  .overlay .row button { font-size:20px; min-width:60px; }
  .wait-list { display:flex; flex-direction:column; gap:8px; max-width:280px; margin:14px auto; }
  .wait-list div { padding:8px; border:1px solid rgba(255,255,255,.14); border-radius:4px; }
  .wait-list .you { border-color:var(--acc); color:#fff; }`;

  let root = null, socket = null, st = null, meta = null, errTimer = null;
  const q = s => root && root.querySelector(s);

  const cardHTML = (c, cls = '', attr = '') =>
    `<div class="uc ${isRed(c.s) ? 'red' : ''} ${cls}" ${attr}><b>${c.r}</b><i>${c.s}</i><small>${TAGS[c.r] || ''}</small></div>`;

  function onErr(msg) {
    const el = q('#ustatus');
    if (!el) return;
    el.textContent = '! ' + String(msg).toUpperCase();
    clearTimeout(errTimer);
    errTimer = setTimeout(() => { if (st) render(st); }, 1800);
  }

  function mount(container, sock, m) {
    root = container; socket = sock; meta = m; st = null;
    root.innerHTML = `
      <style>${CSS}</style>
      <div class="top">
        <div class="chip">ROOM<b id="roomCode" title="Click to copy">${m.code}</b></div>
        <div class="chip" id="ustatus">WAITING…</div>
        <button type="button" class="act ghost" style="padding:7px 14px;font-size:12px" id="exitBtn">Exit</button>
      </div>
      <div class="uno" id="unoBody"></div>`;
    q('#exitBtn').onclick = () => window.GameHub.exitToLobby();
    q('#roomCode').onclick = () => navigator.clipboard && navigator.clipboard.writeText(m.code);
    socket.on('unoError', onErr);
  }

  function unmount() {
    if (socket) socket.off('unoError', onErr);
    clearTimeout(errTimer);
    root = null; st = null;
  }

  function renderWaiting() {
    q('#ustatus').textContent = `LOBBY ${st.lobby.length}/${st.max}`;
    q('#unoBody').innerHTML = `
      <p class="sub">SHARE THE ROOM CODE · GAME STARTS WHEN ${st.max} PLAYERS JOIN${st.host ? ' OR WHEN YOU PRESS START' : ''}</p>
      <div class="wait-list">${st.lobby.map(p => `<div class="${p.you ? 'you' : ''}">${p.name}${p.you ? ' · YOU' : ''}</div>`).join('')}</div>
      ${st.host ? `<button type="button" class="act" id="startBtn" ${st.lobby.length < 2 ? 'disabled' : ''}>&gt; Start Game</button>` : '<p class="sub">WAITING FOR HOST TO START…</p>'}`;
    const b = q('#startBtn');
    if (b) b.onclick = () => socket.emit('uno:start');
  }

  function render(s) {
    if (!root || !s) return;
    st = s;
    if (!s.started) return renderWaiting();

    const cur = s.players.find(p => p.turn);
    const status = s.winner ? '■ ' + (s.youWon ? 'YOU WIN' : s.winner + ' WINS')
      : s.myTurn ? (s.drawn ? '> PLAY THE DRAWN CARD OR PASS' : '> YOUR TURN')
      : `> ${cur ? cur.name : ''}'S TURN`;
    q('#ustatus').textContent = status;

    const hand = [...s.hand].sort((a, b) => SUITS.indexOf(a.s) - SUITS.indexOf(b.s) || RANKS.indexOf(a.r) - RANKS.indexOf(b.r));
    const canDraw = s.myTurn && !s.drawn;

    q('#unoBody').innerHTML = `
      <div class="opps">${s.players.filter(p => !p.you).map(p =>
        `<div class="opp ${p.turn ? 'turn' : ''}"><b>${p.name}</b>${p.count} CARD${p.count === 1 ? '' : 'S'}${p.count === 1 ? ' · LAST!' : ''}</div>`).join('')}</div>

      <div class="piles">
        <div class="uc back ${canDraw ? 'ok' : ''}" id="drawPile" style="cursor:${canDraw ? 'pointer' : 'default'}">DRAW<br>${s.deck}</div>
        ${cardHTML(s.top)}
        <div class="meta">SUIT<br><span class="suit ${isRed(s.suit) ? 'red' : ''}">${s.suit}</span><br>${s.dir === 1 ? '↻ CLOCKWISE' : '↺ COUNTER'}</div>
      </div>

      <div class="ulog">${s.log.map(l => `&gt; ${l}`).join('<br>')}</div>
      ${s.myTurn && s.drawn ? '<div class="row"><button type="button" class="act ghost" id="passBtn">Pass</button></div>' : ''}
      <div class="hand">${hand.map(c => {
        const ok = s.playable.includes(c.id);
        return cardHTML(c, s.myTurn ? (ok ? 'ok' : 'no') : '', `data-id="${c.id}"`);
      }).join('')}</div>
      ${s.winner ? `<div class="overlay"><h1 style="font-size:28px">${s.youWon ? 'YOU WIN' : s.winner + ' WINS'}</h1>
        <button type="button" class="act" id="rematchBtn">&gt; Play Again</button></div>` : ''}`;

    if (canDraw) q('#drawPile').onclick = () => socket.emit('uno:draw');
    const pb = q('#passBtn'); if (pb) pb.onclick = () => socket.emit('uno:pass');
    const rb = q('#rematchBtn'); if (rb) rb.onclick = () => socket.emit('uno:rematch');
    root.querySelectorAll('.hand .uc').forEach(el => { el.onclick = () => clickCard(Number(el.dataset.id)); });
  }

  function overlay(html) {
    const o = document.createElement('div');
    o.className = 'overlay';
    o.innerHTML = html;
    q('#unoBody').appendChild(o);
    return o;
  }

  function clickCard(id) {
    if (!st || !st.myTurn) return;
    const c = st.hand.find(x => x.id === id);
    if (!c) return;
    if (!st.playable.includes(id)) return onErr('Cannot play that card');

    if (c.r === '8') {
      const o = overlay(`<div class="sub" style="margin:0">CHOOSE A SUIT</div><div class="row">${SUITS.map(s =>
        `<button type="button" class="act" data-s="${s}" style="${isRed(s) ? 'color:#ff8a95' : ''}">${s}</button>`).join('')}</div>`);
      o.querySelectorAll('button').forEach(b => { b.onclick = () => socket.emit('uno:play', { id, suit: b.dataset.s }); });
    } else if (c.r === '7' && st.hand.length > 1) {
      const o = overlay(`<div class="sub" style="margin:0">SWAP HANDS WITH</div><div class="row">${st.players.map((p, i) =>
        p.you ? '' : `<button type="button" class="act" data-i="${i}">${p.name} (${p.count})</button>`).join('')}</div>`);
      o.querySelectorAll('button').forEach(b => { b.onclick = () => socket.emit('uno:play', { id, target: Number(b.dataset.i) }); });
    } else {
      socket.emit('uno:play', { id });
    }
  }

  window.GameUIs.uno = { mount, render, unmount, onOpponentLeft() {} };
})();
