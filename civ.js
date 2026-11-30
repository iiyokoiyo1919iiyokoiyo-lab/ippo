// =====================================================================
// CIVITAS (キウィタス): オンライン文明・人生シミュレーション (3D・三人称・プレイヤーと NPC が同じ世界で暮らす)
//   段階的に作る。いまは M1〜M2 の土台:
//   ・入口はテスターだけ (環境変数 CV_TESTERS・未設定なら RCN413・`*` で全員)。ほかの人は API・接続とも 403
//   ・世界は public/games/civ/civ-world.js (サーバーとブラウザで共通): 原始時代の大陸の一部 (平原・森・川・岩場)
//   ・キャラは 6 歳から (表 civ_chars。1 人に生きているキャラは 1 人だけ)。年齢はゲームの時刻から計算
//   ・時間は現実の 1 日 = ゲームの 1 週間。昼と夜・季節はブラウザが同じ式で計算する (サーバーの時刻を合わせて使う)
//   ・WebSocket /cv: 動きはブラウザが送り、サーバーが速さ・高さを確かめる (ワープはもどす)。位置は 15 秒ごとと切れたときに保存
// =====================================================================
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const W = require('./public/games/civ/civ-world.js');

const MAX = 40, TICK_MS = 100, SAVE_MS = 15000;
const MIGRATION = `
CREATE TABLE IF NOT EXISTS civ_chars (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sex TEXT NOT NULL,
  look TEXT NOT NULL,
  born_game INTEGER NOT NULL,
  health REAL NOT NULL DEFAULT 100,
  x REAL, y REAL, z REAL,
  yaw REAL NOT NULL DEFAULT 0,
  generation INTEGER NOT NULL DEFAULT 1,
  alive INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  died_at INTEGER,
  death_cause TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS civ_chars_alive ON civ_chars(user_id) WHERE alive = 1;
CREATE INDEX IF NOT EXISTS civ_chars_user ON civ_chars(user_id, id);
`;
// 見た目の選択肢 (数はブラウザの絵と合わせる)
const LOOK = { skin: 6, hair: 5, hairColor: 6, cloth: 4 };
const START_AGE = 6;

