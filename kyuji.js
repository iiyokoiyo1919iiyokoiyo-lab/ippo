// 球児ロード (public/games/kyuji/)。ゲームはブラウザだけで動く。サーバーは記録 (人生の回数・いちばんよかった順位) と IppO の中のランキングだけ
//   順位はブラウザが計算した値なので、ありえない値ははじく・1 人 15 秒に 1 回まで
const TITLES = new Set(['プロ野球のスター', 'ドラフト1位', '育成から這い上がる者', 'プロ野球選手', '甲子園優勝メンバー', '甲子園球児', '公立の星', '大学野球をやりきった', '強豪で戦いぬいた', 'チームのエース', 'チームの4番', 'たよれるレギュラー', '背番号をつかんだ', '最後まで白球を追った']);
const MIGRATION = `
CREATE TABLE IF NOT EXISTS ky_players (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  lives INTEGER NOT NULL DEFAULT 0, best_rank INTEGER, best_title TEXT, best_ovr INTEGER,
  pros INTEGER NOT NULL DEFAULT 0, koshiens INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS ky_players_best ON ky_players (best_rank);`;
module.exports = function kyuji(app, ctx) {
  const { db } = ctx;
  db.migrate('2026-12-10-kyuji', MIGRATION);
  app.get('/api/ky-access', (req, res) => res.json({ ok: !!req.user }));
  app.use('/api/ky', (req, res, next) => (req.user ? next() : res.status(401).json({ error: 'ログインしてください' })));
  const last = new Map();
  app.post('/api/ky/result', (req, res) => {
    const b = req.body || {}, uid = req.user.id, now = Date.now();
    const rank = Number(b.rank), ovr = Number(b.ovr);
    if (!Number.isInteger(rank) || rank < 1 || rank > 42001 || !Number.isInteger(ovr) || ovr < 0 || ovr > 99 || !TITLES.has(b.title)) return res.status(400).json({ error: '記録の形が正しくありません' });
    if (now - (last.get(uid) || 0) < 15000) return res.status(429).json({ error: '少し待ってください' });
    last.set(uid, now); if (last.size > 5000) last.clear();
    db.prepare('INSERT OR IGNORE INTO ky_players (user_id, updated_at) VALUES (?, ?)').run(uid, now);
    db.prepare(`UPDATE ky_players SET lives = lives + 1, pros = pros + ?, koshiens = koshiens + ?, updated_at = ?,
      best_title = CASE WHEN best_rank IS NULL OR ? < best_rank THEN ? ELSE best_title END,
      best_ovr = CASE WHEN best_rank IS NULL OR ? < best_rank THEN ? ELSE best_ovr END,
      best_rank = CASE WHEN best_rank IS NULL OR ? < best_rank THEN ? ELSE best_rank END WHERE user_id = ?`)
      .run(b.pro ? 1 : 0, b.koshien ? 1 : 0, now, rank, b.title, rank, ovr, rank, rank, uid);
    res.json({ ok: true });
  });
  app.get('/api/ky/ranking', (req, res) => {
    const rows = db.prepare(`SELECT p.*, u.username, u.display_name FROM ky_players p JOIN users u ON u.id = p.user_id WHERE p.best_rank IS NOT NULL ORDER BY p.best_rank ASC, p.updated_at ASC LIMIT 50`).all();
    res.json({ rows: rows.map((r, i) => ({ place: i + 1, name: String(r.display_name || r.username).slice(0, 20), best: r.best_rank, title: r.best_title, lives: r.lives, me: r.user_id === req.user.id })) });
  });
};
