// Pont entre le jeu et le serveur Oasis : reproduit les services « room », « db » et « user »
// que le jeu utilisait sur claude.ai, mais en passant par ton propre serveur (WebSocket).
(function () {
  if (window.claude) return; // sur claude.ai on garde les vrais services
  var uid = null;
  try { uid = localStorage.getItem('oasisUid'); } catch (e) {}
  if (!uid) {
    uid = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : (Math.random().toString(36).slice(2) + Date.now().toString(36) + Math.random().toString(36).slice(2));
    try { localStorage.setItem('oasisUid', uid); } catch (e) {}
  }
  var ws = null, open = false, myPeer = null, nid = 0, wait = {}, joined = {}, listeners = {}, lastPeers = {}, myPres = {}, retry = 1000;
  var waiters = [];

  function url() { return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'; }
  function raw(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }

  function connect() {
    try { ws = new WebSocket(url()); } catch (e) { return schedule(); }
    ws.onopen = function () { raw({ t: 'hi', uid: uid }); };
    ws.onmessage = function (ev) {
      var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'hello') {
        myPeer = m.peer; open = true; retry = 1000;
        waiters.splice(0).forEach(function (f) { f(true); });
        Object.keys(joined).forEach(function (r) { raw({ t: 'join', room: r }); if (myPres[r]) raw({ t: 'pres', room: r, data: myPres[r] }); });
      } else if (m.t === 'res') {
        var w = wait[m.id]; if (w) { delete wait[m.id]; clearTimeout(w.to); m.ok ? w.ok(m) : w.no(new Error(m.error || 'refusé')); }
      } else if (m.t === 'peers') {
        var list = m.peers.map(function (p) { return { peer: p.peer, isMe: p.peer === myPeer, presence: p.presence }; });
        lastPeers[m.room] = list;
        (listeners[m.room] || []).forEach(function (cb) { try { cb({ peers: list }); } catch (e) {} });
      }
    };
    ws.onclose = function () { open = false; schedule(); };
    ws.onerror = function () { try { ws.close(); } catch (e) {} };
  }
  function schedule() { setTimeout(connect, retry); retry = Math.min(retry * 2, 10000); }
  connect();

  function ready() {
    return new Promise(function (res, rej) {
      if (open) return res(true);
      waiters.push(res);
      setTimeout(function () { rej(new Error('serveur injoignable')); }, 6000);
    });
  }
  function req(o) {
    return ready().then(function () {
      return new Promise(function (ok, no) {
        var id = ++nid; o.id = id;
        wait[id] = { ok: ok, no: no, to: setTimeout(function () { delete wait[id]; no(new Error('délai dépassé')); }, 6000) };
        raw(o);
      });
    });
  }

  var db = {
    doc: function (path) {
      return {
        get: function () { return req({ t: 'get', path: path }).then(function (r) { return { exists: !!r.exists, data: function () { return r.data; } }; }); },
        set: function (data) { return req({ t: 'set', path: path, data: data }); },
        delete: function () { return req({ t: 'del', path: path }); }
      };
    }
  };
  var user = {
    id: function () { return Promise.resolve(uid); },
    can: function () { return Promise.resolve(true); },
    canEdit: function () { return Promise.resolve(false); },
    isOwner: function () { return Promise.resolve(false); }
  };
  var room = {
    join: function (name) {
      return ready().then(function () {
        joined[name] = true; myPres[name] = myPres[name] || {};
        raw({ t: 'join', room: name });
        return {
          presence: function (obj) {
            myPres[name] = Object.assign(myPres[name] || {}, obj);
            raw({ t: 'pres', room: name, data: obj });
            return Promise.resolve();
          },
          onPeers: function (cb) {
            (listeners[name] = listeners[name] || []).push(cb);
            if (lastPeers[name]) { try { cb({ peers: lastPeers[name] }); } catch (e) {} }
            return function () { listeners[name] = (listeners[name] || []).filter(function (f) { return f !== cb; }); };
          }
        };
      });
    }
  };
  window.claude = {
    use: function (n) { return Promise.resolve(n === 'db' ? db : n === 'user' ? user : n === 'room' ? room : null); }
  };
})();
