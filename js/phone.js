/* Sundown on a phone: join with the code on the TV, then hold your hand. Only this phone ever
   sees these cards. */
'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  let code = (params.get('r') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  let me = null, conn = null, view = null, selected = null, busy = false;
  const store = (c) => 'sundown:' + c;

  function show(id) { for (const s of ['join', 'wait', 'game', 'end']) $(s).hidden = s !== id; }
  let errT;
  function err(t) { $('err').textContent = t; clearTimeout(errT); errT = setTimeout(() => ($('err').textContent = ''), 4000); }

  /* ---------- joining ---------- */
  function saved() { try { return JSON.parse(localStorage.getItem(store(code)) || 'null'); } catch (e) { return null; } }
  async function hello(tok) {
    try { await SD.api('api/room/' + code + '/do?token=' + tok, { a: 'hello' }); return true; } catch (e) { return e.status ? false : true; }
  }
  function toJoin(msg) {
    if (conn) { conn.close(); conn = null; }
    show('join'); $('codeIn').value = code; $('joinErr').textContent = msg || '';
    (code.length === 4 ? $('nameIn') : $('codeIn')).focus();
  }
  async function start() {
    const s = code && saved();
    if (s && (await hello(s.token))) return connect(s);
    if (s) localStorage.removeItem(store(code));
    toJoin(s ? 'That table has closed. Join the new one on the TV.' : '');
  }
  $('joinForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    code = $('codeIn').value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    const name = $('nameIn').value.trim();
    if (code.length !== 4) { $('joinErr').textContent = 'The code on the TV has 4 letters.'; return; }
    try {
      const j = await SD.api('api/room/' + code + '/join', { name });
      localStorage.setItem(store(code), JSON.stringify(j));
      history.replaceState(null, '', '?r=' + code);
      connect(j);
    } catch (e2) { $('joinErr').textContent = e2.message; }
  });

  function connect(s) {
    me = s.id;
    conn = SD.listen('api/room/' + code + '/events?token=' + s.token, render, null, async () => {
      if (await hello(s.token)) return true;
      localStorage.removeItem(store(code)); toJoin('That table has closed. Join the new one on the TV.'); return false;
    });
    tok = s.token;
  }
  let tok = null;
  async function act(body) {
    if (busy) return; busy = true;
    try { await SD.api('api/room/' + code + '/do?token=' + tok, body); closeSheet(); }
    catch (e) { err(e.message); }
    finally { busy = false; }
  }

  /* ---------- keep the screen on while playing ---------- */
  let lock = null;
  async function awake(on) {
    try {
      if (on && !lock && navigator.wakeLock && document.visibilityState === 'visible') { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => (lock = null)); }
      if (!on && lock) { lock.release(); lock = null; }
    } catch (e) { /* not allowed here, fine */ }
  }
  document.addEventListener('visibilitychange', () => awake(view && view.game && view.game.phase === 'play'));

  /* ---------- screens ---------- */
  function render(m) {
    view = m; me = m.me;
    const g = m.game, room = m.room, mine = room.players.find((p) => p.id === me);
    if (!mine) { localStorage.removeItem(store(code)); toJoin(''); return; }
    awake(!!(g && g.phase === 'play'));
    if (!g) return waiting(room, mine, null);
    if (!g.you) return waiting(room, mine, g);
    if (g.phase !== 'play') return ended(g);
    playing(room, g);
  }

  function waiting(room, mine, g) {
    show('wait'); closeSheet();
    const t = $('waitTitle'); t.textContent = ''; t.appendChild(SD.sunEl(mine.sun)); t.appendChild(document.createTextNode(' Hi, ' + mine.name + '!'));
    const n = room.players.length;
    $('waitText').textContent = g && g.phase === 'play'
      ? 'A round is on. You’ll be dealt in next round. Watch the TV!'
      : n < 2 ? 'You’re at the table. Waiting for one more person to join.' : 'You’re at the table with ' + (n - 1) + (n === 2 ? ' other person.' : ' others.') + ' Look at the TV.';
    const suns = $('suns'); suns.textContent = '';
    const taken = new Set(room.players.filter((p) => p.id !== me).map((p) => p.sun));
    for (const s of Object.keys(SD.SUNS)) {
      const b = document.createElement('button');
      b.appendChild(SD.sunEl(s)); b.setAttribute('aria-label', s); b.setAttribute('aria-pressed', s === mine.sun);
      b.disabled = taken.has(s) || !!(g && g.phase === 'play');
      b.onclick = () => act({ a: 'sun', sun: s });
      suns.appendChild(b);
    }
    const playing = !!(g && g.phase === 'play');
    $('waitOpts').hidden = playing; $('deal').hidden = playing;
    for (const b of $('pMode').children) b.setAttribute('aria-pressed', b.dataset.mode === room.mode);
    for (const b of $('pLen').children) b.setAttribute('aria-pressed', b.dataset.len === room.sunset);
    $('pLenWrap').hidden = room.mode !== 'together';
    $('deal').disabled = n < 2;
  }
  $('pMode').onclick = (e) => { const b = e.target.closest('button'); if (b) act({ a: 'settings', mode: b.dataset.mode }); };
  $('pLen').onclick = (e) => { const b = e.target.closest('button'); if (b) act({ a: 'settings', sunset: b.dataset.len }); };
  $('deal').onclick = () => act({ a: 'start' });
  $('leave').onclick = async () => { await act({ a: 'leave' }); localStorage.removeItem(store(code)); };
  $('again').onclick = () => act({ a: 'start' });
  $('toTable').onclick = () => act({ a: 'table' });

  function ended(g) {
    show('end'); closeSheet();
    const nm = (id) => (g.players.find((p) => p.id === id) || {}).name || 'Someone';
    if (g.phase === 'won' && g.mode === 'together') { $('endTitle').textContent = 'You beat the sunset!'; $('endText').textContent = 'Everyone emptied their hands before dark. Well played, all of you.'; }
    else if (g.phase === 'won') { $('endTitle').textContent = g.winner === me ? 'You went out first!' : nm(g.winner) + ' went out first!'; $('endText').textContent = 'Nice game, everyone.'; }
    else { $('endTitle').textContent = 'The sun went down.'; $('endText').textContent = 'Cozy up and try again? A longer evening makes it easier.'; }
  }

  const ORDER = { dawn: 0, noon: 1, dusk: 2, night: 3 };
  const sortKey = (c) => (c.k === 'sun' ? 500 : ORDER[c.c] * 100 + (c.k === 'n' ? c.n : 20 + ['rest', 'back', 'gift', 'swap'].indexOf(c.k)));

  function playing(room, g) {
    show('game');
    const you = g.you, myTurn = g.turn === me, cur = g.players.find((p) => p.id === g.turn);
    const online = new Map(room.players.map((p) => [p.id, p.online]));
    $('status').classList.toggle('yourturn', myTurn);
    const sc = $('statusCard'); sc.textContent = ''; sc.appendChild(SD.cardEl(g.top));
    const txt = $('statusTxt'); txt.textContent = '';
    txt.appendChild(SD.el('b')).textContent = myTurn ? 'Your turn' : cur.name + '’s turn';
    txt.appendChild(document.createElement('br'));
    const dot = SD.el('span', 'dot'); dot.style.background = SD.COLORS[g.color].hex; txt.appendChild(dot);
    txt.appendChild(document.createTextNode('Now: ' + SD.COLORS[g.color].name + (g.top.k === 'n' ? ', or a ' + [g.top.n === 1 ? 9 : g.top.n - 1, g.top.n, g.top.n === 9 ? 1 : g.top.n + 1].join(', ').replace(/, (\d)$/, ' or $1') : '')));
    if (g.mode === 'together') { txt.appendChild(document.createElement('br')); txt.appendChild(document.createTextNode(g.sunLeft + (g.sunLeft === 1 ? ' draw' : ' draws') + ' before dark')); }

    const hand = $('hand'); hand.textContent = '';
    hand.classList.toggle('myturn', myTurn);
    const can = new Set(you.playable);
    if (selected && !can.has(selected)) selected = null;
    const cards = you.hand.slice().sort((a, b) => sortKey(a) - sortKey(b));
    for (const c of cards) {
      const e = SD.cardEl(c);
      e.setAttribute('role', 'button'); e.tabIndex = 0;
      if (can.has(c.id)) e.classList.add('can');
      if (c.id === selected) e.classList.add('sel');
      e.onclick = () => tapCard(c, can.has(c.id), myTurn);
      hand.appendChild(e);
    }

    const moves = $('moves'); moves.textContent = '';
    const btn = (label, cls, fn, dis) => { const b = SD.el('button', cls); b.textContent = label; b.onclick = fn; b.disabled = !!dis; moves.appendChild(b); return b; };
    if (myTurn && you.drawn != null) {
      const c = you.hand.find((x) => x.id === you.drawn);
      btn('Play ' + SD.cardName(c), 'go wide', () => play(c));
      btn('Keep it', 'wide', () => act({ a: 'keep' }));
      $('handNote').textContent = 'You drew ' + SD.cardName(c) + '. It fits!';
    } else if (myTurn) {
      const sel = selected && you.hand.find((x) => x.id === selected);
      btn(sel ? 'Play ' + SD.cardName(sel) : 'Tap a bright card', 'go wide', () => sel && play(sel), !sel);
      btn('Draw a card', 'wide', () => act({ a: 'draw' }));
      $('handNote').textContent = can.size ? '' : 'Nothing fits this time. Draw a card' + (g.mode === 'together' ? ', and ask the others for ideas.' : '.');
    } else {
      $('handNote').textContent = 'Your cards stay on your phone. Watch the TV, and talk it over.';
      if (cur && !online.get(cur.id)) btn('Skip ' + cur.name + '’s turn (phone asleep)', 'wide', () => act({ a: 'skip' }));
    }
  }

  function tapCard(c, ok, myTurn) {
    if (!myTurn) return;
    if (!ok) { err('That one doesn’t fit right now.'); return; }
    if (selected === c.id) return play(c);
    selected = c.id; render(view);
  }

  /* ---------- playing a card, with the questions some cards ask ---------- */
  function play(c) {
    const g = view.game;
    if (c.k === 'sun') return sheet('Pick the colour', Object.keys(SD.COLORS).map((k) => ({
      label: SD.COLORS[k].name, node: SD.cardEl({ id: 0, c: k, k: 'n', n: '' }), go: () => act({ a: 'play', card: c.id, color: k }),
    })));
    if (c.k === 'gift' || c.k === 'swap') {
      const others = g.players.filter((p) => p.id !== me && p.count > 0);
      if (!others.length) return act({ a: 'play', card: c.id });
      const rest = g.you.hand.filter((x) => x.id !== c.id).sort((a, b) => sortKey(a) - sortKey(b));
      const pickWho = (give) => sheet(c.k === 'gift' ? 'Who gets it?' : 'Swap with who?', others.map((p) => ({
        label: p.name + ' (' + p.count + ')', node: SD.sunEl(p.sun, '34px'), go: () => act({ a: 'play', card: c.id, to: p.id, give }),
      })));
      if (!rest.length) return pickWho(undefined);
      return cardSheet(c.k === 'gift' ? 'Which card do you give?' : 'Which card do you trade away?', rest, (x) => pickWho(x.id));
    }
    act({ a: 'play', card: c.id });
  }

  function openSheet(title) { const s = $('sheet'); s.textContent = ''; s.appendChild(SD.el('h3')).textContent = title; s.hidden = false; $('scrim').hidden = false; return s; }
  function closeSheet() { $('sheet').hidden = true; $('scrim').hidden = true; }
  $('scrim').onclick = closeSheet;
  function sheet(title, items) {
    const s = openSheet(title), grid = SD.el('div', 'pick');
    for (const it of items) { const b = document.createElement('button'); if (it.node) b.appendChild(it.node); b.appendChild(document.createTextNode(it.label)); b.onclick = it.go; grid.appendChild(b); }
    s.appendChild(grid);
    const cancel = SD.el('button', 'wide'); cancel.textContent = 'Not now'; cancel.style.marginTop = '12px'; cancel.onclick = closeSheet; s.appendChild(cancel);
  }
  function cardSheet(title, cards, pick) {
    const s = openSheet(title), grid = SD.el('div', 'mini');
    for (const c of cards) { const e = SD.cardEl(c); e.onclick = () => pick(c); grid.appendChild(e); }
    s.appendChild(grid);
    const cancel = SD.el('button', 'wide'); cancel.textContent = 'Not now'; cancel.style.marginTop = '12px'; cancel.onclick = closeSheet; s.appendChild(cancel);
  }

  start();
})();