module.exports = function install(app, ctx) {
  const { db, requireAuth, rateLimit } = ctx;
  db.migrate('2026-11-30-civ', MIGRATION);
  const world = W.build();
  const TESTERS = new Set(String(process.env.CV_TESTERS ?? 'RCN413').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
  const isTester = (u) => !!u && (TESTERS.has('*') || TESTERS.has(String(u.username).toLowerCase()));
  const isAdmin = (u) => !!(ctx.isAdmin && ctx.isAdmin(u));
  app.get('/api/civ-access', (req, res) => res.json({ ok: isTester(req.user) }));
  app.use('/api/civ', (req, res, next) => (isTester(req.user) ? next() : res.status(req.user ? 403 : 401).json({ error: 'CIVITAS はまだテスト中です' })));
  const limit = rateLimit({ windowMs: 60_000, max: 30, key: (req) => 'cv' + req.user.id });

  const qAlive = db.prepare('SELECT * FROM civ_chars WHERE user_id = ? AND alive = 1');
  const qGen = db.prepare('SELECT MAX(generation) AS g FROM civ_chars WHERE user_id = ?');
  const qIns = db.prepare('INSERT INTO civ_chars (user_id, name, sex, look, born_game, x, y, z, yaw, generation, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const qPos = db.prepare('UPDATE civ_chars SET x = ?, y = ?, z = ?, yaw = ?, updated_at = ? WHERE id = ? AND alive = 1');
  const parseLook = (s) => { try { const o = JSON.parse(s); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
  const charOut = (c, now = Date.now()) => c && { id: c.id, name: c.name, sex: c.sex, look: parseLook(c.look), age: W.ageOf(c.born_game, now), bornGame: c.born_game, health: c.health, generation: c.generation, x: c.x, y: c.y, z: c.z, yaw: c.yaw };

  // ---------- キャラ ----------
  app.get('/api/civ/me', requireAuth, (req, res) => {
    const c = qAlive.get(req.user.id);
    res.json({ char: charOut(c), now: Date.now(), admin: isAdmin(req.user), look: LOOK, startAge: START_AGE });
  });
  app.post('/api/civ/char', requireAuth, limit, (req, res) => {
    if (qAlive.get(req.user.id)) return res.status(409).json({ error: 'すでにキャラがいます' });
    const b = req.body || {};
    const name = String(b.name ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, '').trim();
    if ([...name].length < 1 || [...name].length > 12) return res.status(400).json({ error: '名前は 1〜12 文字にしてください' });
    const sex = b.sex === 'f' ? 'f' : b.sex === 'm' ? 'm' : null; if (!sex) return res.status(400).json({ error: '性別をえらんでください' });
    const look = {}; for (const [k, n] of Object.entries(LOOK)) { const v = Number(b.look?.[k]); look[k] = Number.isInteger(v) && v >= 0 && v < n ? v : 0; }
    const now = Date.now(), born = Math.round(W.gameNow(now) - START_AGE * W.YEAR), sp = world.spawns[crypto.randomInt(0, world.spawns.length)];
    const gen = (qGen.get(req.user.id)?.g || 0) + 1;
    try { qIns.run(req.user.id, name, sex, JSON.stringify(look), born, sp.x, W.heightAt(sp.x, sp.z), sp.z, 0, gen, now, now); }
    catch (e) { if (/UNIQUE/.test(String(e.message))) return res.status(409).json({ error: 'すでにキャラがいます' }); throw e; }
    res.json({ char: charOut(qAlive.get(req.user.id), now) });
  });

  // ---------- リアルタイム ----------
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 });
  const players = new Map();
  let loop = null, lastSave = Date.now();
  const send = (p, m) => { if (p.ws.readyState === 1) p.ws.send(JSON.stringify(m)); };
  const all = (m) => { const s = JSON.stringify(m); for (const p of players.values()) if (p.ws.readyState === 1) p.ws.send(s); };
  const pub = (p) => ({ sid: p.sid, name: p.c.name, sex: p.c.sex, look: parseLook(p.c.look), bornGame: p.c.born_game });
  function save(p, now) { if (!p.dirty) return; p.dirty = false; qPos.run(+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), +p.yaw.toFixed(3), now, p.c.id); }
  function tick() {
    const now = Date.now();
    const rows = [...players.values()].map((p) => [p.sid, +p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), +p.yaw.toFixed(3), p.anim]);
    const s = JSON.stringify({ t: 's', p: rows }); for (const p of players.values()) if (p.ws.readyState === 1) p.ws.send(s);
    if (now - lastSave > SAVE_MS) { lastSave = now; for (const p of players.values()) save(p, now); }
  }
  const startLoop = () => { if (!loop) loop = setInterval(tick, TICK_MS); };
  const stopLoop = () => { if (loop && !players.size) { clearInterval(loop); loop = null; } };

  wss.on('connection', (ws, req, user) => {
    const c = qAlive.get(user.id);
    if (!c) { ws.send(JSON.stringify({ t: 'nochar' })); return ws.close(4004, 'no-char'); }
    for (const p of players.values()) if (p.uid === user.id) { try { p.ws.close(4000, 'other-tab'); } catch {} }
    if ([...players.values()].filter((p) => p.uid !== user.id).length >= MAX) { ws.send(JSON.stringify({ t: 'full' })); return ws.close(); }
    let x = Number.isFinite(c.x) ? c.x : world.spawns[0].x, z = Number.isFinite(c.z) ? c.z : world.spawns[0].z;
    const fixed = W.collide(world, { x, z }); x = fixed.x; z = fixed.z;
    const p = { sid: crypto.randomBytes(6).toString('base64url'), uid: user.id, ws, c, x, y: W.heightAt(x, z), z, yaw: Number(c.yaw) || 0, anim: 0, lastPosAt: Date.now(), msgs: 0, msgWin: Date.now(), dirty: false };
    players.set(p.sid, p); startLoop();
    send(p, { t: 'welcome', you: p.sid, now: Date.now(), me: { x: p.x, y: p.y, z: p.z, yaw: p.yaw }, char: charOut(c), players: [...players.values()].map(pub), admin: isAdmin(user) });
    all({ t: 'join', p: pub(p) });
    ws.on('message', (raw) => {
      const now = Date.now(); if (now - p.msgWin > 1000) { p.msgWin = now; p.msgs = 0; } if (++p.msgs > 40) return;
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'ping') return send(p, { t: 'pong', now, id: Number(m.id) || 0 });
      if (m.t !== 'pos') return;
      const nx = Number(m.x), ny = Number(m.y), nz = Number(m.z), yaw = Number(m.yaw);
      if (![nx, ny, nz, yaw].every(Number.isFinite)) return;
      const dts = Math.min(0.5, Math.max(0.03, (now - p.lastPosAt) / 1000)); p.lastPosAt = now;
      const np = W.collide(world, { x: nx, z: nz }), g = W.heightAt(np.x, np.z);
      const age = W.ageOf(c.born_game, now), vmax = W.speedOf(age, true, false) * 1.25;
      if (Math.hypot(np.x - p.x, np.z - p.z) > vmax * dts + 0.6 || ny > g + 2.4 || ny < g - 0.6) { send(p, { t: 'fix', x: p.x, y: p.y, z: p.z }); return; } // 速すぎる・浮いている・地面の下 → もどす
      p.x = np.x; p.z = np.z; p.y = Math.max(g, ny); p.yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw)); p.anim = [0, 1, 2, 3].includes(m.a) ? m.a : 0; p.dirty = true;
    });
    ws.on('close', () => { if (players.get(p.sid) !== p) return; save(p, Date.now()); players.delete(p.sid); all({ t: 'leave', sid: p.sid }); stopLoop(); });
  });
  ctx.civUpgrade = (req, socket, head, user) => {
    if (!isTester(user)) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); return socket.destroy(); }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req, user));
  };
  app.get('/api/civ/status', (req, res) => res.json({ players: players.size, max: MAX, now: Date.now() }));
  ctx.civDebug = { players, world };
};
