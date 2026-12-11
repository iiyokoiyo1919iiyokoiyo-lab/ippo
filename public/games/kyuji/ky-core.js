// 球児ロード — 計算 (ブラウザと Node で共通・UMD)。演出はこの結果を見せるだけ
//   1 年に 1 回スロットを回して成長する (小1〜高3 の 12 回 + 大学に進めば 4 回)。成長の色 白 < 青 < 緑 < 赤 < 金 < 虹
//   見えない「素質」(設定 1〜6) と「成長の型」(早熟・ふつう・晩成) で色の出やすさと伸びが変わる
//   分かれ道 (小6 → 中学・中3 → 高校)・高校での立場・高3 夏の大会・ドラフト・大学
//   順位は同じ学年の高校球児 COHORT 人の中で何位か (同じ計算でたくさんの人生を作って比べる)
(function (root, factory) { const m = factory(); if (typeof module === 'object' && module.exports) module.exports = m; else root.KY = m; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const COHORT = 42000; // 高校 1 学年の球児の数の目安 (高野連の硬式部員 約 12.7 万人 ÷ 3)
  const GRADES = ['小学1年', '小学2年', '小学3年', '小学4年', '小学5年', '小学6年', '中学1年', '中学2年', '中学3年', '高校1年', '高校2年', '高校3年'];
  const COLLEGE = ['大学1年', '大学2年', '大学3年', '大学4年'];
  const TIERS = [
    { key: 'w', name: '白', pts: 0, color: '#c9cfdc' },
    { key: 'b', name: '青', pts: 2, color: '#3b8cff' },
    { key: 'g', name: '緑', pts: 3, color: '#2fcf73' },
    { key: 'r', name: '赤', pts: 5, color: '#ff4057' },
    { key: 'y', name: '金', pts: 8, color: '#ffc531' },
    { key: 'x', name: '虹', pts: 13, color: 'rainbow' },
  ];
  // 素質 (設定) ごと: 能力 1 つぶんの色の重み (白 青 緑 赤 金 虹)・伸びの倍率 pm・金で確変に入る確率 kIn・確変の継続率 kCont・その設定になる割合
  //   設定が高いほど、いい色が出やすく・よく伸び・確変に入りやすく続きやすい
  const SETTINGS = [
    { w: [34, 37, 19, 8, 1.9, 0.07], pm: 0.88, kIn: 0.06, kCont: 0.45, rate: 25 },
    { w: [31, 36, 20.5, 9.5, 2.5, 0.1], pm: 0.94, kIn: 0.07, kCont: 0.5, rate: 30 },
    { w: [27, 35, 22, 11.5, 3.2, 0.16], pm: 1, kIn: 0.08, kCont: 0.55, rate: 25 },
    { w: [23, 33, 24, 14, 4.3, 0.28], pm: 1.08, kIn: 0.1, kCont: 0.62, rate: 13 },
    { w: [19, 31, 25, 16.5, 5.6, 0.45], pm: 1.16, kIn: 0.12, kCont: 0.68, rate: 5 },
    { w: [15, 28, 26, 19, 7.4, 0.75], pm: 1.26, kIn: 0.15, kCont: 0.75, rate: 2 },
  ];
  const TYPES = [
    { key: 'early', name: '早熟', rate: 25, mult: (g) => (g < 9 ? 1.3 : g < 12 ? 0.75 : 0.6) },
    { key: 'normal', name: 'ふつう', rate: 50, mult: () => 1 },
    { key: 'late', name: '晩成', rate: 25, mult: (g) => (g < 9 ? 0.75 : g < 12 ? 1.3 : 1.45) },
  ];
  // 進んだ先: 金・虹の出やすさ (gy)・伸びの倍率 (pm)
  const PATHS = {
    club: { name: '少年野球チーム', gy: 1, pm: 1 },
    strongJr: { name: '強豪クラブ (硬式)', gy: 1.35, pm: 1.08, starter: '3人に1人' },
    bukatsu: { name: '中学の野球部', gy: 1, pm: 1, starter: '3人に2人' },
    elite: { name: '強豪私立', gy: 1.45, pm: 1.12, starter: '5人に1人' },
    public: { name: '地元の公立', gy: 1, pm: 1, starter: '2人に1人' },
    univ: { name: '大学の野球部', gy: 1.1, pm: 1, starter: '' },
  };
  // 確変: 虹が出たら必ず・金が出たら設定の kIn で入る。確変中は能力ごとに青以上 (この重み)・年の終わりに設定の kCont で続く (確変中に虹が出たら継続確定)
  const KAKU = { w: [0, 8, 26, 38, 22, 6] };
  const INJURY = 0.035; // ケガで伸びが止まる年 (全部の能力 −2・確変中はなし)
  const STATS = { B: ['ミート', 'パワー', '走力', '肩', '守備'], P: ['球速', 'コントロール', 'スタミナ', '変化球', '守備'] };
  const POS = { B: ['捕手', '一塁手', '二塁手', '三塁手', '遊撃手', '左翼手', '中堅手', '右翼手'], P: ['投手'] };

  function rng(seed) { let a = seed >>> 0 || 1; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const pickW = (r, w) => { const s = w.reduce((a, b) => a + b, 0); let x = r() * s; for (let i = 0; i < w.length; i++) { x -= w[i]; if (x < 0) return i; } return w.length - 1; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // 1 人の人生を始める
  function newLife(r, opt = {}) {
    const kind = opt.kind === 'P' ? 'P' : 'B';
    const set = opt.set != null ? opt.set : pickW(r, SETTINGS.map((s) => s.rate));
    const type = opt.type != null ? opt.type : pickW(r, TYPES.map((t) => t.rate));
    const stats = Array.from({ length: 5 }, () => 8 + Math.floor(r() * 12));
    return { kind, pos: opt.pos || POS[kind][Math.floor(r() * POS[kind].length)], set, type, stats, g: 0, path: 'club', rush: 0, rushes: 0, rainbows: 0, golds: 0, injuries: 0, log: [], college: false, done: false };
  }
  const ovr = (L) => Math.round(L.stats.reduce((a, b) => a + b, 0) / L.stats.length);

  // 1 年ぶん: 5 つの能力がそれぞれ色を引いて伸びる (結果は L.log に入れて返す)。force で全部の能力の色を決めて呼べる (確認用)
  function spin(L, r, force) {
    const gi = L.g, college = gi >= GRADES.length;
    const path = PATHS[L.path], S = SETTINGS[L.set];
    const inKaku = L.rush > 0;
    const injured = force == null && !inKaku && gi >= 4 && r() < INJURY;
    const mult = TYPES[L.type].mult(gi) * path.pm * S.pm * (college ? 0.7 : 1);
    const before = ovr(L), tiers = [], gains = [];
    for (let i = 0; i < L.stats.length; i++) {
      let t;
      if (force != null) t = force;
      else if (injured) t = 0;
      else if (inKaku) t = pickW(r, KAKU.w);
      else { const w = S.w.slice(); w[4] *= path.gy; w[5] *= path.gy; t = pickW(r, w); }
      let g = injured ? -2 : t ? Math.max(1, Math.round(TIERS[t].pts * mult * (0.75 + r() * 0.5))) : 0;
      const nv = clamp(L.stats[i] + g, 1, 99); g = nv - L.stats[i]; L.stats[i] = nv;
      tiers.push(t); gains.push(g);
      if (t === 5) L.rainbows++; if (t === 4) L.golds++;
    }
    const after = ovr(L), top = Math.max(...tiers);
    const nRb = tiers.filter((t) => t === 5).length, nGd = tiers.filter((t) => t === 4).length;
    let kaku = null, why = null, sure = false;
    if (inKaku) {
      if (nRb) { sure = true; L.rush++; kaku = 'cont'; }
      else if (r() < S.kCont) { L.rush++; kaku = 'cont'; }
      else { L.rush = 0; kaku = 'end'; }
    } else if (nRb) { L.rush = 1; L.rushes++; kaku = 'start'; why = 'rainbow'; }
    else if (nGd) { let hit = false; for (let k = 0; k < nGd; k++) if (r() < S.kIn) hit = true; if (hit) { L.rush = 1; L.rushes++; kaku = 'start'; why = 'gold'; } }
    if (injured) L.injuries++;
    const ev = { g: gi, grade: college ? COLLEGE[gi - GRADES.length] : GRADES[gi], tier: top, tiers, gains, gain: after - before, before, after, injured, rush: kaku, why, sure, inRush: inKaku };
    L.log.push(ev); L.g++;
    return ev;
  }

  // 学年ごとの総合の分布 (同じ学年の人と比べるため)。たくさんの人生を作って並べる
  let DIST = null;
  function cohort(n = 12000, seed = 20261210) {
    if (DIST) return DIST;
    const r = rng(seed), byG = Array.from({ length: GRADES.length + 1 }, () => []), finals = [];
    const lives = [];
    for (let k = 0; k < n; k++) { const L = newLife(r); lives.push(L); byG[0].push(ovr(L)); }
    // 学年ごとに回して、分かれ道はその時点の順位で決める (みんながふつうに選ぶとして)
    for (let gi = 0; gi < GRADES.length; gi++) {
      if (gi === 6 || gi === 9) {
        const arr = lives.map(ovr).sort((a, b) => a - b), q = (p) => arr[Math.floor(arr.length * p)];
        const th = gi === 6 ? q(0.85) : q(0.88);
        for (const L of lives) { const top = ovr(L) >= th; L.path = gi === 6 ? (top && r() < 0.6 ? 'strongJr' : 'bukatsu') : (top && r() < 0.65 ? 'elite' : 'public'); }
      }
      for (const L of lives) { spin(L, r); byG[gi + 1].push(ovr(L)); }
    }
    DIST = { byG: byG.map((a) => a.sort((x, y) => x - y)), finals: null, n, lives };
    for (const L of lives) { L.res = finish(L, r, { auto: true }); finals.push(L.res.score); }
    DIST.finals = finals.sort((a, b) => a - b);
    return DIST;
  }
  // 同じ学年の上位何 % か (0〜1)
  function topShare(sorted, v) { let lo = 0, hi = sorted.length; while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] <= v) lo = m + 1; else hi = m; } return 1 - lo / sorted.length; }
  const rankOf = (score) => { const D = cohort(); return Math.max(1, Math.round(topShare(D.finals, score) * COHORT) + 1); };

  // 分かれ道: いまの総合が上位 15% (小6 のあと)・上位 12% (中3 のあと) ならさそいが来る
  function offer(L) {
    const D = cohort(), share = topShare(D.byG[L.g], ovr(L));
    if (L.g === 6) return share <= 0.15 ? { at: 'jr', share, choices: ['strongJr', 'bukatsu'] } : { at: 'jr', share, choices: ['bukatsu'] };
    if (L.g === 9) return share <= 0.12 ? { at: 'hs', share, choices: ['elite', 'public'] } : { at: 'hs', share, choices: ['public'] };
    return null;
  }
  // 高校・中学での立場 (同じ学年の中の順位とチーム)
  function roleOf(L, gi) {
    const D = cohort(), share = topShare(D.byG[gi + 1], L.stats ? ovr(L) : 0);
    const P = L.kind === 'P';
    const T = L.path === 'elite' ? [0.006, 0.02, 0.08] : L.path === 'public' ? [0.03, 0.2, 0.55] : L.path === 'strongJr' ? [0.01, 0.04, 0.1] : [0.06, 0.35, 0.7];
    if (share <= T[0]) return { key: 'top', name: P ? 'エース' : '4番', share };
    if (share <= T[1]) return { key: 'starter', name: P ? '先発の一角' : 'スタメン', share };
    if (share <= T[2]) return { key: 'bench', name: 'ベンチ入り', share };
    return { key: 'out', name: 'ベンチ外', share };
  }
  // 高3 夏の大会 → 進路 → (大学) → ドラフト。auto のときは迷わず進む (順位の計算用)
  const ROUNDS = ['1回戦', '2回戦', '3回戦', '準々決勝', '準決勝', '決勝'];
  function summer(L, r) {
    const role = roleOf(L, 11), o = ovr(L), elite = L.path === 'elite';
    // 地方大会を勝ちぬく見込み (強豪は高い)
    let p = elite ? 0.3 + (role.key === 'top' ? 0.12 : role.key === 'starter' ? 0.06 : 0) : 0.0035 + (role.key === 'top' ? 0.02 + Math.max(0, o - 70) * 0.004 : 0);
    const koshien = r() < p;
    let local, kRes = null;
    if (koshien) {
      local = '優勝';
      const str = elite ? 0.55 : 0.4; let w = 0; while (w < 6 && r() < str + (role.key === 'top' ? 0.05 : 0)) w++;
      kRes = w >= 6 ? '全国優勝' : w === 5 ? '準優勝' : ROUNDS[w] + (w ? '敗退' : '敗退');
    } else { const k = pickW(r, elite ? [10, 25, 30, 20, 15] : [45, 30, 15, 7, 3]); local = ['初戦敗退', '3回戦敗退', 'ベスト16', 'ベスト8', '準優勝'][k]; }
    return { role, local, koshien: koshien && role.key !== 'out', koshienTeam: koshien, kRes };
  }
  // ドラフト: 同じ学年の高3 の中の順位 (上位何 %) で決まる (色の出方を変えても割合がくずれないように)。甲子園に出ると少し有利
  //   高卒は目安 年 55 人・大卒 / 社会人も合わせて 1 学年で 約 1/300
  const DRAFT = { hs: [[0.0008, 0.8], [0.002, 0.3], [0.005, 0.08], [0.011, 0.015]], col: [[0.0002, 0.85], [0.0006, 0.3], [0.0015, 0.08], [0.0035, 0.015]] };
  function draft(L, r, stage) {
    const D = cohort(), sh = topShare(D.byG[GRADES.length], ovr(L)) * (L.sum && L.sum.koshien ? 0.6 : 1);
    const T = DRAFT[stage]; let p = 0;
    for (const [lim, q] of T) if (sh <= lim) { p = q; break; }
    if (r() >= p) return null;
    const ikusei = sh > T[0][0] && r() < 0.5;
    const round = ikusei ? 1 + Math.floor(r() * 4) : clamp(Math.round(1 + Math.log2(Math.max(1, sh / T[0][0])) * 1.3 + r() * 1.6), 1, 7);
    return { ikusei, round };
  }
  // プロのあと (総合からおおまかに)
  function proCareer(L, r, d) {
    const o = ovr(L), P = L.kind === 'P';
    const lvl = clamp((o - 70) / 29 + (d.ikusei ? -0.25 : 0) + (r() - 0.5) * 0.5, 0, 1.2);
    const years = Math.round(3 + lvl * 14 + r() * 3);
    const age = (L.college ? 22 : 18) + years;
    if (lvl < 0.3) return { years, age, line: P ? `一軍登板 ${Math.round(lvl * 40)} 試合` : `一軍出場 ${Math.round(lvl * 120)} 試合`, star: false };
    if (P) { const w = Math.round(lvl * lvl * 140 + r() * 10); return { years, age, line: `通算 ${w} 勝${lvl > 0.9 ? '・最多勝' : ''}`, star: lvl > 0.75 }; }
    const h = Math.round(lvl * lvl * 1800 + r() * 80); return { years, age, line: `通算 ${h} 安打${lvl > 0.95 ? '・名球会入り' : lvl > 0.8 ? '・首位打者' : ''}`, star: lvl > 0.75 };
  }
  // 人生のまとめと点数 (順位はこの点数で比べる)
  function finish(L, r, { auto = false, toCollege = null } = {}) {
    if (!L.sum) { L.sum = summer(L, r); }
    const s = L.sum;
    if (!L.hsDraft && L.hsDraft !== null) L.hsDraft = draft(L, r, 'hs');
    let d = L.hsDraft, route = d ? 'pro-hs' : null;
    if (!d) {
      const o = ovr(L), can = topShare(cohort().byG[12] || [], o) <= 0.3;
      const go = toCollege != null ? toCollege && can : auto ? can && r() < 0.6 : false;
      if (go && !L.college) { L.college = true; L.path = 'univ'; for (let k = 0; k < 4; k++) spin(L, r); }
      if (L.college) { d = L.colDraft !== undefined ? L.colDraft : (L.colDraft = draft(L, r, 'col')); route = d ? 'pro-col' : 'college'; } else route = 'end';
    }
    const o = ovr(L);
    const pro = d ? proCareer(L, r, d) : null;
    const score = o + (s.koshien ? 6 : 0) + (s.role.key === 'top' ? 3 : s.role.key === 'starter' ? 1.5 : 0) + (d ? 40 + (d.ikusei ? 0 : 10) + (pro && pro.star ? 20 : 0) : 0) + (L.college ? 1 : 0);
    const title = titleOf(L, s, d, pro);
    L.done = true;
    return { score, ovr: o, route, draft: d, pro, title, summer: s };
  }
  function titleOf(L, s, d, pro) {
    if (d && pro && pro.star) return 'プロ野球のスター';
    if (d && !d.ikusei && d.round === 1) return 'ドラフト1位';
    if (d) return d.ikusei ? '育成から這い上がる者' : 'プロ野球選手';
    if (s.koshien && s.kRes === '全国優勝') return '甲子園優勝メンバー';
    if (s.koshien) return '甲子園球児';
    if (L.path === 'public' && s.role.key === 'top') return '公立の星';
    if (L.path === 'univ') return '大学野球をやりきった';
    if (L.path === 'elite' && s.role.key === 'out') return '強豪で戦いぬいた';
    if (s.role.key === 'top') return L.kind === 'P' ? 'チームのエース' : 'チームの4番';
    if (s.role.key === 'starter') return 'たよれるレギュラー';
    if (s.role.key === 'bench') return '背番号をつかんだ';
    return '最後まで白球を追った';
  }
  return { COHORT, GRADES, COLLEGE, TIERS, SETTINGS, TYPES, PATHS, KAKU, STATS, POS, rng, pickW, newLife, spin, ovr, cohort, topShare, rankOf, offer, roleOf, finish, summer, draft };
});
