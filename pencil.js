// ペンシルパズル「パズリエ」(public/games/pencil/)
//   ・毎日 0 時 (日本時間) に 3 問 (数独・お絵かきロジック・四角に切れ・バイナリ・ビルディング・不等号 から別々のジャンル) + 論理パズル 1 問
//   ・問題は pencil-gen.js が日付から作る (答えが 1 つだけになることをソルバーで確かめる)。はじめて開いた日に表 pz_days に保存して、あとで作り方を変えても変わらないようにする
//   ・答えはサーバーだけが持つ。答え合わせ (POST /api/pz/check) もサーバー。解いた時間 (はじめて開いてから) で問題ごとの順位
//   ・その日のうちに解くと共通コイン (ctx.cbCoins) +50・その日の 4 問ぜんぶで +100
const GEN = require('./pencil-gen');

const MIGRATION = `
CREATE TABLE IF NOT EXISTS pz_days (day TEXT PRIMARY KEY, data TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pz_plays (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, pid TEXT NOT NULL, day TEXT NOT NULL,
  started_at INTEGER NOT NULL, solved_at INTEGER, ms INTEGER, wrong INTEGER NOT NULL DEFAULT 0, gaveup INTEGER NOT NULL DEFAULT 0, coins INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, pid)
);
CREATE INDEX IF NOT EXISTS pz_plays_pid ON pz_plays (pid, ms);
CREATE INDEX IF NOT EXISTS pz_plays_day ON pz_plays (user_id, day);`;
const COINS = { solve: 50, all: 100 };
const RULES = {
  sudoku: ['どの行・列・太い線の 3×3 にも 1〜9 が 1 つずつ入ります。'],
  nonogram: ['左と上の数字は、その行・列でつづけて黒くぬるマスの数です (書いた順に並ぶ)。', 'かたまりとかたまりの間は 1 マス以上あけます。'],
  shikaku: ['盤面をすべて四角 (長方形か正方形) に分けます。', 'どの四角にも数字が 1 つだけ入り、その数字が四角のマスの数です。'],
  binary: ['すべてのマスに ● か ○ を入れます。', 'どの行・列にも ● と ○ は同じ数。同じものが 3 つ以上つづけて並びません。', '同じならびの行どうし・列どうしはありません。'],
  skyscraper: ['どの行・列にも 1〜5 (ビルの高さ) が 1 つずつ入ります。', '外の数字は、そこから見えるビルの数です (高いビルのうしろの低いビルは見えない)。'],
  futoshiki: ['どの行・列にも 1〜5 が 1 つずつ入ります。', 'マスの間の不等号 (< >) が成り立つように入れます。'],
  liar: ['4 人はそれぞれ「正直者」(いつも本当のことを言う) か「うそつき」(いつもうそを言う) のどちらかです。', 'だれが正直者で、だれがうそつきでしょう。'],
  zebra: ['左から 1〜4 番目の席に 4 人がすわっています。名前・部活・好きな文房具はみんなちがいます。', '手がかりから、それぞれの席の人を当てましょう。'],
};

