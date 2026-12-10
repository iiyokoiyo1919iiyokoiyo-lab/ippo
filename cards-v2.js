// =====================================================================
// ぶんぼうぐバトラーズ Ver.2.0 (2026-12-10 の大型アップデート)
//   ・ぶんぼう塔: 60 階のやりこみモード (毎月リセット・10 階ごとにボス・はじめてのクリアで報酬)
//   ・ミッション: デイリー・ウィークリー・実績 (報酬はコイン・レベルアップ書・メダル)
//   ・メダル交換所: 塔とミッションでもらえるメダルで、えらべる SSR・クエストの MR・書・コインと交換
//   ・デッキ 3 枠: デッキを 3 つまで名前をつけて保存し、すぐに切りかえられる
//   ・レートのランク帯 (ブロンズ〜レジェンド)・対戦履歴・対戦中のスタンプ
// cards.js の install から呼ぶ (cards.js の中の関数は K で受けとる)。乱数・報酬・判定はすべてサーバー
// =====================================================================
'use strict';

const MIGRATION = `
CREATE TABLE card_tower (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  season TEXT NOT NULL,                       -- 'YYYY-MM' (日本時間の月。月がかわると 1 階から)
  floor INTEGER NOT NULL DEFAULT 0,           -- クリアした階
  reached_at INTEGER NOT NULL,                -- その階をクリアした時刻 (同じ階なら早い人が上の順位)
  tries INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, season)
);
CREATE INDEX card_tower_rank ON card_tower(season, floor, reached_at);
CREATE TABLE card_missions (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  period TEXT NOT NULL,                       -- 'd:YYYY-MM-DD' / 'w:YYYY-MM-DD' (月曜) / 'ach' (実績)
  mid TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  claimed INTEGER NOT NULL DEFAULT 0,         -- 実績は受けとった段の数
  PRIMARY KEY (user_id, period, mid)
);
CREATE TABLE card_shop (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  period TEXT NOT NULL,                       -- 'YYYY-MM' (毎月) か 'forever'
  item TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, period, item)
);
CREATE TABLE card_decks (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot INTEGER NOT NULL,                      -- 1〜3
  name TEXT NOT NULL,
  deck TEXT NOT NULL,                         -- カード ID 3 つの JSON
  PRIMARY KEY (user_id, slot)
);
ALTER TABLE card_players ADD COLUMN medals INTEGER NOT NULL DEFAULT 0;
ALTER TABLE card_players ADD COLUMN best_rating INTEGER NOT NULL DEFAULT 1000;
ALTER TABLE card_battles ADD COLUMN info TEXT;
CREATE INDEX card_battles_p1 ON card_battles(p1, id);
CREATE INDEX card_battles_p2 ON card_battles(p2, id);
UPDATE card_players SET best_rating = MAX(best_rating, rating);
`;

const H = 3600_000, D = 24 * H;
const jstDay = (t = Date.now()) => new Date(t + 9 * H).toISOString().slice(0, 10);
const jstMonth = (t = Date.now()) => jstDay(t).slice(0, 7);
const dayStartJst = (t = Date.now()) => Date.parse(jstDay(t) + 'T00:00:00+09:00');
const weekStartJst = (t = Date.now()) => { const d0 = dayStartJst(t), dow = (new Date(d0 + 9 * H).getUTCDay() + 6) % 7; return d0 - dow * D; }; // 月曜 0:00
const monthEndJst = (t = Date.now()) => { const [y, m] = jstMonth(t).split('-').map(Number); return Date.parse(`${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01T00:00:00+09:00`); };

// ---------- レートのランク帯 ----------
const TIERS = [
  { id: 'bronze', name: 'ブロンズ', icon: '🥉', min: -Infinity, color: '#b07a4a' },
  { id: 'silver', name: 'シルバー', icon: '🥈', min: 950, color: '#8e9aaf' },
  { id: 'gold', name: 'ゴールド', icon: '🥇', min: 1050, color: '#e2a400' },
  { id: 'platinum', name: 'プラチナ', icon: '💠', min: 1150, color: '#17a2b8' },
  { id: 'diamond', name: 'ダイヤ', icon: '💎', min: 1250, color: '#4c6ef5' },
  { id: 'master', name: 'マスター', icon: '👑', min: 1400, color: '#a24ee0' },
  { id: 'legend', name: 'レジェンド', icon: '🌈', min: 1550, color: '#ff6bd6' },
];
const tierOf = (rating) => { let t = TIERS[0]; for (const x of TIERS) if (rating >= x.min) t = x; const i = TIERS.indexOf(t), next = TIERS[i + 1]; return { id: t.id, name: t.name, icon: t.icon, color: t.color, next: next ? { name: next.name, icon: next.icon, need: next.min - rating } : null }; };

