'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { createServer } = require('../server.js');

function req(port, method, path, body) {
  return new Promise((resolve, reject) => {
    const r = http.request({ port, method, path, headers: { 'content-type': 'application/json' } }, (res) => {
      let d = ''; res.on('data', (c) => (d += c)); res.on('end', () => { let j = null; try { j = JSON.parse(d); } catch (e) { j = d; } resolve({ status: res.statusCode, body: j }); });
    });
    r.on('error', reject); if (body) r.write(JSON.stringify(body)); r.end();
  });
}
function events(port, path) {
  const views = []; let waiters = [];
  const r = http.get({ port, path }, (res) => {
    let buf = '';
    res.on('data', (c) => {
      buf += c; let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
        const line = chunk.split('\n').find((l) => l.startsWith('data: '));
        if (line) { views.push(JSON.parse(line.slice(6))); waiters.forEach((w) => w()); waiters = []; }
      }
    });
  });
  return {
    views, close: () => r.destroy(),
    next: (pred) => new Promise((resolve) => { const check = () => { const v = views.slice().reverse().find(pred); if (v) resolve(v); else waiters.push(check); }; check(); }),
  };
}

test('a table: join, deal, private hands, a move, and the TV never sees cards', async () => {
  const server = createServer(); await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  try {
    const { body: room } = await req(port, 'POST', '/api/new');
    assert.match(room.code, /^[A-Z]{4}$/);
    const base = '/api/room/' + room.code;
    const tv = events(port, base + '/events?key=' + room.key);
    assert.strictEqual((await req(port, 'GET', base + '/events?token=nope')).status, 403);
    const a = (await req(port, 'POST', base + '/join', { name: '  Mia <b>  ' })).body;
    const b = (await req(port, 'POST', base + '/join', { name: 'Sam', sun: 'sky' })).body;
    assert.strictEqual((await req(port, 'POST', base + '/join', { name: 'sam' })).status, 409);
    assert.strictEqual(b.sun, 'sky');
    const pa = events(port, base + '/events?token=' + a.token), pb = events(port, base + '/events?token=' + b.token);
    const lob = await tv.next((v) => v.room.players.length === 2);
    assert.strictEqual(lob.room.players[0].name, 'Mia b');
    assert.strictEqual((await req(port, 'POST', base + '/do?token=' + a.token, { a: 'start' })).status, 200);
    const va = await pa.next((v) => v.game), vb = await pb.next((v) => v.game), vt = await tv.next((v) => v.game);
    assert.strictEqual(va.game.you.hand.length, 5);
    assert.ok(!JSON.stringify(vt).includes('"hand"'));
    assert.notDeepStrictEqual(va.game.you.hand, vb.game.you.hand);
    const turnTok = va.game.turn === a.id ? a.token : b.token, otherTok = turnTok === a.token ? b.token : a.token;
    assert.strictEqual((await req(port, 'POST', base + '/do?token=' + otherTok, { a: 'draw' })).status, 409);
    assert.strictEqual((await req(port, 'POST', base + '/do?token=' + turnTok, { a: 'draw' })).status, 200);
    await tv.next((v) => v.game && v.game.ev.type === 'draw');
    assert.strictEqual((await req(port, 'POST', base + '/do?token=' + a.token, { a: 'leave' })).status, 409);
    assert.strictEqual((await req(port, 'POST', base + '/do?key=' + room.key, { a: 'skip' })).status, 200);
    assert.strictEqual((await req(port, 'POST', '/api/room/ZZZZ/join', { name: 'x' })).status, 404);
    assert.strictEqual((await req(port, 'GET', '/server.js')).status, 404);
    assert.strictEqual((await req(port, 'GET', '/game.js')).status, 200);
    tv.close(); pa.close(); pb.close();
  } finally { server.close(); server.closeAllConnections && server.closeAllConnections(); }
});

test('mounts under a prefix and leaves other paths alone', async () => {
  const { createHandler } = require('../server.js');
  const handle = createHandler({ prefix: '/sundown' });
  const server = http.createServer((req, res) => { if (handle(req, res) === false) { res.writeHead(418); res.end(); } });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  try {
    assert.strictEqual((await req(port, 'GET', '/sundown')).status, 301);
    assert.strictEqual((await req(port, 'GET', '/sundown/')).status, 200);
    assert.strictEqual((await req(port, 'GET', '/sundown/play')).status, 200);
    assert.strictEqual((await req(port, 'POST', '/sundown/api/new')).status, 200);
    assert.strictEqual((await req(port, 'GET', '/other')).status, 418);
  } finally { handle.stop(); server.close(); }
});
