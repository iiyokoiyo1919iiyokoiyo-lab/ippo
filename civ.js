// =====================================================================
// CIVITAS (キウィタス): オンライン文明・人生シミュレーション (3D・三人称・プレイヤーと NPC が同じ世界で暮らす)
//   段階的に作る。いまは M1〜M2 の土台:
//   ・遊べるのは RCN413 だけ (利用者の希望で固定。環境変数では広げられない)。ほかの人は API・接続とも 403
//   ・世界は public/games/civ/civ-world.js (サーバーとブラウザで共通): 原始時代の大陸の一部 (平原・森・川・岩場)
//   ・キャラは 6 歳から (表 civ_chars。1 人に生きているキャラは 1 人だけ)。年齢はゲームの時刻から計算
//   ・時間は現実の 1 日 = ゲームの 1 週間。昼と夜・季節はブラウザが同じ式で計算する (サーバーの時刻を合わせて使う)
//   ・M3: 採る (木・岩・茂み・火打ち石・草・落ちた枝)・持ち物 (重さの上限は年齢で)・作る・建てる (たき火・小屋・柵)・食べる (満腹度と体力)。
//     数値は public/games/civ/civ-data.js。すべてサーバーが確かめてトランザクションで保存する (同じ物を二重に増やさない)
//   ・WebSocket /cv: 動きはブラウザが送り、サーバーが速さ・高さを確かめる (ワープはもどす)。位置は 15 秒ごとと切れたときに保存
// =====================================================================
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const W = require('./public/games/civ/civ-world.js');
const D = require('./public/games/civ/civ-data.js');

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
const MIGRATION_M3 = `
ALTER TABLE civ_chars ADD COLUMN satiety REAL NOT NULL DEFAULT 80;
ALTER TABLE civ_chars ADD COLUMN vitals_at INTEGER;
CREATE TABLE IF NOT EXISTS civ_items (
  char_id INTEGER NOT NULL REFERENCES civ_chars(id) ON DELETE CASCADE,
  item TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (char_id, item)
);
CREATE TABLE IF NOT EXISTS civ_nodes (id TEXT PRIMARY KEY, taken INTEGER NOT NULL DEFAULT 0, since INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS civ_builds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  x REAL NOT NULL, z REAL NOT NULL, rot REAL NOT NULL,
  char_id INTEGER REFERENCES civ_chars(id) ON DELETE SET NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  removed_at INTEGER
);
CREATE INDEX IF NOT EXISTS civ_builds_alive ON civ_builds(removed_at);
CREATE TABLE IF NOT EXISTS civ_log (id INTEGER PRIMARY KEY AUTOINCREMENT, char_id INTEGER, kind TEXT NOT NULL, detail TEXT, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS civ_log_char ON civ_log(char_id, id);
`;
const MIGRATION_M4 = `
ALTER TABLE civ_chars ADD COLUMN money INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS civ_bank (id INTEGER PRIMARY KEY CHECK (id = 1), money INTEGER NOT NULL CHECK (money >= 0));
CREATE TABLE IF NOT EXISTS civ_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, kind TEXT NOT NULL,
  from_kind TEXT NOT NULL, from_id INTEGER NOT NULL, to_kind TEXT NOT NULL, to_id INTEGER NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0), item TEXT, count INTEGER, ref TEXT
);
CREATE INDEX IF NOT EXISTS civ_ledger_to ON civ_ledger(to_kind, to_id, kind, at);
CREATE TABLE IF NOT EXISTS civ_plots (
  px INTEGER NOT NULL, pz INTEGER NOT NULL,
  char_id INTEGER NOT NULL REFERENCES civ_chars(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  bought_at INTEGER NOT NULL, price INTEGER NOT NULL,
  PRIMARY KEY (px, pz)
);
CREATE INDEX IF NOT EXISTS civ_plots_char ON civ_plots(char_id);
CREATE TABLE IF NOT EXISTS civ_listings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_char INTEGER NOT NULL REFERENCES civ_chars(id) ON DELETE CASCADE,
  seller_user INTEGER REFERENCES users(id) ON DELETE SET NULL,
  item TEXT NOT NULL, count INTEGER NOT NULL CHECK (count >= 0), price INTEGER NOT NULL CHECK (price > 0),
  state TEXT NOT NULL, created_at INTEGER NOT NULL, done_at INTEGER
);
CREATE INDEX IF NOT EXISTS civ_listings_open ON civ_listings(state, item, price);
CREATE TABLE IF NOT EXISTS civ_trades (
  id INTEGER PRIMARY KEY AUTOINCREMENT, from_char INTEGER NOT NULL, to_char INTEGER NOT NULL,
  give TEXT NOT NULL, want TEXT NOT NULL, state TEXT NOT NULL, created_at INTEGER NOT NULL, done_at INTEGER
);
`;
const MIGRATION_M5 = `
CREATE TABLE IF NOT EXISTS civ_npcs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, sex TEXT NOT NULL, look TEXT NOT NULL, born_game INTEGER NOT NULL,
  money INTEGER NOT NULL DEFAULT 0 CHECK (money >= 0), satiety REAL NOT NULL DEFAULT 80, health REAL NOT NULL DEFAULT 100,
  x REAL NOT NULL, z REAL NOT NULL, yaw REAL NOT NULL DEFAULT 0, home_x REAL NOT NULL, home_z REAL NOT NULL,
  job TEXT NOT NULL, ask INTEGER NOT NULL, inv TEXT NOT NULL DEFAULT '{}',
  employer_char INTEGER REFERENCES civ_chars(id) ON DELETE SET NULL, work TEXT, wage INTEGER, paid_day INTEGER, contract_id INTEGER,
  alive INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS civ_contracts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, npc_id INTEGER NOT NULL, char_id INTEGER NOT NULL, job TEXT NOT NULL, wage INTEGER NOT NULL,
  started_at INTEGER NOT NULL, ended_at INTEGER, reason TEXT, delivered INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS civ_contracts_char ON civ_contracts(char_id, ended_at);
`;
// 見た目の選択肢 (数はブラウザの絵と合わせる)
const LOOK = { skin: 6, hair: 5, hairColor: 6, cloth: 4 };
const START_AGE = 6;

