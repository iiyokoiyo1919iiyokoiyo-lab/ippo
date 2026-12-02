// 神域ノ刻 — 成長・イベント・ミッション・記録 (抽選エンジンとは別。大当たりの確率は変えない)
// 報酬 (ゲームの中の玉) と経験値はここの PROG で一元管理する。UMD (Node でも読める)
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PC_PROGRESS = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const PROG = {
    xp: { spin: 1, reach: 3, hit: 40, rushHit: 25, upperHit: 40, rushIn: 60, upperIn: 120, mission: 0 },
    // レベル n → n+1 に要る経験値
    need: (lv) => Math.round(60 * Math.pow(lv, 1.35)),
    levelReward: (lv) => 150 + lv * 50, // レベルアップでもらえる玉
    // キャリアの称号 (レベルの下限)
    titles: [[1, '見習い'], [5, '修行者'], [10, '剣士'], [16, '神官'], [24, '守護者'], [33, '英雄'], [45, '神域の使者'], [60, '神']],
    // イベント
    milestone: { every: 100, reward: 300 },          // 総回転 100 回ごと: ボーナスイベント
    rescue: { spins: 400, reward: 1500 },            // 当たりなしが 400 回つづく: 救済イベント (1 回の初当たりまでに 1 回)
    chance: { onReachMiss: 0.18, spins: 15, perSpin: 4, xpMul: 2 }, // リーチはずれのあと: チャンスタイム (特殊モード)
    // ミッション (いつも 3 つ。達成で玉と経験値)
    missionKinds: [
      { id: 'spins', text: (n) => `${n} 回転する`, n: [50, 100, 200], reward: (n) => n * 3, xp: (n) => n },
      { id: 'reach', text: (n) => `リーチを ${n} 回見る`, n: [3, 5, 10], reward: (n) => n * 80, xp: (n) => n * 8 },
      { id: 'hit', text: (n) => `大当たりを ${n} 回引く`, n: [1, 2, 3], reward: (n) => n * 600, xp: (n) => n * 40 },
      { id: 'rushIn', text: () => 'RUSH に突入する', n: [1], reward: () => 1200, xp: () => 80 },
      { id: 'chain', text: (n) => `RUSH で ${n} 連する`, n: [3, 5, 10], reward: (n) => n * 300, xp: (n) => n * 15 },
      { id: 'chance', text: () => 'チャンスタイムに入る', n: [1], reward: () => 400, xp: () => 30 },
    ],
    historyMax: 60,
  };

  function create() {
    return { v: 1, lv: 1, xp: 0, rescueUsed: false, sinceHit: 0, chance: 0, missions: [], seq: 1,
      rec: { totalOut: 0, bestPoints: 0, bestRush: 0, maxChain: 0, spins: 0, hits: 0, rushIn: 0, upperIn: 0, events: 0, missions: 0, levelUps: 0, eventOut: 0 },
      history: [] };
  }
  const titleOf = (lv) => { let t = PROG.titles[0][1]; for (const [m, n] of PROG.titles) if (lv >= m) t = n; return t; };

  function newMission(p, rnd) {
    const used = new Set(p.missions.map((m) => m.kind));
    const kinds = PROG.missionKinds.filter((k) => !used.has(k.id));
    const k = kinds[Math.floor(rnd() * kinds.length)] || PROG.missionKinds[0];
    const n = k.n[Math.min(k.n.length - 1, Math.floor(rnd() * k.n.length) + (p.lv >= 15 ? 1 : 0))];
    return { id: p.seq++, kind: k.id, n, got: 0, text: k.text(n), reward: k.reward(n), xp: k.xp(n) };
  }
  function fillMissions(p, rnd) { while (p.missions.length < 3) p.missions.push(newMission(p, rnd)); }

  // 出来事を受けとって、成長・イベント・ミッションを進める。返り値: 画面に出すもの (玉は呼んだ側が足す)
  // ev: { type: 'spin'|'reach'|'hit'|'rushIn'|'upperIn'|'rushEnd'|'points', ... }
  function onEvent(p, ev, rnd) {
    rnd = rnd || Math.random;
    const out = { balls: 0, pops: [], events: [], levelUps: [], done: [] };
    const addXp = (n) => {
      p.xp += Math.round(n * (p.chance > 0 ? PROG.chance.xpMul : 1));
      while (p.xp >= PROG.need(p.lv)) { p.xp -= PROG.need(p.lv); p.lv++; const r = PROG.levelReward(p.lv); out.balls += r; out.levelUps.push({ lv: p.lv, reward: r, title: titleOf(p.lv) }); p.rec.levelUps++; log(p, 'level', `レベル ${p.lv} (${titleOf(p.lv)})`, r); }
    };
    const progress = (kind, add, setTo) => {
      for (const m of p.missions) if (m.kind === kind) { m.got = setTo != null ? Math.max(m.got, setTo) : m.got + add; }
      for (const m of p.missions.slice()) if (m.got >= m.n) {
        p.missions.splice(p.missions.indexOf(m), 1); out.balls += m.reward; out.done.push(m); p.rec.missions++; addXp(m.xp);
        log(p, 'mission', `ミッション達成: ${m.text}`, m.reward);
      }
    };
    switch (ev.type) {
      case 'spin': {
        p.rec.spins++; p.sinceHit++; addXp(PROG.xp.spin); progress('spins', 1);
        if (p.chance > 0) { p.chance--; out.balls += PROG.chance.perSpin; out.pops.push({ text: `+${PROG.chance.perSpin}`, kind: 'chance' }); if (!p.chance) out.events.push({ kind: 'chanceEnd', text: 'チャンスタイム終了' }); }
        if (p.rec.spins % PROG.milestone.every === 0) { out.balls += PROG.milestone.reward; p.rec.events++; out.events.push({ kind: 'bonus', text: `${p.rec.spins} 回転ボーナス`, reward: PROG.milestone.reward }); log(p, 'event', `${p.rec.spins} 回転ボーナス`, PROG.milestone.reward); }
        if (!p.rescueUsed && p.sinceHit >= PROG.rescue.spins) { p.rescueUsed = true; out.balls += PROG.rescue.reward; p.rec.events++; out.events.push({ kind: 'rescue', text: '神域の加護 (救済ボーナス)', reward: PROG.rescue.reward }); log(p, 'event', '神域の加護 (救済ボーナス)', PROG.rescue.reward); }
        break;
      }
      case 'reach':
        addXp(PROG.xp.reach); progress('reach', 1);
        if (!ev.hit && p.chance <= 0 && rnd() < PROG.chance.onReachMiss) { p.chance = PROG.chance.spins; p.rec.events++; out.events.push({ kind: 'chance', text: `チャンスタイム突入 (${PROG.chance.spins} 回転)` }); progress('chance', 1); log(p, 'event', 'チャンスタイム突入', 0); }
        break;
      case 'hit':
        p.rec.hits++; p.sinceHit = 0; p.rescueUsed = false;
        addXp(ev.from === 'normal' ? PROG.xp.hit : ev.from === 'upper' ? PROG.xp.upperHit : PROG.xp.rushHit); progress('hit', 1);
        p.rec.totalOut += ev.pt || 0;
        if (ev.from === 'normal') log(p, 'hit', '大当たり', ev.pt || 0);
        break;
      case 'rushIn': p.rec.rushIn++; addXp(PROG.xp.rushIn); progress('rushIn', 1); log(p, 'rush', 'RUSH 突入', 0); break;
      case 'upperIn': p.rec.upperIn++; addXp(PROG.xp.upperIn); log(p, 'upper', '神域覚醒・極 突入', 0); break;
      case 'chain': p.rec.maxChain = Math.max(p.rec.maxChain, ev.chain); progress('chain', 0, ev.chain); break;
      case 'rushEnd': p.rec.maxChain = Math.max(p.rec.maxChain, ev.chain); p.rec.bestRush = Math.max(p.rec.bestRush, ev.pts); log(p, 'rushEnd', `RUSH 終了 ${ev.chain}連`, ev.pts); break;
      case 'points': p.rec.bestPoints = Math.max(p.rec.bestPoints, Math.floor(ev.points)); break;
    }
    p.rec.eventOut += out.balls;
    fillMissions(p, rnd);
    return out;
  }
  function log(p, kind, text, pts) { p.history.unshift({ at: Date.now(), kind, text, pts }); if (p.history.length > PROG.historyMax) p.history.length = PROG.historyMax; }
  function restore(raw) { if (!raw || raw.v !== 1 || !raw.rec) return null; return raw; }
  // 世界ランキングに送る値
  const scoreOf = (p) => ({ level: p.lv, xp: p.xp, totalOut: p.rec.totalOut, bestPoints: p.rec.bestPoints, bestRush: p.rec.bestRush, maxChain: p.rec.maxChain, spins: p.rec.spins, hits: p.rec.hits, rushIn: p.rec.rushIn });

  return { PROG, create, restore, onEvent, fillMissions, titleOf, scoreOf };
});
