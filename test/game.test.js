'use strict';
const test = require('node:test');
const assert = require('node:assert');
const G = require('../game.js');

function seeded(seed) { let x = seed >>> 0; return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296); }
const people = (n) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, sun: 'mint' }));
/* Put a game into a known shape. */
function setup(mode, hands, topCard, color) {
  const s = G.newGame({ players: people(hands.length), mode, rnd: seeded(1) });
  hands.forEach((h, i) => { s.players[i].hand = h; });
  s.discard = [topCard]; s.color = color || topCard.c; s.turn = 0; s.dir = 1; s.drawnId = null;
  return s;
}
let nid = 1000;
const n = (c, num) => ({ id: ++nid, c, k: 'n', n: num });
const sp = (c, k) => ({ id: ++nid, c, k });

test('deck has 92 cards: 72 numbers, 16 specials, 4 Suns', () => {
  const d = G.makeDeck();
  assert.strictEqual(d.length, 92);
  assert.strictEqual(d.filter((c) => c.k === 'n').length, 72);
  assert.strictEqual(d.filter((c) => c.k === 'sun').length, 4);
  assert.strictEqual(new Set(d.map((c) => c.id)).size, 92);
});

test('deal: Together hands are smaller, start card is a number', () => {
  const t = G.newGame({ players: people(4), mode: 'together', rnd: seeded(3) });
  const c = G.newGame({ players: people(4), mode: 'classic', rnd: seeded(3) });
  assert.strictEqual(t.players[0].hand.length, 5);
  assert.strictEqual(c.players[0].hand.length, 7);
  assert.strictEqual(t.discard[0].k, 'n');
  assert.strictEqual(t.sunLeft, 24);
  assert.throws(() => G.newGame({ players: people(1) }));
  assert.throws(() => G.newGame({ players: people(9) }));
});

test('matching: colour, neighbours (and 9 next to 1), Suns, same special', () => {
  const s = setup('classic', [[], []], n('noon', 5));
  assert.ok(G.matches(s, n('noon', 1)));
  assert.ok(G.matches(s, n('night', 4)));
  assert.ok(G.matches(s, n('night', 6)));
  assert.ok(G.matches(s, n('night', 5)));
  assert.ok(!G.matches(s, n('night', 7)));
  assert.ok(G.matches(s, sp(null, 'sun')));
  assert.ok(!G.matches(s, sp('dusk', 'rest')));
  s.discard = [n('dawn', 9)]; s.color = 'dawn';
  assert.ok(G.matches(s, n('night', 1)));
  s.discard = [sp('dawn', 'rest')];
  assert.ok(G.matches(s, sp('night', 'rest')));
});

test('only the person whose turn it is may move', () => {
  const s = setup('classic', [[n('noon', 2), n('noon', 3)], [n('noon', 4), n('noon', 5)]], n('noon', 1));
  const r = G.act(s, 'p1', { a: 'play', card: s.players[1].hand[0].id });
  assert.strictEqual(r.ok, false);
  assert.ok(G.act(s, 'p0', { a: 'play', card: s.players[0].hand[0].id }).ok);
  assert.strictEqual(s.turn, 1);
});

test('Rest skips the next person, Turn back reverses', () => {
  const s = setup('classic', [[sp('noon', 'rest'), n('dawn', 1)], [n('dawn', 2)], [n('dawn', 3)]], n('noon', 1));
  G.act(s, 'p0', { a: 'play', card: s.players[0].hand[0].id });
  assert.strictEqual(s.turn, 2);
  const b = setup('classic', [[sp('noon', 'back'), n('dawn', 1)], [n('dawn', 2)], [n('dawn', 3)]], n('noon', 1));
  G.act(b, 'p0', { a: 'play', card: b.players[0].hand[0].id });
  assert.strictEqual(b.turn, 2); assert.strictEqual(b.dir, -1);
});

test('Sun needs a colour and sets it', () => {
  const sun = sp(null, 'sun');
  const s = setup('classic', [[sun, n('dawn', 7)], [n('dawn', 2)]], n('noon', 1));
  assert.strictEqual(G.act(s, 'p0', { a: 'play', card: sun.id }).ok, false);
  assert.ok(G.act(s, 'p0', { a: 'play', card: sun.id, color: 'night' }).ok);
  assert.strictEqual(s.color, 'night');
});

