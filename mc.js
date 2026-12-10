// 毎日難問「ISE&S」(public/games/mc/)
//   ・毎日 0 時 (日本時間)。2026-12-11 から教科ごとのコンテスト (数学・理科・英語 それぞれ 5 問: 簡単・簡単め・普通・難しい・難問 = 100〜500 点・持ち時間 60 分)
//     (12-10 は 数学 I・A 2 問・理科 2 問・英語 2 問の 1 つのコンテスト。問題は mc-problems.js。サーバーだけが持つ・答えはブラウザに送らない)
//   ・その日のコンテストに「参加」すると 90 分 (0 時まで) の持ち時間。問題ごとに難易度から決めた点数・順位表 (点 → 時間 + 間違い 5 分)
//   ・コンテスト中に解くとレーティングも動く (問題ごとの難易度レートとのイロレーティング)。間違えると増え方が減り、3 回間違えるかあきらめると少し下がる
//   ・時間が終わった問題・前の日の問題は練習 (レートは変わらない)。解くかあきらめると解説と、みんなが書いた解法が見られる (解いた人は解法を書ける)
//   ・2026-12-10 に一般公開 (ログインしている人ならだれでも)
const { MATH, ENGLISH, MATH_IA, SCIENCE } = require('./mc-problems');
const { DAILY } = require('./mc-daily'); // 日付ごとの問題 (その日はみんな同じ問題・くり返しなし)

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
const MIGRATION2 = `
CREATE TABLE IF NOT EXISTS mc_entries (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, day TEXT NOT NULL,
  joined_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, PRIMARY KEY (user_id, day)
);
CREATE INDEX IF NOT EXISTS mc_entries_day ON mc_entries (day);
CREATE TABLE IF NOT EXISTS mc_solutions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, pid TEXT NOT NULL,
  body TEXT NOT NULL, likes INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, UNIQUE (user_id, pid)
);
CREATE INDEX IF NOT EXISTS mc_solutions_pid ON mc_solutions (pid);
CREATE TABLE IF NOT EXISTS mc_solution_likes (
  solution_id INTEGER NOT NULL REFERENCES mc_solutions(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (solution_id, user_id)
);`;
const MIGRATION3 = `
CREATE TABLE IF NOT EXISTS mc_subj_entries (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, day TEXT NOT NULL, subj TEXT NOT NULL,
  joined_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, PRIMARY KEY (user_id, day, subj)
);
CREATE INDEX IF NOT EXISTS mc_subj_entries_day ON mc_subj_entries (day, subj);`;
const MIGRATION4 = `
CREATE TABLE IF NOT EXISTS mc_coin_log (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, day TEXT NOT NULL, kind TEXT NOT NULL,
  coins INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user_id, day, kind)
);`;
// 共通コイン (ぶんバト・ブリードモンスターズと同じコイン・ctx.cbCoins): コンテストの時間中に正解すると点数の半分・教科の全問正解でボーナス・その日の教科ごとの 1〜3 位に賞金
// (同じものは表 mc_coin_log の主キーで 1 回だけ。2026-12-10 から)
const COINS = { rate: 0.5, full: 300, rank: { 1: 1000, 2: 600, 3: 300 }, since: '2026-12-10' };
const MIGRATION5 = `ALTER TABLE mc_solutions ADD COLUMN sheet TEXT;`;
// 解法の手書きシート: { h: 高さ, s: [[色, 太さ, x0, y0, dx1, dy1, ...], ...] } (幅は 1000 の座標・2 点目からは前の点からの差)。画像ではなく線のデータで保存する
const SHEET = { W: 1000, Hmin: 600, Hmax: 4000, strokes: 3000, points: 60000, colors: 6, widths: 4 };
function cleanSheet(v) {
  if (v == null) return null;
  if (typeof v !== 'object' || !Array.isArray(v.s)) throw new Error('シートの形が正しくありません');
  const h = Number(v.h);
  if (!Number.isInteger(h) || h < SHEET.Hmin || h > SHEET.Hmax) throw new Error('シートの高さが正しくありません');
  if (v.s.length > SHEET.strokes) throw new Error(`線が多すぎます (${SHEET.strokes} 本まで)`);
  let pts = 0;
  const s = v.s.map((st) => {
    if (!Array.isArray(st) || st.length < 4 || st.length % 2) throw new Error('シートの線が正しくありません');
    const out = st.map(Number);
    if (!out.every(Number.isInteger)) throw new Error('シートの線が正しくありません');
    if (out[0] < 0 || out[0] >= SHEET.colors || out[1] < 0 || out[1] >= SHEET.widths) throw new Error('シートの色・太さが正しくありません');
    let x = 0, y = 0;
    for (let i = 2; i < out.length; i += 2) {
      x = i === 2 ? out[i] : x + out[i]; y = i === 2 ? out[i + 1] : y + out[i + 1];
      if (x < 0 || x > SHEET.W || y < 0 || y > h) throw new Error('シートの線がはみ出しています');
    }
    pts += (out.length - 2) / 2;
    return out;
  });
  if (pts > SHEET.points) throw new Error('線が多すぎます (シートを分けて書いてください)');
  return s.length ? JSON.stringify({ h, s }) : null;
}
const CONTEST_MS = 90 * 60e3, PENALTY_MS = 5 * 60e3;
// 点数: 難易度 1200 → 100 点・1600 → 300 点・2000 → 500 点 (50 点きざみ)
const ptsOf = (d) => Math.max(100, Math.round((d - 1000) / 100) * 50);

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
const [M1, M2] = halves(MATH), [E1, E2] = halves(ENGLISH); // 英語はそのまま続けて出す (42 問を 21 日で一巡)
// 2026-12-10 から: 数学 I・A 2 問 + 理科 2 問 (物理基礎・化学基礎・生物基礎のうち 2 科目を日替わり)
const SWITCH = '2026-12-10'; // この日から 数学 I・A 2 + 理科 2 + 英語 2 のコンテスト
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
// ===== 2026-12-11 から: 教科ごとのコンテスト (数学・理科・英語 それぞれ 5 段階 × 1 問) =====
const SWITCH2 = '2026-12-11';
const GROUPS = [{ key: 'math', name: '数学' }, { key: 'science', name: '理科' }, { key: 'english', name: '英語' }];
const GROUP_KEYS = GROUPS.map((g) => g.key);
const LEVELS = ['簡単', '簡単め', '普通', '難しい', '難問'], LEVEL_PTS = [100, 200, 300, 400, 500];
const SUBJ_MS = 60 * 60e3; // 教科ごとの持ち時間
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
// 難易度の順に 5 つに分け (簡単 → 難問)、それぞれを決まった並べかえで毎日 1 問ずつ出す
function tiersOf(list) {
  const s = list.slice().sort((a, b) => a.d - b.d || (a.id < b.id ? -1 : 1)), out = [];
  for (let k = 0; k < 5; k++) {
    const part = s.slice(Math.round((k * s.length) / 5), Math.round(((k + 1) * s.length) / 5));
    let st = Math.max(1, Math.round(part.length * 0.4)); while (gcd(st, part.length) !== 1) st++;
    out.push(part.map((_, i) => part[(i * st) % part.length]));
  }
  return out;
}
const POOL = { math: tiersOf(MATH_IA), science: tiersOf(SCIENCE), english: tiersOf(ENGLISH) };
const LEVEL_OF = new Map();
for (const g of GROUP_KEYS) POOL[g].forEach((t, lv) => t.forEach((p) => LEVEL_OF.set(p.id, lv)));
// 日付ごとの問題を足す (段階は並び順・難易度 d は書かなければ段階から)
const LEVEL_D = [1200, 1400, 1600, 1800, 2000];
for (const [day, S] of Object.entries(DAILY)) for (const g of GROUP_KEYS) (S[g] || []).forEach((p, lv) => {
  if (BY_ID.has(p.id)) throw new Error('mc-daily: id が重複 ' + p.id);
  BY_ID.set(p.id, { ...p, d: p.d || LEVEL_D[lv], subj: g === 'science' ? p.s : g, day });
  LEVEL_OF.set(p.id, lv);
});
const isSubj = (day) => day >= SWITCH2;
// その日の問題: mc-daily.js にあればそれ、なければ予備 (mc-problems.js の問題を段階ごとに順に)
const groupSet = (day, g) => (DAILY[day] && DAILY[day][g] && DAILY[day][g].length === 5 ? DAILY[day][g].map((p) => p.id) : POOL[g].map((t) => at(t, dayIndex(day) - dayIndex(SWITCH2)).id));
const groupOf = (pid) => { const s = BY_ID.get(pid).subj; return s === 'math' || s === 'english' ? s : 'science'; };
const ptsFor = (day, pid) => (isSubj(day) ? LEVEL_PTS[LEVEL_OF.get(pid)] : ptsOf(BY_ID.get(pid).d));
function setFor(day) {
  const i = dayIndex(day); if (i < 0) return [];
  if (isSubj(day)) return GROUP_KEYS.flatMap((g) => groupSet(day, g));
  if (day < SWITCH) return [at(M1, i), at(M2, i), at(E1, i), at(E2, i)].map((p) => p.id);
  const j = dayIndex(day) - dayIndex(SWITCH);
  // 科目の組は 3 日で一巡。それぞれの科目は 3 日に 2 回出るので、出た回数で順に進める
  const [s1, s2] = SCI_PAIRS[j % 3];
  const cnt = (s) => Math.floor(j / 3) * 2 + SCI_PAIRS.slice(0, j % 3).filter((p) => p.includes(s)).length;
  return [at(IA1, j), at(IA2, j), at(SCI[s1], cnt(s1)), at(SCI[s2], cnt(s2)), at(E1, i), at(E2, i)].map((p) => p.id);
}
// 答えの書き方をそろえる (全角の数字・マイナス・カンマ・空白)
const normInt = (s) => String(s || '').replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[−ー－‐]/g, '-').replace(/[,，\s]/g, '');
const expected = (r, d) => 1 / (1 + Math.pow(10, (d - r) / 400));