module.exports = function install(app, ctx) {
  const { db, requireAuth, rateLimit } = ctx;
  db.migrate('2026-11-30-civ', MIGRATION);
  db.migrate('2026-12-01-civ-m3', MIGRATION_M3);
  db.migrate('2026-12-02-civ-m4', MIGRATION_M4);
  db.migrate('2026-12-03-civ-m5', MIGRATION_M5);
  const world = W.build();
  let txDepth = 0; // 入れ子のトランザクションは外側にまとめる
  const tx = (fn) => { if (txDepth) return fn(); db.exec('BEGIN'); txDepth++; try { const r = fn(); txDepth--; db.exec('COMMIT'); return r; } catch (e) { txDepth--; db.exec('ROLLBACK'); throw e; } };
  const S = { kinds: {} }; // 社会のしくみ (civ-society.js) と分け合うもの
  // 建てたもの: 起動時に読みこんで当たり判定に足す
  const builds = new Map();
  for (const b of db.prepare('SELECT * FROM civ_builds WHERE removed_at IS NULL').all()) { builds.set(b.id, b); W.addSolid(world, b); }
  // 採れる場所の状態 (へった分): 起動時に読みこむ
  const nodeState = new Map(db.prepare('SELECT * FROM civ_nodes').all().map((r) => [r.id, { taken: r.taken, since: r.since }]));
  const isTester = (u) => !!u && String(u.username).toLowerCase() === 'rcn413'; // RCN413 だけ
  const isAdmin = (u) => !!(ctx.isAdmin && ctx.isAdmin(u));
  app.get('/api/civ-access', (req, res) => res.json({ ok: isTester(req.user) }));
  app.use('/api/civ', (req, res, next) => (isTester(req.user) ? next() : res.status(req.user ? 403 : 401).json({ error: 'CIVITAS はまだテスト中です' })));
  const limit = rateLimit({ windowMs: 60_000, max: 30, key: (req) => 'cv' + req.user.id });

  const qAlive = db.prepare('SELECT * FROM civ_chars WHERE user_id = ? AND alive = 1');
  const qGen = db.prepare('SELECT MAX(generation) AS g FROM civ_chars WHERE user_id = ?');
  const qIns = db.prepare('INSERT INTO civ_chars (user_id, name, sex, look, born_game, x, y, z, yaw, generation, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const qPos = db.prepare('UPDATE civ_chars SET x = ?, y = ?, z = ?, yaw = ?, updated_at = ? WHERE id = ? AND alive = 1');
  const parseLook = (s) => { try { const o = JSON.parse(s); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
  const charOut = (c, now = Date.now()) => { if (!c) return null; const v = { satiety: c.satiety ?? 80, health: c.health ?? 100 }; return { id: c.id, name: c.name, sex: c.sex, look: parseLook(c.look), age: W.ageOf(c.born_game, now), bornGame: c.born_game, health: v.health, satiety: v.satiety, generation: c.generation, x: c.x, y: c.y, z: c.z, yaw: c.yaw }; };
  // ---------- 持ち物・採れる場所 ----------
  const qInv = db.prepare('SELECT item, count FROM civ_items WHERE char_id = ? AND count > 0');
  const qAddItem = db.prepare('INSERT INTO civ_items (char_id, item, count) VALUES (?, ?, ?) ON CONFLICT(char_id, item) DO UPDATE SET count = count + excluded.count');
  const qSubItem = db.prepare('UPDATE civ_items SET count = count - ? WHERE char_id = ? AND item = ? AND count >= ?');
  const qNode = db.prepare('INSERT INTO civ_nodes (id, taken, since) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET taken = excluded.taken, since = excluded.since');
  const qVit = db.prepare('UPDATE civ_chars SET satiety = ?, health = ?, vitals_at = ? WHERE id = ?');
  const qLog = db.prepare('INSERT INTO civ_log (char_id, kind, detail, at) VALUES (?, ?, ?, ?)');
  const qBuildIns = db.prepare('INSERT INTO civ_builds (kind, x, z, rot, char_id, user_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const qBuildDel = db.prepare('UPDATE civ_builds SET removed_at = ? WHERE id = ? AND removed_at IS NULL');
  const loadInv = (cid) => Object.fromEntries(qInv.all(cid).map((r) => [r.item, r.count]));
  function nodeLeft(n, now) {
    const def = D.NODES[n.type]; if (!def) return 0;
    if (def.noWinter && W.clock(now).season === 3) return 0; // 冬は実がならない
    const st = nodeState.get(n.id); if (!st || !st.taken) return def.amount;
    if (now - st.since >= def.regrow) { st.taken = 0; return def.amount; }
    return Math.max(0, def.amount - st.taken);
  }
  // 持ち物の増減 (かならずトランザクションの中で呼ぶ。足りなければ例外)
  function take(p, use) { for (const [k, n] of Object.entries(use)) { if (qSubItem.run(n, p.c.id, k, n).changes !== 1) throw new Error('lack'); p.inv[k] -= n; if (!p.inv[k]) delete p.inv[k]; } }
  function give(p, k, n) { qAddItem.run(p.c.id, k, n); p.inv[k] = (p.inv[k] || 0) + n; }
  const has = (p, use) => Object.entries(use).every(([k, n]) => (p.inv[k] || 0) >= n);
  function syncVitals(p, now, write) { const v = D.vitals(p.c, now); p.c.satiety = v.satiety; p.c.health = v.health; p.c.vitals_at = now; if (write) qVit.run(v.satiety, v.health, now, p.c.id); return v; }
  const capOf = (p, now) => D.capacity(W.ageOf(p.c.born_game, now)) + (p.inv?.bag ? D.ITEMS.bag.carry : 0); // 袋を持つと +8kg
  function meMsg(p, now) { const v = syncVitals(p, now, false); return { t: 'me', inv: p.inv, satiety: +v.satiety.toFixed(1), health: +v.health.toFixed(1), cap: +capOf(p, now).toFixed(1), w: +D.weightOf(p.inv).toFixed(2) }; }
  const buildOut = (b) => ({ id: b.id, kind: b.kind, x: b.x, z: b.z, rot: b.rot, mine: false });

  // ---------- キャラ ----------
  const qAliveById = db.prepare('SELECT * FROM civ_chars WHERE id = ? AND alive = 1');
  // これまでの人生 (亡くなったキャラ)
  app.get('/api/civ/lives', requireAuth, (req, res) => {
    const rows = db.prepare('SELECT id, name, sex, generation, born_game, died_at, death_cause, killer, summary FROM civ_chars WHERE user_id = ? AND alive = 0 ORDER BY id DESC LIMIT 30').all(req.user.id);
    res.json({ lives: rows.map((r) => { let sm = {}; try { sm = JSON.parse(r.summary || '{}') || {}; } catch {} return { name: r.name, sex: r.sex, gen: r.generation, diedAt: r.died_at, cause: r.death_cause, killer: r.killer, age: sm.age, firsts: sm.firsts || [], heir: sm.heir || null, money: sm.money || 0 }; }) });
  });
  // 生まれる家をえらぶ (結婚しているプレイヤーの家)
  app.get('/api/civ/families', requireAuth, (req, res) => {
    const rows = db.prepare("SELECT m.id, a.name AS an, m.b_kind, m.b_id FROM civ_marriages m JOIN civ_chars a ON a.id = m.a_id AND m.a_kind = 'char' AND a.alive = 1 WHERE m.ended_at IS NULL ORDER BY m.id DESC LIMIT 30").all();
    res.json({ families: rows.map((r) => ({ id: r.id, name: `${r.an} と ${r.b_kind === 'char' ? db.prepare('SELECT name FROM civ_chars WHERE id = ?').get(r.b_id)?.name : db.prepare('SELECT name FROM civ_npcs WHERE id = ?').get(r.b_id)?.name} の家` })) });
  });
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
    // 家族に生まれる (結婚している生きたプレイヤーの家): family = 結婚の id
    let fam = null; if (b.family != null) { fam = db.prepare("SELECT * FROM civ_marriages WHERE id = ? AND ended_at IS NULL").get(Number(b.family)); if (!fam) return res.status(400).json({ error: 'その家族はいまはありません' }); }
    let spot = sp; if (fam) { const pa = fam.a_kind === 'char' ? qAliveById.get(fam.a_id) : null; if (pa && Number.isFinite(pa.x)) spot = { x: pa.x + 1.5, z: pa.z + 1.5 }; }
    try { tx(() => { const id = Number(qIns.run(req.user.id, name, sex, JSON.stringify(look), born, spot.x, W.heightAt(spot.x, spot.z), spot.z, 0, gen, now, now).lastInsertRowid);
      if (fam) { db.prepare('UPDATE civ_chars SET parent_a = ?, parent_b = ? WHERE id = ?').run(fam.a_kind === 'char' ? fam.a_id : null, fam.b_kind === 'char' ? fam.b_id : null, id); db.prepare('INSERT INTO civ_children (marriage_id, child_kind, child_id, at) VALUES (?, ?, ?, ?)').run(fam.id, 'char', id, now); } }); }
    catch (e) { if (/UNIQUE/.test(String(e.message))) return res.status(409).json({ error: 'すでにキャラがいます' }); throw e; }
    res.json({ char: charOut(qAlive.get(req.user.id), now) });
  });

  // ---------- リアルタイム ----------
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 });
  const players = new Map();
  let loop = null, lastSave = Date.now(), ticks = 0;
  const send = (p, m) => { if (p.ws.readyState === 1) p.ws.send(JSON.stringify(m)); };
  const all = (m) => { const s = JSON.stringify(m); for (const p of players.values()) if (p.ws.readyState === 1) p.ws.send(s); };
  const pub = (p) => ({ sid: p.sid, name: p.c.name, sex: p.c.sex, look: parseLook(p.c.look), bornGame: p.c.born_game });
  function save(p, now) { syncVitals(p, now, true); if (p.c.health <= 0 && S.die) { S.die(p, 'starvation', null, now); return; } if (!p.dirty) return; p.dirty = false; qPos.run(+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), +p.yaw.toFixed(3), now, p.c.id); }
  function tick() {
    const now = Date.now();
    const rows = [...players.values()].map((p) => [p.sid, +p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), +p.yaw.toFixed(3), p.anim]).concat(npcRows()); // NPC もプレイヤーと同じ形で配る
    const s = JSON.stringify({ t: 's', p: rows }); for (const p of players.values()) if (p.ws.readyState === 1) p.ws.send(s);
    if (++ticks % 300 === 0) for (const [id, st] of nodeState) { // 30 秒ごと: 元にもどった場所を知らせる
      const n = world.nodes.get(id); if (!n || !st.taken || now - st.since < D.NODES[n.type].regrow) continue;
      st.taken = 0; qNode.run(id, 0, now); all({ t: 'node', id, left: D.NODES[n.type].amount });
    }
    if (now - lastSave > SAVE_MS) { lastSave = now; for (const p of players.values()) { save(p, now); send(p, meMsg(p, now)); } }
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
    c.vitals_at = Date.now(); qVit.run(c.satiety ?? 80, c.health ?? 100, c.vitals_at, c.id); // 満腹度は遊んでいるあいだだけへる (ログアウト中は止まる)
    const p = { inv: loadInv(c.id), lastAct: 0, sid: crypto.randomBytes(6).toString('base64url'), uid: user.id, ws, c, x, y: W.heightAt(x, z), z, yaw: Number(c.yaw) || 0, anim: 0, lastPosAt: Date.now(), msgs: 0, msgWin: Date.now(), dirty: false };
    players.set(p.sid, p); startLoop();
    const now0 = Date.now(), nodes = []; for (const [id] of nodeState) { const n = world.nodes.get(id); if (n) { const l = nodeLeft(n, now0); if (l < D.NODES[n.type].amount) nodes.push([id, l]); } }
    if (W.clock(now0).season === 3) for (const n of world.bushes) nodes.push([n.id, 0]);
    send(p, { t: 'welcome', you: p.sid, now: now0, me: { x: p.x, y: p.y, z: p.z, yaw: p.yaw }, char: charOut(c), players: [...players.values()].map(pub).concat([...npcs.values()].map(npcPub)), admin: isAdmin(user), nodes, builds: [...builds.values()].map((b) => ({ ...buildOut(b), mine: b.user_id === user.id })) });
    send(p, meMsg(p, now0));
    if (!qGift.get(c.id)) { try { tx(() => { if (qBank.get().money >= E.birthGift) money(p, E.birthGift, 'gift', ['bank'], null, null, null, now0); }); } catch {} } // 生まれたときに蔵から少しもらう (1 回だけ)
    send(p, { ...econMsg(p), plots: plotList(p) }); send(p, staffMsg(p));
    S.welcome(p);
    if (isAdmin(user)) send(p, { t: 'npcs', sids: [...npcs.values()].map((n) => n.sid) }); // 管理者だけ: NPC の見分け
    all({ t: 'join', p: pub(p) });
    ws.on('message', (raw) => {
      const now = Date.now(); if (now - p.msgWin > 1000) { p.msgWin = now; p.msgs = 0; } if (++p.msgs > 40) return;
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'ping') return send(p, { t: 'pong', now, id: Number(m.id) || 0 });
      if (m.t === 'act' || m.t === 'craft' || m.t === 'eat' || m.t === 'build' || m.t === 'unbuild') return handle(p, m, now);
      if (['market', 'sell', 'list', 'unlist', 'buy', 'plotbuy', 'plotsell', 'offer', 'answer', 'withdraw'].includes(m.t)) return handle4(p, m, now);
      if (['talk', 'hire', 'fire', 'staff'].includes(m.t)) return handle5(p, m, now);
      if (S.handles(m.t)) return S.handle(p, m, now);
      if (m.t !== 'pos') return;
      if (p.dead) return;
      if (S.jailed(p, now)) { if (Math.hypot(Number(m.x) - S.jail.x, Number(m.z) - S.jail.z) > 3) send(p, { t: 'fix', x: S.jail.x, y: W.heightAt(S.jail.x, S.jail.z), z: S.jail.z }); return; } // 牢屋
      const nx = Number(m.x), ny = Number(m.y), nz = Number(m.z), yaw = Number(m.yaw);
      if (![nx, ny, nz, yaw].every(Number.isFinite)) return;
      const dts = Math.min(0.5, Math.max(0.03, (now - p.lastPosAt) / 1000)); p.lastPosAt = now;
      const np = W.collide(world, { x: nx, z: nz }), g = W.heightAt(np.x, np.z);
      const age = W.ageOf(c.born_game, now), vmax = W.speedOf(age, true, false) * 1.25;
      if (Math.hypot(np.x - p.x, np.z - p.z) > vmax * dts + 0.6 || ny > g + 2.4 || ny < g - 0.6) { send(p, { t: 'fix', x: p.x, y: p.y, z: p.z }); return; } // 速すぎる・浮いている・地面の下 → もどす
      p.x = np.x; p.z = np.z; p.y = Math.max(g, ny); p.yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw)); p.anim = [0, 1, 2, 3].includes(m.a) ? m.a : 0; p.dirty = true;
    });
    ws.on('close', () => { if (players.get(p.sid) !== p) return; p.dirty = true; save(p, Date.now()); players.delete(p.sid); all({ t: 'leave', sid: p.sid }); stopLoop(); });
  });
  // ---------- 採る・作る・食べる・建てる (すべてサーバーが確かめる) ----------
  const fail = (p, text) => send(p, { t: 'err', text });
  function handle(p, m, now) {
    if (now - p.lastAct < D.ACT_MS * 0.8) return fail(p, 'ちょっと待って');
    p.lastAct = now;
    const age = W.ageOf(p.c.born_game, now), cap = D.capacity(age), I = D.ITEMS;
    try {
      if (m.t === 'act') {
        const n = typeof m.id === 'string' && m.id.length <= 8 ? world.nodes.get(m.id) : null; if (!n) return fail(p, 'そこには何もありません');
        const def = D.NODES[n.type];
        if (Math.hypot(n.x - p.x, n.z - p.z) > D.REACH + (n.r || 0) + 0.6) return fail(p, 'もっと近づいてください');
        if (def.need && !p.inv[def.need]) return fail(p, `${I[def.need].name}が必要です`);
        const left = nodeLeft(n, now); if (left <= 0) return fail(p, def.noWinter && W.clock(now).season === 3 ? '冬は実がなりません' : 'もう採りつくしました。しばらくすると元にもどります');
        if (D.weightOf(p.inv) + I[def.give].w > cap + 1e-9) return fail(p, '重くてこれ以上持てません');
        const mult = S.yieldMult ? S.yieldMult(p, n) : 1;
        tx(() => { give(p, def.give, mult); const st = nodeState.get(n.id) || { taken: 0, since: now }; if (!st.taken) st.since = now; st.taken += 1; nodeState.set(n.id, st); qNode.run(n.id, st.taken, st.since); });
        send(p, { ...meMsg(p, now), got: { item: def.give, n: mult } }); all({ t: 'node', id: n.id, left: left - 1, by: p.sid });
      } else if (m.t === 'craft') {
        const r = Object.hasOwn(D.RECIPES, m.id) ? D.RECIPES[m.id] : null; if (!r) return fail(p, '作り方がありません');
        if (r.tool && !p.inv[r.tool]) return fail(p, `${I[r.tool].name}が必要です`);
        { const why = S.canCraft(p, r); if (why) return fail(p, why); }
        if (!has(p, r.use)) return fail(p, '材料が足りません');
        const dw = I[r.out].w * r.n - D.weightOf(r.use); if (dw > 0 && D.weightOf(p.inv) + dw > cap + 1e-9) return fail(p, '重くてこれ以上持てません');
        tx(() => { take(p, r.use); give(p, r.out, r.n); qLog.run(p.c.id, 'craft', r.out, now); });
        send(p, { ...meMsg(p, now), got: { item: r.out, n: r.n, made: true } });
      } else if (m.t === 'eat') {
        const it = Object.hasOwn(I, m.id) ? I[m.id] : null; if (!it?.food) return fail(p, '食べられません'); if (!p.inv[m.id]) return fail(p, '持っていません');
        const v = syncVitals(p, now, false); if (v.satiety >= 99.5) return fail(p, 'おなかいっぱいです');
        tx(() => { take(p, { [m.id]: 1 }); p.c.satiety = Math.min(100, v.satiety + it.food); qVit.run(p.c.satiety, p.c.health, now, p.c.id); });
        send(p, { ...meMsg(p, now), ate: m.id });
      } else if (m.t === 'build') {
        const bd = Object.hasOwn(D.BUILDS, m.kind) ? D.BUILDS[m.kind] : null; if (!bd) return fail(p, '建てられないものです');
        const x = Number(m.x), z = Number(m.z), rot = Number(m.rot); if (![x, z, rot].every(Number.isFinite)) return;
        if (Math.hypot(x - p.x, z - p.z) > D.BUILD_REACH) return fail(p, 'もっと近くに建ててください');
        const why = W.canPlace(world, m.kind, x, z, rot, ownerFor(p)); if (why) return fail(p, why);
        if ([...builds.values()].filter((b) => b.user_id === p.uid).length >= D.BUILD_MAX) return fail(p, `建てられるのは ${D.BUILD_MAX} こまでです`);
        if (bd.need && !p.inv[bd.need]) return fail(p, `${I[bd.need].name}が必要です`);
        { const why = S.canBuild(p, bd); if (why) return fail(p, why); }
        if (!has(p, bd.use)) return fail(p, '材料が足りません');
        const b = tx(() => { take(p, bd.use); const id = Number(qBuildIns.run(m.kind, +x.toFixed(2), +z.toFixed(2), +rot.toFixed(3), p.c.id, p.uid, now).lastInsertRowid); qLog.run(p.c.id, 'build', m.kind, now); return { id, kind: m.kind, x: +x.toFixed(2), z: +z.toFixed(2), rot: +rot.toFixed(3), char_id: p.c.id, user_id: p.uid, created_at: now }; });
        builds.set(b.id, b); W.addSolid(world, b); S.onBuilt(b, now);
        send(p, meMsg(p, now)); for (const q of players.values()) send(q, { t: 'build', b: { ...buildOut(b), mine: q.uid === p.uid }, by: p.sid });
      } else if (m.t === 'unbuild') {
        const b = builds.get(Number(m.id)); if (!b) return fail(p, 'もうありません');
        if (b.user_id !== p.uid) return fail(p, '自分で建てたものだけこわせます');
        if (Math.hypot(b.x - p.x, b.z - p.z) > D.BUILD_REACH) return fail(p, 'もっと近づいてください');
        const bd = D.BUILDS[b.kind];
        tx(() => { if (qBuildDel.run(now, b.id).changes !== 1) throw new Error('gone'); for (const [k, n] of Object.entries(bd.use)) { const r = Math.floor(n * D.REFUND); if (r) give(p, k, r); } qLog.run(p.c.id, 'unbuild', b.kind, now); });
        builds.delete(b.id); W.removeSolid(world, b);
        send(p, meMsg(p, now)); all({ t: 'unbuild', id: b.id });
      }
    } catch (e) { if (e.message === 'lack' || e.message === 'gone') { p.inv = loadInv(p.c.id); return fail(p, 'できませんでした'); } throw e; }
  }
  // ---------- M4: お金・土地・市場・直接の取引 ----------
  // お金の総量は 蔵 (civ_bank) + 生きているキャラの所持金 で一定。動きはすべて civ_ledger に残す
  const E = D.ECON;
  const qBank = db.prepare('SELECT money FROM civ_bank WHERE id = 1');
  const qBankAdd = db.prepare('UPDATE civ_bank SET money = money + ? WHERE id = 1 AND money + ? >= 0');
  const qMoneyAdd = db.prepare('UPDATE civ_chars SET money = money + ? WHERE id = ? AND money + ? >= 0');
  const qLedger = db.prepare('INSERT INTO civ_ledger (at, kind, from_kind, from_id, to_kind, to_id, amount, item, count, ref) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const qGift = db.prepare("SELECT 1 FROM civ_ledger WHERE kind = 'gift' AND to_id = ? LIMIT 1");
  const qSoldToday = db.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM civ_ledger WHERE kind = 'sell' AND to_kind = 'char' AND to_id = ? AND at >= ?");
  const qPlots = db.prepare('SELECT p.px, p.pz, p.char_id, c.name FROM civ_plots p JOIN civ_chars c ON c.id = p.char_id');
  const qPlot = db.prepare('SELECT * FROM civ_plots WHERE px = ? AND pz = ?');
  const qPlotIns = db.prepare('INSERT INTO civ_plots (px, pz, char_id, user_id, bought_at, price) VALUES (?, ?, ?, ?, ?, ?)');
  const qPlotDel = db.prepare('DELETE FROM civ_plots WHERE px = ? AND pz = ? AND char_id = ?');
  const qPlotMove = db.prepare('UPDATE civ_plots SET char_id = ?, user_id = ? WHERE px = ? AND pz = ? AND char_id = ?');
  const qPlotCount = db.prepare('SELECT COUNT(*) AS n FROM civ_plots WHERE char_id = ?');
  const qListOpen = db.prepare("SELECT l.*, c.name AS seller FROM civ_listings l JOIN civ_chars c ON c.id = l.seller_char WHERE l.state = 'open' ORDER BY l.item, l.price, l.id LIMIT 200");
  const qListGet = db.prepare("SELECT * FROM civ_listings WHERE id = ? AND state = 'open'");
  const qListIns = db.prepare("INSERT INTO civ_listings (seller_char, seller_user, item, count, price, state, created_at) VALUES (?, ?, ?, ?, ?, 'open', ?)");
  const qListTake = db.prepare("UPDATE civ_listings SET count = count - ?, state = CASE WHEN count - ? = 0 THEN 'sold' ELSE 'open' END, done_at = CASE WHEN count - ? = 0 THEN ? ELSE done_at END WHERE id = ? AND state = 'open' AND count >= ?");
  const qListCancel = db.prepare("UPDATE civ_listings SET state = 'cancel', done_at = ? WHERE id = ? AND state = 'open' AND seller_char = ?");
  const qListMine = db.prepare("SELECT COUNT(*) AS n FROM civ_listings WHERE seller_char = ? AND state = 'open'");
  const qTradeIns = db.prepare("INSERT INTO civ_trades (from_char, to_char, give, want, state, created_at) VALUES (?, ?, ?, ?, 'pending', ?)");
  const qTradeEnd = db.prepare("UPDATE civ_trades SET state = ?, done_at = ? WHERE id = ? AND state = 'pending'");
  if (!qBank.get()) db.prepare('INSERT INTO civ_bank (id, money) VALUES (1, ?)').run(E.bankStart);
  // 土地の持ち主 (メモリにも持つ: 建てられるかの判定に使う)
  const plots = new Map(); const pkey = (px, pz) => px * 64 + pz;
  for (const r of qPlots.all()) plots.set(pkey(r.px, r.pz), { px: r.px, pz: r.pz, char: r.char_id, name: r.name });
  const ownerFor = (p) => (px, pz) => { const o = plots.get(pkey(px, pz)); return !o ? null : o.char === p.c.id ? 'mine' : 'other'; };
  const plotList = (p) => [...plots.values()].map((o) => [o.px, o.pz, o.name, o.char === p.c.id ? 1 : 0]);
  const reloadPlots = () => { plots.clear(); for (const r of qPlots.all()) plots.set(pkey(r.px, r.pz), { px: r.px, pz: r.pz, char: r.char_id, name: r.name }); };
  const nearMarket = (p) => Math.hypot(p.x - W.SPAWN.x, p.z - W.SPAWN.z) <= E.marketReach;
  const jstDayStart = (t) => { const d = new Date(t + 9 * 3600_000); d.setUTCHours(0, 0, 0, 0); return d.getTime() - 9 * 3600_000; };
  function money(p, delta, kind, other, ref, item, count, now) { // other: ['bank'] か ['char', id]。p が受け取るなら delta > 0
    if (qMoneyAdd.run(delta, p.c.id, delta).changes !== 1) throw new Error('lack');
    if (other[0] === 'bank') { if (qBankAdd.run(-delta, -delta).changes !== 1) throw new Error('bank'); }
    else if (qMoneyAdd.run(-delta, other[1], -delta).changes !== 1) throw new Error('lack');
    p.c.money += delta;
    const out = delta > 0; qLedger.run(now, kind, out ? other[0] : 'char', out ? other[1] ?? 0 : p.c.id, out ? 'char' : other[0], out ? p.c.id : other[1] ?? 0, Math.abs(delta), item ?? null, count ?? null, ref ?? null);
  }
  const econMsg = (p) => ({ t: 'econ', money: p.c.money, bank: qBank.get().money });
  const cleanItems = (o) => { const out = {}; if (!o || typeof o !== 'object') return out; for (const [k, v] of Object.entries(o)) { const n = Number(v); if (Object.hasOwn(D.ITEMS, k) && Number.isInteger(n) && n > 0 && n <= E.countMax) out[k] = n; } return out; };
  const cleanMoney = (v) => { const n = Number(v ?? 0); return Number.isInteger(n) && n >= 0 && n <= 1e6 ? n : -1; };
  const trades = new Map(); // id → { id, from: p, to: p, give, want, at }
  function handle4(p, m, now) {
    const I = D.ITEMS, cap = capOf(p, now);
    try {
      if (m.t === 'market') return send(p, { t: 'market', list: qListOpen.all().map((l) => ({ id: l.id, item: l.item, count: l.count, price: l.price, seller: l.seller, mine: l.seller_char === p.c.id })), near: nearMarket(p), sold: qSoldToday.get(p.c.id, jstDayStart(now)).s, money: p.c.money, bank: qBank.get().money });
      if (now - p.lastAct < D.ACT_MS * 0.6) return fail(p, 'ちょっと待って'); p.lastAct = now;
      if (m.t === 'sell') { // 蔵に売る
        if (!nearMarket(p)) return fail(p, '集落のたき火の近くで売れます');
        const it = Object.hasOwn(E.sell, m.item) ? m.item : null, n = Number(m.n); if (!it || !Number.isInteger(n) || n < 1 || n > E.countMax) return fail(p, '売れません');
        if ((p.inv[it] || 0) < n) return fail(p, '持っていません');
        const pay = E.sell[it] * n, sold = qSoldToday.get(p.c.id, jstDayStart(now)).s;
        if (sold + pay > E.sellDaily) return fail(p, `蔵に売れるのは 1 日 ${E.sellDaily} ${E.unit}までです (今日はあと ${Math.max(0, E.sellDaily - sold)} ${E.unit})`);
        if (qBank.get().money < pay) return fail(p, '蔵にお金がありません');
        tx(() => { take(p, { [it]: n }); money(p, pay, 'sell', ['bank'], null, it, n, now); S.taxSale('char', p.c.id, pay, now); });
        send(p, meMsg(p, now)); send(p, econMsg(p)); return handle4(p, { t: 'market' }, now);
      }
      if (m.t === 'list') { // 市場に出品 (品物は預かる)
        if (!nearMarket(p)) return fail(p, '集落のたき火の近くで出品できます');
        const it = Object.hasOwn(I, m.item) ? m.item : null, n = Number(m.n), price = Number(m.price);
        if (!it || !Number.isInteger(n) || n < 1 || n > E.countMax || !Number.isInteger(price) || price < 1 || price > E.priceMax) return fail(p, '数と値段を正しく入れてください');
        if ((p.inv[it] || 0) < n) return fail(p, '持っていません');
        if (qListMine.get(p.c.id).n >= E.listMax) return fail(p, `出品は ${E.listMax} こまでです`);
        tx(() => { take(p, { [it]: n }); qListIns.run(p.c.id, p.uid, it, n, price, now); });
        send(p, meMsg(p, now)); return handle4(p, { t: 'market' }, now);
      }
      if (m.t === 'unlist') {
        const l = qListGet.get(Number(m.id)); if (!l || l.seller_char !== p.c.id) return fail(p, '取り消せません');
        tx(() => { if (qListCancel.run(now, l.id, p.c.id).changes !== 1) throw new Error('gone'); give(p, l.item, l.count); });
        send(p, meMsg(p, now)); return handle4(p, { t: 'market' }, now);
      }
      if (m.t === 'buy') { // 市場で買う (売り手がオフラインでもお金は売り手に入る)
        if (!nearMarket(p)) return fail(p, '集落のたき火の近くで買えます');
        const l = qListGet.get(Number(m.id)), n = Number(m.n); if (!l) return fail(p, 'もう売り切れました');
        if (l.seller_char === p.c.id) return fail(p, '自分の品は買えません');
        if (!Number.isInteger(n) || n < 1 || n > l.count) return fail(p, '数が正しくありません');
        const cost = l.price * n; if (p.c.money < cost) return fail(p, `${E.unit}が足りません`);
        if (D.weightOf(p.inv) + I[l.item].w * n > cap + 1e-9) return fail(p, '重くて持てません');
        tx(() => { if (qListTake.run(n, n, n, now, l.id, n).changes !== 1) throw new Error('gone'); money(p, -cost, 'market', ['char', l.seller_char], l.id, l.item, n, now); give(p, l.item, n); const sp0 = [...players.values()].find((q) => q.c.id === l.seller_char); if (sp0) { sp0.c.money += cost; } S.taxSale('char', l.seller_char, cost, now); if (sp0) sp0.c.money -= cost; });
        const seller = [...players.values()].find((q) => q.c.id === l.seller_char); if (seller) { seller.c.money += cost; send(seller, econMsg(seller)); send(seller, { t: 'note', text: `市場で ${I[l.item].name}×${n} が売れた (+${cost} ${E.unit})` }); }
        send(p, meMsg(p, now)); return handle4(p, { t: 'market' }, now);
      }
      if (m.t === 'plotbuy' || m.t === 'plotsell') {
        const px = Number(m.px), pz = Number(m.pz), why = W.plotBuyable(px, pz); if (why) return fail(p, why);
        const c = W.plotCenter(px, pz); if (Math.max(Math.abs(c.x - p.x), Math.abs(c.z - p.z)) > W.PLOT / 2 + 4) return fail(p, 'その土地の上に立ってください');
        const price = W.plotPrice(px, pz), k = pkey(px, pz);
        if (m.t === 'plotbuy') {
          if (plots.has(k)) return fail(p, 'もうだれかの土地です');
          if (qPlotCount.get(p.c.id).n >= E.plotMax) return fail(p, `土地は ${E.plotMax} 区画までです`);
          if (p.c.money < price) return fail(p, `${E.unit}が足りません (${price} ${E.unit})`);
          const others = [...builds.values()].some((b) => b.user_id !== p.uid && W.circlesOf(b.kind, b.x, b.z, b.rot).some((q) => { const [a, bz] = W.plotOf(q.x, q.z); return a === px && bz === pz; }));
          if (others) return fail(p, 'ほかの人の建てたものがある土地は買えません');
          tx(() => { qPlotIns.run(px, pz, p.c.id, p.uid, now, price); money(p, -price, 'plot', ['bank'], `${px},${pz}`, null, null, now); });
          plots.set(k, { px, pz, char: p.c.id, name: p.c.name });
        } else {
          const o = plots.get(k); if (!o || o.char !== p.c.id) return fail(p, '自分の土地ではありません');
          const back = Math.floor(price * E.plotRefund);
          tx(() => { if (qPlotDel.run(px, pz, p.c.id).changes !== 1) throw new Error('gone'); if (back) money(p, back, 'plotback', ['bank'], `${px},${pz}`, null, null, now); });
          plots.delete(k);
        }
        send(p, econMsg(p)); for (const q of players.values()) send(q, { t: 'plot', px, pz, name: plots.get(k)?.name || null, mine: plots.get(k)?.char === q.c.id ? 1 : 0 });
        return;
      }
      if (m.t === 'offer') { // 直接の取引を申しこむ
        const to = players.get(String(m.to)); if (!to || to === p) return fail(p, '相手がいません');
        if (Math.hypot(to.x - p.x, to.z - p.z) > E.tradeReach) return fail(p, `相手の ${E.tradeReach}m いないに近づいてください`);
        const g = { money: cleanMoney(m.give?.money), items: cleanItems(m.give?.items), plot: null }, w = { money: cleanMoney(m.want?.money), items: cleanItems(m.want?.items) };
        if (g.money < 0 || w.money < 0) return fail(p, 'お金の数が正しくありません');
        if (Array.isArray(m.give?.plot)) { const [px, pz] = m.give.plot.map(Number), o = plots.get(pkey(px, pz)); if (!o || o.char !== p.c.id) return fail(p, '自分の土地ではありません'); g.plot = [px, pz]; }
        if (!g.money && !w.money && !Object.keys(g.items).length && !Object.keys(w.items).length && !g.plot) return fail(p, '何を取引するか決めてください');
        if (p.c.money < g.money || !has(p, g.items)) return fail(p, '出すものが足りません');
        for (const t of trades.values()) if (t.from === p) return fail(p, '返事を待っている取引があります');
        const id = Number(qTradeIns.run(p.c.id, to.c.id, JSON.stringify(g), JSON.stringify(w), now).lastInsertRowid);
        const t = { id, from: p, to, give: g, want: w, at: now }; trades.set(id, t);
        send(to, { t: 'offer', id, from: p.sid, name: p.c.name, give: g, want: w, ttl: E.tradeTtl }); send(p, { t: 'note', text: `${to.c.name} に取引を申しこみました`, offerId: id });
        return;
      }
      if (m.t === 'answer' || m.t === 'withdraw') {
        const t = trades.get(Number(m.id)); if (!t || (m.t === 'answer' ? t.to !== p : t.from !== p)) return fail(p, 'その取引はもうありません');
        trades.delete(t.id);
        if (m.t === 'withdraw' || !m.ok) { qTradeEnd.run(m.t === 'withdraw' ? 'withdrawn' : 'declined', now, t.id); send(t.from, { t: 'tradeend', id: t.id, ok: false, text: m.t === 'withdraw' ? '取引を取り消しました' : `${t.to.c.name} に断られました` }); send(t.to, { t: 'tradeend', id: t.id, ok: false, text: '取引はなくなりました' }); return; }
        const A = t.from, B = t.to;
        if (!players.has(A.sid) || Math.hypot(A.x - B.x, A.z - B.z) > E.tradeReach + 2) { qTradeEnd.run('failed', now, t.id); return fail(p, 'はなれているので取引できません'); }
        if (A.c.money < t.give.money || !has(A, t.give.items)) { qTradeEnd.run('failed', now, t.id); send(A, { t: 'tradeend', id: t.id, ok: false, text: '出すものが足りなくなったので取引できませんでした' }); return fail(p, '相手の出すものが足りなくなりました'); }
        if (B.c.money < t.want.money || !has(B, t.want.items)) { qTradeEnd.run('failed', now, t.id); send(A, { t: 'tradeend', id: t.id, ok: false, text: '相手の出すものが足りなかったので取引できませんでした' }); return fail(p, '出すものが足りません'); }
        const wA = D.weightOf(A.inv) - D.weightOf(t.give.items) + D.weightOf(t.want.items), wB = D.weightOf(B.inv) - D.weightOf(t.want.items) + D.weightOf(t.give.items);
        if (wA > capOf(A, now) + 1e-9 || wB > capOf(B, now) + 1e-9) { qTradeEnd.run('failed', now, t.id); send(A, { t: 'tradeend', id: t.id, ok: false, text: '重すぎて持てないので取引できませんでした' }); return fail(p, '重すぎて持てないので取引できません'); }
        tx(() => {
          if (qTradeEnd.run('done', now, t.id).changes !== 1) throw new Error('gone'); // 1 回だけ
          if (t.give.money) { money(A, -t.give.money, 'trade', ['char', B.c.id], t.id, null, null, now); B.c.money += t.give.money; }
          if (t.want.money) { money(B, -t.want.money, 'trade', ['char', A.c.id], t.id, null, null, now); A.c.money += t.want.money; }
          take(A, t.give.items); for (const [k, n] of Object.entries(t.give.items)) give(B, k, n);
          take(B, t.want.items); for (const [k, n] of Object.entries(t.want.items)) give(A, k, n);
          if (t.give.plot) { const [px, pz] = t.give.plot; if (qPlotCount.get(B.c.id).n >= E.plotMax) throw new Error('plotmax'); if (qPlotMove.run(B.c.id, B.uid, px, pz, A.c.id).changes !== 1) throw new Error('gone'); }
          qLog.run(A.c.id, 'trade', String(t.id), now);
        });
        if (t.give.plot) { const [px, pz] = t.give.plot; plots.set(pkey(px, pz), { px, pz, char: B.c.id, name: B.c.name }); for (const q of players.values()) send(q, { t: 'plot', px, pz, name: B.c.name, mine: q === B ? 1 : 0 }); }
        for (const q of [A, B]) { send(q, meMsg(q, now)); send(q, econMsg(q)); send(q, { t: 'tradeend', id: t.id, ok: true, text: `${(q === A ? B : A).c.name} との取引が成立しました` }); }
        return;
      }
    } catch (e) {
      if (['lack', 'gone', 'bank', 'plotmax'].includes(e.message)) { p.inv = loadInv(p.c.id); p.c.money = db.prepare('SELECT money FROM civ_chars WHERE id = ?').get(p.c.id).money; send(p, meMsg(p, now)); send(p, econMsg(p)); return fail(p, e.message === 'plotmax' ? `相手の土地が ${E.plotMax} 区画をこえます` : 'できませんでした'); }
      throw e;
    }
  }
  setInterval(() => { const now = Date.now(); for (const t of trades.values()) if (now - t.at > E.tradeTtl || !players.has(t.from.sid) || !players.has(t.to.sid)) { trades.delete(t.id); qTradeEnd.run('expired', now, t.id); send(t.from, { t: 'tradeend', id: t.id, ok: false, text: '取引の期限が切れました' }); send(t.to, { t: 'tradeend', id: t.id, ok: false, text: '取引の期限が切れました' }); } }, 5000).unref();
  // ---------- M5: NPC の暮らし・雇用・給料・消費 ----------
  // NPC は集落に住み、夜は寝て、昼は働き (採る)、おなかがすくと木の実を食べる (なければ市場で買うか自分で採る)。
  // 見た目と位置の配り方はプレイヤーと同じ (見分けられない)。お金は蔵から渡し、動きはすべて帳簿に残す
  const N = D.NPC;
  const qNpcAll = db.prepare('SELECT * FROM civ_npcs WHERE alive = 1');
  const qNpcIns = db.prepare('INSERT INTO civ_npcs (name, sex, look, born_game, money, satiety, health, x, z, yaw, home_x, home_z, job, ask, inv, created_at) VALUES (?, ?, ?, ?, 0, 80, 100, ?, ?, 0, ?, ?, ?, ?, ?, ?)');
  const qNpcSave = db.prepare('UPDATE civ_npcs SET x = ?, z = ?, yaw = ?, satiety = ?, health = ?, inv = ? WHERE id = ?');
  const qNpcMoney = db.prepare('UPDATE civ_npcs SET money = money + ? WHERE id = ? AND money + ? >= 0');
  const qNpcHire = db.prepare('UPDATE civ_npcs SET employer_char = ?, work = ?, wage = ?, paid_day = ?, contract_id = ? WHERE id = ? AND employer_char IS NULL');
  const qNpcFree = db.prepare('UPDATE civ_npcs SET employer_char = NULL, work = NULL, wage = NULL, contract_id = NULL WHERE id = ?');
  const qNpcPaid = db.prepare('UPDATE civ_npcs SET paid_day = ? WHERE id = ?');
  const qConIns = db.prepare('INSERT INTO civ_contracts (npc_id, char_id, job, wage, started_at) VALUES (?, ?, ?, ?, ?)');
  const qConEnd = db.prepare('UPDATE civ_contracts SET ended_at = ?, reason = ? WHERE id = ? AND ended_at IS NULL');
  const qConAdd = db.prepare('UPDATE civ_contracts SET delivered = delivered + ?, paid = paid + ? WHERE id = ?');
  const qCharMoney = db.prepare('SELECT money FROM civ_chars WHERE id = ? AND alive = 1');
  const qCharRow = db.prepare('SELECT id, born_game, name FROM civ_chars WHERE id = ? AND alive = 1');
  const qNpcSold = db.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM civ_ledger WHERE kind = 'sell' AND to_kind = 'npc' AND to_id = ? AND at >= ?");
  const qBerryList = db.prepare("SELECT * FROM civ_listings WHERE state = 'open' AND item = 'berry' AND price <= ? ORDER BY price, id LIMIT 1");
  // お金を動かす (どちらも 'bank' | 'char' | 'npc')。足りなければ例外。オンラインのプレイヤーと NPC のメモリも合わせる
  function xfer(fk, fid, tk, tid, amount, kind, now, item, count, ref) {
    const sub = (k, id, d) => { const ok = k === 'bank' ? qBankAdd.run(d, d).changes : k === 'char' ? qMoneyAdd.run(d, id, d).changes : k === 'npc' ? qNpcMoney.run(d, id, d).changes : S.kinds[k] ? S.kinds[k](d, id) : 0; if (ok !== 1) throw new Error('lack');
      if (k === 'char') for (const q of players.values()) if (q.c.id === id) q.c.money += d; if (k === 'npc') { const n = npcs.get(id); if (n) n.money += d; } };
    sub(fk, fid, -amount); sub(tk, tid, amount); qLedger.run(now, kind, fk, fid ?? 0, tk, tid ?? 0, amount, item ?? null, count ?? null, ref ?? null);
  }
  const npcs = new Map(); // id → NPC (メモリ)
  const npcBySid = new Map();
  const H8 = (i, k) => W.hash(i, k, 777);
  // はじめて動かすときに住人を作る (家はたき火のまわり)
  if (!db.prepare('SELECT COUNT(*) AS n FROM civ_npcs').get().n) {
    const now = Date.now(), jobs = Object.keys(N.jobs);
    tx(() => { for (let i = 0; i < N.count; i++) {
      const sex = H8(i, 1) < 0.5 ? 'm' : 'f', look = { skin: (H8(i, 2) * 6) | 0, hair: (H8(i, 3) * 5) | 0, hairColor: (H8(i, 4) * 5) | 0, cloth: (H8(i, 5) * 4) | 0 };
      const age = 14 + H8(i, 6) * 36, a = i / N.count * Math.PI * 2 + 0.3, r = 6.5 + H8(i, 7) * 6, hx = W.SPAWN.x + Math.cos(a) * r, hz = W.SPAWN.z + Math.sin(a) * r;
      const id = Number(qNpcIns.run(N.names[i % N.names.length], sex, JSON.stringify(look), Math.round(W.gameNow(now) - age * W.YEAR), hx, hz, hx, hz, jobs[i % jobs.length], 3 + ((H8(i, 8) * 5) | 0), '{}', now).lastInsertRowid);
      if (qBank.get().money >= N.startMoney) xfer('bank', 0, 'npc', id, N.startMoney, 'npcgift', now);
    } });
  }
  function addNpc(r) {
    let inv = {}; try { inv = JSON.parse(r.inv) || {}; } catch {}
    const n = { ...r, inv, sid: crypto.randomBytes(6).toString('base64url'), y: W.heightAt(r.x, r.z), anim: 0, goal: null, tgt: null, actAt: 0, stuck: 0, lastP: null, wanderAt: 0, dirty: false, lastAt: Date.now() };
    npcs.set(n.id, n); npcBySid.set(n.sid, n); return n;
  }
  for (const r of qNpcAll.all()) addNpc(r);
  // 新しい NPC (生まれた子ども・移り住んできた人)。お金は蔵から
  function newNpc(o) {
    const now = o.now || Date.now(), look = { skin: (Math.random() * 6) | 0, hair: (Math.random() * 5) | 0, hairColor: (Math.random() * 5) | 0, cloth: (Math.random() * 4) | 0 }, jobs = Object.keys(N.jobs);
    const home = o.home || { x: W.SPAWN.x + (Math.random() - 0.5) * 20, z: W.SPAWN.z + (Math.random() - 0.5) * 20 };
    const id = Number(qNpcIns.run(o.name, o.sex, JSON.stringify(look), Math.round(W.gameNow(now) - o.age * W.YEAR), o.x, o.z, home.x, home.z, jobs[(Math.random() * jobs.length) | 0], 3 + ((Math.random() * 5) | 0), '{}', now).lastInsertRowid);
    if (o.money && qBank.get().money >= o.money) tx(() => xfer('bank', 0, 'npc', id, o.money, 'npcgift', now));
    const n = addNpc(db.prepare('SELECT * FROM civ_npcs WHERE id = ?').get(id)); n.child = !!o.child;
    all({ t: 'join', p: npcPub(n) }); if (o.newcomer) all({ t: 'news', text: `🧳 ${n.name} が集落に移り住んできた` }); return n;
  }
  const qNpcDead = db.prepare('UPDATE civ_npcs SET alive = 0, employer_char = NULL, satiety = ?, health = 0 WHERE id = ?');
  function npcDie(n, cause, killer, now) {
    if (!npcs.has(n.id)) return;
    if (n.employer_char) endContract(n, now, 'gone');
    tx(() => { if (n.money > 0) xfer('npc', n.id, 'bank', 0, n.money, 'inherit', now); qNpcDead.run(n.satiety, n.id); });
    npcs.delete(n.id); npcBySid.delete(n.sid);
    all({ t: 'death', sid: n.sid, name: n.name, text: `🕯️ ${n.name} が ${Math.floor(W.ageOf(n.born_game, now))} 歳で亡くなった (${S.CAUSE?.[cause] || cause})` });
    S.onNpcDeath?.(n, now);
  }
  const npcPub = (n) => ({ sid: n.sid, name: n.name, sex: n.sex, look: parseLook(n.look), bornGame: n.born_game });
  const npcCarry = (n) => { const want = n.employer_char ? D.NODES[n.work]?.give : null; return Object.entries(n.inv).reduce((a, [k, v]) => a + (want ? (k === want ? v : 0) : k === 'berry' ? Math.max(0, v - N.keepBerry) : v), 0); }; // 雇われているときは仕事の物だけ数える
  function walkTo(n, x, z, dt, stop = 0.8) {
    const dx = x - n.x, dz = z - n.z, d = Math.hypot(dx, dz); if (d <= stop) { n.anim = 0; return true; }
    const st = Math.min(d - stop + 0.01, N.walk * dt), p = W.collide(world, { x: n.x + dx / d * st, z: n.z + dz / d * st });
    if (Math.hypot(p.x - n.x, p.z - n.z) < st * 0.3) { if (++n.stuck > 4) { const s = H8(n.id, Date.now() & 1023) < 0.5 ? 1 : -1; const q = W.collide(world, { x: n.x + dz / d * s * st * 2, z: n.z - dx / d * s * st * 2 }); p.x = q.x; p.z = q.z; } } else n.stuck = 0; // つまったら横へ
    n.x = p.x; n.z = p.z; n.y = W.heightAt(n.x, n.z); n.yaw = Math.atan2(-dx, -dz); n.anim = n.y < -0.15 ? 3 : 1; n.dirty = true; return false;
  }
  function nearestNode(n, type, maxD = 140) { let best = null, bd = Infinity; for (const nd of world.nodes.values()) { if (nd.type !== type) continue; const d = Math.hypot(nd.x - n.x, nd.z - n.z); if (d < bd && d < maxD && nodeLeft(nd, Date.now()) > 0) { bd = d; best = nd; } } return best; }
  function npcTake(n, nd, now) { // 採る (プレイヤーと同じ場所の量をへらす)
    const def = D.NODES[nd.type], left = nodeLeft(nd, now); if (left <= 0 || def.need) return false;
    const st = nodeState.get(nd.id) || { taken: 0, since: now }; if (!st.taken) st.since = now; st.taken += 1; nodeState.set(nd.id, st); qNode.run(nd.id, st.taken, st.since);
    n.inv[def.give] = (n.inv[def.give] || 0) + 1; n.dirty = true; all({ t: 'node', id: nd.id, left: left - 1, by: n.sid }); return true;
  }
  function deliver(n, now) { // 雇い主に届ける (持てる重さまで)。雇い主がオフラインでも持ち物に入る
    const c = qCharRow.get(n.employer_char); if (!c) return endContract(n, now, 'gone');
    const p = [...players.values()].find((q) => q.c.id === c.id), inv = p ? p.inv : loadInv(c.id), cap = D.capacity(W.ageOf(c.born_game, now));
    let w = D.weightOf(inv), moved = 0; const got = {};
    const want = D.NODES[n.work]?.give;
    tx(() => { for (const [k, v] of Object.entries(n.inv)) { if (k === want) { let m = 0; while (m < v && w + D.ITEMS[k].w <= cap + 1e-9) { m++; w += D.ITEMS[k].w; } if (m) { qAddItem.run(c.id, k, m); if (p) p.inv[k] = (p.inv[k] || 0) + m; n.inv[k] -= m; if (!n.inv[k]) delete n.inv[k]; got[k] = m; moved += m; } } } if (moved) qConAdd.run(moved, 0, n.contract_id); });
    if (moved && p) { send(p, meMsg(p, now)); send(p, { t: 'note', text: `${n.name} が ${Object.entries(got).map(([k, m]) => `${D.ITEMS[k].name}×${m}`).join('・')} を届けた` }); }
    n.dirty = true; return moved;
  }
  function endContract(n, now, reason) {
    const cid = n.employer_char, con = n.contract_id; qConEnd.run(now, reason, con); qNpcFree.run(n.id); n.employer_char = null; n.work = null; n.wage = null; n.contract_id = null;
    const p = [...players.values()].find((q) => q.c.id === cid); if (p) { send(p, { t: 'note', text: `${n.name} との雇用が終わりました (${{ unpaid: '給料が払えなかった', fired: 'やめてもらった', gone: '雇い主がいない' }[reason] || reason})` }); send(p, staffMsg(p)); }
  }
  function payWages(now) { // ゲームの 1 日ごとに、雇い主から NPC へ日給
    const day = Math.floor(W.gameNow(now) / W.DAY);
    for (const n of npcs.values()) {
      if (!n.employer_char || n.paid_day >= day) continue;
      try { tx(() => { xfer('char', n.employer_char, 'npc', n.id, n.wage, 'wage', now, null, null, String(n.contract_id)); qConAdd.run(0, n.wage, n.contract_id); qNpcPaid.run(day, n.id); }); n.paid_day = day;
        const p = [...players.values()].find((q) => q.c.id === n.employer_char); if (p) { send(p, econMsg(p)); send(p, { t: 'note', text: `${n.name} に日給 ${n.wage} ${E.unit}を払いました` }); } }
      catch (e) { if (e.message !== 'lack') throw e; endContract(n, now, 'unpaid'); }
    }
  }
  function npcStep(n, now, dt) {
    const ck = W.clock(now), h = ck.hour, gh = (now - n.lastAt) / D.GAME_H; n.lastAt = now;
    n.satiety = Math.max(0, n.satiety - gh * (100 / 48)); if (n.satiety <= 0) n.health = Math.max(0, n.health - gh * 2); else if (n.satiety > 50) n.health = Math.min(100, n.health + gh * 3);
    if (n.health <= 0) return npcDie(n, 'starvation', null, now);
    if (S.npcOverride(n, now, dt)) return;
    while (n.satiety < 80 && (n.inv.berry || 0) > 0) { n.inv.berry--; if (!n.inv.berry) delete n.inv.berry; n.satiety = Math.min(100, n.satiety + D.ITEMS.berry.food); n.dirty = true; } // 食べる
    const job = n.employer_char ? n.work : n.job;
    let goal = h >= 21 || h < 6 ? 'sleep' : n.satiety < N.eatBelow ? 'food' : h >= 8 && h < 17 ? 'work' : 'social';
    if (goal === 'work' && npcCarry(n) >= N.carry) goal = n.employer_char ? 'deliver' : 'sell';
    if (goal !== n.goal) { n.goal = goal; n.tgt = null; }
    if (goal === 'sleep') { if (walkTo(n, n.home_x, n.home_z, dt, 0.3)) n.anim = 4; return; }
    if (goal === 'social') { if (!n.tgt || now > n.wanderAt) { const a = H8(n.id, now / 20000 | 0) * 6.283, r = 3 + H8(n.id + 50, now / 20000 | 0) * 4; n.tgt = { x: W.SPAWN.x + Math.cos(a) * r, z: W.SPAWN.z + Math.sin(a) * r }; n.wanderAt = now + 20000; } walkTo(n, n.tgt.x, n.tgt.z, dt, 0.5); return; }
    if (goal === 'deliver') { deliver(n, now); if (npcCarry(n) >= N.carry) walkTo(n, W.SPAWN.x + 3, W.SPAWN.z + 3, dt, 2); return; } // 届けられなければ集落で待つ
    if (goal === 'sell') { // 自分で働いている人は蔵に売る
      if (!walkTo(n, W.SPAWN.x + 2, W.SPAWN.z - 3, dt, 3)) return;
      const sold = qNpcSold.get(n.id, jstDayStart(now)).s;
      for (const [k, v] of Object.entries(n.inv)) { const keep = k === 'berry' ? N.keepBerry : 0, m = Math.max(0, v - keep), price = E.sell[k] || 0; if (!m || !price) continue;
        const can = Math.min(m, Math.floor((N.sellDaily - sold) / price)); if (can <= 0 || qBank.get().money < can * price) { n.inv[k] = keep + 0; if (!n.inv[k]) delete n.inv[k]; continue; } // 売れない分は手放す
        tx(() => xfer('bank', 0, 'npc', n.id, can * price, 'sell', now, k, can)); n.inv[k] -= can; if (!n.inv[k]) delete n.inv[k]; }
      n.dirty = true; return;
    }
    if (goal === 'food') { // 市場で安い木の実を買う → なければ自分で採る
      const l = n.money >= 1 ? qBerryList.get(N.buyMaxPrice) : null;
      if (l && l.price <= n.money) { if (!walkTo(n, W.SPAWN.x - 2, W.SPAWN.z + 3, dt, 3)) return; const m = Math.min(3, l.count, Math.floor(n.money / l.price));
        try { tx(() => { if (qListTake.run(m, m, m, now, l.id, m).changes !== 1) throw new Error('gone'); xfer('npc', n.id, 'char', l.seller_char, l.price * m, 'market', now, 'berry', m, l.id); S.taxSale('char', l.seller_char, l.price * m, now); }); n.inv.berry = (n.inv.berry || 0) + m; n.dirty = true;
          const sp = [...players.values()].find((q) => q.c.id === l.seller_char); if (sp) { send(sp, econMsg(sp)); send(sp, { t: 'note', text: `市場で 木の実×${m} が売れた (+${l.price * m} ${E.unit})` }); } } catch (e) { if (!['gone', 'lack'].includes(e.message)) throw e; }
        return; }
    }
    const type = goal === 'food' ? 'bush' : job; // 働く (採る)
    if (!n.tgt || nodeLeft(n.tgt, now) <= 0) { n.tgt = nearestNode(n, type); if (!n.tgt) { walkTo(n, n.home_x, n.home_z, dt, 0.5); return; } }
    if (walkTo(n, n.tgt.x, n.tgt.z, dt, D.REACH - 0.6 + (n.tgt.r || 0)) && now - n.actAt > N.actMs) { n.actAt = now; n.anim = 5; npcTake(n, n.tgt, now); }
  }
  let npcSaveAt = Date.now(), lastNpcAt = Date.now();
  setInterval(() => {
    const now = Date.now(), dt = Math.min(1, (now - lastNpcAt) / 1000); lastNpcAt = now;
    for (const n of npcs.values()) { try { npcStep(n, now, dt); } catch (e) { console.error('[civ npc]', e); } }
    if (now - npcSaveAt > 30000) { npcSaveAt = now; payWages(now); for (const n of npcs.values()) if (n.dirty) { n.dirty = false; qNpcSave.run(+n.x.toFixed(2), +n.z.toFixed(2), +n.yaw.toFixed(3), n.satiety, n.health, JSON.stringify(n.inv), n.id); } }
  }, 200).unref();
  const npcRows = () => [...npcs.values()].map((n) => [n.sid, +n.x.toFixed(2), +n.y.toFixed(2), +n.z.toFixed(2), +n.yaw.toFixed(3), n.anim === 5 ? 0 : n.anim]);
  function staffMsg(p) { return { t: 'staff', list: [...npcs.values()].filter((n) => n.employer_char === p.c.id).map((n) => ({ id: n.id, sid: n.sid, name: n.name, job: n.work, wage: n.wage, carry: npcCarry(n), goal: n.goal })) }; }
  function handle5(p, m, now) {
    if (m.t === 'staff') return send(p, staffMsg(p));
    const n = m.sid ? npcBySid.get(String(m.sid)) : npcs.get(Number(m.id));
    if (m.t === 'talk') {
      const q = players.get(String(m.sid));
      if (q && q !== p) return send(p, { t: 'talk', sid: q.sid, name: q.c.name, age: Math.floor(W.ageOf(q.c.born_game, now)), text: 'いそがしそうにしている', canHire: false });
      if (!n) return fail(p, 'だれもいません');
      const mine = n.employer_char === p.c.id, other = n.employer_char && !mine;
      const what = n.goal === 'sleep' ? 'ねている' : n.goal === 'work' ? `${N.jobs[n.employer_char ? n.work : n.job]}をしている` : n.goal === 'food' ? '食べ物をさがしている' : n.goal === 'sell' ? '蔵に売りに行くところ' : n.goal === 'deliver' ? '荷物を届けたい' : '集落でくつろいでいる';
      return send(p, { t: 'talk', sid: n.sid, name: n.name, age: Math.floor(W.ageOf(n.born_game, now)), text: other ? `${qCharRow.get(n.employer_char)?.name || 'だれか'}のところで働いている` : mine ? `あなたのところで${N.jobs[n.work]}をしている (日給 ${n.wage} ${E.unit})` : what, canHire: !n.employer_char && W.ageOf(n.born_game, now) >= 12, ask: n.ask, mine, id: mine ? n.id : undefined, jobs: N.jobs });
    }
    if (m.t === 'hire') {
      if (!n) return fail(p, '雇えませんでした (返事がありません)');
      if (n.employer_char) return fail(p, 'もうほかで働いています');
      if (Math.hypot(n.x - p.x, n.z - p.z) > N.hireReach) return fail(p, 'もっと近づいて話してください');
      if (!Object.hasOwn(N.jobs, m.job)) return fail(p, '仕事をえらんでください');
      const wage = Number(m.wage); if (!Number.isInteger(wage) || wage < 1 || wage > N.wageMax) return fail(p, '日給を正しく入れてください');
      if (wage < n.ask) return send(p, { t: 'note', text: `${n.name}「${n.ask} ${E.unit}より安いなら、ことわるよ」` });
      if ([...npcs.values()].filter((x) => x.employer_char === p.c.id).length >= N.maxStaff) return fail(p, `雇えるのは ${N.maxStaff} 人までです`);
      if (p.c.money < wage) return fail(p, `1 日分の日給 (${wage} ${E.unit}) を持っていません`);
      const day = Math.floor(W.gameNow(now) / W.DAY);
      tx(() => { const cid = Number(qConIns.run(n.id, p.c.id, m.job, wage, now).lastInsertRowid); if (qNpcHire.run(p.c.id, m.job, wage, day, cid, n.id).changes !== 1) throw new Error('gone'); Object.assign(n, { employer_char: p.c.id, work: m.job, wage, paid_day: day, contract_id: cid }); qLog.run(p.c.id, 'hire', `${n.id}:${m.job}:${wage}`, now); });
      n.goal = null; send(p, { t: 'note', text: `${n.name}「よろしく。${N.jobs[m.job]}をするよ」(日給 ${wage} ${E.unit}・ゲームの 1 日ごとに払う)` }); return send(p, staffMsg(p));
    }
    if (m.t === 'fire') { if (!n || n.employer_char !== p.c.id) return fail(p, 'あなたの雇っている人ではありません'); deliver(n, now); endContract(n, now, 'fired'); return send(p, staffMsg(p)); }
  }
  // ---------- 社会 (会社・研究・死と相続・家族・国・犯罪): civ-society.js ----------
  Object.assign(S, { db, tx, W, D, players, npcs, npcBySid, builds, world, send, all, fail, give, take, has, loadInv, meMsg, econMsg, xfer, qLog, qAddItem, syncVitals, capOf, plotList, reloadPlots, walkTo, newNpc, npcDie,
    nearMarket, bankMoney: () => qBank.get().money });
  require('./civ-society')(S);
  ctx.civUpgrade = (req, socket, head, user) => {
    if (!isTester(user)) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); return socket.destroy(); }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req, user));
  };
  app.get('/api/civ/status', (req, res) => res.json({ players: players.size, max: MAX, now: Date.now() }));
  ctx.civDebug = { players, world, builds, nodeState };
};