test('Gift moves a chosen card; Swap trades one each way', () => {
  const gift = sp('noon', 'gift'), give = n('dusk', 8);
  const s = setup('together', [[gift, give, n('dawn', 1)], [n('dawn', 2)]], n('noon', 1));
  assert.strictEqual(G.act(s, 'p0', { a: 'play', card: gift.id }).ok, false);
  assert.ok(G.act(s, 'p0', { a: 'play', card: gift.id, to: 'p1', give: give.id }).ok);
  assert.strictEqual(s.players[0].hand.length, 1);
  assert.ok(s.players[1].hand.some((c) => c.id === give.id));
  const swap = sp('noon', 'swap'), away = n('dusk', 8), theirs = n('night', 3);
  const w = setup('classic', [[swap, away, n('dawn', 1)], [theirs]], n('noon', 1));
  assert.ok(G.act(w, 'p0', { a: 'play', card: swap.id, to: 'p1', give: away.id }).ok);
  assert.deepStrictEqual(w.players[1].hand.map((c) => c.id), [away.id]);
  assert.ok(w.players[0].hand.some((c) => c.id === theirs.id));
});

test('Gift with nobody else holding cards is just a card', () => {
  const gift = sp('noon', 'gift');
  const s = setup('together', [[gift, n('noon', 4)], []], n('noon', 1));
  assert.ok(G.act(s, 'p0', { a: 'play', card: gift.id }).ok);
  assert.strictEqual(s.turn, 0);
});

test('draw: a fitting card may be played or kept; a non-fitting one ends the turn', () => {
  const s = setup('classic', [[n('dawn', 7)], [n('dawn', 3)]], n('noon', 1));
  s.pile = [n('night', 5)];
  G.act(s, 'p0', { a: 'draw' });
  assert.strictEqual(s.turn, 1);
  const t = setup('classic', [[n('dawn', 7)], [n('dawn', 3)]], n('noon', 1));
  const fit = n('noon', 6); t.pile = [fit];
  G.act(t, 'p0', { a: 'draw' });
  assert.strictEqual(t.turn, 0); assert.strictEqual(t.drawnId, fit.id);
  assert.strictEqual(G.act(t, 'p0', { a: 'play', card: t.players[0].hand[0].id }).ok, false);
  assert.ok(G.act(t, 'p0', { a: 'keep' }).ok);
  assert.strictEqual(t.turn, 1);
});

test('Classic: first empty hand wins', () => {
  const last = n('noon', 2);
  const s = setup('classic', [[last], [n('dawn', 3)]], n('noon', 1));
  G.act(s, 'p0', { a: 'play', card: last.id });
  assert.strictEqual(s.phase, 'won'); assert.strictEqual(s.winner, 'p0');
});

test('Together: out players are skipped; all empty wins; no draws left is sunset', () => {
  const a = n('noon', 2), b = n('noon', 3);
  const s = setup('together', [[a], [n('dawn', 9), n('night', 9)], [b]], n('noon', 1));
  G.act(s, 'p0', { a: 'play', card: a.id });
  assert.strictEqual(s.phase, 'play'); assert.strictEqual(s.turn, 1);
  s.sunLeft = 0;
  G.act(s, 'p1', { a: 'draw' });
  assert.strictEqual(s.phase, 'sunset');
  const w = setup('together', [[a], [], [b]], n('noon', 1));
  G.act(w, 'p0', { a: 'play', card: a.id });
  assert.strictEqual(w.turn, 2);
  G.act(w, 'p2', { a: 'play', card: b.id });
  assert.strictEqual(w.phase, 'won');
});

test('views never leak hands', () => {
  const s = G.newGame({ players: people(3), mode: 'together', rnd: seeded(9) });
  const tv = JSON.stringify(G.tableView(s));
  assert.ok(!tv.includes('"hand"'));
  const v = G.playerView(s, 'p1');
  assert.strictEqual(v.you.hand.length, 5);
  assert.ok(!JSON.stringify(v.players).includes('hand'));
});

test('robot games always finish', () => {
  for (const mode of ['together', 'classic']) for (let g = 0; g < 200; g++) {
    const s = G.newGame({ players: people(2 + (g % 7)), mode, rnd: seeded(g) });
    let t = 0;
    while (s.phase === 'play' && t++ < 3000) {
      const p = s.players[s.turn], ids = G.playableIds(s, p.id);
      if (!ids.length) { G.act(s, p.id, s.drawnId != null ? { a: 'keep' } : { a: 'draw' }); continue; }
      const c = p.hand.find((x) => x.id === ids[0]), rest = p.hand.filter((x) => x.id !== c.id);
      const o = s.players.find((x) => x.id !== p.id && x.hand.length);
      const r = G.act(s, p.id, { a: 'play', card: c.id, color: 'dusk', to: o && o.id, give: rest[0] && rest[0].id });
      assert.ok(r.ok, r.error);
    }
    assert.notStrictEqual(s.phase, 'play');
  }
});