module.exports = function install(app, ctx) {
  const { db, requireAuth } = ctx;
  db.migrate('2026-12-09-mc', MIGRATION);
  db.migrate('2026-12-10-mc-contest', MIGRATION2);
  db.migrate('2026-12-11-mc-subject', MIGRATION3);
  db.migrate('2026-12-10-mc-coins', MIGRATION4);
  db.migrate('2026-12-10-mc-sheet', MIGRATION5);
  const qCoin = db.prepare('INSERT OR IGNORE INTO mc_coin_log (user_id, day, kind, coins, at) VALUES (?, ?, ?, ?, ?)');
  const grant = (uid, day, kind, n) => { // 1 回だけ。返り値はわたした枚数 (もうわたしていたら 0)
    if (!(n > 0) || !ctx.cbCoins || day < COINS.since) return 0;
    if (!qCoin.run(uid, day, kind, n, Date.now()).changes) return 0;
    ctx.cbCoins.add(uid, n); return n;
  };
  const coinsOn = (uid, day) => db.prepare('SELECT COALESCE(SUM(coins), 0) AS n FROM mc_coin_log WHERE user_id = ? AND day = ?').get(uid, day).n;
  // その日が終わったら、教科ごとの 1〜3 位に賞金 (起動時と 10 分ごと・前の 3 日ぶんを見る)
  function settle() {
    try {
      const today = dayOf();
      for (let k = 1; k <= 3; k++) {
        const day = addDays(today, -k);
        if (day < COINS.since || !isContest(day)) continue;
        for (const g of isSubj(day) ? ['math', 'science', 'english'] : [null]) {
          for (const r of standings(day, g).rows) if (r.score > 0 && COINS.rank[r.place]) {
            const n = grant(r.uid, day, 'rank:' + (g || 'all'), COINS.rank[r.place]);
            if (n) console.log(`[mc] ${day} ${g || 'all'} ${r.place} 位 user ${r.uid} に ${n} コイン`);
          }
        }
      }
    } catch (e) { console.error('[mc] 賞金の計算に失敗', e); }
  }
  setTimeout(settle, 5000); setInterval(settle, 10 * 60e3).unref?.();
  const isTester = (u) => !!u; // 2026-12-10 に一般公開 (前はテスターだけ・環境変数 MC_TESTERS)
  app.get('/api/mc-access', (req, res) => res.json({ ok: isTester(req.user) }));
  app.use('/api/mc', (req, res, next) => (isTester(req.user) ? next() : res.status(req.user ? 403 : 401).json({ error: 'ログインしてください' })));

  const qIns = db.prepare('INSERT OR IGNORE INTO mc_players (user_id, updated_at) VALUES (?, ?)');
  const qMe = db.prepare('SELECT * FROM mc_players WHERE user_id = ?');
  const qAtt = db.prepare('SELECT * FROM mc_attempts WHERE user_id = ? AND day = ? AND pid = ?');
  const qAttDay = db.prepare('SELECT * FROM mc_attempts WHERE user_id = ? AND day = ?');
  const qAttIns = db.prepare('INSERT OR IGNORE INTO mc_attempts (user_id, pid, day, rated, at) VALUES (?, ?, ?, ?, ?)');
  const qStats = db.prepare('SELECT COUNT(*) AS tried, SUM(solved) AS solved FROM mc_attempts WHERE day = ? AND pid = ? AND rated = 1');
  const me = (uid) => { qIns.run(uid, Date.now()); return qMe.get(uid); };
  const meOut = (r) => ({ rating: r.rating, peak: r.peak, solved: r.solved, failed: r.failed, streak: r.streak, bestStreak: r.best_streak, rated: r.rated, title: titleOf(r.rating) });

  const qEntry = db.prepare('SELECT * FROM mc_entries WHERE user_id = ? AND day = ?');
  const qEntry2 = db.prepare('SELECT * FROM mc_subj_entries WHERE user_id = ? AND day = ? AND subj = ?');
  const entryOf = (uid, day, g) => (isSubj(day) ? qEntry2.get(uid, day, g) : qEntry.get(uid, day));
  const qSolCount = db.prepare('SELECT COUNT(*) AS c FROM mc_solutions WHERE pid = ?');
  const isContest = (day) => day >= SWITCH;
  const live = (e, now = Date.now()) => !!e && e.day === dayOf(now) && now < e.ends_at;
  function problemOut(pid, day, a, rated) {
    const p = BY_ID.get(pid), done = a && (a.solved || a.failed), st = qStats.get(day, pid);
    const o = { pid, subj: p.subj, d: p.d, pts: ptsFor(day, pid), level: isSubj(day) ? LEVELS[LEVEL_OF.get(pid)] : null, ref: p.ref || null, text: p.t, choices: p.c || null, wrong: a ? a.wrong : 0, solved: !!(a && a.solved), failed: !!(a && a.failed), delta: a ? a.delta : 0,
      maxWrong: MAX_WRONG, rated, tried: st.tried || 0, solvers: st.solved || 0, sols: qSolCount.get(pid).c,
      inContest: !!(a && a.solved && a.rated) };
    if (done) { o.answer = p.a; o.explain = p.e; }
    return o;
  }
  // コンテストの順位表 (点の多い順 → 時間 (最後に解いた時刻 − 参加した時刻 + 間違い × 5 分) の短い順)
  function standings(day, g) {
    const ids = isSubj(day) ? groupSet(day, g) : setFor(day);
    const entries = isSubj(day)
      ? db.prepare('SELECT e.*, u.username, u.display_name FROM mc_subj_entries e JOIN users u ON u.id = e.user_id WHERE e.day = ? AND e.subj = ?').all(day, g)
      : db.prepare('SELECT e.*, u.username, u.display_name FROM mc_entries e JOIN users u ON u.id = e.user_id WHERE e.day = ?').all(day);
    const atts = db.prepare('SELECT * FROM mc_attempts WHERE day = ? AND rated = 1').all(day);
    const by = new Map(entries.map((e) => [e.user_id, { e, cells: {}, score: 0, last: 0, pen: 0 }]));
    for (const a of atts) {
      const r = by.get(a.user_id); if (!r || a.at < r.e.joined_at || !ids.includes(a.pid)) continue; // 参加より前の記録 (コンテストになる前) は数えない
      if (a.solved) { const pts = ptsFor(day, a.pid); r.score += pts; r.last = Math.max(r.last, a.at - r.e.joined_at); r.pen += a.wrong; r.cells[a.pid] = { s: 1, w: a.wrong, t: a.at - r.e.joined_at, pts }; }
      else r.cells[a.pid] = { s: 0, w: a.wrong, f: a.failed ? 1 : 0 };
    }
    const rows = [...by.values()].map((r) => ({ uid: r.e.user_id, name: String(r.e.display_name || r.e.username).slice(0, 20), score: r.score, time: r.score ? r.last + r.pen * PENALTY_MS : 0, wrong: r.pen, cells: ids.map((pid) => r.cells[pid] || null), running: Date.now() < r.e.ends_at }));
    rows.sort((a, b) => b.score - a.score || a.time - b.time || a.uid - b.uid);
    let place = 0, prev = null;
    rows.forEach((r, i) => { if (!prev || prev.score !== r.score || prev.time !== r.time) place = i + 1; r.place = place; prev = r; });
    return { ids, rows, max: ids.reduce((s, pid) => s + ptsFor(day, pid), 0) };
  }
  function contestOut(uid, day, g) {
    if (!isContest(day)) return null;
    const e = entryOf(uid, day, g), st = standings(day, g), mine = st.rows.find((r) => r.uid === uid);
    return { subj: isSubj(day) ? g : null, minutes: (isSubj(day) ? SUBJ_MS : CONTEST_MS) / 60e3, max: st.max, entrants: st.rows.length, joined: !!e, joinedAt: e ? e.joined_at : null, endsAt: e ? e.ends_at : null,
      live: live(e), score: mine ? mine.score : 0, time: mine ? mine.time : 0, place: mine && mine.score ? mine.place : null };
  }
  function dayOut(uid, day) {
    const today = day === dayOf();
    const rows = new Map(qAttDay.all(uid, day).map((a) => [a.pid, a]));
    if (isSubj(day)) {
      // 教科ごと: 参加するまで問題文を見せない (段階と点数だけ)
      return { day, today, groups: GROUPS.map((g) => {
        const contest = contestOut(uid, day, g.key), ids = groupSet(day, g.key);
        if (today && !contest.joined) return { ...g, contest, problems: ids.map((pid) => ({ pid, subj: BY_ID.get(pid).subj, pts: ptsFor(day, pid), level: LEVELS[LEVEL_OF.get(pid)], locked: true })) };
        return { ...g, contest, problems: ids.map((pid) => problemOut(pid, day, rows.get(pid), today && contest.live)) };
      }) };
    }
    const contest = contestOut(uid, day);
    // 今日のコンテストは参加するまで問題文を見せない (科目と点数だけ)
    if (today && contest && !contest.joined) return { day, today, contest, problems: setFor(day).map((pid) => { const p = BY_ID.get(pid); return { pid, subj: p.subj, d: p.d, pts: ptsOf(p.d), locked: true }; }) };
    const rated = today && (!contest || contest.live);
    return { day, today, contest, problems: setFor(day).map((pid) => problemOut(pid, day, rows.get(pid), rated)) };
  }

  app.get('/api/mc/today', requireAuth, (req, res) => {
    const day = dayOf(), next = Date.parse(addDays(day, 1) + 'T00:00:00+09:00');
    res.json({ ...dayOut(req.user.id, day), me: meOut(me(req.user.id)), nextAt: next, coins: { today: coinsOn(req.user.id, day), have: ctx.cbCoins ? ctx.cbCoins.get(req.user.id) : 0, rate: COINS.rate, full: COINS.full, rank: COINS.rank } });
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
      out.push({ day: d, today: d === today, solved: rows.filter((r) => r.solved).length, done: rows.filter((r) => r.solved || r.failed).length, total: setFor(d).length, delta: rows.reduce((s, r) => s + r.delta, 0) });
    }
    res.json({ days: out });
  });

  // 今日のコンテストに参加する (90 分。0 時をこえない)
  app.post('/api/mc/join', requireAuth, (req, res) => {
    const day = dayOf(), now = Date.now(), uid = req.user.id;
    if (!isContest(day)) return res.status(400).json({ error: '今日はコンテストがありません' });
    const midnight = Date.parse(addDays(day, 1) + 'T00:00:00+09:00');
    me(uid);
    if (isSubj(day)) {
      const g = String(req.body?.subj || '');
      if (!GROUP_KEYS.includes(g)) return res.status(400).json({ error: '教科を選んでください' });
      db.prepare('INSERT OR IGNORE INTO mc_subj_entries (user_id, day, subj, joined_at, ends_at) VALUES (?, ?, ?, ?, ?)').run(uid, day, g, now, Math.min(now + SUBJ_MS, midnight));
    } else db.prepare('INSERT OR IGNORE INTO mc_entries (user_id, day, joined_at, ends_at) VALUES (?, ?, ?, ?)').run(uid, day, now, Math.min(now + CONTEST_MS, midnight));
    res.json({ ...dayOut(uid, day), me: meOut(qMe.get(uid)), nextAt: Date.parse(addDays(day, 1) + 'T00:00:00+09:00') });
  });
  app.get('/api/mc/standings/:day', requireAuth, (req, res) => {
    const day = String(req.params.day);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > dayOf() || !isContest(day)) return res.status(404).json({ error: 'その日のコンテストはありません' });
    const g = isSubj(day) ? (GROUP_KEYS.includes(String(req.query.subj)) ? String(req.query.subj) : 'math') : null;
    const st = standings(day, g);
    res.json({ day, today: day === dayOf(), subj: g, groups: isSubj(day) ? GROUPS : null, max: st.max,
      problems: st.ids.map((pid) => { const p = BY_ID.get(pid); return { pid, subj: p.subj, pts: ptsFor(day, pid), level: isSubj(day) ? LEVELS[LEVEL_OF.get(pid)] : null }; }),
      rows: st.rows.slice(0, 200).map((r) => ({ ...r, me: r.uid === req.user.id, uid: undefined })), me: st.rows.find((r) => r.uid === req.user.id) ? { ...st.rows.find((r) => r.uid === req.user.id), uid: undefined } : null });
  });

  // ===== 解法 (みんなが書く。解き終わった問題だけ見られる・解いた人だけ書ける) =====
  const SOL_MIN = 10, SOL_MAX = 4000;
  const qDone = db.prepare('SELECT MAX(solved) AS s, MAX(failed) AS f FROM mc_attempts WHERE user_id = ? AND pid = ?');
  const doneOf = (uid, pid) => { const r = qDone.get(uid, pid); return { solved: !!(r && r.s), done: !!(r && (r.s || r.f)) }; };
  const solOut = (r, uid) => ({ id: r.id, name: String(r.display_name || r.username).slice(0, 20), body: r.body, sheet: !!r.sheet, likes: r.likes, liked: !!r.liked, mine: r.user_id === uid, at: r.created_at, edited: r.updated_at > r.created_at + 1000 });
  const qSols = db.prepare(`SELECT s.*, u.username, u.display_name, EXISTS (SELECT 1 FROM mc_solution_likes l WHERE l.solution_id = s.id AND l.user_id = ?) AS liked
    FROM mc_solutions s JOIN users u ON u.id = s.user_id WHERE s.pid = ? ORDER BY s.likes DESC, s.created_at ASC LIMIT 100`);
  app.get('/api/mc/solutions/:pid', requireAuth, (req, res) => {
    const pid = String(req.params.pid), uid = req.user.id;
    if (!BY_ID.has(pid)) return res.status(404).json({ error: 'その問題はありません' });
    const d = doneOf(uid, pid);
    if (!d.done) return res.status(403).json({ error: '解き終わる (正解かあきらめる) と、みんなの解法が見られます', locked: true });
    const list = qSols.all(uid, pid).map((r) => solOut(r, uid));
    res.json({ pid, canWrite: d.solved, solutions: list, mine: list.find((x) => x.mine) || null });
  });
  const lastSol = new Map();
  app.post('/api/mc/solutions', requireAuth, (req, res) => {
    const uid = req.user.id, pid = String(req.body?.pid || ''), now = Date.now();
    if (!BY_ID.has(pid)) return res.status(404).json({ error: 'その問題はありません' });
    if (!doneOf(uid, pid).solved) return res.status(403).json({ error: '解法を書けるのは、その問題を解いた人だけです' });
    const body = String(req.body?.body || '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
    let sheet = null;
    if (!('sheet' in (req.body || {}))) sheet = db.prepare('SELECT sheet FROM mc_solutions WHERE user_id = ? AND pid = ?').get(uid, pid)?.sheet || null; // シートを送らなかったら、前のシートのまま
    else try { sheet = cleanSheet(req.body.sheet); } catch (e) { return res.status(400).json({ error: e.message }); }
    if (!sheet && body.length < SOL_MIN) return res.status(400).json({ error: `解法は ${SOL_MIN} 文字以上で書くか、手書きシートに書いてください` });
    if (body.length > SOL_MAX) return res.status(400).json({ error: `解法は ${SOL_MAX} 文字までです` });
    if (now - (lastSol.get(uid) || 0) < 8000) return res.status(429).json({ error: '少し待ってから送ってください' });
    lastSol.set(uid, now);
    db.prepare(`INSERT INTO mc_solutions (user_id, pid, body, sheet, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (user_id, pid) DO UPDATE SET body = excluded.body, sheet = excluded.sheet, updated_at = excluded.updated_at`).run(uid, pid, body, sheet, now, now);
    res.json({ ok: true, solutions: qSols.all(uid, pid).map((r) => solOut(r, uid)) });
  });
  // 手書きシートの線のデータ (見られるのは、その問題を解き終わった人だけ)
  app.get('/api/mc/solutions/:id/sheet', requireAuth, (req, res) => {
    const s = db.prepare('SELECT pid, sheet FROM mc_solutions WHERE id = ?').get(Number(req.params.id));
    if (!s || !s.sheet) return res.status(404).json({ error: 'シートはありません' });
    if (!doneOf(req.user.id, s.pid).done) return res.status(403).json({ error: '解き終わると見られます' });
    res.type('application/json').send(s.sheet);
  });
  app.post('/api/mc/solutions/:id/like', requireAuth, (req, res) => {
    const uid = req.user.id, s = db.prepare('SELECT * FROM mc_solutions WHERE id = ?').get(Number(req.params.id));
    if (!s) return res.status(404).json({ error: '見つかりません' });
    if (!doneOf(uid, s.pid).done) return res.status(403).json({ error: '解き終わってから押せます' });
    if (s.user_id === uid) return res.status(400).json({ error: '自分の解法にはいいねできません' });
    db.exec('BEGIN');
    try {
      const had = db.prepare('DELETE FROM mc_solution_likes WHERE solution_id = ? AND user_id = ?').run(s.id, uid).changes;
      if (!had) db.prepare('INSERT INTO mc_solution_likes (solution_id, user_id) VALUES (?, ?)').run(s.id, uid);
      db.prepare('UPDATE mc_solutions SET likes = (SELECT COUNT(*) FROM mc_solution_likes WHERE solution_id = ?) WHERE id = ?').run(s.id, s.id);
      db.exec('COMMIT');
    } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
    const r = db.prepare('SELECT likes FROM mc_solutions WHERE id = ?').get(s.id);
    res.json({ likes: r.likes, liked: !!db.prepare('SELECT 1 FROM mc_solution_likes WHERE solution_id = ? AND user_id = ?').get(s.id, uid) });
  });
  app.post('/api/mc/solutions/:id/delete', requireAuth, (req, res) => {
    const s = db.prepare('SELECT * FROM mc_solutions WHERE id = ?').get(Number(req.params.id));
    if (!s) return res.status(404).json({ error: '見つかりません' });
    if (s.user_id !== req.user.id && !(ctx.isAdmin && ctx.isAdmin(req.user))) return res.status(403).json({ error: '消せるのは書いた人だけです' });
    db.prepare('DELETE FROM mc_solutions WHERE id = ?').run(s.id);
    res.json({ ok: true });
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
    const g = isSubj(day) ? groupOf(pid) : null;
    const entry = today && isContest(day) ? entryOf(uid, day, g) : null;
    if (today && isContest(day) && !entry) return res.status(403).json({ error: isSubj(day) ? 'この教科のコンテストに参加すると答えられます' : 'コンテストに参加すると答えられます' });
    const rated = today && (!isContest(day) || live(entry, now)); // コンテストの時間中だけレーティングと点数が動く
    let result = null;
    db.exec('BEGIN');
    try {
      const pl = me(uid);
      qAttIns.run(uid, pid, day, rated ? 1 : 0, now);
      const a = qAtt.get(uid, day, pid);
      if (a.solved || a.failed) { db.exec('ROLLBACK'); return res.json({ already: true, problem: problemOut(pid, day, a, rated), me: meOut(pl) }); }
      if (a.rated && !rated) { db.prepare('UPDATE mc_attempts SET rated = 0 WHERE user_id = ? AND day = ? AND pid = ?').run(uid, day, pid); a.rated = 0; } // 時間切れのあとは練習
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
      let coins = 0;
      if (correct && a.rated && isContest(day)) { // 共通コイン: 点数の半分 + 教科の全問正解ボーナス
        coins += grant(uid, day, 'solve:' + pid, Math.round(ptsFor(day, pid) * COINS.rate));
        const ids = isSubj(day) ? groupSet(day, g) : setFor(day), e = entryOf(uid, day, g);
        const done = qAttDay.all(uid, day).filter((x) => x.solved && x.rated && ids.includes(x.pid) && (!e || x.at >= e.joined_at)).length;
        if (done === ids.length) coins += grant(uid, day, 'full:' + (g || 'all'), COINS.full);
      }
      db.exec('COMMIT');
      result = { coins, coinsTotal: coins ? ctx.cbCoins.get(uid) : undefined, correct, wrong, fail, delta, pts: correct && a.rated && isContest(day) ? ptsFor(day, pid) : 0, problem: problemOut(pid, day, qAtt.get(uid, day, pid), rated), me: meOut(qMe.get(uid)), contest: contestOut(uid, day, g), subj: g };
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
  if (r >= 1800) return { name: '上級', color: '#c99400' };
  if (r >= 1500) return { name: '中級', color: '#2f7cf6' };
  if (r >= 1300) return { name: '初段', color: '#12a660' };
  return { name: '入門', color: '#7a869e' };
}
module.exports.setFor = setFor; module.exports.groupSet = groupSet; module.exports.POOL = POOL; module.exports.dayOf = dayOf; module.exports.ptsOf = ptsOf;
