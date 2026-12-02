// 神域ノ刻 (デジタルパチンコ・public/games/pachinko/)。ゲームはブラウザの中だけで動く (ゲーム内ポイントだけ・お金やコインとは関係なし)
// ここは 入れる人を決める・世界ランキング (記録はブラウザから送られた値の概算。値の範囲は確かめる)
// いまはテスターだけ (環境変数 PC_TESTERS・未設定なら RCN413・`*` で全員)
const MIGRATION = `
CREATE TABLE IF NOT EXISTS pc_scores (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  level INTEGER NOT NULL DEFAULT 1, total_out INTEGER NOT NULL DEFAULT 0, best_points INTEGER NOT NULL DEFAULT 0,
  best_rush INTEGER NOT NULL DEFAULT 0, max_chain INTEGER NOT NULL DEFAULT 0, spins INTEGER NOT NULL DEFAULT 0,
  hits INTEGER NOT NULL DEFAULT 0, rush_in INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0
);`;
const KEYS = { level: 'level', totalOut: 'total_out', bestPoints: 'best_points', bestRush: 'best_rush', maxChain: 'max_chain', spins: 'spins', hits: 'hits', rushIn: 'rush_in' };
module.exports = function (app, ctx) {
  const TESTERS = new Set(String(process.env.PC_TESTERS ?? 'RCN413').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
  const isTester = (u) => !!u && (TESTERS.has('*') || TESTERS.has(String(u.username).toLowerCase()));
  app.get('/api/pachinko-access', (req, res) => res.json({ ok: isTester(req.user) }));
  // 競馬の機種「神域ダービー」(public/games/keiba/) も同じくテスターだけ (環境変数 KB_TESTERS・未設定なら RCN413・`*` で全員)
  const KB = new Set(String(process.env.KB_TESTERS ?? 'RCN413').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
  app.get('/api/keiba-access', (req, res) => res.json({ ok: !!req.user && (KB.has('*') || KB.has(String(req.user.username).toLowerCase())) }));

  if (!ctx || !ctx.db) return;
  const db = ctx.db;
  db.migrate('2026-12-05-pc-scores', MIGRATION);
  const gate = (req, res, next) => (isTester(req.user) ? next() : res.status(req.user ? 403 : 401).json({ error: '神域ノ刻はまだテスト中です' }));
  const int = (v, max) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0; };
  const qUp = db.prepare(`INSERT INTO pc_scores (user_id, level, total_out, best_points, best_rush, max_chain, spins, hits, rush_in, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET level = MAX(level, excluded.level), total_out = MAX(total_out, excluded.total_out), best_points = MAX(best_points, excluded.best_points),
    best_rush = MAX(best_rush, excluded.best_rush), max_chain = MAX(max_chain, excluded.max_chain), spins = MAX(spins, excluded.spins), hits = MAX(hits, excluded.hits), rush_in = MAX(rush_in, excluded.rush_in), updated_at = excluded.updated_at`);
  const last = new Map();
  // 記録を送る (30 秒に 1 回まで)。概算なので、ありえない値は上限で切る
  app.post('/api/pachinko/score', gate, (req, res) => {
    const now = Date.now(), uid = req.user.id;
    if (now - (last.get(uid) || 0) < 30000) return res.json({ ok: true, skipped: true });
    last.set(uid, now);
    const b = req.body || {};
    const spins = int(b.spins, 5e6), hits = int(b.hits, Math.max(1, spins)), maxChain = int(b.maxChain, 2000);
    const cap = (hits + 10) * 2000 + spins * 10; // 1 回の当たりで出る玉の上限くらい
    qUp.run(uid, int(b.level, 999), int(b.totalOut, cap), int(b.bestPoints, cap + 1e6), int(b.bestRush, maxChain * 2000), maxChain, spins, hits, int(b.rushIn, hits), now);
    res.json({ ok: true });
  });
  app.get('/api/pachinko/ranking', gate, (req, res) => {
    const key = KEYS[req.query.key] || 'total_out';
    const rows = db.prepare(`SELECT s.*, u.username, u.display_name FROM pc_scores s JOIN users u ON u.id = s.user_id WHERE s.spins > 0 ORDER BY s.${key} DESC, s.updated_at ASC LIMIT 100`).all();
    const mine = db.prepare(`SELECT * FROM pc_scores WHERE user_id = ?`).get(req.user.id);
    const myPlace = mine ? db.prepare(`SELECT COUNT(*) AS c FROM pc_scores WHERE spins > 0 AND ${key} > ?`).get(mine[key]).c + 1 : null;
    const total = db.prepare('SELECT COUNT(*) AS c FROM pc_scores WHERE spins > 0').get().c;
    const out = (r) => ({ level: r.level, totalOut: r.total_out, bestPoints: r.best_points, bestRush: r.best_rush, maxChain: r.max_chain, spins: r.spins, hits: r.hits, rushIn: r.rush_in });
    res.json({ key, total, me: mine ? { place: myPlace, ...out(mine) } : null, ranking: rows.map((r, i) => ({ place: i + 1, name: String(r.display_name || r.username).slice(0, 20), me: r.user_id === req.user.id, ...out(r) })) });
  });
};
