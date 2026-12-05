#!/usr/bin/env node
/* Sundown: the table server. It keeps each table's cards and tells every screen only what it may
   see: the TV gets the table, each phone gets the table plus its own hand. No dependencies,
   no accounts, nothing written to disk. A table is forgotten a few hours after its last move. */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const G = require('./game.js');

const ROOT = __dirname;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const SERVED = /^\/(index\.html|play\.html|game\.js|manifest\.webmanifest|(css|js|vendor|fonts|icons)\/[\w.-]+)$/;
const MAX_ROOMS = 2000, MAX_CLIENTS = 24, MAX_BODY = 2048, IDLE_MS = 4 * 3600e3, EMPTY_MS = 15 * 60e3;
/* Consonants only, so a table code never spells a word. */
const CODE_CHARS = 'BCDFGHJKLMNPQRSTVWXZ';
/* Everyone is a little sun in their own colour. No faces, no photos. */
const SUNS = ['apricot', 'lemon', 'mint', 'sky', 'rose', 'lilac', 'lime', 'cream'];
const LENGTHS = Object.keys(G.SUNSET);

const token = () => crypto.randomBytes(16).toString('hex');
function cleanName(s) {
  s = String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
  return [...s].slice(0, 14).join('');
}

/* The table, as a plain (req, res) handler. `prefix` lets another server mount it under a path,
   for example Orangevie TV at /sundown. Returns false (only) for paths outside the prefix. */