// ---------- 対戦中のスタンプ (決まった言葉だけ。自由な文字は送れない) ----------
const STAMPS = ['👋 よろしく！', '👍 ナイス！', '😱 うそでしょ…', '🔥 いくぞ！', '🤔 うーん…', '😤 まだまだ！', '🙏 ありがとう', '🤝 いい勝負！'];
const STAMP_MS = 2500; // 1 人 2.5 秒に 1 回まで

// ---------- ぶんぼう塔 ----------
const TOWER_FLOORS = 60;
// 10 階ごとのボス (レベルはその階のレベル)。まだ登場していないキャラは fallback にかえる
const TOWER_BOSSES = {
// boost: そのボスの能力の倍率 (MR のボスは強いので低め。tools のシミュレーションでなだらかになるよう決めた)
  10: { name: '文鎮道場', emoji: '🗿', cards: ['weight', 'board', 'chalk'], boost: 0.7 },
  20: { name: '星降る夜の騎士団', emoji: '🌠', cards: ['star', 'leaf', 'case'], boost: 0.7 },
  30: { name: '雷神と疾風', emoji: '⚡', cards: ['raijin', 'brush', 'meteorruler'], boost: 0.66 },
  40: { name: '古代の王たち', emoji: '👑', cards: ['nakanoooe', 'watermid', 'gyokuji'], boost: 1.0 },
  50: { name: '断罪の歌姫', emoji: '🗡️', cards: ['zantetsu', 'yhime', 'phoenix'], boost: 0.7 },
  60: { name: '塔の頂 七不思議の主', emoji: '🕯️', cards: ['yomi', 'jusannote', 'chimebell'], fallback: ['ando', 'rainbowpen', 'gold'], boost: 1.25 },
};
const TOWER_EXCLUDE = new Set(['yumiko2048', 'keshigon', 'buchigire']); // ふつうの階には出さない (ぶっ壊れ・極端なキャラ)
const towerLevel = (f) => Math.min(20, 1 + Math.floor(f / 3));
const towerBoost = (f) => TOWER_BOSSES[f]?.boost || (0.6 + 0.0088 * f);
const towerSmart = (f) => f >= 15; // 15 階からは先を読む CPU
const towerRarities = (f) => (f <= 6 ? ['N'] : f <= 12 ? ['N', 'R'] : f <= 20 ? ['R', 'SR'] : f <= 30 ? ['SR', 'SSR'] : ['SSR']); // MR はボスの階だけ
// はじめてクリアしたときの報酬 (その月の中で 1 回)
const towerReward = (f, season) => ({ coins: 20 + f * 4, medals: TOWER_BOSSES[f] ? 6 : 1, scrolls: TOWER_BOSSES[f] ? 8 : f % 5 === 0 ? 3 : 0,
  ...(f === TOWER_FLOORS ? { title: `🗼塔の覇者 ${season.replace('-', '年').replace(/^(\d+)年0?(\d+)$/, '$1年$2月')}` } : {}) });
