// 毎日難問「数理チャレンジ」(public/games/mc/)
//   ・毎日 0 時 (日本時間) に 数学 2 問・英語 2 問 (問題は mc-problems.js。サーバーだけが持つ・答えはブラウザに送らない)
//   ・その日の問題を解くとレーティングが上がる (問題ごとの難易度レートとのイロレーティング)。間違えると増え方が減り、3 回間違えるかあきらめると少し下がる
//   ・前の日の問題は練習 (レートは変わらない)。解くかあきらめると解説が見られる
//   ・いまはテスターだけ (環境変数 MC_TESTERS・未設定なら RCN413・`*` で全員)
const { MATH, ENGLISH, MATH_IA, SCIENCE } = require('./mc-problems');

const MIGRATION = `
CREATE TABLE IF NOT EXISTS mc_players (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL DEFAULT 1200, peak INTEGER NOT NULL DEFAULT 1200, rated INTEGER NOT NULL DEFAULT 0,
  solved INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0, streak INTEGER NOT NULL DEFAULT 0, best_streak INTEGER NOT NULL DEFAULT 0,
  last_day TEXT, updated_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS mc_attempts (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, pid TEXT NOT NULL, day TEXT NOT NULL,
  wrong INTEGER NOT NULL DEFAULT 0, solved INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0, rated INTEGER NOT NULL DEFAULT 0,
  delta INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, day, pid)
);
CREATE INDEX IF NOT EXISTS mc_attempts_day ON mc_attempts (day, pid);`;

const EPOCH = '2026-12-09';
const MAX_WRONG = 3, START = 1200;
const dayOf = (now = Date.now()) => new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
const dayIndex = (day) => Math.round((Date.parse(day + 'T00:00:00Z') - Date.parse(EPOCH + 'T00:00:00Z')) / 86400e3);
const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
// 問題の並び: やさしい半分と難しい半分から 1 問ずつ (決まった並べかえで毎日ちがう組み合わせ)
function halves(list) {
  const s = list.slice().sort((a, b) => a.d - b.d), h = Math.ceil(s.length / 2);
  const mix = (arr, k) => arr.map((_, i) => arr[(i * k) % arr.length]);
  return [mix(s.slice(0, h), 5), mix(s.slice(h), 8)]; // 掛ける数は 21 と互いに素 (全部の問題が順に出る)
}
const [M1, M2] = halves(MATH), [E1, E2] = halves(ENGLISH);
// 2026-12-10 から: 数学 I・A 2 問 + 理科 2 問 (物理基礎・化学基礎・生物基礎のうち 2 科目を日替わり)
const SWITCH = '2026-12-10';
function halves2(list, k1, k2) {
  const s = list.slice().sort((a, b) => a.d - b.d), h = Math.ceil(s.length / 2);
  const mix = (arr, k) => arr.map((_, i) => arr[(i * k) % arr.length]);
  return [mix(s.slice(0, h), k1), mix(s.slice(h), k2)];
}
const [IA1, IA2] = halves2(MATH_IA, 4, 7); // 15 と互いに素
const SCI = { phys: [], chem: [], bio: [] };
for (const p of SCIENCE) SCI[p.s].push(p);
for (const k of Object.keys(SCI)) { const s = SCI[k].slice().sort((a, b) => a.d - b.d); SCI[k] = s.map((_, i) => s[(i * 5) % s.length]); } // 12 と互いに素
const SCI_PAIRS = [['phys', 'chem'], ['chem', 'bio'], ['bio', 'phys']];
const BY_ID = new Map([...MATH.map((p) => [p.id, { ...p, subj: 'math' }]), ...ENGLISH.map((p) => [p.id, { ...p, subj: 'english' }]),
  ...MATH_IA.map((p) => [p.id, { ...p, subj: 'math' }]), ...SCIENCE.map((p) => [p.id, { ...p, subj: p.s }])]);
const at = (arr, k) => arr[((k % arr.length) + arr.length) % arr.length];
function setFor(day) {
  const i = dayIndex(day); if (i < 0) return [];
  if (day < SWITCH) return [at(M1, i), at(M2, i), at(E1, i), at(E2, i)].map((p) => p.id);
  const j = dayIndex(day) - dayIndex(SWITCH);
  // 科目の組は 3 日で一巡。それぞれの科目は 3 日に 2 回出るので、出た回数で順に進める
  const [s1, s2] = SCI_PAIRS[j % 3];
  const cnt = (s) => Math.floor(j / 3) * 2 + SCI_PAIRS.slice(0, j % 3).filter((p) => p.includes(s)).length;
  return [at(IA1, j), at(IA2, j), at(SCI[s1], cnt(s1)), at(SCI[s2], cnt(s2))].map((p) => p.id);
}
// 答えの書き方をそろえる (全角の数字・マイナス・カンマ・空白)
const normInt = (s) => String(s || '').replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[−ー－‐]/g, '-').replace(/[,，\s]/g, '');
const expected = (r, d) => 1 / (1 + Math.pow(10, (d - r) / 400));

