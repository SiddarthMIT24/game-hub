// public/lobby.js — Lobby controller for Chess and UNO (2-10 players).
(() => {
  const socket = io();
  const $ = id => document.getElementById(id);

  let selectedGame = 'chess';
  let selectedMinutes = 10;
  let selectedSide = 'random';
  let selectedPlayers = 4;
  let activeUI = null;
  let meta = {};

  window.GameHub = {
    socket,
    exitToLobby() {
      socket.emit('leave');
      if (activeUI && typeof activeUI.unmount === 'function') {
        activeUI.unmount();
      }
      activeUI = null;
      meta = {};
      $('matchView').innerHTML = '';
      $('matchView').classList.add('hidden');
      $('lobbyView').classList.remove('hidden');
      syncGameOptions();
    }
  };

  function syncGameOptions() {
    const chessOpts = $('chessOptions');
    if (chessOpts) {
      chessOpts.classList.toggle('hidden', selectedGame !== 'chess');
    }
    const unoOpts = $('unoOptions');
    if (unoOpts) {
      unoOpts.classList.toggle('hidden', selectedGame !== 'uno');
    }
  }

  function bindControls() {
    document.querySelectorAll('#gameCards .game[data-game]').forEach(card => {
      card.onclick = () => {
        if (card.classList.contains('off') || card.classList.contains('soon')) return;
        document.querySelectorAll('#gameCards .game').forEach(c => c.classList.remove('on'));
        card.classList.add('on');
        selectedGame = card.dataset.game;
        $('err').textContent = '';
        syncGameOptions();
      };
    });

    document.querySelectorAll('#timePills .pill').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('#timePills .pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        selectedMinutes = Number(btn.dataset.min);
      };
    });

    document.querySelectorAll('#sidePills .pill').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('#sidePills .pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        selectedSide = btn.dataset.side;
      };
    });

    document.querySelectorAll('#playerPills .pill').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('#playerPills .pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const n = Number(btn.dataset.n);
        selectedPlayers = Number.isInteger(n) && n >= 2 && n <= 10 ? n : 4;
      };
    });

    $('create').onclick = () => {
      $('err').textContent = '';
      if (selectedGame === 'uno') {
        socket.emit('uno:create', { players: selectedPlayers }, enterMatch);
        return;
      }
      if (selectedGame !== 'chess') {
        $('err').textContent = '! ' + selectedGame.toUpperCase() + ' ENGINE NOT CONNECTED YET';
        return;
      }
      socket.emit('create', { minutes: selectedMinutes, colorChoice: selectedSide }, enterMatch);
    };

    $('join').onclick = () => {
      $('err').textContent = '';
      socket.emit('join', $('code').value, enterMatch);
    };

    $('code').addEventListener('keydown', e => {
      if (e.key === 'Enter') $('join').click();
    });

    syncGameOptions();
  }

  function enterMatch(res) {
    if (!res || !res.ok) {
      $('err').textContent = '! ' + ((res && res.error) || 'FAILED').toUpperCase();
      return;
    }

    const gameKey = res.gameType || selectedGame;
    const ui = window.GameUIs && window.GameUIs[gameKey];
    if (!ui) {
      $('err').textContent = '! GAME UI NOT LOADED';
      return;
    }

    meta = { code: res.code, color: res.color, gameType: gameKey };
    activeUI = ui;

    $('lobbyView').classList.add('hidden');
    $('matchView').classList.remove('hidden');
    $('matchView').innerHTML = '';
    activeUI.mount($('matchView'), socket, meta);
  }

  socket.on('state', s => {
    if (activeUI && typeof activeUI.render === 'function') {
      activeUI.render(s, meta);
    }
  });

  socket.on('left', () => {
    if (activeUI && typeof activeUI.onOpponentLeft === 'function') {
      activeUI.onOpponentLeft();
    }
  });

  bindControls();
})();