const hashStr = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const mulberry = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// ---------- ミッション ----------
// ev: 数えるできごと (play 対戦 / win 勝ち / skill わざ / ko 相手のカードをたおす / pvp ランダム対戦・レート戦 / hardwin 鬼難・高難易度クエストの勝ち / tower 塔をのぼる / gacha ガチャ)
const DAILY = [
  { id: 'd_play3', name: '対戦を 3 回する', goal: 3, ev: 'play', reward: { coins: 100 } },
  { id: 'd_win2', name: '対戦で 2 回勝つ', goal: 2, ev: 'win', reward: { coins: 150, medals: 1 } },
  { id: 'd_skill10', name: 'わざを 10 回使う', goal: 10, ev: 'skill', reward: { scrolls: 3 } },
  { id: 'd_ko8', name: '相手のカードを 8 体たおす', goal: 8, ev: 'ko', reward: { coins: 100 } },
  { id: 'd_tower1', name: 'ぶんぼう塔を 1 階のぼる', goal: 1, ev: 'tower', reward: { medals: 2 } },
];
const DAILY_ALL = { id: 'd_all', name: 'デイリーミッションをぜんぶ達成', reward: { medals: 3, coins: 100 } };
const WEEKLY = [
  { id: 'w_win15', name: '対戦で 15 回勝つ', goal: 15, ev: 'win', reward: { coins: 800, medals: 5 } },
  { id: 'w_pvp5', name: 'ランダム対戦・レート戦を 5 回する', goal: 5, ev: 'pvp', reward: { coins: 500, medals: 3 } },
  { id: 'w_tower5', name: 'ぶんぼう塔を 5 階のぼる', goal: 5, ev: 'tower', reward: { scrolls: 10, medals: 5 } },
  { id: 'w_hard3', name: '鬼難か高難易度クエストに 3 回勝つ', goal: 3, ev: 'hardwin', reward: { medals: 10 } },
  { id: 'w_gacha30', name: 'ガチャを 30 回引く', goal: 30, ev: 'gacha', reward: { scrolls: 10, coins: 300 } },
];
// 実績 (段ごとに 1 回だけ受けとれる)。値はほかの記録から数える
const ACHIEVEMENTS = [
  { id: 'a_wins', name: '通算の勝ち', unit: '勝', tiers: [[10, 5], [50, 10], [200, 20], [500, 30], [1000, 50]] },
  { id: 'a_cards', name: '図鑑のカード', unit: '種類', tiers: [[10, 5], [30, 10], [60, 20], [90, 40]] },
  { id: 'a_tower', name: 'ぶんぼう塔の最高到達', unit: '階', tiers: [[10, 10], [30, 20], [60, 50]] },
  { id: 'a_lv20', name: 'Lv20 のカード', unit: '枚', tiers: [[1, 10], [3, 20], [10, 40]] },
  { id: 'a_quests', name: '高難易度クエストのクリア', unit: 'つ', tiers: [[1, 10], [3, 20], [6, 40]] },
  { id: 'a_rating', name: '最高レート', unit: '', tiers: [[1100, 10], [1200, 20], [1300, 30], [1500, 60]] },
];

// ---------- メダル交換所 ----------
const SHOP = [
  { id: 'scroll10', name: 'レベルアップ書 ×10', emoji: '📜', price: 5, limit: 10, give: { scrolls: 10 } },
  { id: 'coin500', name: 'コイン 500', emoji: '🪙', price: 5, limit: 10, give: { coins: 500 } },
  { id: 'ssr', name: '恒常 SSR を 1 枚 (えらべる)', emoji: '🌟', price: 60, limit: 2, choose: 'ssr' },
  { id: 'mr', name: 'クエストの MR を 1 枚 (えらべる・開催が終わったクエスト)', emoji: '🌌', price: 120, limit: 1, choose: 'mr' },
  { id: 'title', name: '称号「🏅メダルマスター」', emoji: '🏅', price: 300, limit: 1, forever: true, title: '🏅メダルマスター' },
];

const DECK_SLOTS = 3, DECK_NAME_MAX = 12;
const cleanName = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, DECK_NAME_MAX);

// その月のその階の敵 (同じ月・同じ階ならだれでも同じ)。K: cards.js の関数 (CARD_LIST・isReleased・statsOf)
function towerFloor(season, f, K) {
  const lv = towerLevel(f), boost = towerBoost(f), boss = TOWER_BOSSES[f];
  const pool = (r) => K.CARD_LIST.filter((c) => c[3] === r && K.isReleased(c[0]) && !TOWER_EXCLUDE.has(c[0]) && !TOWER_EXCLUDE.has(c[9])).map((c) => c[0]);
  let ids;
  if (boss) ids = boss.cards.map((id, i) => (K.isReleased(id) ? id : boss.fallback?.[i] || 'gold'));
  else {
    const rnd = mulberry(hashStr(season) ^ Math.imul(f, 2654435761));
    const rs = towerRarities(f); ids = [];
    for (let i = 0; i < 3; i++) { const list = pool(rs[i % rs.length]).filter((id) => !ids.includes(id)); ids.push(list[Math.floor(rnd() * list.length)] || 'pencil'); }
  }
  const cards = ids.map((id) => { const s = K.statsOf(id, lv); return { ...s, maxHp: Math.round(s.maxHp * boost), atk: Math.round(s.atk * boost), def: Math.round(s.def * boost) }; });
  return { floor: f, level: lv, boost: Math.round(boost * 1000) / 1000, smart: towerSmart(f), boss: boss ? { name: boss.name, emoji: boss.emoji } : null, cards };
}

