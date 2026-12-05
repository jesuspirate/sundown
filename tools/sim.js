#!/usr/bin/env node
/* Plays thousands of Together games with simple robot players, to tune how long the evening is
   (SUNSET in game.js). Usage: node tools/sim.js [games]. Real families talk and plan, so they
   should do better than the "careful" robot. */
'use strict';
const G = require('../game.js');
const games = Number(process.argv[2]) || 3000;

function seeded(seed) { let x = seed >>> 0; return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296); }

function pickColor(hand) {
  const n = {}; for (const c of hand) if (c.c) n[c.c] = (n[c.c] || 0) + 1;
  return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || 'dawn';
}

function move(s, style) {
  const p = s.players[s.turn], ids = G.playableIds(s, p.id);
  if (!ids.length) {
    if (s.drawnId != null) return { a: 'keep' };
    return { a: 'draw' };
  }
  let cards = p.hand.filter((c) => ids.includes(c.id));
  if (style === 'careful') {
    /* numbers first, then specials, Suns last */
    const rank = (c) => (c.k === 'n' ? 0 : c.k === 'sun' ? 2 : 1);
    cards.sort((a, b) => rank(a) - rank(b));
  } else cards.sort(() => s.rnd() - 0.5);
  const card = cards[0];
  const act = { a: 'play', card: card.id };
  const rest = p.hand.filter((c) => c.id !== card.id);
  if (card.k === 'sun') act.color = pickColor(rest);
  if (card.k === 'gift' || card.k === 'swap') {
    const others = s.players.filter((o) => o.id !== p.id && o.hand.length);
    if (!others.length) return act;
    /* careful: gift to whoever holds the fewest cards' colour... keep it simple: the person with fewest */
    others.sort((a, b) => (style === 'careful' ? a.hand.length - b.hand.length : 0));
    act.to = others[0].id;
    if (rest.length) act.give = rest[0].id;
  }
  return act;
}

function run(n, size, sunset, style, mode) {
  let wins = 0, turns = 0;
  for (let g = 0; g < n; g++) {
    const players = Array.from({ length: size }, (_, i) => ({ id: 'p' + i, name: 'P' + i, sun: i }));
    const s = G.newGame({ players, mode: mode || 'together', sunset, rnd: seeded(g * 7919 + size) });
    let t = 0;
    while (s.phase === 'play' && t < 2000) {
      let a = move(s, style), r = G.act(s, s.players[s.turn].id, a);
      if (!r.ok) { r = G.act(s, s.players[s.turn].id, s.drawnId != null ? { a: 'keep' } : { a: 'draw' }); if (!r.ok) throw new Error(r.error); }
      t++;
    }
    if (s.phase === 'won') wins++;
    turns += t;
  }
  return { win: Math.round((wins / n) * 100), turns: Math.round(turns / n) };
}

for (const len of Object.keys(G.SUNSET)) {
  const row = [];
  for (const size of [2, 3, 4, 5, 6, 8]) {
    const c = run(games, size, len, 'careful'), r = run(games, size, len, 'random');
    row.push(`${size}p careful ${c.win}% random ${r.win}% (${c.turns} turns)`);
  }
  console.log(len + ' (' + G.SUNSET[len].join(' per player, at least ') + ' draws):\n  ' + row.join('\n  '));
}
const cl = run(games, 4, null, 'careful', 'classic');
console.log('classic 4p: average ' + cl.turns + ' turns');
