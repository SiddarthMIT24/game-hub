// public/ui-uno.js — Crash-safe Blazing 8s (UNO) UI for 2-10 players.
(() => {
  window.GameUIs = window.GameUIs || {};

  const COLOR_MAP = {
    red: '#ef5a43',
    blue: '#4a78b5',
    green: '#38b19c',
    yellow: '#f0ac2c'
  };

  let root = null;
  let socket = null;
  let st = null;
  let pendingWildId = null;
  let toastTimer = null;

  const q = sel => root && root.querySelector(sel);

  function toast(msg, ms = 2400) {
    const el = q('#unoToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    if (ms) toastTimer = setTimeout(() => { if (el) el.classList.add('hidden'); }, ms);
  }

  function glyph(card) {
    if (!card) return '';
    if (card.kind === 'wild8') return '8';
    if (card.kind === 'wild4') return '+4';
    if (card.value === 'skip') return '⊘';
    if (card.value === 'reverse') return '⇄';
    if (card.value === 'draw2') return '+2';
    return String(card.value || '');
  }

  function artSVG(card, isBack = false) {
    if (isBack) {
      return `
        <svg class="uno-art" viewBox="0 0 100 140" aria-hidden="true">
          <rect x="0" y="0" width="100" height="140" rx="10" fill="#faf3e3"/>
          <rect x="5" y="5" width="90" height="130" rx="7" fill="#ef6a52"/>
          <path d="M5 62 L24 50 L38 64 L56 48 L72 62 L95 46 V76 L72 92 L56 78 L38 94 L24 80 L5 92Z" fill="#38b19c"/>
          <path d="M5 104 L42 124 L30 135 H12 Q5 135 5 128Z" fill="#4a78b5"/>
          <path d="M62 14 L76 8 L83 20 L69 26Z" fill="#f0ac2c"/>
          <path d="M12 30 L26 22 L32 34 L18 40Z" fill="#f0ac2c"/>
        </svg>
      `;
    }

    const safeCard = card || { kind: 'num', color: 'red', value: '?' };
    const bandColor = safeCard.color ? (COLOR_MAP[safeCard.color] || '#00e5ff') : '#ef5a43';
    const label = glyph(safeCard);
    const badge =
      safeCard.kind === 'wild8' ? 'WILD 8' :
      safeCard.kind === 'wild4' ? 'BLAZE +4' :
      safeCard.value === 'skip' ? 'GIDDY UP' :
      safeCard.value === 'reverse' ? 'WRONG WAY' :
      safeCard.value === 'draw2' ? 'QUICK DRAW' : '';

    const isWild = safeCard.kind === 'wild8' || safeCard.kind === 'wild4';
    const centerBlock = isWild
      ? `<g transform="rotate(-10 50 74)">
           <rect x="25" y="45" width="50" height="58" rx="8" fill="#faf3e3" stroke="${bandColor}" stroke-width="4"/>
           <text x="50" y="84" text-anchor="middle" font-family="Orbitron,sans-serif" font-weight="900" font-size="28" fill="${bandColor}">${label}</text>
         </g>`
      : `<text x="50" y="82" text-anchor="middle" font-family="Orbitron,sans-serif" font-weight="900" font-size="${label.length > 1 ? '32' : '40'}" fill="#faf3e3" stroke="#1b2631" stroke-width="2">${label}</text>`;

    return `
      <svg class="uno-art" viewBox="0 0 100 140" aria-hidden="true">
        <rect x="0" y="0" width="100" height="140" rx="10" fill="#faf3e3"/>
        <path d="M0 86 L100 48 V130 Q100 140 90 140 H10 Q0 140 0 130Z" fill="${bandColor}" opacity=".45"/>
        <path d="M0 108 L100 74 V130 Q100 140 90 140 H10 Q0 140 0 130Z" fill="${bandColor}"/>
        <text x="11" y="28" font-family="Orbitron,sans-serif" font-weight="900" font-size="20" fill="${bandColor}">${label}</text>
        <text x="89" y="130" text-anchor="end" font-family="Orbitron,sans-serif" font-weight="900" font-size="18" fill="#faf3e3">${label}</text>
        ${centerBlock}
        ${badge ? `<text x="50" y="116" text-anchor="middle" font-family="Share Tech Mono,monospace" font-size="10" fill="#faf3e3" letter-spacing="1">${badge}</text>` : ''}
      </svg>
    `;
  }

  function injectStyles() {
    if (document.getElementById('unoThemeCss')) return;
    const s = document.createElement('style');
    s.id = 'unoThemeCss';
    s.textContent = `
      .uno-wrap { display:flex; flex-direction:column; gap:14px; text-align:left; }
      .uno-top { display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; }
      .uno-chips { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
      .uno-chip {
        display:inline-flex; align-items:center; gap:8px; padding:6px 12px;
        border:1px solid var(--line); border-radius:4px; background:rgba(0,0,0,.45);
        font-size:12px; letter-spacing:2px; color:var(--text);
      }
      .uno-dot { width:11px; height:11px; border-radius:50%; background:var(--dot-c, var(--acc)); box-shadow:0 0 8px var(--dot-c, var(--acc)); }
      .uno-roster { display:grid; grid-template-columns:repeat(auto-fill, minmax(126px, 1fr)); gap:8px; }
      .uno-seat {
        padding:8px 10px; border:1px solid rgba(255,255,255,.12); border-radius:4px;
        background:rgba(0,0,0,.35); font-size:12px; display:flex; flex-direction:column; gap:4px;
      }
      .uno-seat.turn { border-color:var(--acc); box-shadow:0 0 14px rgba(0,229,255,.25); background:rgba(0,229,255,.08); }
      .uno-seat-top { display:flex; justify-content:space-between; align-items:center; gap:4px; }
      .uno-seat-name { font-family:'Orbitron',sans-serif; font-size:11px; color:#fff; }
      .uno-cnt { padding:1px 6px; border-radius:3px; border:1px solid var(--line); color:var(--acc); font-size:11px; }
      .uno-vuln { color:#ff8a95; font-size:10px; letter-spacing:1.5px; }
      .uno-table {
        display:flex; align-items:center; justify-content:space-around; flex-wrap:wrap; gap:18px;
        padding:18px; border:1px solid var(--line); border-radius:6px;
        background:radial-gradient(circle at 50% 35%, rgba(0,229,255,.08), rgba(5,8,13,.68));
      }
      .uno-pile { display:flex; flex-direction:column; align-items:center; gap:8px; }
      .uno-pile span { font-size:11px; letter-spacing:2px; color:var(--dim); }
      .uno-deck-btn {
        background:none; border:0; padding:0; cursor:pointer; position:relative;
        display:flex; flex-direction:column; align-items:center; gap:6px;
      }
      .uno-deck-btn:disabled { opacity:.4; cursor:not-allowed; }
      .uno-art { width:84px; height:118px; display:block; filter:drop-shadow(0 4px 8px rgba(0,0,0,.55)); border-radius:10px; }
      .uno-actions { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
      .uno-actions button { padding:8px 13px; font-size:12px; letter-spacing:1.5px; }
      .uno-hand {
        display:flex; gap:8px; flex-wrap:wrap; padding:12px; min-height:144px; align-items:center;
        border:1px solid rgba(255,255,255,.1); border-radius:6px; background:rgba(0,0,0,.35);
      }
      .uno-card-btn {
        background:none; border:0; padding:0; cursor:pointer;
        transition:transform .14s ease, filter .14s ease;
      }
      .uno-card-btn.ok:hover { transform:translateY(-6px); filter:drop-shadow(0 0 12px rgba(0,229,255,.55)); }
      .uno-card-btn.no { opacity:.42; }
      .uno-log {
        max-height:92px; overflow-y:auto; padding:8px 10px; font-size:12px; color:var(--dim);
        border:1px solid rgba(255,255,255,.08); border-radius:4px; background:rgba(5,8,13,.55);
      }
      .uno-log div { padding:2px 0; }
      .uno-modal {
        position:fixed; inset:0; z-index:40; background:rgba(5,8,13,.82);
        backdrop-filter:blur(6px); display:flex; align-items:center; justify-content:center; padding:16px;
      }
      .uno-modal-card {
        background:rgba(10,20,30,.94); border:1px solid var(--acc); border-radius:6px;
        padding:22px; text-align:center; display:flex; flex-direction:column; gap:14px;
        box-shadow:0 0 28px rgba(0,229,255,.25);
      }
      .uno-colors { display:grid; grid-template-columns:repeat(2, 1fr); gap:10px; }
      .uno-col-btn {
        padding:12px 18px; border-radius:4px; border:1px solid rgba(255,255,255,.25);
        font-family:'Orbitron',sans-serif; font-size:12px; letter-spacing:2px; font-weight:700;
        color:#05080d; cursor:pointer;
      }
      .uno-toast {
        padding:8px 12px; border-radius:4px; border:1px solid rgba(255,77,94,.6);
        background:rgba(255,77,94,.14); color:#ff8a95; font-size:12px; letter-spacing:1.5px;
      }
      .uno-wait {
        padding:24px; border:1px solid var(--line); border-radius:6px; background:rgba(0,0,0,.35);
        text-align:center; display:flex; flex-direction:column; gap:14px; align-items:center;
      }
    `;
    document.head.appendChild(s);
  }

  function onUnoError(msg) {
    toast('! ' + String(msg || 'INVALID ACTION').toUpperCase());
  }

  function cleanupListeners() {
    if (socket) socket.off('unoError', onUnoError);
    clearTimeout(toastTimer);
    pendingWildId = null;
  }

  function mount(container, sock, meta) {
    cleanupListeners();
    injectStyles();
    root = container;
    socket = sock;
    st = null;

    const codeText = (meta && meta.code) || '----';
    root.innerHTML = `
      <div class="uno-wrap">
        <div class="uno-top">
          <div class="uno-chips">
            <div class="uno-chip">ROOM <b id="unoCode" style="color:var(--acc);cursor:pointer">${codeText}</b></div>
            <div class="uno-chip"><span class="uno-dot" id="unoDot"></span><span id="unoSuit">COLOR: --</span></div>
            <div class="uno-chip" id="unoDir">DIR: CW</div>
          </div>
          <button type="button" class="act ghost" style="padding:7px 14px;font-size:12px" id="unoExit">Exit</button>
        </div>

        <div id="unoToast" class="uno-toast hidden"></div>
        <div id="unoBody">
          <div class="uno-wait">
            <div style="font-family:'Orbitron',sans-serif;font-size:14px;letter-spacing:2px;color:var(--acc)">CONNECTING TO ROOM…</div>
          </div>
        </div>
        <div id="unoModal" class="uno-modal hidden"></div>
      </div>
    `;

    const exitBtn = q('#unoExit');
    if (exitBtn) {
      exitBtn.onclick = e => {
        e.preventDefault();
        if (window.GameHub && typeof window.GameHub.exitToLobby === 'function') {
          window.GameHub.exitToLobby();
        } else {
          location.reload();
        }
      };
    }

    const codeEl = q('#unoCode');
    if (codeEl) {
      codeEl.onclick = () => {
        if (navigator.clipboard && codeText !== '----') {
          navigator.clipboard.writeText(codeText).catch(() => {});
        }
        toast('ROOM CODE COPIED', 1200);
      };
    }

    if (socket && typeof socket.on === 'function') {
      socket.on('unoError', onUnoError);
    }
  }

  function unmount() {
    cleanupListeners();
    socket = null;
    st = null;
    root = null;
  }

  function pickColor(cardId) {
    pendingWildId = cardId;
    const modal = q('#unoModal');
    if (!modal) return;
    modal.innerHTML = `
      <div class="uno-modal-card">
        <div style="font-family:'Orbitron',sans-serif;font-size:14px;letter-spacing:2px;color:var(--acc)">PICK BLAZING COLOR</div>
        <div class="uno-colors">
          ${['red', 'blue', 'green', 'yellow'].map(c => `
            <button type="button" class="uno-col-btn" data-c="${c}" style="background:${COLOR_MAP[c]}">${c.toUpperCase()}</button>
          `).join('')}
        </div>
        <button type="button" class="act ghost" id="unoCancelPick" style="padding:7px 12px;font-size:12px">Cancel</button>
      </div>
    `;
    modal.classList.remove('hidden');

    modal.querySelectorAll('.uno-col-btn').forEach(btn => {
      btn.onclick = () => {
        const color = btn.dataset.c;
        const id = pendingWildId;
        pendingWildId = null;
        modal.classList.add('hidden');
        if (socket) socket.emit('uno:play', { id, color });
      };
    });

    const cancelBtn = modal.querySelector('#unoCancelPick');
    if (cancelBtn) {
      cancelBtn.onclick = () => {
        pendingWildId = null;
        modal.classList.add('hidden');
      };
    }
  }

  function renderWaiting(body, s) {
    const lobby = Array.isArray(s.lobby) ? s.lobby : [];
    const max = Number(s.max) || 4;
    body.innerHTML = `
      <div class="uno-wait">
        <div style="font-family:'Orbitron',sans-serif;font-size:15px;letter-spacing:2px;color:var(--acc)">
          WAITING FOR PLAYERS ${lobby.length} / ${max}
        </div>
        <div class="uno-roster" style="width:100%">
          ${lobby.map(p => `
            <div class="uno-seat ${p.you ? 'turn' : ''}">
              <div class="uno-seat-top">
                <span class="uno-seat-name">${p.name || 'Player'}${p.you ? ' (YOU)' : ''}</span>
                ${p.host ? '<span class="uno-cnt">HOST</span>' : ''}
              </div>
            </div>
          `).join('')}
        </div>
        ${s.host
          ? `<button type="button" class="act" id="unoStart" ${lobby.length < 2 ? 'disabled' : ''}>&gt; Start Game</button>`
          : '<div style="font-size:12px;color:var(--dim)">WAITING FOR HOST…</div>'}
      </div>
    `;
    const btn = body.querySelector('#unoStart');
    if (btn) {
      btn.onclick = () => {
        if (socket) socket.emit('uno:start');
      };
    }
  }

  function render(s) {
    const body = q('#unoBody');
    if (!body || !s) return;
    try {
      st = s;
      const dotColor = s.suit ? (COLOR_MAP[s.suit] || '#00e5ff') : '#00e5ff';
      const dot = q('#unoDot');
      const suitEl = q('#unoSuit');
      const dirEl = q('#unoDir');
      if (dot) dot.style.setProperty('--dot-c', dotColor);
      if (suitEl) suitEl.textContent = `COLOR: ${(s.suit || '--').toUpperCase()}`;
      if (dirEl) dirEl.textContent = s.dir === -1 ? 'DIR: ↺ CCW' : 'DIR: ↻ CW';

      if (!s.started) {
        renderWaiting(body, s);
        return;
      }

      const players = Array.isArray(s.players) ? s.players : [];
      const hand = Array.isArray(s.hand) ? s.hand : [];
      const playable = Array.isArray(s.playable) ? s.playable : [];
      const catchable = Array.isArray(s.catchable) ? s.catchable : [];
      const log = Array.isArray(s.log) ? s.log : [];
      const pendingDraw = Number(s.pendingDraw) || 0;

      const canDraw = Boolean(s.myTurn && !s.winner && (pendingDraw > 0 || !s.drawn));
      const drawLabel = pendingDraw > 0 ? `TAKE +${pendingDraw}` : `DRAW (${Number(s.deck) || 0})`;

      body.innerHTML = `
        <div class="uno-roster">
          ${players.map(p => `
            <div class="uno-seat ${p.turn ? 'turn' : ''}">
              <div class="uno-seat-top">
                <span class="uno-seat-name">${p.name || 'Player'}${p.you ? ' (YOU)' : ''}</span>
                <span class="uno-cnt">${p.count ?? 0}</span>
              </div>
              <div style="font-size:11px;color:${p.turn ? 'var(--acc)' : 'var(--dim)'}">
                ${p.turn ? '● TURN' : 'WAITING'}
              </div>
              ${p.unoVulnerable ? '<div class="uno-vuln">! NO UNO</div>' : ''}
            </div>
          `).join('')}
        </div>

        <div class="uno-table">
          <div class="uno-pile">
            <button type="button" class="uno-deck-btn" id="unoDraw" ${canDraw ? '' : 'disabled'}>
              ${artSVG(null, true)}
              <span style="font-family:'Orbitron',sans-serif;font-size:11px;color:var(--acc)">${drawLabel}</span>
            </button>
            <span>DRAW PILE</span>
          </div>

          <div class="uno-pile">
            ${artSVG(s.top, false)}
            <span>TOP CARD</span>
          </div>

          <div style="display:flex;flex-direction:column;gap:8px;min-width:170px">
            <div class="uno-chip">
              ${s.winner
                ? `WINNER: ${String(s.winner).toUpperCase()}`
                : (s.myTurn ? '> YOUR TURN' : 'OPPONENT TURN')}
            </div>
            ${pendingDraw > 0
              ? `<div class="uno-chip" style="border-color:var(--red);color:#ff8a95">STACK: +${pendingDraw}</div>`
              : ''}
            <div class="uno-actions">
              <button type="button" class="act" id="unoCall" ${s.canCallUno ? '' : 'disabled'}>UNO!</button>
              <button type="button" class="act ghost" id="unoCatch" ${catchable.length ? '' : 'disabled'}>
                Catch UNO${catchable.length ? ` (${catchable[0].name})` : ''}
              </button>
              ${s.myTurn && s.drawn && !s.winner ? '<button type="button" class="act ghost" id="unoPass">Pass</button>' : ''}
              ${s.winner ? '<button type="button" class="act" id="unoAgain">&gt; Play Again</button>' : ''}
            </div>
          </div>
        </div>

        <div>
          <p class="lbl" style="margin:0 0 6px">// YOUR HAND (${hand.length})</p>
          <div class="uno-hand">
            ${hand.map(c => {
              const ok = Boolean(s.myTurn && !s.winner && playable.includes(c.id));
              return `
                <button type="button" class="uno-card-btn ${ok ? 'ok' : 'no'}" data-id="${c.id}" ${s.myTurn && !s.winner ? '' : 'disabled'}>
                  ${artSVG(c, false)}
                </button>
              `;
            }).join('')}
          </div>
        </div>

        <div class="uno-log">
          ${log.map(line => `<div>&gt; ${line}</div>`).join('')}
        </div>
      `;

      const drawBtn = body.querySelector('#unoDraw');
      if (drawBtn) drawBtn.onclick = () => socket && socket.emit('uno:draw');

      const passBtn = body.querySelector('#unoPass');
      if (passBtn) passBtn.onclick = () => socket && socket.emit('uno:pass');

      const callBtn = body.querySelector('#unoCall');
      if (callBtn) callBtn.onclick = () => socket && socket.emit('uno:call');

      const catchBtn = body.querySelector('#unoCatch');
      if (catchBtn) {
        catchBtn.onclick = () => {
          const target = catchable[0];
          if (socket) socket.emit('uno:catch', target ? { targetId: target.id } : {});
        };
      }

      const againBtn = body.querySelector('#unoAgain');
      if (againBtn) againBtn.onclick = () => socket && socket.emit('uno:rematch');

      body.querySelectorAll('.uno-card-btn').forEach(btn => {
        btn.onclick = () => {
          if (!s.myTurn || s.winner) return;
          const id = Number(btn.dataset.id);
          if (!playable.includes(id)) {
            toast('! CANNOT PLAY THAT CARD');
            return;
          }
          const card = hand.find(x => x.id === id);
          if (card && (card.kind === 'wild8' || card.kind === 'wild4')) {
            pickColor(id);
          } else if (socket) {
            socket.emit('uno:play', { id });
          }
        };
      });
    } catch (err) {
      toast('! UI RENDER ERROR');
      body.innerHTML = `<div class="uno-wait"><div style="color:#ff8a95;font-size:12px">RENDER ERROR: ${err.message}</div></div>`;
    }
  }

  function onOpponentLeft() {
    toast('A PLAYER LEFT THE ROOM');
  }

  window.GameUIs.uno = { mount, render, unmount, onOpponentLeft };
})();