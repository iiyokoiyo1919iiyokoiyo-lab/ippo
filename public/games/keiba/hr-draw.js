// 神域ダービー (競馬) — 乱数と能力抽選 (画面とは別。テストできる)。UMD
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./hr-config.js'));
  else root.HR_DRAW = factory(root.HR_CONFIG);
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';
  // 種つき乱数 (mulberry32)。同じ種なら同じ結果
  function makeRng(seed) {
    let r = (seed >>> 0) || 1;
    const f = () => { let t = (r = (r + 0x6d2b79f5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    f.int = (a, b) => a + Math.floor(f() * (b - a + 1));
    f.pick = (list) => list[Math.floor(f() * list.length)];
    f.normal = () => { let u = 0, v = 0; while (!u) u = f(); while (!v) v = f(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    f.weighted = (pairs) => { let s = 0; for (const p of pairs) s += p[1]; let x = f() * s; for (const p of pairs) { x -= p[1]; if (x < 0) return p[0]; } return pairs[pairs.length - 1][0]; };
    f.state = () => r; // 保存用
    return f;
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // 1 回の抽選: { gains: {spd: +3, ...}, jackpot } を返す (能力そのものはさわらない)
  function drawOnce(rnd, setting) {
    const T = C.SETTING_TABLE[setting] || C.SETTING_TABLE[1];
    const jackpot = rnd() < T.jackpot;
    let total = jackpot ? C.JACKPOT_PT : rnd.weighted(T.table);
    const n = rnd.weighted(C.SPLIT);
    const ids = C.STATS.map((s) => s.id);
    const picked = [];
    while (picked.length < n) { const id = rnd.pick(ids); if (!picked.includes(id)) picked.push(id); }
    const gains = {};
    // 点を 1 点ずつ選んだ能力に配る (少なくとも 1 点ずつ)
    picked.forEach((id) => { gains[id] = 1; total--; });
    while (total > 0) { const id = rnd.pick(picked); gains[id]++; total--; }
    return { gains, jackpot };
  }
  // 抽選を能力に足す (0〜100 に収める)。実際にふえた分を返す
  function apply(stats, gains) {
    const real = {};
    for (const [k, v] of Object.entries(gains)) { const before = stats[k]; stats[k] = clamp(before + v, 0, 100); real[k] = stats[k] - before; }
    return real;
  }
  return { makeRng, drawOnce, apply, clamp };
});
