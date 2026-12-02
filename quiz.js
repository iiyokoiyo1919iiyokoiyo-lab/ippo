// =====================================================================
// 早押しクイズ「ハヤオシ」: 最大 4 人のリアルタイム早押し (人が足りなければ CPU)
//   ・ランク C → B → A → S → SS → X。X からはレート (はじめ 1500・多人数のイロレーティング)
//   ・問題は quiz-data/ (サーバーだけが持つ。オリジナルの問題・約 1200 問)。問題文はサーバーが 1 文字ずつ送る (先まで送らない)
//   ・押した人は、答えの読みを 1 文字ずつ 4 つの候補からえらぶ。判定はすべてサーバー
//   ・入れるのはテスターだけ (環境変数 QZ_TESTERS・未設定なら RCN413・`*` で全員)。ほかの人は API・接続とも 403
// =====================================================================
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const TIERS = ['C', 'B', 'A', 'S', 'SS', 'X'], X = 5;
const PTS = [40, 15, -10, -20];                // 1〜4 位でもらえるポイント (100 で昇格・0 より下で降格)
const MATCH_Q = 10, CHAR_MS = 140, WAIT_MS = 6000, MAX_P = 4;
const ANSWER_MS = (len) => Math.min(16000, 5000 + len * 1200);
const MIGRATION = `
CREATE TABLE IF NOT EXISTS quiz_players (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  tier INTEGER NOT NULL DEFAULT 0, pts INTEGER NOT NULL DEFAULT 0, rate INTEGER NOT NULL DEFAULT 1500, peak INTEGER NOT NULL DEFAULT 0,
  matches INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, correct INTEGER NOT NULL DEFAULT 0, wrong INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS quiz_players_rate ON quiz_players(tier, rate DESC);
CREATE TABLE IF NOT EXISTS quiz_matches (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, players TEXT NOT NULL, questions TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS quiz_q_stats (qid TEXT PRIMARY KEY, asked INTEGER NOT NULL DEFAULT 0, correct INTEGER NOT NULL DEFAULT 0, wrong INTEGER NOT NULL DEFAULT 0);
`;
// ---------- 答えの文字の種類 (候補はおなじ種類からえらぶ) ----------
const CLS = {
  hira: [...'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽぁぃぅぇぉっゃゅょー'],
  kata: [...'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲンガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポァィゥェォッャュョーヴ'],
  digit: [...'0123456789'],
  alpha: [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'],
};
const clsOf = (ch) => Object.keys(CLS).find((k) => CLS[k].includes(ch));
// ---------- 問題 ----------
function loadQuestions() {
  const dir = path.join(__dirname, 'quiz-data'), out = [], bad = [], seen = new Set();
  if (!fs.existsSync(dir)) { console.error('[quiz] quiz-data/ がありません (問題なしで起動します)'); return out; } // ないときも IppO 全体は止めない
  for (const f of fs.readdirSync(dir).filter((x) => /^q\d+\.js$/.test(x)).sort()) {
    const list = require(path.join(dir, f));
    list.forEach(([cat, diff, q, ans, yomi], i) => {
      const id = `${f.replace('.js', '')}-${i}`;
      if (!q || !ans || !yomi || ![...yomi].every(clsOf) || !(diff >= 1 && diff <= 5)) { bad.push(id); return; }
      const key = q.replace(/\s/g, ''); if (seen.has(key)) { bad.push(id + '(dup)'); return; } seen.add(key);
      out.push({ id, cat, diff, q, ans, yomi: [...yomi] });
    });
  }
  if (bad.length) console.warn(`[quiz] 使えない問題 ${bad.length}: ${bad.slice(0, 10).join(', ')}`);
  return out;
}

module.exports = function install(app, ctx) {
  const { db, requireAuth } = ctx;
  db.migrate('2026-12-02-quiz', MIGRATION);
  const Q = loadQuestions(), byDiff = [1, 2, 3, 4, 5].map((d) => Q.filter((q) => q.diff === d));
  console.log(`[quiz] 問題 ${Q.length} 問`);
  const TESTERS = new Set(String(process.env.QZ_TESTERS ?? 'RCN413').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
  const isTester = (u) => !!u && (TESTERS.has('*') || TESTERS.has(String(u.username).toLowerCase()));
  app.get('/api/quiz-access', (req, res) => res.json({ ok: isTester(req.user) }));
  app.use('/api/quiz', (req, res, next) => (isTester(req.user) ? next() : res.status(req.user ? 403 : 401).json({ error: '早押しクイズはまだテスト中です' })));

  const qIns = db.prepare('INSERT OR IGNORE INTO quiz_players (user_id, updated_at) VALUES (?, ?)');
  const qMe = db.prepare('SELECT * FROM quiz_players WHERE user_id = ?');
  const qSave = db.prepare('UPDATE quiz_players SET tier = ?, pts = ?, rate = ?, peak = MAX(peak, ?), matches = matches + 1, wins = wins + ?, correct = correct + ?, wrong = wrong + ?, updated_at = ? WHERE user_id = ?');
  const qStat = db.prepare('INSERT INTO quiz_q_stats (qid, asked, correct, wrong) VALUES (?, 1, ?, ?) ON CONFLICT(qid) DO UPDATE SET asked = asked + 1, correct = correct + excluded.correct, wrong = wrong + excluded.wrong');
  const qMatch = db.prepare('INSERT INTO quiz_matches (at, players, questions) VALUES (?, ?, ?)');
  const qTop = db.prepare('SELECT q.*, u.username, u.display_name FROM quiz_players q JOIN users u ON u.id = q.user_id WHERE q.matches > 0 ORDER BY q.tier DESC, CASE WHEN q.tier = 5 THEN q.rate ELSE q.pts END DESC LIMIT ?');
  const nameOf = (uid) => { const u = db.prepare('SELECT display_name, username FROM users WHERE id = ?').get(uid); return u ? String(u.display_name || u.username).slice(0, 20) : '???'; };
  const meOf = (uid) => { qIns.run(uid, Date.now()); return qMe.get(uid); };
  const rankOut = (r) => ({ tier: r.tier, tierName: TIERS[r.tier], pts: r.pts, rate: r.rate, peak: r.peak, matches: r.matches, wins: r.wins, correct: r.correct, wrong: r.wrong });
  app.get('/api/quiz/me', requireAuth, (req, res) => res.json({ me: rankOut(meOf(req.user.id)), tiers: TIERS, questions: Q.length }));
  app.get('/api/quiz/ranking', requireAuth, (req, res) => res.json({ ranking: qTop.all(50).map((r, i) => ({ place: i + 1, name: String(r.display_name || r.username).slice(0, 20), ...rankOut(r) })) }));

  // ---------- 対戦 ----------
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const conns = new Map(); // uid → { ws, uid, name, match }
  let queue = [], queueTimer = null;
  const send = (ws, m) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
  const BOT_NAMES = ['ミナト', 'ソラ', 'カエデ', 'ハルキ', 'ユイ', 'リク', 'アオイ', 'コハル', 'レン', 'ヒナタ', 'シオン', 'ツムギ', 'イツキ', 'ナギ', 'ミオ', 'ハヤテ'];
  function pickQuestions(avgTier) {
    // ランクが上がるほどむずかしい問題が多い (C は 1〜2 中心 → X は 3〜5 中心)
    const w = [[5, 4, 1, 0, 0], [3, 5, 2, 0, 0], [1, 4, 4, 1, 0], [0, 2, 5, 3, 0], [0, 1, 3, 4, 2], [0, 0, 2, 4, 4]][Math.round(avgTier)];
    const used = new Set(), out = [];
    while (out.length < MATCH_Q) {
      let r = Math.random() * w.reduce((a, b) => a + b, 0), d = 0; while (r >= w[d]) { r -= w[d]; d++; }
      const pool = byDiff[d].length ? byDiff[d] : Q, q = pool[crypto.randomInt(0, pool.length)];
      if (!used.has(q.id)) { used.add(q.id); out.push(q); }
    }
    return out.sort((a, b) => a.diff - b.diff);
  }
  function choices(ch) { // 正しい文字 + おなじ種類の 3 文字をまぜる
    const pool = CLS[clsOf(ch)], set = new Set([ch]); while (set.size < 4) set.add(pool[crypto.randomInt(0, pool.length)]);
    return [...set].sort(() => Math.random() - 0.5);
  }
  function startMatch(humans) {
    const avgTier = humans.reduce((a, h) => a + h.rank.tier, 0) / humans.length;
    const players = humans.map((h) => ({ uid: h.uid, name: h.name, ws: h.ws, rank: h.rank, bot: false }));
    const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    while (players.length < MAX_P) { const lv = Math.max(0, Math.min(5, Math.round(avgTier + (Math.random() - 0.5) * 1.4))); players.push({ uid: null, name: 'CPU・' + names.pop(), bot: true, lv, rank: { tier: lv, rate: 1350 + lv * 40 + Math.round((Math.random() - 0.5) * 120) } }); }
    const m = { id: crypto.randomBytes(5).toString('hex'), players: players.map((p, i) => ({ ...p, seat: i, score: 0, correct: 0, wrong: 0, firstAt: 0 })), qs: pickQuestions(avgTier), qi: -1, state: 'intro', timers: [] };
    for (const p of m.players) if (!p.bot) { const c = conns.get(p.uid); if (c) c.match = m; }
    const pub = m.players.map((p) => ({ seat: p.seat, name: p.name, tier: TIERS[p.rank.tier], rate: p.rank.tier === X ? p.rank.rate : null, bot: p.bot }));
    for (const p of m.players) send(p.ws, { t: 'start', you: p.seat, players: pub, total: MATCH_Q });
    later(m, 2500, () => nextQ(m));
  }
  const later = (m, ms, fn) => { const h = setTimeout(() => { if (m.state !== 'over') fn(); }, ms); m.timers.push(h); return h; };
  const allSend = (m, msg) => { for (const p of m.players) if (!p.bot) send(p.ws, msg); };
  function nextQ(m) {
    m.qi++; if (m.qi >= m.qs.length) return finish(m);
    const q = m.qs[m.qi];
    Object.assign(m, { state: 'read', shown: 0, locked: new Set(), buzz: null, pos: 0, readStartedAt: Date.now() });
    allSend(m, { t: 'q', n: m.qi + 1, total: m.qs.length, cat: q.cat, diff: q.diff, len: [...q.q].length });
    reader(m); planBots(m);
  }
  function reader(m) { // 1 文字ずつ送る (押されたら止まる)
    clearInterval(m.readTimer);
    const chars = [...m.qs[m.qi].q];
    m.readTimer = setInterval(() => {
      if (m.state !== 'read') return;
      if (m.shown >= chars.length) { clearInterval(m.readTimer); m.endAt = m.endAt || Date.now() + 5000; if (Date.now() >= m.endAt) return reveal(m, null); return; }
      const step = Math.min(chars.length - m.shown, 1); allSend(m, { t: 'c', s: chars.slice(m.shown, m.shown + step).join(''), i: m.shown }); m.shown += step;
      if (m.shown >= chars.length) m.endAt = Date.now() + 5000;
    }, CHAR_MS);
    m.timers.push(m.readTimer);
  }
  function planBots(m) { // CPU: 知っていれば (確率はランクと問題のむずかしさ) 問題文のある所まで読んだら押す
    const q = m.qs[m.qi], len = [...q.q].length;
    for (const p of m.players) {
      if (!p.bot) continue;
      const know = Math.max(0.05, Math.min(0.95, 0.55 + p.lv * 0.08 - (q.diff - 1) * 0.13));
      const knows = Math.random() < know, frac = knows ? Math.max(0.3, Math.min(1, 1.05 - p.lv * 0.07 - Math.random() * 0.35)) : 0.85 + Math.random() * 0.3;
      if (!knows && Math.random() > 0.15) continue; // 知らなければたいていは押さない
      p.plan = { knows, at: Math.round(len * frac) };
    }
    m.botTimer = setInterval(() => {
      if (m.state !== 'read') return;
      for (const p of m.players) if (p.bot && p.plan && !m.locked.has(p.seat) && m.shown >= Math.min(len, p.plan.at)) { buzz(m, p); break; }
    }, 60);
    m.timers.push(m.botTimer);
  }
  function buzz(m, p) {
    if (m.state !== 'read' || m.locked.has(p.seat)) return;
    const q = m.qs[m.qi];
    m.state = 'answer'; m.buzz = p.seat; m.pos = 0; m.typed = '';
    const ms = ANSWER_MS(q.yomi.length); m.ansEnd = Date.now() + ms;
    allSend(m, { t: 'buzz', seat: p.seat, name: p.name, len: q.yomi.length, ms });
    m.ansTimer = later(m, ms, () => judge(m, false, 'time'));
    if (p.bot) botAnswer(m, p); else send(p.ws, { t: 'pick', pos: 0, ch: choices(q.yomi[0]) });
  }
  function botAnswer(m, p) {
    const q = m.qs[m.qi], step = () => { if (m.state !== 'answer' || m.buzz !== p.seat) return;
      const right = q.yomi[m.pos], ok = p.plan?.knows ? Math.random() > 0.03 : Math.random() < 0.3, ch = ok ? right : choices(right).find((c) => c !== right);
      pick(m, p, ch); if (m.state === 'answer' && m.buzz === p.seat) later(m, 380 + Math.random() * 350, step); };
    later(m, 700 + Math.random() * 500, step);
  }
  function pick(m, p, ch) {
    if (m.state !== 'answer' || m.buzz !== p.seat) return;
    const q = m.qs[m.qi];
    if (ch !== q.yomi[m.pos]) return judge(m, false, 'miss', ch);
    m.typed += ch; m.pos++;
    allSend(m, { t: 'typed', seat: p.seat, s: m.typed });
    if (m.pos >= q.yomi.length) return judge(m, true);
    if (!p.bot) send(p.ws, { t: 'pick', pos: m.pos, ch: choices(q.yomi[m.pos]) });
  }
  function judge(m, ok, why, ch) {
    clearTimeout(m.ansTimer);
    const p = m.players[m.buzz], q = m.qs[m.qi];
    if (ok) { p.score++; p.correct++; p.firstAt += Date.now() - m.readStartedAt; qStat.run(q.id, 1, 0); allSend(m, { t: 'judge', seat: p.seat, ok: true, score: p.score }); return reveal(m, p.seat); }
    p.score--; p.wrong++; qStat.run(q.id, 0, 1); m.locked.add(p.seat);
    allSend(m, { t: 'judge', seat: p.seat, ok: false, why, typed: m.typed + (ch || ''), score: p.score });
    if (m.locked.size >= m.players.length) return reveal(m, null);
    m.state = 'read'; m.buzz = null; // 読みのつづき
    if (m.shown >= [...q.q].length) m.endAt = Date.now() + 4000;
  }
  function reveal(m, winner) {
    if (m.state === 'reveal') return;
    m.state = 'reveal'; clearInterval(m.readTimer); clearInterval(m.botTimer);
    const q = m.qs[m.qi];
    allSend(m, { t: 'reveal', q: q.q, ans: q.ans, yomi: q.yomi.join(''), winner, scores: m.players.map((p) => p.score) });
    later(m, 3500, () => nextQ(m));
  }
  function finish(m) {
    m.state = 'over'; for (const h of m.timers) { clearTimeout(h); clearInterval(h); }
    const order = [...m.players].sort((a, b) => b.score - a.score || a.wrong - b.wrong || b.correct - a.correct || a.firstAt - b.firstAt);
    order.forEach((p, i) => { p.place = i + 1; });
    const now = Date.now(), results = [];
    // X (レート): 同じ試合の全員とのイロレーティング (CPU もレートを持つ)
    for (const p of m.players) {
      if (p.bot) continue;
      const r = meOf(p.uid); let { tier, pts, rate } = r; const before = { tier, pts, rate };
      if (tier === X) {
        let d = 0; const K = 32 / (m.players.length - 1);
        for (const o of m.players) { if (o === p) continue; const orate = o.bot ? o.rank.rate : (o.rank.tier === X ? o.rank.rate : 1500 - (X - o.rank.tier) * 60); const exp = 1 / (1 + 10 ** ((orate - rate) / 400)), s = p.place < o.place ? 1 : p.place > o.place ? 0 : 0.5; d += K * (s - exp); }
        rate = Math.round(rate + d);
      } else {
        pts += PTS[p.place - 1] ?? -20;
        if (tier === 0 && pts < 0) pts = 0;                  // C より下はない
        if (pts >= 100) { tier++; pts = 0; if (tier === X) rate = 1500; }
        else if (pts < 0) { tier--; pts = 70; }               // 降格は前のランクの 70 から
      }
      qSave.run(tier, pts, rate, tier === X ? rate : 0, p.place === 1 ? 1 : 0, p.correct, p.wrong, now, p.uid);
      results.push({ seat: p.seat, before, after: { tier, pts, rate } });
      p.after = { tier, tierName: TIERS[tier], pts, rate, before: { ...before, tierName: TIERS[before.tier] } };
    }
    qMatch.run(now, JSON.stringify(m.players.map((p) => ({ uid: p.uid, name: p.name, bot: p.bot, place: p.place, score: p.score }))), JSON.stringify(m.qs.map((q) => q.id)));
    const table = order.map((p) => ({ seat: p.seat, name: p.name, place: p.place, score: p.score, correct: p.correct, wrong: p.wrong, bot: p.bot }));
    for (const p of m.players) if (!p.bot) { send(p.ws, { t: 'over', table, me: p.after }); const c = conns.get(p.uid); if (c && c.match === m) c.match = null; }
  }
  function tryStart() {
    clearTimeout(queueTimer); queueTimer = null;
    queue = queue.filter((h) => h.ws.readyState === 1);
    if (!queue.length) return;
    const group = queue.splice(0, MAX_P); startMatch(group);
    if (queue.length) queueTimer = setTimeout(tryStart, WAIT_MS);
  }
  wss.on('connection', (ws, req, user) => {
    const old = conns.get(user.id); if (old) { try { old.ws.close(4000, 'other-tab'); } catch {} }
    const c = { ws, uid: user.id, name: nameOf(user.id), match: null, msgs: 0, win: Date.now() }; conns.set(user.id, c);
    send(ws, { t: 'hello', me: rankOut(meOf(user.id)) });
    ws.on('message', (raw) => {
      const now = Date.now(); if (now - c.win > 1000) { c.win = now; c.msgs = 0; } if (++c.msgs > 20) return;
      let msg; try { msg = JSON.parse(raw); } catch { return; } if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'queue') {
        if (c.match || queue.some((h) => h.uid === user.id)) return;
        queue.push({ uid: user.id, name: c.name, ws, rank: meOf(user.id) }); send(ws, { t: 'queued', n: queue.length });
        for (const h of queue) send(h.ws, { t: 'queued', n: queue.length });
        if (queue.length >= MAX_P) tryStart(); else if (!queueTimer) queueTimer = setTimeout(tryStart, WAIT_MS);
        return;
      }
      if (msg.t === 'cancel') { queue = queue.filter((h) => h.uid !== user.id); return send(ws, { t: 'canceled' }); }
      const m = c.match; if (!m) return; const p = m.players.find((x) => x.uid === user.id); if (!p) return;
      if (msg.t === 'buzz' && Number(msg.n) === m.qi + 1) return buzz(m, p);
      if (msg.t === 'pick' && typeof msg.ch === 'string' && [...msg.ch].length === 1) return pick(m, p, msg.ch);
    });
    ws.on('close', () => {
      if (conns.get(user.id) !== c) return; conns.delete(user.id); queue = queue.filter((h) => h.uid !== user.id);
      const m = c.match; if (m && m.state !== 'over') { const p = m.players.find((x) => x.uid === user.id); if (p) { p.ws = null; if (m.buzz === p.seat && m.state === 'answer') judge(m, false, 'time'); } } // ぬけても最後の順位は計算する
    });
  });
  ctx.quizUpgrade = (req, socket, head, user) => {
    if (!isTester(user)) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); return socket.destroy(); }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req, user));
  };
  ctx.quizDebug = { Q, conns };
};
