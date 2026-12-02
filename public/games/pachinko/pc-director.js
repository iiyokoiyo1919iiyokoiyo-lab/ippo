// 神域ノ刻 — 演出を選ぶ部分。抽選の結果 (hold.hit / hold.kind) を見てから、設定の重みで演出を選ぶ
// ・結果は読むだけで変えない。乱数はエンジンとは別 (演出の乱数で当たりやすさは変わらない)
// ・期待度 (その演出が出たときに当たる割合) は expectation() で計算できる
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PC_DIRECTOR = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function makeRng(seed) {
    let r = (seed >>> 0) || 1;
    return () => { let t = (r = (r + 0x6d2b79f5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function pickW(rnd, list, key) {
    let sum = 0; for (const x of list) sum += x[key] || 0;
    if (sum <= 0) return list[0];
    let v = rnd() * sum;
    for (const x of list) { v -= x[key] || 0; if (v < 0) return x; }
    return list[list.length - 1];
  }
  const ri = (rnd, a, b) => a + Math.floor(rnd() * (b - a + 1));

  const ENEMIES = [
    { id: 'oni', name: '黒鬼アクラ' }, { id: 'serpent', name: '大蛇ミズチ' }, { id: 'tengu', name: '天狗カザキリ' },
    { id: 'yamigami', name: '邪神ヤミガミ', boss: true },
  ];

  function create(cfg, seed) {
    const rnd = makeRng(seed == null ? Math.floor(Math.random() * 4294967296) : seed);

    // 通常時の保留 (入賞したときに先読みの色まで決める)
    function planNormal(hold) {
      const cls = hold.hit ? 'hit' : rnd() < cfg.REACH_RATE ? 'reach' : 'none';
      const fx = { cls, color: pickW(rnd, cfg.HOLD_COLORS, cls).id, pre: [], pseudo: 1, reach: null, specials: [], premium: false, revive: false };
      for (const p of cfg.PRE) if (rnd() < (p[cls] || 0)) fx.pre.push(p.id);
      if (cls !== 'none') {
        fx.pseudo = pickW(rnd, cfg.PSEUDO, cls).n;
        fx.reach = pickW(rnd, cfg.REACH, cls).id;
        if (fx.reach !== 'zenkai') for (const sp of cfg.SPECIAL) if (rnd() < (sp[cls] || 0)) fx.specials.push(sp.id);
        if (fx.specials.includes('rainbowtext')) fx.specials = fx.specials.filter((x) => x !== 'goldtext');
        fx.revive = fx.specials.includes('revive');
        fx.specials = fx.specials.filter((x) => x !== 'revive');
      }
      if (cls === 'hit' && rnd() < cfg.PREMIUM_RATE) fx.premium = true;
      // 図柄 (1〜9)
      const d = ri(rnd, 1, 9);
      if (cls === 'hit') fx.digits = fx.reach === 'zenkai' ? [d, d, d] : [d, d, d];
      else if (cls === 'reach') fx.digits = [d, ((d - 1 + (rnd() < 0.5 ? 1 : 8)) % 9) + 1, d];
      else { const a = ri(rnd, 1, 9); let c = ri(rnd, 1, 9); if (c === a) c = (a % 9) + 1; fx.digits = [a, ri(rnd, 1, 9), c]; }
      if (fx.revive) fx.fakeDigits = [fx.digits[0], (fx.digits[0] % 9) + 1, fx.digits[0]];
      return fx;
    }

    // RUSH 中の 1 回転 (敵とのバトル。勝てば大当たり)
    function planRush(hold, st) {
      const boss = hold.mode === 'upper' ? rnd() < 0.4 : rnd() < 0.12;
      const enemy = boss ? ENEMIES[3] : ENEMIES[ri(rnd, 0, 2)];
      const fx = { cls: hold.hit ? 'hit' : 'miss', enemy: enemy.id, enemyName: enemy.name, battle: false, ippatsu: false, revive: false, upgrade: hold.kind === 'upper' && hold.mode === 'rush' };
      // 毎回バトルにはしない: はずれは半分くらい図柄だけで終わる (テンポのため)。残り 3 回以下はかならずバトル
      fx.battle = hold.hit ? rnd() < 0.78 : (st && st.stLeft <= 3) || rnd() < 0.45;
      if (hold.hit && !fx.battle) fx.ippatsu = true; // バトルなしで当たる = 一発告知
      else if (hold.hit && rnd() < 0.12) fx.ippatsu = true;
      if (hold.hit && fx.battle && !fx.ippatsu && rnd() < 0.18) fx.revive = true;
      const d = ri(rnd, 1, 9);
      fx.digits = hold.hit ? [d, d, d] : [d, ((d + ri(rnd, 0, 7)) % 9) + 1, ((d + ri(rnd, 1, 7)) % 9) + 1];
      if (!hold.hit && fx.digits[0] === fx.digits[2]) fx.digits[2] = (fx.digits[2] % 9) + 1;
      return fx;
    }

    // 大当たりのあとの RUSH 突入ジャッジ (kind は決まっている。見せ方だけ選ぶ)
    function planJudge(bonus) {
      const win = bonus.kind === 'rush';
      return { win, style: win ? (rnd() < 0.5 ? 'sword' : 'kohaku') : 'sword', fake: !win && rnd() < 0.3, chara: ['amatsu', 'mikoto', 'kohaku'][ri(rnd, 0, 2)] };
    }

    return { planNormal, planRush, planJudge, rnd };
  }

  // 期待度: その演出が出たときに当たる割合 (通常時)
  function expectation(cfg, table, id) {
    const p = cfg.SPEC.normal.prob, pr = (1 - p) * cfg.REACH_RATE, pn = (1 - p) * (1 - cfg.REACH_RATE);
    const list = cfg[table];
    const keyOf = (x) => x.id || x.n;
    const it = list.find((x) => keyOf(x) === id); if (!it) return 0;
    const share = (cls) => { if (table === 'PRE' || table === 'SPECIAL') return it[cls] || 0; let s = 0; for (const x of list) s += x[cls] || 0; return s > 0 ? (it[cls] || 0) / s : 0; };
    let a = p * share('hit'), b = pr * share('reach'), c = table === 'REACH' || table === 'SPECIAL' ? 0 : pn * share('none');
    if (table === 'SPECIAL') { // 全回転リーチには特殊演出がつかない・虹文字のときは金文字を出さない
      const sum = (cls) => cfg.REACH.reduce((s, x) => s + (x[cls] || 0), 0);
      const zk = cfg.REACH.find((x) => x.id === 'zenkai') || {};
      a *= 1 - (zk.hit || 0) / sum('hit'); b *= 1 - (zk.reach || 0) / sum('reach');
      if (id === 'goldtext') { const rt = list.find((x) => x.id === 'rainbowtext') || {}; a *= 1 - (rt.hit || 0); b *= 1 - (rt.reach || 0); }
    }
    const t = a + b + c;
    return t > 0 ? a / t : 0;
  }

  return { create, expectation, ENEMIES, makeRng };
});