function install(app, K) {
  const { db, requireAuth, rateLimit } = K;
  db.migrate('2026-12-10-card-v2', MIGRATION);
  const writeLimit = rateLimit({ windowMs: 60_000, max: 60, key: (req) => 'cb2' + req.user.id });

  // ---------- 報酬を渡す (コイン・書・メダル・称号) ----------
  function give(uid, r, source) {
    if (r.coins) db.prepare('UPDATE card_players SET coins = coins + ? WHERE user_id = ?').run(r.coins, uid);
    if (r.scrolls) db.prepare('UPDATE card_players SET scrolls = scrolls + ? WHERE user_id = ?').run(r.scrolls, uid);
    if (r.medals) db.prepare('UPDATE card_players SET medals = medals + ? WHERE user_id = ?').run(r.medals, uid);
    if (r.title) db.prepare('INSERT OR IGNORE INTO user_titles (user_id, title, source, granted_at) VALUES (?, ?, ?, ?)').run(uid, r.title, source, Date.now());
  }

  // ======================= ぶんぼう塔 =======================
  const towerRow = (uid, season = jstMonth()) => db.prepare('SELECT * FROM card_tower WHERE user_id = ? AND season = ?').get(uid, season);
  const towerBest = (uid) => db.prepare('SELECT MAX(floor) AS f FROM card_tower WHERE user_id = ?').get(uid).f || 0;
  const cardView = (c) => ({ ...c, skillName: K.SKILLS[c.skill]?.name || '', skillDesc: K.SKILLS[c.skill]?.desc || '', ...(K.CARD_PASSIVE[c.id] ? { passiveName: K.PASSIVES[K.CARD_PASSIVE[c.id]].name, passiveDesc: K.PASSIVES[K.CARD_PASSIVE[c.id]].desc } : {}) });
  // 対戦を始める前: 次の階の敵
  function towerPrepare(uid) {
    const season = jstMonth(), row = towerRow(uid, season), cleared = row?.floor || 0;
    if (cleared >= TOWER_FLOORS) return { error: `今月の塔は ${TOWER_FLOORS} 階まで制覇しました！ 来月また 1 階から` };
    const fl = towerFloor(season, cleared + 1, K);
    db.prepare('INSERT INTO card_tower (user_id, season, floor, reached_at, tries) VALUES (?, ?, 0, ?, 1) ON CONFLICT(user_id, season) DO UPDATE SET tries = tries + 1').run(uid, season, Date.now());
    return { season, ...fl, cpuView: { id: 0, username: 'tower', displayName: fl.boss ? `${fl.floor}F ボス・${fl.boss.name}` : `ぶんぼう塔 ${fl.floor}F`, avatar: { kind: 'emoji', emoji: fl.boss ? fl.boss.emoji : '🗼', color: fl.boss ? '#7b2ff7' : '#3b5bdb' } } };
  }
  // 勝ったら: その階をクリア (今月はじめてなら報酬)
  function towerWin(uid, b) {
    const t = b.extra?.tower; if (!t) return null;
    if (t.season !== jstMonth()) return { floor: t.floor, stale: true }; // 月をまたいだ対戦は数えない
    const r = db.prepare('UPDATE card_tower SET floor = ?, reached_at = ? WHERE user_id = ? AND season = ? AND floor = ?').run(t.floor, Date.now(), uid, t.season, t.floor - 1);
    if (!r.changes) return { floor: t.floor, already: true };
    const reward = towerReward(t.floor, t.season);
    give(uid, reward, `tower:${t.season}`);
    console.log(`[cards] user ${uid} ぶんぼう塔 ${t.floor}F クリア (${t.season})`);
    return { floor: t.floor, reward, next: t.floor < TOWER_FLOORS ? t.floor + 1 : null, top: t.floor === TOWER_FLOORS };
  }
  app.get('/api/cards/tower', (req, res) => {
    const season = jstMonth(), uid = req.user?.id;
    const cleared = uid ? towerRow(uid, season)?.floor || 0 : 0;
    const next = cleared < TOWER_FLOORS ? towerFloor(season, cleared + 1, K) : null;
    const top = db.prepare('SELECT user_id, floor, reached_at FROM card_tower WHERE season = ? AND floor > 0 ORDER BY floor DESC, reached_at ASC LIMIT 20').all(season)
      .map((r, i) => ({ rank: i + 1, floor: r.floor, at: r.reached_at, user: K.userView(r.user_id) })).filter((x) => x.user);
    let mine = null;
    if (uid && cleared > 0) { const r = towerRow(uid, season); mine = { rank: db.prepare('SELECT COUNT(*) AS n FROM card_tower WHERE season = ? AND (floor > ? OR (floor = ? AND reached_at < ?))').get(season, r.floor, r.floor, r.reached_at).n + 1, floor: r.floor, at: r.reached_at, user: K.userView(uid) }; }
    res.json({ season, seasonEnd: monthEndJst(), floors: TOWER_FLOORS, cleared, best: uid ? towerBest(uid) : 0,
      next: next && { ...next, cards: next.cards.map(cardView), reward: towerReward(next.floor, season) },
      bosses: Object.entries(TOWER_BOSSES).map(([f, x]) => ({ floor: Number(f), name: x.name, emoji: x.emoji, reward: towerReward(Number(f), season), cleared: cleared >= Number(f) })),
      ranking: top, me: mine });
  });

  // ======================= ミッション =======================
  const periods = (t = Date.now()) => ({ d: 'd:' + jstDay(t), w: 'w:' + jstDay(weekStartJst(t)) });
  const bump = (uid, ev, n = 1) => {
    if (!n) return;
    const p = periods();
    for (const [list, per] of [[DAILY, p.d], [WEEKLY, p.w]]) for (const m of list) if (m.ev === ev)
      db.prepare('INSERT INTO card_missions (user_id, period, mid, progress) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, period, mid) DO UPDATE SET progress = MIN(progress + ?, 100000)').run(uid, per, m.id, n, n);
  };
  const rowsOf = (uid, per) => Object.fromEntries(db.prepare('SELECT mid, progress, claimed FROM card_missions WHERE user_id = ? AND period = ?').all(uid, per).map((r) => [r.mid, r]));
  function achValues(uid) {
    const p = K.player(uid), o = K.owned(uid);
    const wins = db.prepare('SELECT (SELECT COUNT(*) FROM card_battles WHERE p1 = ? AND winner = 0) + (SELECT COUNT(*) FROM card_battles WHERE p2 = ? AND winner = 1) AS n').get(uid, uid).n;
    const hardIds = K.QUESTS.filter((q) => q.hard).map((q) => q.id);
    const quests = db.prepare('SELECT quest_id FROM card_quests WHERE user_id = ?').all(uid).filter((r) => hardIds.includes(r.quest_id)).length;
    return { a_wins: wins, a_cards: Object.keys(o).filter((id) => K.CARDS[id]).length, a_tower: towerBest(uid), a_lv20: Object.values(o).filter((lv) => lv >= K.MAX_LEVEL).length, a_quests: quests, a_rating: Math.max(p.best_rating || 0, p.rating) };
  }
  function missionsView(uid) {
    const p = periods(), dr = rowsOf(uid, p.d), wr = rowsOf(uid, p.w), ar = rowsOf(uid, 'ach'), vals = achValues(uid);
    const view = (m, r) => ({ id: m.id, name: m.name, goal: m.goal, progress: Math.min(m.goal, r?.progress || 0), claimed: !!r?.claimed, done: (r?.progress || 0) >= m.goal, reward: m.reward });
    const daily = DAILY.map((m) => view(m, dr[m.id]));
    return { medals: K.player(uid).medals,
      daily: { resetAt: dayStartJst() + D, list: daily, all: { ...DAILY_ALL, done: daily.every((m) => m.claimed), claimed: !!dr[DAILY_ALL.id]?.claimed } },
      weekly: { resetAt: weekStartJst() + 7 * D, list: WEEKLY.map((m) => view(m, wr[m.id])) },
      achievements: ACHIEVEMENTS.map((a) => { const got = ar[a.id]?.claimed || 0; return { id: a.id, name: a.name, unit: a.unit, value: vals[a.id], claimed: got, tiers: a.tiers.map(([goal, medals], i) => ({ goal, reward: { medals }, claimed: i < got, done: vals[a.id] >= goal })) }; }) };
  }
  const claimable = (uid) => { const v = missionsView(uid); return [...v.daily.list, ...v.weekly.list].filter((m) => m.done && !m.claimed).length + (v.daily.all.done && !v.daily.all.claimed ? 1 : 0)
    + v.achievements.reduce((a, x) => a + x.tiers.filter((t) => t.done && !t.claimed).length, 0); };
  app.get('/api/cards/missions', requireAuth, (req, res) => res.json(missionsView(req.user.id)));
  app.post('/api/cards/missions/claim', requireAuth, writeLimit, (req, res) => {
    const uid = req.user.id, id = String(req.body?.id || ''), p = periods();
    K.player(uid);
    let reward = null;
    db.exec('BEGIN');
    try {
      const d = DAILY.find((m) => m.id === id), w = WEEKLY.find((m) => m.id === id), a = ACHIEVEMENTS.find((x) => x.id === id);
      if (d || w) {
        const m = d || w, per = d ? p.d : p.w;
        const r = db.prepare('UPDATE card_missions SET claimed = 1 WHERE user_id = ? AND period = ? AND mid = ? AND claimed = 0 AND progress >= ?').run(uid, per, m.id, m.goal);
        if (!r.changes) throw new Error('まだ達成していないか、もう受けとりました');
        reward = m.reward;
      } else if (id === DAILY_ALL.id) {
        const dr = rowsOf(uid, p.d);
        if (!DAILY.every((m) => dr[m.id]?.claimed)) throw new Error('デイリーミッションをぜんぶ受けとると、もらえます');
        const r = db.prepare('INSERT OR IGNORE INTO card_missions (user_id, period, mid, progress, claimed) VALUES (?, ?, ?, 1, 1)').run(uid, p.d, DAILY_ALL.id);
        if (!r.changes) throw new Error('もう受けとりました');
        reward = DAILY_ALL.reward;
      } else if (a) {
        const got = rowsOf(uid, 'ach')[a.id]?.claimed || 0, tier = a.tiers[got], v = achValues(uid)[a.id];
        if (!tier || v < tier[0]) throw new Error('まだ達成していません');
        db.prepare('INSERT INTO card_missions (user_id, period, mid, progress, claimed) VALUES (?, \'ach\', ?, 0, 0) ON CONFLICT DO NOTHING').run(uid, a.id);
        const r = db.prepare('UPDATE card_missions SET claimed = claimed + 1, progress = ? WHERE user_id = ? AND period = \'ach\' AND mid = ? AND claimed = ?').run(v, uid, a.id, got);
        if (!r.changes) throw new Error('もう受けとりました');
        reward = { medals: tier[1] };
      } else throw new Error('そのミッションはありません');
      give(uid, reward, 'mission');
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); return res.status(400).json({ error: e.message }); }
    res.json({ got: reward, ...missionsView(uid) });
  });

  // ======================= メダル交換所 =======================
  const shopPeriod = (it) => (it.forever ? 'forever' : jstMonth());
  const boughtOf = (uid) => { const m = jstMonth(); return Object.fromEntries(db.prepare('SELECT item, period, n FROM card_shop WHERE user_id = ? AND period IN (?, \'forever\')').all(uid, m).map((r) => [r.item, r.n])); };
  const ssrChoices = () => K.CARD_LIST.filter((c) => c[3] === 'SSR' && K.isReleased(c[0]) && !K.isFes(c[0]) && !K.GACHA_ENDS[c[0]]).map((c) => c[0]);
  const mrChoices = () => { const live = new Set(K.questsNow().map((q) => q.reward)); return [...new Set(K.QUESTS.filter((q) => Date.now() >= q.end && K.isReleased(q.reward) && !live.has(q.reward)).map((q) => q.reward))]; };
  const choicesOf = (it) => (it.choose === 'ssr' ? ssrChoices() : it.choose === 'mr' ? mrChoices() : null);
  function shopView(uid) {
    const b = boughtOf(uid), p = K.player(uid);
    return { medals: p.medals, resetAt: monthEndJst(), items: SHOP.map((it) => ({ id: it.id, name: it.name, emoji: it.emoji, price: it.price, limit: it.limit, forever: !!it.forever, left: Math.max(0, it.limit - (b[it.id] || 0)),
      ...(it.choose ? { choices: choicesOf(it).map((id) => ({ ...cardView(K.statsOf(id, 1)), have: K.owned(uid)[id] || 0 })) } : {}) })) };
  }
  app.get('/api/cards/shop', requireAuth, (req, res) => res.json(shopView(req.user.id)));
  app.post('/api/cards/shop/buy', requireAuth, writeLimit, (req, res) => {
    const uid = req.user.id, it = SHOP.find((x) => x.id === String(req.body?.item || ''));
    if (!it) return res.status(400).json({ error: 'その品物はありません' });
    K.player(uid);
    let card = null;
    if (it.choose) { card = String(req.body?.card || ''); if (!choicesOf(it).includes(card)) return res.status(400).json({ error: 'そのカードはえらべません' }); }
    const per = shopPeriod(it);
    let got = null;
    db.exec('BEGIN');
    try {
      if (!db.prepare('UPDATE card_players SET medals = medals - ? WHERE user_id = ? AND medals >= ?').run(it.price, uid, it.price).changes) throw new Error(`メダルが足りません (${it.price} 枚)`);
      db.prepare('INSERT INTO card_shop (user_id, period, item, n) VALUES (?, ?, ?, 0) ON CONFLICT DO NOTHING').run(uid, per, it.id);
      if (!db.prepare('UPDATE card_shop SET n = n + 1 WHERE user_id = ? AND period = ? AND item = ? AND n < ?').run(uid, per, it.id, it.limit).changes) throw new Error(it.forever ? 'もう交換しました' : '今月の交換できる回数をこえています');
      if (it.give) give(uid, it.give, 'shop');
      if (it.title) give(uid, { title: it.title }, 'shop:' + it.id);
      if (card) got = K.addCopy(uid, card);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); return res.status(400).json({ error: e.message }); }
    console.log(`[cards] user ${uid} メダル交換所: ${it.id}${card ? ' ' + card : ''}`);
    res.json({ item: it.id, card: got, ...shopView(uid) });
  });

  // ======================= デッキ 3 枠 =======================
  const decksOf = (uid) => { const rows = Object.fromEntries(db.prepare('SELECT slot, name, deck FROM card_decks WHERE user_id = ?').all(uid).map((r) => [r.slot, r]));
    return Array.from({ length: DECK_SLOTS }, (_, i) => { const r = rows[i + 1]; return { slot: i + 1, name: r?.name || `デッキ${i + 1}`, deck: r ? JSON.parse(r.deck) : null }; }); };
  app.put('/api/cards/decks/:slot', requireAuth, writeLimit, (req, res) => {
    const uid = req.user.id, slot = Number(req.params.slot), d = req.body?.deck;
    if (!Number.isInteger(slot) || slot < 1 || slot > DECK_SLOTS) return res.status(400).json({ error: 'デッキの番号が正しくありません' });
    if (!K.validDeck(uid, d)) return res.status(400).json({ error: '持っているカードを 3 枚 (同じカードは 1 枚まで) えらんでください' });
    const name = cleanName(req.body?.name) || `デッキ${slot}`;
    db.prepare('INSERT INTO card_decks (user_id, slot, name, deck) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, slot) DO UPDATE SET name = excluded.name, deck = excluded.deck').run(uid, slot, name, JSON.stringify(d));
    if (req.body?.use) db.prepare('UPDATE card_players SET deck = ? WHERE user_id = ?').run(JSON.stringify(d), uid);
    res.json(K.me(uid));
  });
  app.post('/api/cards/decks/:slot/use', requireAuth, writeLimit, (req, res) => {
    const uid = req.user.id, slot = Number(req.params.slot), r = db.prepare('SELECT deck FROM card_decks WHERE user_id = ? AND slot = ?').get(uid, slot);
    if (!r) return res.status(404).json({ error: 'そのデッキはまだ保存されていません' });
    const d = JSON.parse(r.deck);
    if (!K.validDeck(uid, d)) return res.status(400).json({ error: 'このデッキには、いま持っていないカードが入っています。編集しなおしてください' });
    db.prepare('UPDATE card_players SET deck = ? WHERE user_id = ?').run(JSON.stringify(d), uid);
    res.json(K.me(uid));
  });

  // ======================= 対戦履歴 =======================
  const MODE_NAME = { easy: 'CPU (かんたん)', cpu: 'CPU (ふつう)', oni: 'CPU (鬼難)', quest: 'クエスト', random: 'レート戦', room: '友だち', tower: 'ぶんぼう塔' };
  app.get('/api/cards/history', requireAuth, (req, res) => {
    const uid = req.user.id, lim = Math.min(50, Math.max(1, Number(req.query.limit) || 30));
    const rows = db.prepare('SELECT * FROM (SELECT * FROM card_battles WHERE p1 = ? ORDER BY id DESC LIMIT ?) UNION ALL SELECT * FROM (SELECT * FROM card_battles WHERE p2 = ? ORDER BY id DESC LIMIT ?) ORDER BY id DESC LIMIT ?').all(uid, lim, uid, lim, lim);
    const users = new Map();
    const uv = (id) => { if (!id) return null; if (!users.has(id)) users.set(id, K.userView(id)); return users.get(id); };
    res.json({ list: rows.map((r) => {
      const me = r.p1 === uid ? 0 : 1, info = (() => { try { return JSON.parse(r.info || 'null') || {}; } catch { return {}; } })();
      const mine = JSON.parse((me === 0 ? r.d1 : r.d2) || 'null'), foeId = me === 0 ? r.p2 : r.p1;
      const foeDeck = JSON.parse((me === 0 ? r.d2 : r.d1) || 'null') || info.cpuDeck || null;
      return { id: r.id, mode: r.mode, modeName: MODE_NAME[r.mode] || r.mode, at: r.created_at, turns: r.turns,
        result: r.winner === -1 ? 'draw' : r.winner === me ? 'win' : 'lose', foe: uv(foeId), foeName: info.foeName || null,
        mine: (mine || []).filter((id) => typeof id === 'string'), foeDeck: (foeDeck || []).filter((id) => typeof id === 'string' && !id.startsWith('h:') && !id.startsWith('m:')),
        rating: info.rd ? info.rd[me] : null, floor: info.floor || null, quest: info.quest || null };
    }) });
  });

  // ======================= cards.js から呼ぶ =======================
  return {
    STAMPS, STAMP_MS, tierOf, TIERS: TIERS.map(({ id, name, icon, min, color }) => ({ id, name, icon, min: Number.isFinite(min) ? min : 0, color })),
    towerPrepare, decksOf, claimable,
    // ガチャを引いたとき
    onGacha(uid, n) { bump(uid, 'gacha', n); },
    // 対戦が終わったとき (人ごとに 1 回)。res: win / lose / draw。stats: { skills, kos }
    onBattleEnd(b, uid, i, res) {
      if (b.mode === 'trial') return {};
      const st = b.stats?.[i] || { skills: 0, kos: 0 }, real = b.state.turn >= 3 || res === 'win'; // すぐにこうさんした対戦は「対戦した」に数えない
      if (real) bump(uid, 'play');
      if (res === 'win') bump(uid, 'win');
      bump(uid, 'skill', st.skills); bump(uid, 'ko', st.kos);
      if (b.mode === 'random' && real) bump(uid, 'pvp');
      if (res === 'win' && (b.mode === 'oni' || (b.mode === 'quest' && b.quest?.hard))) bump(uid, 'hardwin');
      let tower = null;
      if (b.mode === 'tower') {
        tower = res === 'win' ? towerWin(uid, b) : { floor: b.extra?.tower?.floor, lost: true };
        if (tower?.reward) bump(uid, 'tower');
      }
      return { tower, missions: claimable(uid) };
    },
  };
}

module.exports = { install, towerFloor, TIERS, tierOf, STAMPS, TOWER_FLOORS, TOWER_BOSSES, towerLevel, towerBoost, towerSmart, towerRarities, towerReward, DAILY, WEEKLY, ACHIEVEMENTS, SHOP, hashStr, mulberry, jstMonth };
