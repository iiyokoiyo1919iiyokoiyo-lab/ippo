// 神域ダービー (競馬) — 競走馬のデータ (作る・総合評価・血統・称号・年齢と引退・ランキング・保存の形)。UMD
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./hr-config.js'), require('./hr-draw.js'));
  else root.HR_HORSE = factory(root.HR_CONFIG, root.HR_DRAW);
})(typeof self !== 'undefined' ? self : this, function (C, D) {
  'use strict';
  const IDS = C.STATS.map((s) => s.id);
  const clamp = D.clamp;

  // 総合点 (能力 + 適性の広さ) → ランク
  function scoreOf(h) {
    let s = 0; for (const id of IDS) s += h.stats[id] * C.SCORE_W[id];
    const a = h.apt, best = Math.max(...Object.values(a.dist)), wide = Object.values(a.dist).filter((v) => v >= 2).length;
    s += (best - 2) * 1.2 + (wide - 1) * 0.8 + (Math.max(a.turf, a.dirt) - 2) * 0.8 + (a.wet - 1) * 0.6;
    return Math.round(s * 10) / 10;
  }
  function rankOf(score) { let r = 'G'; for (const [n, min] of C.RANKS) if (score >= min) r = n; return r; }
  const RANK_ORDER = C.RANKS.map((r) => r[0]);
  const rankIndex = (r) => RANK_ORDER.indexOf(r);

  function randomName(rnd, taken) {
    for (let i = 0; i < 40; i++) { const n = rnd.pick(C.NAME_A) + rnd.pick(C.NAME_B); if (!taken || !taken.has(n)) return n; }
    return rnd.pick(C.NAME_A) + rnd.pick(C.NAME_B) + rnd.int(2, 9);
  }
  function randomApt(rnd) {
    const peak = rnd.int(0, 3), dist = {};
    C.DIST.forEach((d, i) => { const gap = Math.abs(i - peak); dist[d.id] = clamp(3 - gap - (rnd() < 0.35 ? 1 : 0) + (rnd() < 0.12 ? 1 : 0), 0, 3); });
    const turfFirst = rnd() < 0.62;
    return { dist, turf: turfFirst ? rnd.int(2, 3) : rnd.int(0, 2), dirt: turfFirst ? rnd.int(0, 2) : rnd.int(2, 3), wet: rnd.int(0, 3) };
  }

  // 新しい馬 (能力はこのあと抽選でふやす)。sire/dam があれば血統から能力のはじまりと適性を受けつぐ
  function create(rnd, o) {
    o = o || {};
    const sire = o.sire || null, dam = o.dam || null, I = C.INHERIT;
    const stats = {}; let apt, style, mutations = [];
    if (sire && dam) {
      for (const id of IDS) stats[id] = clamp(Math.round(I.base + ((sire.stats[id] + dam.stats[id]) / 2) * I.rate + rnd.normal() * I.sd), 5, 60);
      if (rnd() < I.mutate) { const id = rnd.pick(IDS), d = (rnd() < 0.55 ? 1 : -1) * Math.round(I.mutateAmp * (0.5 + rnd())); stats[id] = clamp(stats[id] + d, 5, 70); mutations.push({ id, d }); }
      const pickApt = (a, b) => { let v = rnd() < 0.5 ? a : b; if (rnd() < I.aptShift) v += rnd() < 0.5 ? 1 : -1; return clamp(v, 0, 3); };
      apt = { dist: {}, turf: pickApt(sire.apt.turf, dam.apt.turf), dirt: pickApt(sire.apt.dirt, dam.apt.dirt), wet: pickApt(sire.apt.wet, dam.apt.wet) };
      for (const d of C.DIST) apt.dist[d.id] = pickApt(sire.apt.dist[d.id], dam.apt.dist[d.id]);
      style = rnd() < I.styleKeep ? (rnd() < 0.5 ? sire.style : dam.style) : rnd.pick(C.STYLES);
    } else {
      for (const id of IDS) stats[id] = clamp(C.BASE + rnd.int(-4, 4), 0, 100);
      apt = randomApt(rnd); style = rnd.pick(C.STYLES);
    }
    const h = {
      id: o.id, name: o.name || randomName(rnd, o.taken), no: o.no || 0, sex: o.sex || (rnd() < 0.5 ? '牡' : '牝'), age: 3,
      stats, apt, style, sire: sire ? sire.id : null, dam: dam ? dam.id : null, gen: sire && dam ? Math.max(sire.gen || 1, dam.gen || 1) + 1 : 1,
      draws: 0, done: false, rank: 'G', score: 0, bestRank: 'G', titles: [], mutations, retired: false, born: o.now || 0,
      rec: { starts: 0, wins: 0, g1: 0, earn: 0, streak: 0, bestStreak: 0, places: [0, 0, 0], long: 0, turfG1: 0, dirtW: 0, wire: 0, comeback: 0, history: [] },
      face: o.face != null ? o.face : rnd.int(0, 3), sprite: rnd.int(0, 3),
    };
    refresh(h);
    return h;
  }
  function refresh(h) {
    h.score = scoreOf(h); h.rank = rankOf(h.score);
    if (rankIndex(h.rank) > rankIndex(h.bestRank || 'G')) h.bestRank = h.rank;
    return h;
  }
  // 抽選を 1 回 (20 回まで)
  function drawStep(h, rnd, setting) {
    if (h.done || h.draws >= C.DRAWS) return null;
    const r = D.drawOnce(rnd, setting), real = D.apply(h.stats, r.gains);
    h.draws++; refresh(h);
    if (h.draws >= C.DRAWS) finalize(h);
    return { gains: real, jackpot: r.jackpot, left: C.DRAWS - h.draws };
  }
  function finalize(h) {
    h.done = true; refresh(h);
    const bt = C.BIRTH_TITLE[h.rank]; if (bt && !h.titles.includes(bt)) h.titles.push(bt);
    return h;
  }

  // 実績からの称号 (レースのあとに確かめる)
  function titlesFor(h) {
    const r = h.rec, s = h.stats, out = [];
    if (s.spd >= 95 && r.wins >= 3) out.push('神速の覇者');
    if (r.turfG1 >= 3) out.push('芝の絶対王者');
    if (h.style === '追込' && r.comeback >= 2) out.push('不屈の追込馬');
    if (r.long >= 3) out.push('長距離の怪物');
    if (h.style === '逃げ' && r.wire >= 3) out.push('稀代の逃亡者');
    if (r.dirtW >= 3) out.push('砂の帝王');
    if (r.starts >= 5 && r.wins === r.starts) out.push('無敗の王');
    if (r.g1 >= 5) out.push('G1 の申し子');
    if (r.bestStreak >= 6) out.push('連勝街道');
    return out;
  }
  function addTitles(h) { const add = []; for (const t of titlesFor(h)) if (!h.titles.includes(t)) { h.titles.push(t); add.push(t); } return add; }

  // レースの記録を足す (出走・勝利・連勝・年齢)
  function record(h, res) {
    const r = h.rec;
    r.starts++; r.earn += res.reward;
    if (res.place <= 3) r.places[res.place - 1]++;
    if (res.place === 1) {
      r.wins++; r.streak++; r.bestStreak = Math.max(r.bestStreak, r.streak);
      if (res.grade === 'G1') { r.g1++; if (res.surface === 'turf') r.turfG1++; }
      if (res.distance >= 2401) r.long++;
      if (res.surface === 'dirt') r.dirtW++;
      if (res.wire) r.wire++;
      if (res.comeback) r.comeback++;
    } else r.streak = 0;
    r.history.unshift({ at: res.at, race: res.raceName, grade: res.grade, place: res.place, field: res.field, time: res.time, reward: res.reward, dist: res.distance, surface: res.surface, going: res.going });
    if (r.history.length > 40) r.history.length = 40;
    if (r.starts % C.RACES_PER_YEAR === 0) h.age++;
    const newTitles = addTitles(h);
    if (h.age >= C.RETIRE_AGE) h.retired = true;
    return newTitles;
  }
  const canRetire = (h) => !h.retired && h.done && h.rec.starts >= C.RETIRE_MIN_STARTS;

  // 血統の特徴 (いちばん強い能力が親子でつづいているか・適性の傾向)
  function lineageNotes(h, get) {
    const anc = [h], q = [[h, 0]];
    while (q.length) { const [x, d] = q.shift(); if (d >= 3) continue; for (const pid of [x.sire, x.dam]) { const p = pid != null && get(pid); if (p) { anc.push(p); q.push([p, d + 1]); } } }
    const avg = {}; for (const id of IDS) avg[id] = Math.round(anc.reduce((s, a) => s + a.stats[id], 0) / anc.length);
    const top = IDS.slice().sort((a, b) => avg[b] - avg[a]);
    const name = (id) => C.STATS.find((s) => s.id === id).name;
    const notes = [`${name(top[0])}と${name(top[1])}にすぐれた血統`];
    const dAvg = C.DIST.map((d) => [d.name, anc.reduce((s, a) => s + a.apt.dist[d.id], 0) / anc.length]).sort((a, b) => b[1] - a[1]);
    notes.push(`${dAvg[0][0]}向きの血`);
    const turf = anc.reduce((s, a) => s + a.apt.turf - a.apt.dirt, 0);
    notes.push(turf >= 0 ? '芝を得意とする家系' : 'ダートを得意とする家系');
    const g1 = anc.slice(1).reduce((s, a) => s + (a.rec ? a.rec.g1 : 0), 0);
    if (g1) notes.push(`祖先の G1 勝利 ${g1} 勝`);
    const styles = {}; anc.forEach((a) => (styles[a.style] = (styles[a.style] || 0) + 1));
    notes.push(`${Object.entries(styles).sort((a, b) => b[1] - a[1])[0][0]}の多い血統`);
    return { notes, avg, size: anc.length };
  }

  // 血統のはじまりの馬 (架空の名馬。引退馬としていつでも親にできる)
  function foundation(rnd, nextId) {
    const out = [];
    const mk = (name, sex, lv, style, g1) => {
      const h = create(rnd, { name, sex, id: nextId() });
      for (const id of IDS) h.stats[id] = clamp(Math.round(lv + rnd.normal() * 7), 30, 98);
      h.style = style; h.draws = C.DRAWS; finalize(h); h.retired = true; h.foundation = true;
      h.rec.starts = 12; h.rec.wins = Math.round(g1 * 1.6 + 2); h.rec.g1 = g1; h.rec.earn = h.rec.wins * 5000;
      out.push(h); return h;
    };
    // 祖父母 → 親 の 2 代 (血統表に祖先が出るように)
    const gs = [mk('アマツノカゼ', '牡', 80, '先行', 4), mk('ミコトヒメ', '牝', 74, '差し', 2), mk('コハクオウ', '牡', 78, '追込', 3), mk('ヤミノツキ', '牝', 70, '逃げ', 1)];
    const s1 = mk('シンイキテイオー', '牡', 84, '先行', 6); s1.sire = gs[0].id; s1.dam = gs[1].id; s1.gen = 2;
    const d1 = mk('サクラノミヤ', '牝', 78, '差し', 3); d1.sire = gs[2].id; d1.dam = gs[3].id; d1.gen = 2;
    mk('ギンガノハヤテ', '牡', 76, '逃げ', 2); mk('ルリノハナ', '牝', 72, '先行', 1);
    out.forEach(refresh);
    return out;
  }

  // ランキング (引退馬もふくめる)
  const RANKING = [
    { id: 'wins', name: '通算勝利', val: (h) => h.rec.wins, fmt: (v) => v + ' 勝' },
    { id: 'g1', name: 'G1 勝利', val: (h) => h.rec.g1, fmt: (v) => v + ' 勝' },
    { id: 'earn', name: '獲得玉', val: (h) => h.rec.earn, fmt: (v) => v.toLocaleString() + ' 玉' },
    { id: 'rank', name: '最高評価', val: (h) => rankIndex(h.bestRank || h.rank) * 1000 + h.score, fmt: (v, h) => h.bestRank || h.rank },
    { id: 'streak', name: '最高連勝', val: (h) => h.rec.bestStreak, fmt: (v) => v + ' 連勝' },
    { id: 'starts', name: '出走回数', val: (h) => h.rec.starts, fmt: (v) => v + ' 戦' },
  ];
  function ranking(horses, key, limit) {
    const R = RANKING.find((r) => r.id === key) || RANKING[0];
    return horses.filter((h) => h.done && !h.foundation).sort((a, b) => R.val(b) - R.val(a) || b.score - a.score).slice(0, limit || 50).map((h) => ({ h, v: R.val(h), text: R.fmt(R.val(h), h) }));
  }

  return { create, refresh, drawStep, finalize, scoreOf, rankOf, rankIndex, RANK_ORDER, titlesFor, addTitles, record, canRetire, lineageNotes, foundation, RANKING, ranking, randomName, IDS };
});
