/* Sundown: the rules, and nothing else. No network, no screen. The server holds one of these
   per table and asks it what each person is allowed to see. Works in Node and in a browser. */
'use strict';
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Sundown = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const COLORS = ['dawn', 'noon', 'dusk', 'night'];
  const SPECIALS = ['rest', 'back', 'gift', 'swap'];
  const MIN_PLAYERS = 2, MAX_PLAYERS = 8;
  /* Together mode: how many cards the family may draw before the sun goes down. Tuned with
     tools/sim.js so careful play wins most evenings and careless play loses some. */
  const SUNSET = { long: [9, 20], gentle: [6, 15], short: [4, 10] }; // [draws per player, at least]

  /* 92 cards: each colour has 1-9 twice and one of each special, plus 4 Suns (wild). */
  function sunsetDraws(n, len) { const [per, least] = SUNSET[len] || SUNSET.gentle; return Math.max(per * n, least); }

  function makeDeck() {
    const deck = []; let id = 0;
    for (const c of COLORS) {
      for (let n = 1; n <= 9; n++) for (let i = 0; i < 2; i++) deck.push({ id: ++id, c, k: 'n', n });
      for (const k of SPECIALS) deck.push({ id: ++id, c, k });
    }
    for (let i = 0; i < 4; i++) deck.push({ id: ++id, c: null, k: 'sun' });
    return deck;
  }

  function shuffle(a, rnd) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  /* Together hands are smaller: the whole table has to empty, not just one person. */
  const handSize = (n, mode) => (mode === 'together' ? (n <= 4 ? 5 : n <= 6 ? 4 : 3) : n <= 4 ? 7 : n <= 6 ? 6 : 5);

  function newGame(opts) {
    const rnd = opts.rnd || Math.random;
    const mode = opts.mode === 'classic' ? 'classic' : 'together';
    if (!opts.players || opts.players.length < MIN_PLAYERS || opts.players.length > MAX_PLAYERS) throw new Error('2 to 8 players');
    const deck = shuffle(makeDeck(), rnd);
    const players = opts.players.map((p) => ({ id: p.id, name: p.name, sun: p.sun, hand: [] }));
    const size = handSize(players.length, mode);
    for (let i = 0; i < size; i++) for (const p of players) p.hand.push(deck.pop());
    /* Start on a plain number so the first player is never skipped or surprised. */
    let start = deck.findIndex((c) => c.k === 'n');
    const first = deck.splice(start, 1)[0];
    const sunset = mode === 'together' ? Math.min(deck.length, sunsetDraws(players.length, opts.sunset)) : null;
    const s = {
      mode, players, pile: deck, discard: [first], color: first.c, turn: 0, dir: 1,
      drawnId: null, phase: 'play', winner: null, sunsetTotal: sunset, sunLeft: sunset,
      seq: 0, ev: null, rnd,
    };
    s.turn = Math.floor(rnd() * players.length);
    event(s, { type: 'start' });
    return s;
  }

  function event(s, e) { s.seq++; s.ev = Object.assign({ seq: s.seq }, e); }
  const top = (s) => s.discard[s.discard.length - 1];
  const find = (s, pid) => s.players.find((p) => p.id === pid);
  const active = (s) => s.players.filter((p) => p.hand.length > 0);
  const current = (s) => s.players[s.turn];

  function matches(s, card) {
    if (card.k === 'sun') return true;
    const t = top(s);
    if (card.c === s.color) return true;
    /* Neighbours: a number may go on the same number or the one next to it, any colour.
       9 and 1 are neighbours too, like the sun coming round again. */
    if (card.k === 'n' && t.k === 'n') {
      const d = Math.abs(card.n - t.n);
      if (d <= 1 || d === 8) return true;
    }
    if (card.k !== 'n' && card.k === t.k) return true;
    return false;
  }

  /* Which cards in this hand may be played right now. */
  function playableIds(s, pid) {
    if (s.phase !== 'play') return [];
    const p = current(s);
    if (!p || p.id !== pid) return [];
    if (s.drawnId != null) { const c = p.hand.find((x) => x.id === s.drawnId); return c && matches(s, c) ? [c.id] : []; }
    return p.hand.filter((c) => matches(s, c)).map((c) => c.id);
  }

  /* Move the turn on by `steps` people who still hold cards. */
  function advance(s, steps) {
    const n = s.players.length;
    let i = s.turn;
    for (let k = 0; k < steps; k++) {
      for (let guard = 0; guard < n; guard++) {
        i = (i + s.dir + n) % n;
        if (s.players[i].hand.length > 0) break;
      }
    }
    s.turn = i; s.drawnId = null;
  }

  function checkEnd(s, p) {
    if (s.mode === 'classic') {
      if (p.hand.length === 0) { s.phase = 'won'; s.winner = p.id; return true; }
      return false;
    }
    if (active(s).length === 0) { s.phase = 'won'; return true; }
    return false;
  }

  function drawOne(s) {
    if (s.mode === 'together') {
      if (s.sunLeft <= 0 || !s.pile.length) return null;
      s.sunLeft--;
      return s.pile.pop();
    }
    if (!s.pile.length) {
      const keep = s.discard.pop();
      s.pile = shuffle(s.discard, s.rnd); s.discard = [keep];
    }
    return s.pile.pop() || null;
  }

  function err(e) { return { ok: false, error: e }; }

  /* action: {a:'play', card, color?, to?, give?} | {a:'draw'} | {a:'keep'} */
  function act(s, pid, action) {
    if (s.phase !== 'play') return err('The round is over');
    const p = current(s);
    if (!p || p.id !== pid) return err("It's not your turn yet");
    action = action || {};

    if (action.a === 'draw') {
      if (s.drawnId != null) return err('You already drew');
      const c = drawOne(s);
      if (!c) {
        if (s.mode === 'together') { s.phase = 'sunset'; event(s, { type: 'sunset', by: pid }); return { ok: true }; }
        event(s, { type: 'pass', by: pid }); advance(s, 1); return { ok: true };
      }
      p.hand.push(c);
      event(s, { type: 'draw', by: pid });
      if (matches(s, c)) s.drawnId = c.id; else advance(s, 1);
      return { ok: true, drew: c.id };
    }

    if (action.a === 'keep') {
      if (s.drawnId == null) return err('Draw first');
      event(s, { type: 'keep', by: pid }); advance(s, 1);
      return { ok: true };
    }

    if (action.a !== 'play') return err('Unknown move');
    const idx = p.hand.findIndex((c) => c.id === action.card);
    if (idx < 0) return err("That card isn't in your hand");
    const card = p.hand[idx];
    if (s.drawnId != null && card.id !== s.drawnId) return err('You can play the card you drew, or keep it');
    if (!matches(s, card)) return err("That card doesn't match");

    let color = card.c, target = null, give = null;
    if (card.k === 'sun') {
      if (!COLORS.includes(action.color)) return err('Pick a colour for the Sun');
      color = action.color;
    }
    /* Gift and Swap need someone else holding cards. With nobody left, they are just a card. */
    const someone = s.players.some((o) => o.id !== pid && o.hand.length);
    if ((card.k === 'gift' || card.k === 'swap') && someone) {
      const others = p.hand.filter((c) => c.id !== card.id);
      target = find(s, action.to);
      if (!target || target.id === pid) return err('Pick who it goes to');
      if (s.mode === 'together' && !target.hand.length) return err(target.name + ' is already out of cards');
      if (card.k === 'gift' && s.mode === 'classic' && !target.hand.length) return err(target.name + ' already won');
      if (card.k === 'swap' && !target.hand.length) return err(target.name + ' has no cards to swap');
      if (others.length) {
        give = others.find((c) => c.id === action.give);
        if (!give) return err('Pick a card to give');
      }
    }

    p.hand.splice(idx, 1);
    s.discard.push(card); s.color = color;
    const e = { type: 'play', by: pid, card: pub(card), color };
    if (target) {
      e.to = target.id;
      if (give) { p.hand.splice(p.hand.indexOf(give), 1); }
      if (card.k === 'swap') {
        const back = target.hand.splice(Math.floor(s.rnd() * target.hand.length), 1)[0];
        p.hand.push(back);
      }
      if (give) target.hand.push(give);
    }
    if (checkEnd(s, p)) { e.end = s.phase; event(s, e); return { ok: true }; }
    event(s, e);

    const many = active(s).length;
    if (card.k === 'rest') advance(s, 2);
    else if (card.k === 'back') { s.dir = -s.dir; advance(s, many === 2 ? 2 : 1); }
    else advance(s, 1);
    return { ok: true };
  }

  /* Move the turn on without a card, for a phone that has gone quiet. */
  function skip(s) {
    if (s.phase !== 'play') return err('The round is over');
    event(s, { type: 'skip', by: current(s).id });
    advance(s, 1);
    return { ok: true };
  }

  const pub = (c) => ({ id: c.id, c: c.c, k: c.k, n: c.n });

  function tableView(s) {
    return {
      mode: s.mode, phase: s.phase, winner: s.winner, turn: current(s) ? current(s).id : null, dir: s.dir,
      top: pub(top(s)), color: s.color, pile: s.pile.length, discard: s.discard.length,
      sunsetTotal: s.sunsetTotal, sunLeft: s.sunLeft, drawing: s.drawnId != null,
      players: s.players.map((p) => ({ id: p.id, name: p.name, sun: p.sun, count: p.hand.length })),
      ev: s.ev,
    };
  }

  function playerView(s, pid) {
    const p = find(s, pid);
    const v = tableView(s);
    v.you = p ? { id: p.id, hand: p.hand.map(pub), playable: playableIds(s, pid), drawn: s.drawnId } : null;
    return v;
  }

  return { sunsetDraws, COLORS, SPECIALS, SUNSET, MIN_PLAYERS, MAX_PLAYERS, makeDeck, newGame, act, skip, matches, playableIds, tableView, playerView, handSize };
});
