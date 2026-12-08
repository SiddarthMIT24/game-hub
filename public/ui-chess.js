(() => {
  window.GameUIs = window.GameUIs || {};

  const SVG_SHAPES = {
    p: `<path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"/>`,
    r: `<g stroke-linecap="butt"><path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5"/><path d="M34 14l-3 3H14l-3-3"/><path d="M31 17v12.5H14V17"/><path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/><path d="M11 14h23" fill="none" stroke-linejoin="miter"/></g>`,
    n: `<g><path d="M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18"/><path d="M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10"/><circle cx="14.5" cy="15.5" r="1.2"/></g>`,
    b: `<g><g stroke-linecap="butt"><path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.35.49-2.32.47-3-.5 1.35-1.46 3-2 3-2z"/><path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/><circle cx="22.5" cy="8" r="2.5"/></g><path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" fill="none"/></g>`,
    q: `<g><circle cx="6" cy="12" r="2.3"/><circle cx="14" cy="9" r="2.3"/><circle cx="22.5" cy="8" r="2.3"/><circle cx="31" cy="9" r="2.3"/><circle cx="39" cy="12" r="2.3"/><path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z"/><path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1 2.5-1 2.5-1.5 1.5 0 2.5 0 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"/></g>`,
    k: `<g><path d="M22.5 11.63V6M20 8h5" fill="none"/><path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"/><path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"/><path d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0" fill="none"/></g>`
  };

  function pieceSVG(code, cls = 'piece') {
    const isWhite = code === code.toUpperCase();
    const fill = isWhite ? '#f3f7fa' : '#0b131c';
    const stroke = isWhite ? '#0f1b26' : '#00e5ff';
    const sw = isWhite ? '1.6' : '1.45';
    return `<svg class="${cls}" viewBox="0 0 45 45" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${SVG_SHAPES[code.toLowerCase()]}</svg>`;
  }

  let audioCtx = null;
  function playTone(type) {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const now = audioCtx.currentTime;
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      if (type === 'move') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(190, now);
        osc.frequency.exponentialRampToValueAtTime(75, now + 0.06);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
        osc.start(now);
        osc.stop(now + 0.07);
      } else if (type === 'capture') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(320, now);
        osc.frequency.exponentialRampToValueAtTime(85, now + 0.09);
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
        osc.start(now);
        osc.stop(now + 0.1);
      } else if (type === 'check') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.setValueAtTime(660, now + 0.08);
        gain.gain.setValueAtTime(0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.start(now);
        osc.stop(now + 0.23);
      }
    } catch {}
  }

  function formatClock(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function computeCaptures(fen) {
    const start = { P: 8, N: 2, B: 2, R: 2, Q: 1, p: 8, n: 2, b: 2, r: 2, q: 1 };
    const val = { p: 1, n: 3, b: 3, r: 5, q: 9 };
    for (const ch of fen.split(' ')[0]) {
      if (start[ch] !== undefined) start[ch]--;
    }

    const wLost = [], bLost = [];
    let wScore = 0, bScore = 0;
    for (const k of ['q', 'r', 'b', 'n', 'p']) {
      for (let i = 0; i < start[k]; i++) {
        bLost.push(k);
        wScore += val[k];
      }
      for (let i = 0; i < start[k.toUpperCase()]; i++) {
        wLost.push(k.toUpperCase());
        bScore += val[k];
      }
    }
    return {
      wCaptured: bLost,
      bCaptured: wLost,
      wAdv: wScore > bScore ? `+${wScore - bScore}` : '',
      bAdv: bScore > wScore ? `+${bScore - wScore}` : ''
    };
  }

  let root = null;
  let socket = null;
  let myColor = null;
  let st = null;
  let selected = null;
  let pendingPromo = null;
  let prevMoveCount = 0;
  let clockTimer = null;

  const q = sel => root && root.querySelector(sel);

  function getLiveClocks() {
    if (!st || !st.clockMs) return null;
    const w = st.clockMs.w;
    const b = st.clockMs.b;
    if (!st.started || st.over || !st.lastTick) return { w, b };
    const elapsed = Math.max(0, Date.now() - st.serverNow);
    if (st.turn === 'w') return { w: Math.max(0, w - elapsed), b };
    return { w, b: Math.max(0, b - elapsed) };
  }

  function updateClocksUI() {
    const clocks = getLiveClocks();
    if (!clocks || !myColor || !root) return;
    const topColor = myColor === 'w' ? 'b' : 'w';
    const botColor = myColor;
    const topMs = clocks[topColor];
    const botMs = clocks[botColor];

    const topEl = q('#topClock');
    const botEl = q('#botClock');
    if (!topEl || !botEl) return;

    topEl.textContent = formatClock(topMs);
    botEl.textContent = formatClock(botMs);
    topEl.classList.toggle('low', topMs > 0 && topMs <= 20000);
    botEl.classList.toggle('low', botMs > 0 && botMs <= 20000);
  }

  function mount(container, sock, meta) {
    root = container;
    socket = sock;
    myColor = meta.color;
    st = null;
    selected = null;
    pendingPromo = null;
    prevMoveCount = 0;

    root.innerHTML = `
      <div class="top">
        <div class="chip">ROOM<b id="roomCode" title="Click to copy">${meta.code}</b></div>
        <div class="chip" id="timeChip">CHESS</div>
        <button type="button" class="act ghost" style="padding:7px 14px;font-size:12px" id="exitBtn">Exit</button>
      </div>

      <div class="arena">
        <div>
          <div class="player-bar" id="topBar">
            <div>
              <div class="bar-left"><span id="topName">⚫ Black</span></div>
              <div class="cap-strip" id="topCap"></div>
            </div>
            <div class="clock" id="topClock">--:--</div>
          </div>

          <div class="board-wrap">
            <div id="board"></div>
            <div id="promoModal" class="hidden">
              <div style="font-size:12px;letter-spacing:3px;color:var(--acc)">PROMOTE PAWN TO</div>
              <div class="promo-choices" id="promoChoices"></div>
            </div>
          </div>

          <div class="player-bar" id="botBar">
            <div>
              <div class="bar-left"><span id="botName">⚪ White</span></div>
              <div class="cap-strip" id="botCap"></div>
            </div>
            <div class="clock" id="botClock">--:--</div>
          </div>
        </div>

        <div class="side">
          <div id="status">WAITING FOR OPPONENT…</div>
          <div class="moves-box" id="moveList"></div>

          <div id="drawBanner" class="hidden">
            <span>OPPONENT OFFERED A DRAW</span>
            <div class="controls-row">
              <button type="button" class="act" id="acceptDraw">Accept</button>
              <button type="button" class="act ghost" id="declineDraw">Decline</button>
            </div>
          </div>

          <div class="controls">
            <div class="controls-row">
              <button type="button" class="act ghost" id="offerDraw">Offer Draw</button>
              <button type="button" class="act danger" id="resignBtn">Resign</button>
            </div>
            <button type="button" class="act hidden" id="rematchBtn">&gt; Play Rematch</button>
          </div>
        </div>
      </div>
    `;

    q('#exitBtn').onclick = () => {
      if (window.GameHub && typeof window.GameHub.exitToLobby === 'function') {
        window.GameHub.exitToLobby();
      } else {
        location.reload();
      }
    };
    q('#roomCode').onclick = () => {
      if (navigator.clipboard) navigator.clipboard.writeText(meta.code);
    };
    q('#offerDraw').onclick = () => socket.emit('offerDraw');
    q('#acceptDraw').onclick = () => socket.emit('respondDraw', true);
    q('#declineDraw').onclick = () => socket.emit('respondDraw', false);
    q('#resignBtn').onclick = () => socket.emit('resign');
    q('#rematchBtn').onclick = () => socket.emit('rematch');

    clockTimer = setInterval(updateClocksUI, 200);
  }

  function unmount() {
    if (clockTimer) clearInterval(clockTimer);
    clockTimer = null;
    st = null;
    selected = null;
    pendingPromo = null;
    root = null;
  }

  function onOpponentLeft() {
    const el = q('#status');
    if (el) el.textContent = '! OPPONENT DISCONNECTED';
  }

  function render(s) {
    if (!root || !s || !s.fen) return;
    const historyList = Array.isArray(s.sanHistory) ? s.sanHistory : [];
    const newCount = historyList.length;
    if (st && newCount > prevMoveCount) {
      if (s.check) playTone('check');
      else if (s.lastMove && s.lastMove.captured) playTone('capture');
      else playTone('move');
    }
    prevMoveCount = newCount;
    st = s;
    pendingPromo = null;
    q('#promoModal').classList.add('hidden');

    if (st.timeMinutes) {
      q('#timeChip').textContent = `${st.timeMinutes} MIN`;
    }

    const rows = st.fen.split(' ')[0].split('/');
    const grid = rows.map(r => {
      const row = [];
      for (const ch of r) {
        if (/\d/.test(ch)) for (let i = 0; i < +ch; i++) row.push(null);
        else row.push(ch);
      }
      return row;
    });

    const isReady = Boolean(st.started || st.players >= 2);
    if (st.over) q('#status').textContent = '■ ' + String(st.result || 'GAME OVER').toUpperCase();
    else if (!isReady) q('#status').textContent = 'WAITING FOR OPPONENT…';
    else if (st.drawOfferedBy === myColor) q('#status').textContent = 'DRAW OFFER SENT…';
    else q('#status').textContent = (st.turn === myColor ? '> YOUR TURN' : "> OPPONENT'S TURN") + (st.check ? ' // CHECK' : '');

    const topColor = myColor === 'w' ? 'b' : 'w';
    const botColor = myColor;
    q('#topName').textContent = (topColor === 'w' ? '⚪ White' : '⚫ Black') + (!isReady ? ' · WAITING' : ' · OPPONENT');
    q('#botName').textContent = (botColor === 'w' ? '⚪ White' : '⚫ Black') + ' · YOU';
    q('#topBar').classList.toggle('turn', isReady && !st.over && st.turn === topColor);
    q('#botBar').classList.toggle('turn', isReady && !st.over && st.turn === botColor);

    updateClocksUI();

    const caps = computeCaptures(st.fen);
    const topList = topColor === 'w' ? caps.wCaptured : caps.bCaptured;
    const botList = botColor === 'w' ? caps.wCaptured : caps.bCaptured;
    const topAdv = topColor === 'w' ? caps.wAdv : caps.bAdv;
    const botAdv = botColor === 'w' ? caps.wAdv : caps.bAdv;
    q('#topCap').innerHTML = topList.map(c => pieceSVG(c, '')).join('') + (topAdv ? ` <span>${topAdv}</span>` : '');
    q('#botCap').innerHTML = botList.map(c => pieceSVG(c, '')).join('') + (botAdv ? ` <span>${botAdv}</span>` : '');

    const moveList = Array.isArray(st.moves) ? st.moves : [];
    const validTargets = selected ? moveList.filter(m => m.from === selected) : [];
    const board = q('#board');
    board.innerHTML = '';

    for (let vr = 0; vr < 8; vr++) {
      for (let vc = 0; vc < 8; vc++) {
        const r = myColor === 'w' ? vr : 7 - vr;
        const c = myColor === 'w' ? vc : 7 - vc;
        const file = 'abcdefgh'[c];
        const rank = String(8 - r);
        const name = file + rank;
        const p = grid[r][c];
        const moveMatch = validTargets.find(m => m.to === name);

        const d = document.createElement('div');
        d.className = 'sq ' + ((r + c) % 2 ? 'd' : 'l');
        if (st.lastMove && (st.lastMove.from === name || st.lastMove.to === name)) d.classList.add('last');
        if (name === selected) d.classList.add('sel');
        if (moveMatch) d.classList.add(moveMatch.captured ? 'cap' : 'hint');
        if (p && st.check && p.toLowerCase() === 'k' && ((p === p.toUpperCase() ? 'w' : 'b') === st.turn)) {
          d.classList.add('chk');
        }

        if (vc === 0) d.insertAdjacentHTML('beforeend', `<span class="coord rank">${rank}</span>`);
        if (vr === 7) d.insertAdjacentHTML('beforeend', `<span class="coord file">${file}</span>`);
        if (p) d.insertAdjacentHTML('beforeend', pieceSVG(p));

        d.onclick = () => clickSquare(name, p, moveList);
        board.appendChild(d);
      }
    }

    const ml = q('#moveList');
    ml.innerHTML = '';
    for (let i = 0; i < historyList.length; i += 2) {
      const row = document.createElement('div');
      row.className = 'move-row';
      row.innerHTML = `<span>${i / 2 + 1}.</span><span>${historyList[i] || ''}</span><span>${historyList[i + 1] || ''}</span>`;
      ml.appendChild(row);
    }
    ml.scrollTop = ml.scrollHeight;

    const active = isReady && !st.over;
    q('#offerDraw').disabled = !active || st.drawOfferedBy === myColor;
    q('#resignBtn').disabled = !active;
    q('#drawBanner').classList.toggle('hidden', !(active && st.drawOfferedBy && st.drawOfferedBy !== myColor));
    q('#rematchBtn').classList.toggle('hidden', !st.over);
  }

  function clickSquare(name, piece, moveList) {
    if (!st || st.over || st.turn !== myColor) return;
    const isReady = Boolean(st.started || st.players >= 2);
    if (!isReady) return;

    const currentTargets = selected ? moveList.filter(m => m.from === selected) : [];
    const matchingMoves = currentTargets.filter(m => m.to === name);
    if (selected && matchingMoves.length > 0) {
      if (matchingMoves[0].promotion) {
        openPromotionPicker(selected, name);
        return;
      }
      socket.emit('move', { from: selected, to: name });
      selected = null;
      return;
    }

    const mine = piece && (piece === piece.toUpperCase() ? 'w' : 'b') === myColor;
    selected = mine ? name : null;
    render(st);
  }

  function openPromotionPicker(from, to) {
    pendingPromo = { from, to };
    const box = q('#promoChoices');
    box.innerHTML = '';
    ['q', 'r', 'b', 'n'].forEach(type => {
      const code = myColor === 'w' ? type.toUpperCase() : type;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'promo-btn';
      btn.innerHTML = pieceSVG(code);
      btn.onclick = () => {
        socket.emit('move', { from: pendingPromo.from, to: pendingPromo.to, promotion: type });
        q('#promoModal').classList.add('hidden');
      };
      box.appendChild(btn);
    });
    q('#promoModal').classList.remove('hidden');
  }

  window.GameUIs.chess = { mount, render, unmount, onOpponentLeft };
})();