module.exports = function pencil(app, ctx) {
  const { db } = ctx;
  db.migrate('2026-12-10-pencil', MIGRATION);
  const dayOf = (now = Date.now()) => new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= GEN.EPOCH && d <= dayOf();

  const qDay = db.prepare('SELECT data FROM pz_days WHERE day = ?');
  const qDayIns = db.prepare('INSERT OR IGNORE INTO pz_days (day, data, created_at) VALUES (?, ?, ?)');
  const cache = new Map();
  function puzzles(day) {
    if (cache.has(day)) return cache.get(day);
    let row = qDay.get(day);
    if (!row) { qDayIns.run(day, JSON.stringify(GEN.makeDay(day)), Date.now()); row = qDay.get(day); }
    const ps = JSON.parse(row.data); cache.set(day, ps); return ps;
  }
  // 次の日の分は前もって作っておく (開いたときに待たせない)
  const warm = () => { try { puzzles(dayOf()); const t = addDays(dayOf(), 1); if (!qDay.get(t)) qDayIns.run(t, JSON.stringify(GEN.makeDay(t)), Date.now()); } catch (e) { console.error('[pz] 問題を作れませんでした', e); } };
  setTimeout(warm, 3000); setInterval(warm, 30 * 60e3).unref?.();
  const isDayOk = (d) => isDay(d); // 未来の日は見せない (pz_days に先に作ってあっても)

  // ブラウザに送る形 (答えは入れない)
  function pub(p) {
    const o = { id: p.id, genre: p.genre, name: p.name, kind: p.kind, rules: RULES[p.genre] };
    if (p.genre === 'sudoku' || p.genre === 'binary') Object.assign(o, { n: p.n, givens: p.givens });
    if (p.genre === 'nonogram') Object.assign(o, { w: p.w, h: p.h, rows: p.rows, cols: p.cols });
    if (p.genre === 'shikaku') Object.assign(o, { w: p.w, h: p.h, clues: p.clues });
    if (p.genre === 'skyscraper') Object.assign(o, { n: p.n, clues: { top: p.clues.top, bottom: p.clues.bottom, left: p.clues.left, right: p.clues.right }, givens: p.clues.givens });
    if (p.genre === 'futoshiki') Object.assign(o, { n: p.n, h: p.h, v: p.v, givens: p.givens });
    if (p.genre === 'liar') Object.assign(o, { names: p.names, lines: p.lines });
    if (p.genre === 'zebra') Object.assign(o, { n: p.n, cats: p.cats, clues: p.clues });
    return o;
  }
  // 答えを見せるときの形
  const solOut = (p) => p.sol;
  // 答え合わせ: 答えはどれも 1 つだけなので、答えと同じかを見る (四角に切れは分け方が同じか)
  function correct(p, a) {
    if (!Array.isArray(a) || a.length !== p.sol.length || a.length > 400) return false;
    if (p.genre === 'shikaku') {
      const m1 = new Map(), m2 = new Map();
      for (let i = 0; i < a.length; i++) {
        const x = a[i], y = p.sol[i]; if (!Number.isInteger(x) || x < 0) return false;
        if (m1.has(x) ? m1.get(x) !== y : false) return false; if (m2.has(y) ? m2.get(y) !== x : false) return false;
        m1.set(x, y); m2.set(y, x);
      }
      return true;
    }
    return a.every((v, i) => v === p.sol[i]);
  }

  const qPlay = db.prepare('SELECT * FROM pz_plays WHERE user_id = ? AND pid = ?');
  const qStart = db.prepare('INSERT OR IGNORE INTO pz_plays (user_id, pid, day, started_at) VALUES (?, ?, ?, ?)');
  const qPlaysDay = db.prepare('SELECT * FROM pz_plays WHERE user_id = ? AND day = ?');
  const qStat = db.prepare('SELECT COUNT(*) AS solved, MIN(ms) AS best FROM pz_plays WHERE pid = ? AND solved_at IS NOT NULL AND gaveup = 0');
  const qTop = db.prepare(`SELECT p.ms, p.wrong, u.username, u.display_name, p.user_id FROM pz_plays p JOIN users u ON u.id = p.user_id
    WHERE p.pid = ? AND p.solved_at IS NOT NULL AND p.gaveup = 0 ORDER BY p.ms ASC, p.solved_at ASC LIMIT 20`);
  const qRank = db.prepare('SELECT COUNT(*) AS c FROM pz_plays WHERE pid = ? AND solved_at IS NOT NULL AND gaveup = 0 AND ms < ?');
  const coinsHave = (uid) => { try { return ctx.cbCoins ? ctx.cbCoins.get(uid) : null; } catch { return null; } };

  function playOut(uid, p) {
    const pl = qPlay.get(uid, p.id), st = qStat.get(p.id);
    const o = { started: pl ? pl.started_at : null, solved: !!(pl && pl.solved_at && !pl.gaveup), gaveup: !!(pl && pl.gaveup), ms: pl && pl.solved_at && !pl.gaveup ? pl.ms : null, wrong: pl ? pl.wrong : 0, solvedBy: st.solved, best: st.best };
    if (o.solved) o.rank = qRank.get(p.id, pl.ms).c + 1;
    if (o.solved || o.gaveup) o.sol = solOut(p);
    return o;
  }
  function dayOut(uid, day) {
    const ps = puzzles(day);
    const plays = qPlaysDay.all(uid, day);
    return { now: Date.now(), day, today: dayOf(), isToday: day === dayOf(), nextAt: Date.parse(addDays(dayOf(), 1) + 'T00:00:00+09:00'), coins: { solve: COINS.solve, all: COINS.all, today: plays.reduce((s, r) => s + r.coins, 0), have: coinsHave(uid) },
      puzzles: ps.map((p) => ({ ...pub(p), play: playOut(uid, p) })) };
  }
  const findP = (pid) => {
    const m = /^z(\d{2})(\d{2})(\d{2})[1-4]$/.exec(String(pid || '')); if (!m) return null;
    const day = `20${m[1]}-${m[2]}-${m[3]}`; if (!isDayOk(day)) return null;
    const p = puzzles(day).find((x) => x.id === pid); return p ? { p, day } : null;
  };

  app.get('/api/pz-access', (req, res) => res.json({ ok: !!req.user }));
  app.use('/api/pz', (req, res, next) => (req.user ? next() : res.status(401).json({ error: 'ログインしてください' })));
  app.get('/api/pz/day/:day?', (req, res) => {
    const day = req.params.day ? String(req.params.day) : dayOf();
    if (!isDayOk(day)) return res.status(404).json({ error: 'その日の問題はありません' });
    try { res.json(dayOut(req.user.id, day)); } catch (e) { console.error('[pz]', e); res.status(500).json({ error: '問題を用意できませんでした' }); }
  });
  app.get('/api/pz/archive', (req, res) => {
    const today = dayOf(), out = [];
    const rows = db.prepare('SELECT day, SUM(solved_at IS NOT NULL AND gaveup = 0) AS solved FROM pz_plays WHERE user_id = ? GROUP BY day').all(req.user.id);
    const by = new Map(rows.map((r) => [r.day, r.solved]));
    for (let d = today; d >= GEN.EPOCH && out.length < 120; d = addDays(d, -1)) out.push({ day: d, genres: GEN.genresFor(d).map((g) => GEN.GENRES[g].name), solved: by.get(d) || 0 });
    res.json({ days: out });
  });
  // はじめて開いた時刻 (ここから解くまでの時間を数える)
  app.post('/api/pz/start', (req, res) => {
    const f = findP(req.body && req.body.id); if (!f) return res.status(404).json({ error: '問題がありません' });
    qStart.run(req.user.id, f.p.id, f.day, Date.now());
    res.json({ now: Date.now(), play: playOut(req.user.id, f.p) });
  });
  const tries = new Map(); // 総当たりよけ: 1 人 1 問 2 秒に 1 回
  app.post('/api/pz/check', (req, res) => {
    const uid = req.user.id, f = findP(req.body && req.body.id); if (!f) return res.status(404).json({ error: '問題がありません' });
    const k = uid + ':' + f.p.id, now = Date.now();
    if (now - (tries.get(k) || 0) < 2000) return res.status(429).json({ error: '少し待ってから答え合わせしてください' });
    tries.set(k, now); if (tries.size > 5000) tries.clear();
    qStart.run(uid, f.p.id, f.day, now);
    const pl = qPlay.get(uid, f.p.id);
    if (pl.solved_at) return res.json({ ok: !pl.gaveup && correct(f.p, req.body.answer), already: true, play: playOut(uid, f.p) });
    if (!correct(f.p, req.body.answer)) { db.prepare('UPDATE pz_plays SET wrong = wrong + 1 WHERE user_id = ? AND pid = ?').run(uid, f.p.id); return res.json({ ok: false, play: playOut(uid, f.p) }); }
    let coins = 0;
    const tx = (fn) => { db.exec('BEGIN'); try { fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } };
    tx(() => {
      const ms = Math.max(1000, now - pl.started_at);
      const got = db.prepare('UPDATE pz_plays SET solved_at = ?, ms = ? WHERE user_id = ? AND pid = ? AND solved_at IS NULL').run(now, ms, uid, f.p.id).changes;
      if (!got || f.day !== dayOf() || !ctx.cbCoins) return;
      coins = COINS.solve;
      const solvedToday = qPlaysDay.all(uid, f.day).filter((r) => r.solved_at && !r.gaveup).length;
      if (solvedToday === puzzles(f.day).length) coins += COINS.all;
      db.prepare('UPDATE pz_plays SET coins = ? WHERE user_id = ? AND pid = ?').run(coins, uid, f.p.id);
      ctx.cbCoins.add(uid, coins);
    });
    res.json({ ok: true, coins, have: coinsHave(uid), play: playOut(uid, f.p) });
  });
  // あきらめて答えを見る (時間の記録・コインはなし)
  app.post('/api/pz/giveup', (req, res) => {
    const uid = req.user.id, f = findP(req.body && req.body.id); if (!f) return res.status(404).json({ error: '問題がありません' });
    qStart.run(uid, f.p.id, f.day, Date.now());
    db.prepare('UPDATE pz_plays SET solved_at = ?, gaveup = 1 WHERE user_id = ? AND pid = ? AND solved_at IS NULL').run(Date.now(), uid, f.p.id);
    res.json({ play: playOut(uid, f.p) });
  });
  app.get('/api/pz/ranking/:pid', (req, res) => {
    const f = findP(req.params.pid); if (!f) return res.status(404).json({ error: '問題がありません' });
    const rows = qTop.all(f.p.id).map((r, i) => ({ place: i + 1, name: String(r.display_name || r.username).slice(0, 20), ms: r.ms, wrong: r.wrong, me: r.user_id === req.user.id }));
    res.json({ id: f.p.id, name: f.p.name, rows, me: playOut(req.user.id, f.p) });
  });
};
