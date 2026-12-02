// 神域ノ刻 — 抽選エンジン (演出とは切りはなした、結果だけを決める部分)。Node でもブラウザでも動く (UMD)
// ・抽選は玉が入賞した瞬間に行い、保留に結果を持たせる (演出はあとからこの結果を見て選ぶだけ)
// ・乱数は種つき (mulberry32)。同じ種・同じ操作なら同じ結果になる (テスト用)。演出の乱数は別 (pc-director.js)
// ・通常時 (ヘソ) と RUSH (電チュー) の抽選は別の表
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PC_ENGINE = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function rngNext(st) { // mulberry32。st.r を進めて 0〜1 を返す
    let t = (st.r = (st.r + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  // ST の 1 回転あたりの確率: 回数のうちに 1 回でも当たる確率が継続率になるように
  const stProb = (cont, n) => 1 - Math.pow(1 - cont, 1 / n);

  function create(cfg, seed) {
    const s = cfg.SPEC;
    return {
      v: 1, r: (seed >>> 0) || 1, points: s.startPoints, mode: 'normal', stLeft: 0, chain: 0, chainPts: 0,
      heso: [], den: [], cur: null, bonus: null, nextId: 1, rushMode: null,
      stats: { balls: 0, spins: 0, hits: 0, first: 0, rushIn: 0, upperIn: 0, rushHits: 0, maxChain: 0, outPts: 0, inPts: 0, refills: 0, chains: [] },
      history: [], // 大当たりの記録 (新しい順・50 件)
    };
  }

  // 1 つの保留の抽選。mode = その保留を抽選した状態 (normal / rush / upper)
  function lottery(cfg, st, mode) {
    const s = cfg.SPEC;
    const p = mode === 'normal' ? s.normal.prob : mode === 'upper' ? stProb(s.upper.contRate, s.upper.stSpins) : stProb(s.rush.contRate, s.rush.stSpins);
    const hit = rngNext(st) < p;
    let kind = null;
    if (hit) {
      if (mode === 'normal') kind = rngNext(st) < s.normal.rushRate ? 'rush' : 'normal';
      else if (mode === 'rush') kind = rngNext(st) < s.rush.upperRate ? 'upper' : 'rush';
      else kind = 'upper';
    }
    return { id: st.nextId++, mode, hit, kind, p };
  }

  // 1 発打つ。side = 'left' (ヘソをねらう) / 'right' (電チューをねらう)
  // 返り値: { entered: 'heso'|'den'|null, hold, overflow }
  function fire(cfg, st, side) {
    const s = cfg.SPEC;
    if (st.points < s.ballCost) return { entered: null, empty: true };
    st.points -= s.ballCost; st.stats.balls++; st.stats.inPts += s.ballCost;
    const inRush = st.mode !== 'normal';
    if (side === 'right') {
      if (!inRush || st.bonus) return { entered: null };
      if (rngNext(st) >= s.rush.denRate) return { entered: null };
      // 電チューは ST の残りの回数ぶんしか開かない (残保留を出さない)
      const room = Math.min(s.holdMax, st.stLeft) - st.den.length;
      if (room <= 0) return { entered: null, overflow: true };
      st.points += s.rush.denPay;
      const hold = Object.assign(lottery(cfg, st, st.mode), { src: 'den' });
      st.den.push(hold);
      return { entered: 'den', hold };
    }
    if (rngNext(st) >= s.normal.hesoRate) return { entered: null };
    st.points += s.normal.hesoPay;
    if (st.heso.length >= s.holdMax) return { entered: 'heso', overflow: true };
    const hold = Object.assign(lottery(cfg, st, 'normal'), { src: 'heso' });
    st.heso.push(hold);
    return { entered: 'heso', hold };
  }

  // 次に回す保留があるか (RUSH 中は電チューだけ・通常時はヘソだけ)
  function canSpin(st) {
    if (st.cur || st.bonus) return false;
    return st.mode === 'normal' ? st.heso.length > 0 : st.den.length > 0;
  }

  function startSpin(cfg, st) {
    if (!canSpin(st)) return null;
    const hold = st.mode === 'normal' ? st.heso.shift() : st.den.shift();
    if (st.mode !== 'normal') st.stLeft--;
    st.stats.spins++; if (st.mode === 'normal') st.stats.nspins = (st.stats.nspins || 0) + 1;
    st.cur = { hold, mode: st.mode, stLeftAfter: st.stLeft };
    return st.cur;
  }

  // 図柄が止まった (演出が終わった)。当たりなら大当たり (bonus) へ・RUSH の ST がつきたら終わり
  function finishSpin(cfg, st) {
    const c = st.cur; if (!c) return null;
    st.cur = null;
    const s = cfg.SPEC, h = c.hold;
    if (h.hit) {
      const pt = h.mode === 'normal' ? s.normal.bonusPt : h.mode === 'upper' ? s.upper.bonusPt : s.rush.bonusPt;
      st.bonus = { kind: h.kind, from: h.mode, pt, chain: h.mode === 'normal' ? 1 : st.chain + 1 };
      st.stats.hits++;
      if (h.mode === 'normal') st.stats.first++; else st.stats.rushHits++;
      return { hit: true, bonus: st.bonus };
    }
    if (st.mode !== 'normal' && st.stLeft <= 0 && !st.den.length) return { hit: false, rushEnd: endRush(st) };
    return { hit: false };
  }

  function endRush(st) {
    const r = { chain: st.chain, pts: st.chainPts, mode: st.mode };
    st.stats.chains.push(st.chain); if (st.stats.chains.length > 2000) st.stats.chains.shift();
    st.mode = 'normal'; st.stLeft = 0; st.chain = 0; st.chainPts = 0; st.rushMode = null; st.den = [];
    return r;
  }

  // 大当たりのラウンドが終わった: 点を足して、次の状態へ
  function finishBonus(cfg, st, rushMode) {
    const b = st.bonus; if (!b) return null;
    const s = cfg.SPEC;
    st.bonus = null;
    st.points += b.pt; st.stats.outPts += b.pt;
    st.history.unshift({ kind: b.kind, from: b.from, pt: b.pt, chain: b.chain, spins: st.stats.spins }); if (st.history.length > 50) st.history.pop();
    let next = 'normal';
    if (b.from === 'normal') {
      if (b.kind === 'rush') { next = 'rush'; st.chain = 1; st.chainPts = b.pt; st.stats.rushIn++; st.rushMode = rushMode || 'kengeki'; }
    } else {
      st.chain = b.chain; st.chainPts += b.pt;
      next = b.kind === 'upper' || b.from === 'upper' ? 'upper' : 'rush';
      if (next === 'upper' && b.from !== 'upper') st.stats.upperIn++;
    }
    st.stats.maxChain = Math.max(st.stats.maxChain, st.chain);
    st.mode = next;
    if (next !== 'normal') st.stLeft = next === 'upper' ? s.upper.stSpins : s.rush.stSpins;
    return { next, chain: st.chain };
  }

  // 0 点になったら補充
  function refill(cfg, st) { if (st.points >= cfg.SPEC.ballCost) return false; st.points += cfg.SPEC.refill; st.stats.refills++; return true; }

  // 読みこんだ状態を確かめる (こわれていたら null)。演出の途中で閉じたら、その回の結果をそのまま確定させる
  function restore(cfg, raw) {
    if (!raw || raw.v !== 1 || typeof raw.points !== 'number' || !Array.isArray(raw.heso) || !Array.isArray(raw.den)) return null;
    const st = raw; const done = [];
    if (st.cur) done.push({ spin: st.cur, res: finishSpin(cfg, st) });
    if (st.bonus) done.push({ bonus: finishBonus(cfg, st, st.rushMode || 'kengeki') });
    return { st, done };
  }

  return { create, lottery, fire, canSpin, startSpin, finishSpin, finishBonus, endRush, refill, restore, rngNext, stProb };
});