function createHandler(opts) {
  opts = opts || {};
  const prefix = (opts.prefix || '').replace(/\/$/, '');
  const rnd = opts.rnd || Math.random;
  const rooms = new Map();

  function newCode() {
    for (let i = 0; i < 50; i++) {
      let c = ''; for (let k = 0; k < 4; k++) c += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
      if (!rooms.has(c)) return c;
    }
    return null;
  }

  const online = (room, pid) => { for (const cl of room.clients.values()) if (cl.pid === pid) return true; return false; };

  function roomView(room) {
    return {
      code: room.code, mode: room.mode, sunset: room.sunset, round: room.round,
      players: room.players.map((p) => ({ id: p.id, name: p.name, sun: p.sun, online: online(room, p.id), waiting: !!(room.game && !room.game.players.some((g) => g.id === p.id)) })),
    };
  }

  function send(res, msg) { res.write('data: ' + JSON.stringify(msg) + '\n\n'); }

  function broadcast(room) {
    room.touched = Date.now();
    const rv = roomView(room);
    for (const cl of room.clients.values()) {
      if (cl.pid) {
        const inGame = room.game && room.game.players.some((p) => p.id === cl.pid);
        send(cl.res, { t: 'view', me: cl.pid, room: rv, game: room.game ? (inGame ? G.playerView(room.game, cl.pid) : G.tableView(room.game)) : null });
      } else send(cl.res, { t: 'view', tv: true, room: rv, game: room.game ? G.tableView(room.game) : null });
    }
  }

  function startRound(room) {
    const players = room.players.slice(0, G.MAX_PLAYERS).map((p) => ({ id: p.id, name: p.name, sun: p.sun }));
    if (players.length < G.MIN_PLAYERS) return 'Two or more people need to join first';
    room.game = G.newGame({ players, mode: room.mode, sunset: room.sunset, rnd });
    room.round++;
    return null;
  }

  /* Things anyone at the table may do (the TV or a phone). */
  function tableAction(room, who, msg) {
    const g = room.game, playing = g && g.phase === 'play';
    switch (msg.a) {
      case 'settings':
        if (playing) return 'Wait for this round to end';
        if (msg.mode === 'together' || msg.mode === 'classic') room.mode = msg.mode;
        if (LENGTHS.includes(msg.sunset)) room.sunset = msg.sunset;
        return null;
      case 'start':
        if (playing) return 'A round is already on';
        return startRound(room);
      case 'table':
        if (playing) return 'Wait for this round to end';
        room.game = null; return null;
      case 'skip': {
        if (!playing) return 'No round is on';
        const cur = g.players[g.turn];
        if (who !== 'tv' && online(room, cur.id)) return cur.name + ' is still here';
        const r = G.skip(g); return r.ok ? null : r.error;
      }
      default: return undefined;
    }
  }

  function json(res, code, body) { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); }

  function readBody(req, res, cb) {
    let body = '', over = false;
    req.on('data', (c) => { body += c; if (body.length > MAX_BODY) { over = true; json(res, 413, { error: 'Too long' }); req.destroy(); } });
    req.on('end', () => {
      if (over) return;
      let msg; try { msg = body ? JSON.parse(body) : {}; } catch (e) { return json(res, 400, { error: 'Bad message' }); }
      if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return json(res, 400, { error: 'Bad message' });
      cb(msg);
    });
  }

  function handle(req, res) {
    const url = new URL(req.url, 'http://x');
    if (prefix) {
      if (url.pathname === prefix) { res.writeHead(301, { location: prefix + '/' + url.search }); res.end(); return true; }
      if (!url.pathname.startsWith(prefix + '/')) return false;
      url.pathname = url.pathname.slice(prefix.length);
    }
    if (url.pathname === '/api/ping') return json(res, 200, { ok: true, app: 'sundown' });

    if (url.pathname === '/api/new' && req.method === 'POST') {
      if (rooms.size >= MAX_ROOMS) return json(res, 503, { error: 'Busy, try again in a minute' });
      const code = newCode(); if (!code) return json(res, 503, { error: 'Busy, try again in a minute' });
      const room = { code, key: token(), players: [], clients: new Map(), game: null, mode: 'together', sunset: 'gentle', round: 0, touched: Date.now() };
      rooms.set(code, room);
      return json(res, 200, { code, key: room.key });
    }

    const m = url.pathname.match(/^\/api\/room\/([A-Z]{4})\/(events|join|do)$/);
    if (m) {
      const room = rooms.get(m[1]);
      if (!room) return json(res, 404, { error: "That table isn't open. Check the code on the TV." });
      const key = url.searchParams.get('key'), tok = url.searchParams.get('token');
      const isTv = key && key === room.key;
      const player = tok ? room.players.find((p) => p.token === tok) : null;

      if (m[2] === 'events' && req.method === 'GET') {
        if (!isTv && !player) return json(res, 403, { error: 'Join the table first' });
        if (room.clients.size >= MAX_CLIENTS) return json(res, 429, { error: 'Too many screens on this table' });
        const id = token();
        /* content-encoding identity: stops a compressing proxy (Caddy's encode) from holding events back. */
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store, no-transform', 'content-encoding': 'identity', connection: 'keep-alive', 'x-accel-buffering': 'no' });
        res.write('retry: 2000\n\n');
        room.clients.set(id, { res, pid: player ? player.id : null });
        broadcast(room);
        const beat = setInterval(() => res.write(': hi\n\n'), 25000);
        req.on('close', () => { clearInterval(beat); room.clients.delete(id); if (rooms.has(room.code)) broadcast(room); });
        return;
      }

      if (m[2] === 'join' && req.method === 'POST') {
        return readBody(req, res, (msg) => {
          const name = cleanName(msg.name);
          if (!name) return json(res, 400, { error: 'Type your name' });
          if (room.players.length >= G.MAX_PLAYERS) return json(res, 409, { error: 'This table is full (8 people)' });
          if (room.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) return json(res, 409, { error: 'Someone here already has that name' });
          const taken = new Set(room.players.map((p) => p.sun));
          const sun = SUNS.includes(msg.sun) && !taken.has(msg.sun) ? msg.sun : SUNS.find((s) => !taken.has(s));
          const p = { id: 'p' + crypto.randomBytes(4).toString('hex'), token: token(), name, sun };
          room.players.push(p);
          broadcast(room);
          json(res, 200, { token: p.token, id: p.id, sun });
        });
      }

      if (m[2] === 'do' && req.method === 'POST') {
        if (!isTv && !player) return json(res, 403, { error: 'Join the table first' });
        return readBody(req, res, (msg) => {
          if (msg.a === 'hello') return json(res, 200, { ok: true });
          let error = tableAction(room, isTv ? 'tv' : player.id, msg);
          if (error === undefined) {
            if (msg.a === 'sun' && player) {
              if (room.game && room.game.phase === 'play') error = 'Change colour between rounds';
              else if (!SUNS.includes(msg.sun) || room.players.some((p) => p.sun === msg.sun && p !== player)) error = 'That colour is taken';
              else { player.sun = msg.sun; error = null; }
            } else if (msg.a === 'leave' && player) {
              if (room.game && room.game.phase === 'play' && room.game.players.some((p) => p.id === player.id)) error = 'Finish this round first';
              else { room.players.splice(room.players.indexOf(player), 1); error = null; }
            } else if (player && room.game && ['play', 'draw', 'keep'].includes(msg.a)) {
              const r = G.act(room.game, player.id, { a: msg.a, card: msg.card, color: msg.color, to: msg.to, give: msg.give });
              error = r.ok ? null : r.error;
            } else error = 'Unknown move';
          }
          if (error) return json(res, 409, { error });
          broadcast(room);
          json(res, 200, { ok: true });
        });
      }
      return json(res, 405, { error: 'method' });
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method' });
    const p = url.pathname === '/' ? '/index.html' : url.pathname === '/play' ? '/play.html' : url.pathname;
    if (!SERVED.test(p)) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not found'); }
    fs.readFile(path.join(ROOT, p), (err, data) => {
      if (err) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not found'); }
      res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
      res.end(req.method === 'HEAD' ? undefined : data);
    });
    return true;
  }

  /* Forget quiet tables: after a few hours, or after 15 minutes if nobody ever joined. */
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms) {
      if (room.clients.size) continue;
      if (now - room.touched > IDLE_MS || (!room.players.length && now - room.touched > EMPTY_MS)) rooms.delete(code);
    }
  }, 60e3);
  sweep.unref();
  handle.rooms = rooms;
  handle.stop = () => clearInterval(sweep);
  return handle;
}

function createServer(opts) {
  const handle = createHandler(opts);
  const server = http.createServer((req, res) => { if (handle(req, res) === false) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('Not found'); } });
  server.on('close', handle.stop);
  server.rooms = handle.rooms;
  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 8788;
  createServer().listen(port, () => console.log('Sundown is on http://localhost:' + port));
}
module.exports = { createServer, createHandler, SUNS };