module.exports = function install(app, ctx) {
  const { db, requireAuth } = ctx;
  db.migrate('2026-12-09-mc', MIGRATION);
  const TESTERS = new Set(String(process.env.MC_TESTERS ?? 'RCN413').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
  const isTester = (u) => !!u && (TESTERS.has('*') || TESTERS.has(String(u.username).toLowerCase()));
  app.get('/api/mc-access', (req, res) => res.json({ ok: isTester(req.user) }));
  app.use('/api/mc', (req, res, next) => (isTester(req.user) ? next() : res.status(req.user ? 403 : 401).json({ error: '数理チャレンジはまだテスト中です' })));

  const qIns = db.prepare('INSERT OR IGNORE INTO mc_players (user_id, updated_at) VALUES (?, ?)');
  const qMe = db.prepare('SELECT * FROM mc_players WHERE user_id = ?');
  const qAtt = db.prepare('SELECT * FROM mc_attempts WHERE user_id = ? AND day = ? AND pid = ?');
  const qAttDay = db.prepare('SELECT * FROM mc_attempts WHERE user_id = ? AND day = ?');
  const qAttIns = db.prepare('INSERT OR IGNORE INTO mc_attempts (user_id, pid, day, rated, at) VALUES (?, ?, ?, ?, ?)');
  const qStats = db.prepare('SELECT COUNT(*) AS tried, SUM(solved) AS solved FROM mc_attempts WHERE day = ? AND pid = ? AND rated = 1');
  const me = (uid) => { qIns.run(uid, Date.now()); return qMe.get(uid); };
  const meOut = (r) => ({ rating: r.rating, peak: r.peak, solved: r.solved, failed: r.failed, streak: r.streak, bestStreak: r.best_streak, rated: r.rated, title: titleOf(r.rating) });

  function problemOut(pid, day, a, today) {
    const p = BY_ID.get(pid), done = a && (a.solved || a.failed), st = qStats.get(day, pid);
    const o = { pid, subj: p.subj, d: p.d, text: p.t, choices: p.c || null, wrong: a ? a.wrong : 0, solved: !!(a && a.solved), failed: !!(a && a.failed), delta: a ? a.delta : 0,
      maxWrong: MAX_WRONG, rated: today, tried: st.tried || 0, solvers: st.solved || 0 };
    if (done || !today) { if (done) { o.answer = p.a; o.explain = p.e; } }
    return o;
  }
  function dayOut(uid, day) {
    const today = day === dayOf();
    const rows = new Map(qAttDay.all(uid, day).map((a) => [a.pid, a]));
    return { day, today, problems: setFor(day).map((pid) => problemOut(pid, day, rows.get(pid), today)) };
  }

  app.get('/api/mc/today', requireAuth, (req, res) => {
    const day = dayOf(), next = Date.parse(addDays(day, 1) + 'T00:00:00+09:00');
    res.json({ ...dayOut(req.user.id, day), me: meOut(me(req.user.id)), nextAt: next });
  });
  app.get('/api/mc/day/:day', requireAuth, (req, res) => {
    const day = String(req.params.day);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > dayOf() || dayIndex(day) < 0) return res.status(404).json({ error: 'その日の問題はありません' });
    res.json({ ...dayOut(req.user.id, day), me: meOut(me(req.user.id)) });
  });
  app.get('/api/mc/archive', requireAuth, (req, res) => {
    const today = dayOf(), out = [];
    for (let d = today, k = 0; dayIndex(d) >= 0 && k < 60; d = addDays(d, -1), k++) {
      const rows = qAttDay.all(req.user.id, d);
      out.push({ day: d, today: d === today, solved: rows.filter((r) => r.solved).length, done: rows.filter((r) => r.solved || r.failed).length, total: 4, delta: rows.reduce((s, r) => s + r.delta, 0) });
    }
    res.json({ days: out });
  });

  const lastAns = new Map();
  // 答える。その日の問題ならレーティングが動く
  app.post('/api/mc/answer', requireAuth, (req, res) => {
    const uid = req.user.id, now = Date.now();
    if (now - (lastAns.get(uid) || 0) < 1500) return res.status(429).json({ error: '少し待ってから答えてください' });
    lastAns.set(uid, now);
    const day = String(req.body?.day || dayOf()), pid = String(req.body?.pid || ''), giveup = !!req.body?.giveup;
    if (day > dayOf() || !setFor(day).includes(pid)) return res.status(400).json({ error: 'その問題はありません' });
    const p = BY_ID.get(pid), today = day === dayOf();
    let result = null;
    db.exec('BEGIN');
    try {
      const pl = me(uid);
      qAttIns.run(uid, pid, day, today ? 1 : 0, now);
      const a = qAtt.get(uid, day, pid);
      if (a.solved || a.failed) { db.exec('ROLLBACK'); return res.json({ already: true, problem: problemOut(pid, day, a, today), me: meOut(pl) }); }
      let correct = false;
      if (!giveup) {
        if (!p.c) { const v = normInt(req.body?.answer); if (!/^-?\d{1,12}$/.test(v)) { db.exec('ROLLBACK'); return res.status(400).json({ error: '整数で答えてください' }); } correct = Number(v) === p.a; }
        else { const v = Number(req.body?.answer); if (!Number.isInteger(v) || v < 0 || v >= p.c.length) { db.exec('ROLLBACK'); return res.status(400).json({ error: '選んでください' }); } correct = v === p.a; }
      }
      const wrong = a.wrong + (correct || giveup ? 0 : 1);
      const fail = !correct && (giveup || wrong >= MAX_WRONG);
      let delta = 0;
      if (a.rated && (correct || fail)) {
        const K = pl.rated < 10 ? 40 : 24, E = expected(pl.rating, p.d);
        delta = correct ? Math.max(1, Math.round(K * (1 - E) * [1, 0.75, 0.5][Math.min(2, a.wrong)])) : -Math.round(K * E * 0.5);
      }
      db.prepare('UPDATE mc_attempts SET wrong = ?, solved = ?, failed = ?, delta = ?, at = ? WHERE user_id = ? AND day = ? AND pid = ?').run(wrong, correct ? 1 : 0, fail ? 1 : 0, delta, now, uid, day, pid);
      if (correct || fail) {
        let streak = pl.streak, last = pl.last_day;
        if (correct && today && last !== day) { streak = last === addDays(day, -1) ? streak + 1 : 1; last = day; }
        const rating = pl.rating + delta;
        db.prepare(`UPDATE mc_players SET rating = ?, peak = MAX(peak, ?), rated = rated + ?, solved = solved + ?, failed = failed + ?, streak = ?, best_streak = MAX(best_streak, ?), last_day = ?, updated_at = ? WHERE user_id = ?`)
          .run(rating, rating, a.rated ? 1 : 0, correct ? 1 : 0, fail ? 1 : 0, streak, streak, last, now, uid);
      }
      db.exec('COMMIT');
      result = { correct, wrong, fail, delta, problem: problemOut(pid, day, qAtt.get(uid, day, pid), today), me: meOut(qMe.get(uid)) };
    } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
    res.json(result);
  });

  const qTop = db.prepare('SELECT m.*, u.username, u.display_name FROM mc_players m JOIN users u ON u.id = m.user_id WHERE m.rated > 0 ORDER BY m.rating DESC, m.solved DESC LIMIT 100');
  app.get('/api/mc/ranking', requireAuth, (req, res) => {
    const mine = me(req.user.id);
    const place = mine.rated ? db.prepare('SELECT COUNT(*) AS c FROM mc_players WHERE rated > 0 AND rating > ?').get(mine.rating).c + 1 : null;
    res.json({ me: { place, ...meOut(mine) }, ranking: qTop.all().map((r, i) => ({ place: i + 1, name: String(r.display_name || r.username).slice(0, 20), me: r.user_id === req.user.id, ...meOut(r) })) });
  });
};
// レーティングの称号 (色)
function titleOf(r) {
  if (r >= 2400) return { name: '伝説', color: '#ff3b5c' };
  if (r >= 2100) return { name: '達人', color: '#ff8a2b' };
  if (r >= 1800) return { name: '上級', color: '#ffd23c' };
  if (r >= 1500) return { name: '中級', color: '#3b9cff' };
  if (r >= 1300) return { name: '初段', color: '#2fd27a' };
  return { name: '入門', color: '#9aa6c4' };
}
module.exports.setFor = setFor; module.exports.dayOf = dayOf;
