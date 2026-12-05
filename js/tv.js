/* Sundown on the TV: opens a table, shows the QR, and draws the shared table. It never sees
   anyone's hand. Works with a TV remote (arrows, OK), a keyboard or a mouse. */
'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  let code = null, key = null, view = null, lastSeq = 0, lastRound = 0, conn = null, busy = false;

  /* ---------- open (or reopen) a table ---------- */
  async function hello() {
    try { await SD.api('api/room/' + code + '/do?key=' + key, { a: 'hello' }); return true; } catch (e) { return e.status ? false : true; }
  }
  async function open() {
    try { const saved = JSON.parse(sessionStorage.getItem('sundown-tv') || 'null'); if (saved) { code = saved.code; key = saved.key; } } catch (e) { /* ignore */ }
    if (!code || !(await hello())) {
      try { const j = await SD.api('api/new'); code = j.code; key = j.key; }
      catch (e) { toast("Couldn't open a table. Trying again…"); setTimeout(open, 4000); return; }
      sessionStorage.setItem('sundown-tv', JSON.stringify({ code, key }));
    }
    $('code').textContent = code;
    const join = new URL('play.html?r=' + code, location.href).href;
    const qr = window.qrcode(0, 'M'); qr.addData(join); qr.make();
    $('qr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    $('where').textContent = new URL('play', location.href).href.replace(/^https?:\/\//, '');
    conn = SD.listen('api/room/' + code + '/events?key=' + key, render, null, async () => {
      if (await hello()) return true;
      sessionStorage.removeItem('sundown-tv'); code = null; open(); return false;
    });
  }

  async function act(body) {
    if (busy) return; busy = true;
    try { await SD.api('api/room/' + code + '/do?key=' + key, body); } catch (e) { toast(e.message); } finally { busy = false; }
  }

  let toastT;
  function toast(t) { const e = $('toast'); e.textContent = t; e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (e.hidden = true), 3500); }

  /* ---------- sky: the sun sinks as the evening's draws are used up ---------- */
  function sky(p) {
    const s = $('sky').style;
    s.setProperty('--sunY', (16 + p * 64) + '%');
    s.setProperty('--dark', (p * 0.62).toFixed(3));
    s.setProperty('--stars', Math.max(0, p * 1.6 - 0.6).toFixed(3));
  }

  /* ---------- lobby ---------- */
  const HOW = {
    together: [
      'Match the colour, or the number, or a number right next to it (a 5 goes on a 4 or a 6, and 9 goes on 1).',
      "Can't play? Draw one card. Every draw brings the sun a little lower.",
      'Talk it over! Get every hand empty before dark and everyone wins together.',
    ],
    classic: [
      'Match the colour, or the number, or a number right next to it (a 5 goes on a 4 or a 6, and 9 goes on 1).',
      "Can't play? Draw one card.",
      'The first one with an empty hand wins the round.',
    ],
  };
  const SPECIAL_NOTE = 'Rest skips the next person, Turn back flips the order, Gift gives a card away, Swap trades one, and a Sun picks the colour.';

  function lobby(room) {
    $('lobby').hidden = false; $('table').hidden = true; $('over').hidden = true;
    sky(0.08);
    const seats = $('lobbySeats'); seats.textContent = '';
    if (!room.players.length) seats.appendChild(SD.el('span', 'empty', 'Nobody yet. Scan the code with a phone.'));
    for (const p of room.players) {
      const s = SD.el('span', 'seat-l' + (p.online ? '' : ' off'));
      s.appendChild(SD.sunEl(p.sun)); s.appendChild(document.createTextNode(p.name)); seats.appendChild(s);
    }
    for (const b of $('modeOpts').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.mode === room.mode);
    for (const b of $('lenOpts').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.len === room.sunset);
    $('lenOpts').hidden = room.mode !== 'together';
    const how = $('howto'); how.textContent = '';
    for (const t of HOW[room.mode].concat(SPECIAL_NOTE)) { const li = document.createElement('li'); li.textContent = t; how.appendChild(li); }
    const n = room.players.length;
    $('start').disabled = n < 2;
    $('startNote').textContent = n < 2 ? 'Two or more people, 8 at most' : n + ' at the table';
    if (!document.activeElement || document.activeElement === document.body) (n >= 2 ? $('start') : $('modeOpts').querySelector('button')).focus();
  }

  /* ---------- table ---------- */
  function seatEl(id) { return document.querySelector('.seat[data-id="' + id + '"]'); }
  const nameOf = (g, id) => { const p = g.players.find((x) => x.id === id); return p ? p.name : 'Someone'; };

  function narrate(g) {
    const e = g.ev; if (!e) return '';
    const by = nameOf(g, e.by), to = e.to ? nameOf(g, e.to) : '';
    switch (e.type) {
      case 'start': return 'Cards are dealt. ' + nameOf(g, g.turn) + ' goes first.';
      case 'draw': return by + ' drew a card.';
      case 'keep': return by + ' kept it.';
      case 'pass': return 'No cards left to draw, so ' + by + ' passes.';
      case 'skip': return by + "'s turn was skipped.";
      case 'sunset': return 'The sun went down.';
      case 'play': {
        const c = e.card;
        if (c.k === 'sun') return by + ' played a Sun. Now it’s ' + SD.COLORS[e.color].name + '.';
        if (c.k === 'rest') return by + ' played Rest. The next person takes a little rest.';
        if (c.k === 'back') return 'Turn back! We go the other way now.';
        if (c.k === 'gift') return to ? by + ' gave ' + to + ' a card.' : by + ' played a Gift.';
        if (c.k === 'swap') return to ? by + ' swapped a card with ' + to + '.' : by + ' played a Swap.';
        return by + ' played ' + SD.cardName(c) + '.';
      }
      default: return '';
    }
  }

  function fly(fromEl, toEl, cardNode, ms) {
    if (!fromEl || !toEl || matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();
    const a = fromEl.getBoundingClientRect(), b = toEl.getBoundingClientRect();
    const w = b.width || 160;
    cardNode.classList.add('flyer'); cardNode.style.setProperty('--w', w + 'px');
    cardNode.style.left = b.left + 'px'; cardNode.style.top = b.top + 'px';
    document.body.appendChild(cardNode);
    const dx = a.left + a.width / 2 - (b.left + w / 2), dy = a.top + a.height / 2 - (b.top + b.height / 2);
    const anim = cardNode.animate([
      { transform: `translate(${dx}px,${dy}px) scale(.35) rotate(-14deg)`, opacity: 0.2 },
      { transform: `translate(${dx * 0.4}px,${dy * 0.4 - 30}px) scale(.8) rotate(-4deg)`, opacity: 1, offset: 0.55 },
      { transform: 'translate(0,0) scale(1) rotate(0)', opacity: 1 },
    ], { duration: ms || 750, easing: 'cubic-bezier(.3,.7,.3,1)' });
    return anim.finished.then(() => cardNode.remove(), () => cardNode.remove());
  }
  function flyBack(fromEl, toEl) {
    if (!fromEl || !toEl) return;
    const target = SD.el('div', '', ''); const r = toEl.getBoundingClientRect();
    target.style.cssText = `position:fixed;left:${r.left + r.width / 2 - 30}px;top:${r.top}px;width:60px;height:84px`;
    document.body.appendChild(target);
    const node = SD.backEl(); node.style.setProperty('--w', '60px');
    fly(fromEl, target, node, 700).then(() => target.remove());
  }

  function table(room, g) {
    $('lobby').hidden = true; $('table').hidden = false;
    const brand = $('brand'); brand.textContent = '';
    brand.appendChild(SD.sunEl('apricot')); brand.appendChild(document.createTextNode('Sundown · ' + (g.mode === 'together' ? 'Together' : 'Classic')));
    if (g.mode === 'together') {
      const p = 1 - g.sunLeft / g.sunsetTotal;
      sky(g.phase === 'sunset' ? 1 : p);
      $('meter').hidden = false;
      $('meterTxt').textContent = g.sunLeft === 1 ? '1 draw before dark' : g.sunLeft + ' draws before dark';
      $('meterBar').style.width = (100 * g.sunLeft / g.sunsetTotal) + '%';
      $('pileCount').textContent = '';
    } else {
      sky(0.25); $('meter').hidden = true;
      $('pileCount').textContent = g.pile + ' cards';
    }
    const pile = $('pile'); pile.querySelectorAll('.card').forEach((c) => c.remove()); pile.prepend(SD.backEl());
    const disc = $('discard'); disc.querySelectorAll('.card').forEach((c) => c.remove());
    const topCard = SD.cardEl(g.top); disc.appendChild(topCard);
    $('halo').style.setProperty('--hc', SD.COLORS[g.color].hex);
    $('colorName').textContent = 'Now: ' + SD.COLORS[g.color].name;
    $('dir').classList.toggle('ccw', g.dir < 0);

    const seats = $('seats'); seats.textContent = '';
    const on = new Map(room.players.map((p) => [p.id, p.online]));
    for (const p of g.players) {
      const s = SD.el('div', 'seat');
      s.dataset.id = p.id;
      if (p.id === g.turn && g.phase === 'play') s.classList.add('turn');
      if (p.count === 1) s.classList.add('one');
      if (p.count === 0) s.classList.add('out');
      if (!on.get(p.id)) s.classList.add('off');
      s.appendChild(SD.sunEl(p.sun));
      const who = SD.el('div', 'who');
      who.appendChild(SD.el('span', 'nm')).textContent = p.name;
      who.appendChild(SD.el('span', 'n')).textContent = p.count === 0 ? (g.mode === 'together' ? 'All done, cheering' : 'Out!') : p.count === 1 ? 'One card left' : p.count + ' cards';
      s.appendChild(who); seats.appendChild(s);
    }
    $('say').textContent = narrate(g);

    const cur = g.players.find((p) => p.id === g.turn);
    const sk = $('skip');
    sk.hidden = !(g.phase === 'play' && cur && !on.get(cur.id));
    if (!sk.hidden) { sk.textContent = 'Skip ' + cur.name + "'s turn"; if (document.activeElement === document.body) sk.focus(); }

    /* animate what just happened */
    const e = g.ev;
    if (e && e.seq !== lastSeq) {
      const fresh = lastSeq !== 0;
      lastSeq = e.seq;
      if (fresh && e.type === 'play') {
        topCard.style.opacity = 0;
        fly(seatEl(e.by), topCard, SD.cardEl(e.card)).then(() => { topCard.style.opacity = 1; });
        if (e.to) setTimeout(() => { flyBack(seatEl(e.by), seatEl(e.to)); if (e.card.k === 'swap') setTimeout(() => flyBack(seatEl(e.to), seatEl(e.by)), 350); }, 500);
      } else if (fresh && e.type === 'draw') {
        flyBack(pile, seatEl(e.by));
      }
    }

    const ov = $('over');
    if (g.phase === 'play') ov.hidden = true;
    else if (ov.hidden) {
      setTimeout(() => {
        if (!view || !view.game || view.game.phase === 'play') return;
        const gg = view.game;
        if (gg.phase === 'won' && gg.mode === 'together') { $('overTitle').textContent = 'Everyone’s out before dark!'; $('overText').textContent = gg.sunLeft > 0 ? 'You beat the sunset with ' + gg.sunLeft + (gg.sunLeft === 1 ? ' draw' : ' draws') + ' to spare. Well played, all of you.' : 'Just in time. Well played, all of you.'; }
        else if (gg.phase === 'won') { $('overTitle').textContent = nameOf(gg, gg.winner) + ' went out first!'; $('overText').textContent = 'Nice game, everyone.'; }
        else { $('overTitle').textContent = 'The sun went down.'; $('overText').textContent = 'Cozy up and try again? A longer evening makes it easier.'; }
        ov.hidden = false; $('again').focus();
      }, 1100);
    }
  }

  function render(m) {
    view = m;
    if (m.room.round !== lastRound) { lastRound = m.room.round; lastSeq = 0; }
    if (!m.game) { lastSeq = 0; lobby(m.room); } else table(m.room, m.game);
  }

  /* ---------- buttons and remote ---------- */
  $('modeOpts').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) act({ a: 'settings', mode: b.dataset.mode }); });
  $('lenOpts').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) act({ a: 'settings', sunset: b.dataset.len }); });
  $('start').onclick = () => act({ a: 'start' });
  $('again').onclick = () => act({ a: 'start' });
  $('toTable').onclick = () => act({ a: 'table' });
  $('skip').onclick = () => act({ a: 'skip' });

  addEventListener('keydown', (e) => {
    const k = e.key;
    if (k.startsWith('Arrow')) { e.preventDefault(); moveFocusIn(k.slice(5).toLowerCase()); return; }
    if (k === 'Escape' || k === 'Backspace' || k === 'BrowserBack' || k === 'GoBack') { if (back()) e.preventDefault(); }
  });
  /* Inside another app (Orangevie TV), Back closes Sundown. The table stays open on the server
     and this tab remembers it, so opening Sundown again picks up where everyone was. */
  function back() {
    if (window.parent === window) return false;
    window.parent.postMessage({ type: 'sundown:exit' }, '*');
    return true;
  }
  addEventListener('message', (e) => { if (e.source === window.parent && e.data && e.data.type === 'sundown:back') back(); });
  function moveFocusIn(dir) { const ov = $('over'); SD.moveFocus(dir, ov.hidden ? document : ov); }

  open();
})();
