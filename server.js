// Serveur Oasis : sert le jeu + annuaire des pseudos + escouades en temps réel.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const VERSION = require('./package.json').version;
const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || __dirname;
const DATA_FILE = path.join(DATA_DIR, 'data.json');
const PUBLIC = path.join(__dirname, 'public');

// ---------- stockage (annuaire des pseudos) ----------
let store = {};
try { store = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch (e) { store = {}; }
let saveT = null;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    try { fs.writeFileSync(DATA_FILE + '.tmp', JSON.stringify(store)); fs.renameSync(DATA_FILE + '.tmp', DATA_FILE); }
    catch (e) { console.error('sauvegarde impossible', e.message); }
  }, 500);
}
const PATH_RE = /^names\/[a-z0-9_]{1,200}$/;

// ---------- HTTP (fichiers du jeu) ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/' || p === '') p = '/index.html';
  if (p === '/healthz') { res.writeHead(200); return res.end('ok'); }
  if (p === '/version') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ jeu: 'Oasis', version: VERSION })); }
  const f = path.normalize(path.join(PUBLIC, p));
  if (!f.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('introuvable'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
});

// ---------- WebSocket (annuaire + escouades) ----------
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
const rooms = new Map(); // nom -> Set(client)
const ROOM_RE = /^[a-z0-9-]{1,48}$/;

function broadcastPeers(name) {
  const set = rooms.get(name);
  if (!set) return;
  const peers = [...set].map(c => ({ peer: c.peer, presence: c.pres[name] || {} }));
  for (const c of set) {
    if (c.ws.readyState === 1) c.ws.send(JSON.stringify({ t: 'peers', room: name, peers }));
  }
}
function leaveAll(c) {
  for (const name of c.rooms) {
    const set = rooms.get(name);
    if (!set) continue;
    set.delete(c);
    if (!set.size) rooms.delete(name); else broadcastPeers(name);
  }
  c.rooms.clear();
}

wss.on('connection', ws => {
  const c = { ws, peer: crypto.randomBytes(6).toString('hex'), uid: null, rooms: new Set(), pres: {}, n: 0, t: Date.now() };
  const reply = (id, ok, data) => ws.send(JSON.stringify({ t: 'res', id, ok, ...data }));

  ws.on('message', raw => {
    // limite de débit : 120 messages / seconde
    const now = Date.now();
    if (now - c.t > 1000) { c.t = now; c.n = 0; }
    if (++c.n > 120) return;
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;

    if (m.t === 'hi') {
      if (typeof m.uid === 'string' && m.uid.length >= 8 && m.uid.length <= 80) c.uid = m.uid;
      return ws.send(JSON.stringify({ t: 'hello', peer: c.peer }));
    }
    if (!c.uid) return;

    if (m.t === 'get') {
      if (!PATH_RE.test(m.path)) return reply(m.id, false, { error: 'chemin invalide' });
      const v = store[m.path];
      return reply(m.id, true, { exists: !!v, data: v || null });
    }
    if (m.t === 'set') {
      if (!PATH_RE.test(m.path) || !m.data || typeof m.data.name !== 'string') return reply(m.id, false, { error: 'donnée invalide' });
      const name = m.data.name.trim().slice(0, 14);
      if (!name) return reply(m.id, false, { error: 'pseudo vide' });
      const cur = store[m.path];
      if (cur && cur.uid !== c.uid) return reply(m.id, false, { error: 'pseudo déjà pris' });
      store[m.path] = { uid: c.uid, name };
      save();
      return reply(m.id, true, {});
    }
    if (m.t === 'del') {
      if (!PATH_RE.test(m.path)) return reply(m.id, false, { error: 'chemin invalide' });
      const cur = store[m.path];
      if (cur && cur.uid === c.uid) { delete store[m.path]; save(); }
      return reply(m.id, true, {});
    }
    if (m.t === 'join') {
      if (!ROOM_RE.test(m.room)) return;
      if (!rooms.has(m.room)) rooms.set(m.room, new Set());
      const set = rooms.get(m.room);
      if (set.size >= 8 && !set.has(c)) return ws.send(JSON.stringify({ t: 'full', room: m.room }));
      set.add(c); c.rooms.add(m.room); c.pres[m.room] = c.pres[m.room] || {};
      return broadcastPeers(m.room);
    }
    if (m.t === 'pres') {
      if (!c.rooms.has(m.room) || !m.data || typeof m.data !== 'object' || Array.isArray(m.data)) return;
      if (JSON.stringify(m.data).length > 2048) return;
      c.pres[m.room] = Object.assign(c.pres[m.room] || {}, m.data);
      return broadcastPeers(m.room);
    }
  });
  ws.on('close', () => leaveAll(c));
  ws.on('error', () => {});
});

// ping régulier pour garder les connexions ouvertes derrière les proxys
setInterval(() => { for (const ws of wss.clients) if (ws.readyState === 1) ws.ping(); }, 30000);

server.listen(PORT, () => console.log('Oasis ' + VERSION + ' en ligne sur le port ' + PORT));
